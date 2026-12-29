// Collects the numbers from the two websites on this PC. It only ever reads:
//   Shuttle service  its database files, opened read-only (data/shuttle.db, data/directory.db)
//   Rental rates     the summary the site shares with whoever has its report key (data/report-key.txt)
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const KEEP_MS = 10 * 60000; // the rentals site answers 30 times an hour at most
const SOURCES = { direct: 'Typed in, bookmark or app', google: 'Google', bing: 'Bing', facebook: 'Facebook', duckduckgo: 'DuckDuckGo' };
const TAPS = { demo: 'Book a demo', live: 'See it live', pricing: 'Pricing', signup: 'Start sign-up', signin: 'Sign in', email: 'Email', call: 'Call', 'driver-app': 'Driver app', help: 'Help & questions', language: 'Switch language', 'who-for': '“Who it’s for” pages' };
const RENTAL_TAPS = { call: 'Call', start: 'Start your rental', email: 'Email', callback: 'Call me back', vehicles: 'See vehicles', compare: 'Compare', directions: 'Directions', brochure: 'Brochure', price: 'Get a price', question: 'Ask a question', 'brochure-qr': 'Brochure QR code', spanish: 'Spanish', print: 'Print', share: 'Share', text: 'Text', qr: 'QR code', lookup: 'Look up a request', 'all-prices': 'All prices', starter: 'Picked a starting option', 'text-us': 'Text us' };
const BUSINESS_PAGES = { 'dealership-shuttle': 'Car dealerships', 'hotel-shuttle': 'Hotels', 'body-shop-shuttle': 'Body shops', 'repair-shop-shuttle': 'Repair and tire shops', 'airport-parking-shuttle': 'Airport parking', 'shuttle-service': 'Starting a shuttle service', 'courtesy-shuttle': 'Other businesses' };
const RENTAL_STAGES = { inquiry: 'Inquiry', quoted: 'Quote sent', reserved: 'Reserved', completed: 'Completed', canceled: 'Didn’t rent' };
const STEPS = [['visit', 'Visited'], ['live', 'Went to see it live'], ['pricing', 'Looked at pricing'], ['demo', 'Opened the demo page'], ['form', 'Started a form'], ['sent', 'Sent it']];

const dayOf = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const back = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return dayOf(d); };
const sum = (list, k = 'n') => list.reduce((t, x) => t + (Number(x[k]) || 0), 0);
const sorted = (by) => Object.entries(by).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);

