@echo off
title Check Bloom
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f = Get-Content -Raw -LiteralPath '%~f0'; Invoke-Expression $f.Substring($f.LastIndexOf('#' + 'CHECK#'))"
pause
exit /b
#CHECK#
$out = New-Object System.Collections.ArrayList
function Say($ok, $text) { $m = if ($ok) { "OK      " } else { "PROBLEM " }; [void]$out.Add($m + $text); Write-Host ($m + $text) -ForegroundColor $(if ($ok) { "Green" } else { "Red" }) }
function Ask($url) { try { [int](Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 8).StatusCode } catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 } } }
$port = 3010; $dir = "C:\Bloom"
$task = Get-ScheduledTask -TaskName "Bloom" -ErrorAction SilentlyContinue
if ($task) { $dir = $task.Actions[0].WorkingDirectory }
try { $port = (Get-Content (Join-Path $dir "settings.json") -Raw -ErrorAction Stop | ConvertFrom-Json).port } catch { }
$next = ""
if ($task) { Say $true "Setup was run ($dir)" } else { Say $false "Setup hasn't finished on this PC"; $next = "Double-click 'Set up Bloom.bat' in the Bloom folder and choose Yes." }
$local = Ask "http://127.0.0.1:$port/"
if ($local -eq 403) { Say $true "Bloom is running" } else { Say $false "Bloom isn't running (answer: $local)"; if (-not $next) { $next = "Open the Bloom folder, double-click start-bloom.bat, and send what it says." } }
$ts = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $ts) { $ts = "C:\Program Files\Tailscale\tailscale.exe" }
if (-not (Test-Path $ts)) { Say $false "Tailscale isn't installed on this PC"; if (-not $next) { $next = "Install it from tailscale.com/download, sign in, then run 'Set up Bloom.bat' again." } }
else {
  $s = & $ts status --json | Out-String | ConvertFrom-Json
  if ($s.BackendState -ne "Running") { Say $false "Tailscale is off or signed out on this PC ($($s.BackendState))"; if (-not $next) { $next = "Open Tailscale on this PC, sign in, then run this again." } }
  else {
    Say $true "Tailscale is on"
    $name = $s.Self.DNSName.TrimEnd("."); $url = "http://${name}:$port"
    if ($s.CurrentTailnet -and -not $s.CurrentTailnet.MagicDNSEnabled) { Say $false "MagicDNS is off, so the name can't be found"; if (-not $next) { $next = "Turn on MagicDNS at login.tailscale.com/admin/dns" } }
    $serve = & $ts serve status | Out-String
    if ($serve -match ":$port\b") { Say $true "Tailscale is sharing Bloom" } else { Say $false "Tailscale isn't sharing Bloom"; if (-not $next) { $next = "Double-click 'Set up Bloom.bat' again and choose Yes. If a web page opens, approve it." } }
    $far = Ask $url
    if ($far -eq 200) { Say $true "Bloom opens through Tailscale on this PC" } else { Say $false "Bloom doesn't open through Tailscale (answer: $far)"; if (-not $next) { $next = "Send this whole list." } }
    [void]$out.Add("Address: $url")
    if (-not $next) { $next = "This PC is fine. On your phone: turn Tailscale on, signed in to the same account, and open exactly $url" }
  }
}
[void]$out.Add("Next: $next")
Write-Host ""; Write-Host "Next: $next" -ForegroundColor Yellow
try { $out -join "`r`n" | Set-Clipboard; Write-Host "(This list is copied. You can paste it in the chat.)" } catch { }
