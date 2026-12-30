// Bloom: a private page with the CRM and both websites' numbers.
// It listens only inside this PC (127.0.0.1). Tailscale Serve is the way in: it adds the name of the
// person asking to every request, and Bloom refuses anything that comes without one.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createCollector, dayOf, back } = require('./collect');
const { createWatch } = require('./watch');
const { siteNumbers, requestNumbers, advice, goalNumbers, GOALS } = require('./numbers');
const { createGoogle } = require('./google');
const { createAlerts } = require('./alerts');
const { STEPS, RENTAL_STEPS, RENTAL_STAGES } = require('./names');
const { openStore, STAGES, TOUCHES } = require('./crm');
const VERSION = require('./package.json').version;

function createBloom({ settings, dataDir, fetchIt }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const store = openStore(path.join(dataDir, 'bloom.db'));
  const collector = createCollector({ settings, fetchIt });
  const watch = createWatch({ db: store.db, collector });
  const google = createGoogle({ dataDir, prefs: store.prefs, fetchIt });
  const alerts = createAlerts({ prefs: store.prefs, collector, store, watch, fetchIt });
  const status = { collected: null, problem: null };
  function collectLeads() {
    try { const n = store.take(collector.leads()); status.found = collector.counts(); status.collected = new Date().toISOString(); status.problem = null; if (n) console.log(new Date().toLocaleString(), `${n} new for the CRM.`); } catch (e) { status.problem = e.message; console.error(new Date().toLocaleString(), 'Collecting failed:', e.message); }
  }
  // One copy a day of Bloom's own data, kept 14 days.
  function backup() {
    try {
      const dir = path.join(dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true }); const to = path.join(dir, `bloom-${dayOf()}.db`);
      if (!fs.existsSync(to)) store.backup(to);
      for (const f of fs.readdirSync(dir).filter((x) => /^bloom-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -14)) fs.unlinkSync(path.join(dir, f));
      copyOut(to);
    } catch (e) { console.error('Backup failed:', e.message); }
  }
  // A second copy on another drive, so a dead drive doesn't take the CRM with it. Unless a folder was
  // picked in Settings, it's "Bloom backups" on the drive one of the websites is on, if that's a different one.
  function copyFolder() {
    const c = store.prefs.get('copy'); if (c) return c.dir || null; const root = (x) => path.parse(path.resolve(x)).root.toLowerCase();
    const other = [settings.shuttleFolder, settings.rentalsFolder].find((f) => f && root(f) !== root(dataDir) && fs.existsSync(path.parse(path.resolve(f)).root));
    return other ? path.join(path.parse(path.resolve(other)).root, 'Bloom backups') : null;
  }
  const copied = { at: null, error: null };
  function copyOut(file) {
    const dir = copyFolder(); if (!dir) return;
    try {
      fs.mkdirSync(dir, { recursive: true }); const to = path.join(dir, path.basename(file)); if (!fs.existsSync(to)) { fs.copyFileSync(file, `${to}.part`); fs.renameSync(`${to}.part`, to); }
      for (const f of fs.readdirSync(dir).filter((x) => /^bloom-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -30)) fs.unlinkSync(path.join(dir, f));
      copied.at = fs.statSync(to).mtime.toISOString(); copied.error = null;
    } catch (e) { copied.error = e.message; console.error('Copying the backup failed:', e.message); }
  }
  const FILES = { '/': ['index.html', 'text/html'], '/app.css': ['app.css', 'text/css'], '/charts.js': ['charts.js', 'text/javascript'], '/messages.js': ['messages.js', 'text/javascript'], '/app.js': ['app.js', 'text/javascript'] };
  // Who may open it: onlyThisLogin in settings.json, or else whoever pressed the lock in Settings.
  // "*" in settings.json opens it to everyone on the Tailscale network again, whatever was pressed.
  const only = () => { const s = String(settings.onlyThisLogin || '').trim().toLowerCase(); return s === '*' ? '' : s || store.prefs.get('only') || ''; };
  const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  const body = (req) => new Promise((ok, no) => {
    let t = ''; req.setEncoding('utf8'); req.on('data', (d) => { t += d; if (t.length > 50000) { no(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { const b = JSON.parse(t || '{}'); ok(b && typeof b === 'object' ? b : {}); } catch (e) { no(e); } }); req.on('error', no);
  });

  const setup = (who) => ({ me: store.prefs.get('me') || '', you: who, locked: only(), copy: { dir: copyFolder(), ...copied }, goals: store.prefs.get('goals') || {}, goal_names: GOALS, alerts: { ...alerts.get(), error: alerts.error() }, google: google.status() });
  // Everything the charts show, worked out fresh each time.
  async function numbers(days) {
    const health = await collector.health(); const from = back(days * 2 - 1); let requests = []; let requestsProblem = null;
    try { requests = collector.requests(); } catch (e) { requestsProblem = e.message; }
    const site = (folder, fn) => { try { return { folder, ...fn() }; } catch (e) { return { folder, ok: false, error: e.message }; } };
    let signups = { demos: [], businesses: [] };
    const sites = {
      shuttle: site(settings.shuttleFolder, () => { signups = collector.signups(); return siteNumbers({ all: collector.shuttleDays(from), leadTimes: signups.demos, days, steps: STEPS, kind: 'shuttle' }); }),
      rentals: site(settings.rentalsFolder, () => siteNumbers({ all: collector.rentalDays(from), leadTimes: requests.filter((r) => r.from !== 'Logged by staff').map((r) => r.at), days, steps: RENTAL_STEPS, kind: 'rentals' })),
    };
    const leads = store.list(); let busy = null; try { busy = collector.busy(); } catch (e) { console.error('Busy days:', e.message); }
    return { busy, version: VERSION, days, today: dayOf(), at: new Date().toISOString(), sites, health, uptime: watch.uptime(), hours: watch.hours(back(days - 1)), businesses: signups.businesses, google: google.data(), goals: goalNumbers({ goals: store.prefs.get('goals') || {}, collector, store }), requests: { ...requestNumbers(requests, days), problem: requestsProblem },
      crm: { ...status, total: leads.length, stages: Object.entries(STAGES).map(([key, name]) => ({ key, name, n: leads.filter((l) => l.stage === key).length })) }, advice: advice({ sites, leads, requests, health, days, busy }) };
  }

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const who = String(req.headers['tailscale-user-login'] || '').toLowerCase();
    if (!who || (only() && who !== only())) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Bloom only opens through Tailscale.'); }
    const url = new URL(req.url, 'http://bloom'); const p = url.pathname; const get = req.method === 'GET';
    if (get && Object.hasOwn(FILES, p)) { const [f, type] = FILES[p]; res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }); return res.end(fs.readFileSync(path.join(__dirname, 'public', f))); }
    if (!get && (!/^application\/json/.test(req.headers['content-type'] || '') || req.headers['sec-fetch-site'] === 'cross-site')) return send(res, 403, { error: 'Not allowed.' });
    if (get && p === '/api/numbers') return send(res, 200, await numbers([7, 30, 90, 365].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30));
    if (get && p === '/api/feed') return send(res, 200, { feed: watch.feed(), version: VERSION });
    if (get && p === '/api/visits') { const all = collector.visits(back(([7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 90) - 1)); return send(res, 200, { visits: all.slice(0, 3000), total: all.length }); }
    if (get && p === '/api/settings') return send(res, 200, setup(who));
    if (p.startsWith('/api/settings')) {
      let b; try { b = await body(req); } catch { return send(res, 400, { error: 'That didn’t come through. Try again.' }); }
      if (p === '/api/settings/goals' && req.method === 'PUT') { const g = {}; for (const k of Object.keys(GOALS)) { const n = Math.round(Number(b[k])); if (n > 0 && n <= 1e6) g[k] = n; } store.prefs.set('goals', g); return send(res, 200, setup(who)); }
      if (p === '/api/settings/alerts' && req.method === 'PUT') { const host = String(req.headers.host || ''); alerts.change(b, /^[a-z0-9.-]+\.ts\.net(:\d+)?$/i.test(host) ? `http://${host}/` : ''); return send(res, 200, setup(who)); }
      if (p === '/api/settings/alerts/test' && req.method === 'POST') { try { await alerts.send('Bloom alerts work', 'You’ll hear from me when something comes in.'); return send(res, 200, setup(who)); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (p === '/api/settings/me' && req.method === 'PUT') { store.prefs.set('me', String(b.me || '').trim().slice(0, 80) || null); return send(res, 200, setup(who)); }
      if (p === '/api/settings/lock' && req.method === 'PUT') { store.prefs.set('only', b.on === true ? who : null); return send(res, 200, setup(who)); }
      if (p === '/api/settings/copy' && req.method === 'PUT') {
        const dir = String(b.dir || '').trim().replace(/^"|"$/g, ''); if (dir && !path.isAbsolute(dir)) return send(res, 400, { error: 'Type the whole folder, like E:\\Bloom backups' });
        store.prefs.set('copy', { dir }); copied.at = null; copied.error = null; backup(); return copied.error ? send(res, 400, { error: `Bloom can’t write there: ${copied.error}` }) : send(res, 200, setup(who));
      }
      if (p === '/api/settings/google' && req.method === 'POST') { const wrong = await google.connect(b.key); return wrong ? send(res, 400, { error: wrong }) : send(res, 200, setup(who)); }
      if (p === '/api/settings/google' && req.method === 'DELETE') { google.forget(); return send(res, 200, setup(who)); }
      return send(res, 404, { error: 'Not found.' });
    }
    if (get && p === '/api/leads') { collectLeads(); return send(res, 200, { leads: store.list(), stages: STAGES, touches: TOUCHES, today: dayOf(), status }); }
    if (get && p === '/api/requests') {
      try { return send(res, 200, { requests: collector.requests(), stages: RENTAL_STAGES }); } catch (e) { return send(res, 200, { requests: [], stages: RENTAL_STAGES, problem: e.message }); }
    }
    const m = p.match(/^\/api\/leads(?:\/(\d+)(\/log)?)?$/); if (!m) return send(res, 404, { error: 'Not found.' });
    const id = Number(m[1]);
    if (get && id && !m[2]) { const one = store.one(id); return one ? send(res, 200, one) : send(res, 404, { error: 'Not found.' }); }
    let r;
    if (req.method === 'DELETE' && id && !m[2]) return store.remove(id) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Not found.' });
    let b; try { b = await body(req); } catch { return send(res, 400, { error: 'That didn’t come through. Try again.' }); }
    if (req.method === 'POST' && !id) r = store.add(b); else if (req.method === 'POST' && m[2]) r = store.log(id, b); else if (req.method === 'PUT' && id && !m[2]) r = store.change(id, b); else return send(res, 405, { error: 'Not allowed.' });
    if (r === null) return send(res, 404, { error: 'Not found.' });
    return typeof r === 'string' ? send(res, 400, { error: r }) : send(res, 200, store.one(r));
  }
  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { console.error(new Date().toLocaleString(), e); if (!res.headersSent) send(res, 500, { error: 'Something went wrong in Bloom.' }); else res.end(); }); });
  return { server, settings, store, watch, google, alerts, collectLeads, backup };
}

