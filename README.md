# Bloom

Your private page: the CRM for your shuttle service, and the numbers from both of your websites.
It runs on your own PC and only opens through Tailscale.

## Set it up (once, on the PC that runs both websites)
1. Put this folder somewhere it can stay, like `C:\Bloom`.
2. Have Tailscale installed and signed in on the PC and on your phone.
3. Double-click **Set up Bloom.bat** and choose **Yes** when Windows asks.
4. It shows Bloom's address (also saved in `Bloom address.txt`). Open it on your phone and save it to your home screen.

Bloom starts by itself whenever the PC does.

If your websites aren't in `C:\Shuttle` and `C:\Rentals`, change the folders in `settings.json` first (use `\\` between folders).

## What it reads
- **Shuttle service:** visits, demo requests and the prospects list, from the shuttle's data folder. It only reads.
- **Rental rates:** the site's own summary, using the report key in its data folder. Counts only, never customers' names.

New businesses are copied into Bloom's CRM. What you change in Bloom stays in Bloom.

## Who can open it
Any person signed in to your Tailscale network. To allow only yourself, put your Tailscale login in
`onlyThisLogin` in `settings.json` and restart the PC. Never turn on Tailscale **Funnel** for it.

## Your data
Everything is in the `data` folder, with a copy made daily in `data\backups` (kept 14 days).
