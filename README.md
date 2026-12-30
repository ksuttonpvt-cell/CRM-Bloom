# Bloom

Your private page: the CRM for your shuttle service, your rental requests, and the numbers from both of your websites.
It runs on your own PC and only opens through Tailscale.

## Set it up (once, on the PC that runs both websites)
1. Put this folder somewhere it can stay, like `C:\Bloom`.
2. Have Tailscale installed and signed in on the PC and on your phone.
3. Double-click **Set up Bloom.bat** and choose **Yes** when Windows asks.
4. It shows Bloom's address (also saved in `Bloom address.txt`). Open it on your phone and save it to your home screen.

Bloom starts by itself whenever the PC does.

Bloom finds both websites on the PC by itself, on any drive. If there are two copies of one, it uses the one whose
data changed last. To choose the folders yourself, set `findSites` to `false` in `settings.json` and fill in
`shuttleFolder` and `rentalsFolder` (use `\\` between folders), then restart the PC.

## Updates
Bloom checks its GitHub repository every 5 minutes and installs anything new on `main` by itself, then restarts
in a few seconds. Your data is copied first. If a new version won't start, Bloom goes back to the one before and
skips the bad one. Your `settings.json` and `data` folder are never touched; changes made to Bloom's other files are replaced.
It needs Git on the PC. If the repository is private, the PC needs its own read-only key for it (kept in
`C:\ProgramData\SiteUpdateKeys`), and a first setup from a zip needs the repository public or that key in place.
To switch updates off, set `autoUpdate` to `false` in `settings.json` and restart the PC. What happened is in `data\bloom.log`.

## If it won't open
Double-click **Check Bloom.bat** on the PC. It checks each part and says what to do next. Use the full address, with `http://` and the number at the end; the Tailscale IP address won't work.

## What's in it
- **Home:** both websites together: a graph by day, a bloom showing the busy hours, where people come from, what's happening now, what to do next, uptime, and a maker for tracked links (`?src=flyer` and so on).
- **Visits:** each visit from start to finish: where it came from, the pages, the presses and how it ended. A visit is a random number, never a person; the websites delete it after 90 days.
- **CRM:** businesses for the shuttle service, on a board you can drag cards across. Open one for ready-made messages (they open in your own email or texts; Bloom never sends anything), with a tracked link and a reminder to follow up.
- **Requests:** the rental requests, with names and phone numbers, and how booked each vehicle is over the next 60 days, with where busy-day pricing raises the price (worked out with the rentals site's own `public/shared.js`).
- **Shuttle** and **Rentals:** everything about one website.

## Settings (the button at the top)
- **Goals** for each month, shown as rings on Home.
- **Alerts on your phone** through the free app ntfy (ntfy.sh). Off until you switch them on. They only say that something came in, never who.
- **Google searches** from Search Console, with a service account key you paste in. It's kept in `data\google-key.json`, can only read, and is asked every 6 hours.

Those last two are the only times Bloom talks to the internet, apart from checking GitHub for updates.

## What it reads
- **Shuttle service:** visits, presses, demo requests, prospects and the businesses signed up, from the shuttle's databases. It only reads.
- **Rental rates:** `usage.json`, `requests.json` and `site.json` in its data folder. It only reads. Bloom keeps no copy of rental requests
  and can't change them: do that on the rentals site's Staff page.

The websites only count per day. Every minute Bloom looks at what went up and writes it down with the time (counts only, never who),
which is where "Happening now" and the busy hours come from. Every 5 minutes it checks that both sites answer.

New businesses are copied into Bloom's CRM. What you change in Bloom stays in Bloom.

## Who can open it
Anyone signed in to your Tailscale network, until you press **Settings → Lock Bloom to me**. Then only that Tailscale login.
Locked out? Put `"onlyThisLogin": "*"` in `settings.json` and restart the PC. Never turn on Tailscale **Funnel** for it.

## Your data
Everything is in the `data` folder, with a copy made daily in `data\backups` (kept 14 days) and a second one in
`Bloom backups` on another drive (kept 30 days). Settings shows where, and you can pick another folder.
