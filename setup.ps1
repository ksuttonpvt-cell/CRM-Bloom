# Sets Bloom up on this PC: starts it with Windows and shares it on Tailscale only.
# To undo:  Unregister-ScheduledTask -TaskName "Bloom" -Confirm:$false ; tailscale serve --http=3010 off
$ErrorActionPreference = "Stop"
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host "Windows will ask for permission. Choose Yes."
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -NoExit -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit
}
function Stop-Here($text) { Write-Host ""; Write-Host "PROBLEM: $text" -ForegroundColor Red; exit 1 }
$folder = $PSScriptRoot
$port = (Get-Content (Join-Path $folder "settings.json") -Raw | ConvertFrom-Json).port

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Stop-Here "Node.js was not found. Install the LTS version from nodejs.org, then run this again." }
if ([version]((& $node --version).TrimStart("v")) -lt [version]"22.13.0") { Stop-Here "Node.js is too old. Install the LTS version from nodejs.org, then run this again." }
$ts = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $ts) { $ts = Join-Path $env:ProgramFiles "Tailscale\tailscale.exe" }
if (-not (Test-Path $ts)) { Stop-Here "Tailscale was not found. Install it from tailscale.com/download, sign in, then run this again." }
$state = (& $ts status --json | Out-String | ConvertFrom-Json)
if ($state.BackendState -ne "Running") { Stop-Here "Tailscale is not connected. Open it, sign in, then run this again." }

# Runs as you, not as an administrator, and without saving a password.
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action    = New-ScheduledTaskAction -Execute $node -Argument "server.js" -WorkingDirectory $folder
$trigger   = New-ScheduledTaskTrigger -AtStartup
$options   = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 0) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType S4U -RunLevel Limited
Stop-ScheduledTask -TaskName "Bloom" -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName "Bloom" -Action $action -Trigger $trigger -Settings $options -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName "Bloom"

# Bloom answers 403 to anything that isn't Tailscale, so 403 here means it's running.
$up = $false
for ($i = 0; $i -lt 15 -and -not $up; $i++) {
  Start-Sleep -Seconds 1
  try { Invoke-WebRequest "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 3 | Out-Null } catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 403) { $up = $true } }
}
if (-not $up) { Stop-Here "Bloom did not start. Open this folder, run start-bloom.bat, and read what it says." }

& $ts serve --bg "--http=$port" "http://127.0.0.1:$port"
if ($LASTEXITCODE -ne 0) { Stop-Here "Tailscale could not share Bloom. Read the message above." }
$name = $state.Self.DNSName.TrimEnd(".")
Write-Host ""
Write-Host "Done. On any device signed in to your Tailscale, open:" -ForegroundColor Green
Write-Host "   http://${name}:$port" -ForegroundColor Green
Set-Content (Join-Path $folder "Bloom address.txt") "http://${name}:$port"