// Opens one of the shuttle's databases for reading, hands it over, and always closes it.
function reading(file, fn) {
  if (!fs.existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try { db.exec('PRAGMA busy_timeout = 3000'); return fn(db, (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)); } finally { db.close(); }
}

function createCollector({ settings, store, fetchIt = fetch }) {
  // The shuttle keeps its data in its data folder, unless DB_FILE in its .env says somewhere else.
  // Only that one line of the file is used.
  function shuttleDb() {
    let m = null; try { m = fs.readFileSync(path.join(settings.shuttleFolder, '.env'), 'utf8').match(/^\s*(?:export\s+)?DB_FILE[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^#\r\n]*))/m); } catch { /* no .env: the usual place */ }
    const f = m && (m[1] || m[2] || m[3] || '').trim();
    return f ? path.resolve(settings.shuttleFolder, f) : path.join(settings.shuttleFolder, 'data', 'shuttle.db');
  }
  const shuttleFile = (f) => (f === 'shuttle.db' ? shuttleDb() : path.join(path.dirname(shuttleDb()), f));

  function pageName(p) {
    const es = /^\/es(\/|$)/.test(p); const k = p.replace(/^\/(es(\/|$))?/, '');
    const name = { '': 'Home page', live: 'Live demo', demo: 'Book a demo', signin: 'Sign in', driver: 'Driver app' }[k] || (k[0].toUpperCase() + k.slice(1)).replace(/-/g, ' ');
    return es ? `${name} (Spanish)` : name;
  }
  function shuttle(days) {
    const base = { folder: settings.shuttleFolder, name: 'Shuttle service', leads_name: 'demo requests' };
    try {
      const from = back(days - 1); const to = dayOf();
      const v = reading(shuttleFile('shuttle.db'), (db, has) => {
        const list = (t, sql) => (has(t) ? db.prepare(sql).all(from, to) : []);
        const first = (t) => (has(t) ? (db.prepare(`SELECT MIN(day) AS d FROM ${t}`).get() || {}).d || null : null);
        const since = first('site_views');
        return {
          since, stepsSince: first('site_steps'), counting: has('site_views'), presses: has('site_taps'),
          byDay: list('site_views', 'SELECT day, SUM(views) AS views FROM site_views WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day'),
          before: since && since <= back(days * 2 - 1) ? db.prepare('SELECT COALESCE(SUM(views), 0) AS n FROM site_views WHERE day BETWEEN ? AND ?').get(back(days * 2 - 1), back(days)).n : null,
          pages: list('site_views', 'SELECT page, SUM(views) AS n FROM site_views WHERE day BETWEEN ? AND ? GROUP BY page ORDER BY n DESC'),
          sources: list('site_from', 'SELECT source, SUM(n) AS n FROM site_from WHERE day BETWEEN ? AND ? GROUP BY source ORDER BY n DESC'),
          devices: list('site_devices', 'SELECT device AS name, SUM(n) AS n FROM site_devices WHERE day BETWEEN ? AND ? GROUP BY device ORDER BY n DESC'),
          taps: list('site_taps', 'SELECT page, tap, SUM(n) AS n FROM site_taps WHERE day BETWEEN ? AND ? GROUP BY page, tap ORDER BY n DESC'),
          steps: Object.fromEntries(list('site_steps', 'SELECT step, SUM(n) AS n FROM site_steps WHERE day BETWEEN ? AND ? GROUP BY step').map((s) => [s.step, s.n])),
        };
      });
      if (!v) return { ...base, ok: false, error: `Can’t find the shuttle’s data in ${settings.shuttleFolder}. Is the shuttle site on this PC?` };
      const demos = reading(shuttleFile('directory.db'), (db, has) => (has('demo_requests') ? db.prepare('SELECT created_at FROM demo_requests').all().filter((d) => dayOf(d.created_at) >= from).length : 0)) || 0;
      const kinds = {}; for (const p of v.pages) { const k = BUSINESS_PAGES[p.page.replace(/^\/(es\/)?/, '')]; if (k) kinds[k] = (kinds[k] || 0) + p.n; }
      return {
        ...base, ok: true, since: v.since, views: sum(v.byDay, 'views'), before: v.before, leads: demos, byDay: v.byDay,
        sources: v.sources.map((s) => ({ name: SOURCES[s.source] || s.source, n: s.n })), pages: v.pages.map((p) => ({ name: pageName(p.page), n: p.n })),
        presses_off: !v.presses, taps: v.taps.map((t) => ({ name: TAPS[t.tap] || t.tap, on: pageName(t.page), n: t.n })),
        steps: STEPS.map(([k, name]) => ({ name, n: v.steps[k] || 0 })), steps_since: v.stepsSince && v.stepsSince > from ? v.stepsSince : null,
        interest: { title: 'Which businesses are looking', list: sorted(kinds) }, devices: v.devices,
      };
    } catch (e) { return { ...base, ok: false, error: `The shuttle’s data couldn’t be read: ${e.message}` }; }
  }

  async function summary(days) {
    const kept = store.get(`rentals_${days}`);
    if (kept && Date.now() - kept.at < KEEP_MS) return kept;
    let error; let key = '';
    try { key = fs.readFileSync(path.join(settings.rentalsFolder, 'data', 'report-key.txt'), 'utf8').trim(); } catch { return { error: `Can’t find the rentals site’s report key in ${settings.rentalsFolder}\\data. Is the rentals site on this PC?` }; }
    try {
      const r = await fetchIt(`${settings.rentalsUrl}/api/usage-summary?days=${days}`, { headers: { 'X-Report-Token': key }, redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (r.ok) { const data = await r.json(); if (!Array.isArray(data.views && data.views.byDay)) throw new Error('not a summary'); store.set(`rentals_${days}`, data); return { data, at: Date.now() }; }
      error = r.status === 401 ? 'The rentals site didn’t accept its report key.' : r.status === 429 ? 'The rentals site was asked too often. It answers again within the hour.' : `The rentals site answered with an error (${r.status}).`;
    } catch { error = 'The rentals site isn’t answering.'; }
    return kept ? { ...kept, error } : { error };
  }
  async function rentals(days) {
    const base = { folder: settings.rentalsFolder, name: 'Rental rates', leads_name: 'rental requests' };
    const now = await summary(days); if (!now.data) return { ...base, ok: false, error: now.error };
    const older = days < 90 ? ((await summary(120)).data || { views: { byDay: [] } }).views.byDay : [];
    const s = now.data; const L = (x) => (Array.isArray(x) ? x : []); const st = (s.funnel || {}).steps || {};
    const first = (older.length ? older : s.views.byDay).find((d) => d.views > 0);
    const page = (p) => String(p || '').replace(/^Website page: /, '').replace('Main visitor page', 'Home page').replace('Dealership counter', 'Front counter');
    return {
      ...base, ok: true, error: now.error || null, at: now.at, since: first ? first.date : null, views: s.views.total,
      before: first && older.length && first.date <= back(days * 2 - 1) ? sum(older.filter((d) => d.date >= back(days * 2 - 1) && d.date <= back(days)), 'views') : null,
      leads: (s.requests || {}).total || 0, byDay: s.views.byDay.map((d) => ({ day: d.date, views: d.views })),
      sources: L((s.arrivals || {}).list).map((x) => ({ name: String(x.source).replace(/^Other website: /, ''), n: x.visits })),
      pages: L(s.views.pages).map((x) => ({ name: page(x.page), n: x.views })),
      taps: L((s.taps || {}).list).map((t) => ({ name: RENTAL_TAPS[t.button] || t.button, on: page(t.page), n: t.taps })),
      steps: [['Visited', st.landed], ['Looked at prices', st.prices], ['Priced a rental', st.priced], ['Started the form', st.form], ['Sent it', st.sent], ['Called, texted or emailed', st.contact]].map(([name, n]) => ({ name, n: n || 0 })),
      steps_since: back(days - 1) < '2026-12-23' ? '2026-12-23' : null, // when that site began counting steps
      interest: { title: 'Vehicles asked for', list: sorted((s.requests || {}).vehiclesAskedFor || {}) },
      devices: sorted(s.views.devices || {}),
    };
  }

  // Is each site answering right now?
  async function health() {
    const ask = async (name, url) => { const t = Date.now(); try { const r = await fetchIt(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) }); return { name, up: r.status < 500, ms: Date.now() - t }; } catch { return { name, up: false }; } };
    return Promise.all([ask('Rental rates', `${settings.rentalsUrl}/robots.txt`), ask('Shuttle service', `${settings.shuttleUrl}/healthz`)]);
  }

  // Businesses that asked for a demo, and the ones already on the shuttle's own list, for the CRM.
  function leads() {
    if (!fs.existsSync(shuttleFile('directory.db'))) throw new Error(`there’s no directory.db in ${path.dirname(shuttleDb())}`);
    return reading(shuttleFile('directory.db'), (db, has) => {
      const out = [];
      if (has('prospects')) for (const p of db.prepare('SELECT * FROM prospects ORDER BY id').all()) {
        const log = has('prospect_log') ? db.prepare("SELECT at, kind, text FROM prospect_log WHERE prospect_id = ? AND kind <> 'stage' ORDER BY at").all(p.id) : [];
        out.push({ ...p, key: p.demo_id ? `demo:${p.demo_id}` : `prospect:${p.id}`, source: p.source || 'Shuttle service', log });
      }
      if (has('demo_requests')) for (const d of db.prepare('SELECT * FROM demo_requests ORDER BY id').all()) {
        out.push({ key: `demo:${d.id}`, created_at: d.created_at, business: d.business, contact: d.name, email: d.email, phone: d.phone, vans: d.vans, kind: d.kind, stage: 'new', source: 'Demo request',
          log: d.message || d.best_time ? [{ at: d.created_at, kind: 'note', text: [d.message, d.best_time && `Best time: ${d.best_time}`].filter(Boolean).join('\n') }] : [] });
      }
      return out;
    }) || [];
  }
  // How many the shuttle has, so an empty CRM can say why it's empty.
  const counts = () => reading(shuttleFile('directory.db'), (db, has) => {
    const n = (t) => (has(t) ? db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n : 0); 
    const changed = Math.max(...['', '-wal'].map((x) => { try { return fs.statSync(shuttleDb() + x).mtimeMs; } catch { return 0; } }));
    return { demos: n('demo_requests'), prospects: n('prospects'), folder: path.dirname(shuttleDb()), changed: changed ? new Date(changed).toISOString() : null };
  });
  // The rental requests, read from the rentals site's own file each time. Bloom keeps no copy of them,
  // so what's changed or removed there is changed or removed here too.
  function requests() {
    const file = (f) => path.join(settings.rentalsFolder, 'data', f);
    if (!fs.existsSync(path.join(settings.rentalsFolder, 'data'))) throw new Error(`there’s no data folder in ${settings.rentalsFolder}`);
    const list = fs.existsSync(file('requests.json')) ? JSON.parse(fs.readFileSync(file('requests.json'), 'utf8')) : [];
    const pages = {};
    try { for (const c of JSON.parse(fs.readFileSync(file('site.json'), 'utf8')).partners || []) { pages[c.slug] = c.label; for (const l of c.locations || []) pages[l.slug] = l.name; } } catch { /* the short names do */ }
    const t = (v, max = 200) => (v == null ? '' : String(v).slice(0, max)); const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
    return (Array.isArray(list) ? list : []).filter((r) => r && r.id && r.createdAt).map((r) => ({
      id: t(r.id, 40), at: t(r.createdAt, 40), name: t(r.name), phone: t(r.phone, 40), email: t(r.email), message: t(r.message, 1000), stage: Object.hasOwn(RENTAL_STAGES, r.stage || '') ? r.stage : 'inquiry',
      from: { desk: 'Kiosk', staff: 'Logged by staff' }[r.origin] || 'Website', page: r.source ? t(pages[r.source] || r.source) : '',
      wants: [r.callback && `Call me back${r.bestTime && r.bestTime !== 'anytime' ? ` (${t(r.bestTime, 20)})` : ''}`, r.ready && 'Ready to rent', r.info && 'Just a question', r.match && 'Price match', (r.shuttle || r.ride === 'shuttle') && `Needs a ride${r.pickup ? ` from ${t(r.pickup)}` : ''}`, r.lang === 'es' && 'Prefers Spanish'].filter(Boolean),
      vehicles: (Array.isArray(r.options) ? r.options : []).filter(Boolean).map((o) => ({ name: t(o.itemName) || 'Vehicle', start: day(o.start), end: day(o.end), days: Number(o.days) || 0, total: Number(o.total) || 0 })),
    })).sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  return { shuttle, rentals, health, leads, counts, requests };
}
module.exports = { createCollector, RENTAL_STAGES, dayOf, back };