if (require.main === module) {
  let settings; try { settings = require('./settings').load(__dirname); } catch (e) { console.error(e.message); process.exit(1); }
  if (process.send) process.on('disconnect', () => process.exit(0)); // run.js stopped: so does this
  // Where the two websites are: looked up now and every hour, in case one is moved.
  const { findSites } = require('./find'); const first = { ...settings };
  const locate = () => { const t = Date.now(); try { for (const [k, dir] of Object.entries(findSites(first))) if (settings[k] !== dir) { console.log(new Date().toLocaleString(), `Using ${dir} (was ${settings[k]}).`); settings[k] = dir; } } catch (e) { console.error('Looking for the websites failed:', e.message); } if (Date.now() - t > 5000) console.log(`Looking for the websites took ${Date.now() - t} ms.`); };
  locate(); setInterval(locate, 3600000);
  const bloom = createBloom({ settings, dataDir: path.join(__dirname, 'data') });
  bloom.collectLeads(); bloom.backup(); setInterval(bloom.collectLeads, 60000); setInterval(bloom.backup, 3600000);
  const quiet = (fn) => () => Promise.resolve().then(fn).catch((e) => console.error(new Date().toLocaleString(), e.message));
  const look = quiet(() => bloom.watch.look()); const ping = quiet(() => bloom.watch.ping()); look(); ping(); setInterval(look, 60000); setInterval(ping, 5 * 60000); setInterval(quiet(() => bloom.alerts.check()), 60000); const words = quiet(() => bloom.google.refresh()); words(); setInterval(words, 6 * 3600000); setInterval(quiet(() => bloom.watch.trim()), 6 * 3600000);
  bloom.server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'Bloom is already running.' : e.message); process.exit(e.code === 'EADDRINUSE' ? 3 : 1); });
  bloom.server.listen(settings.port, '127.0.0.1', () => console.log(`Bloom is running. Open it through Tailscale.`));
}
module.exports = { createBloom };
