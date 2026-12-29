// Collects everything the two websites on this PC record. It only ever reads:
//   Shuttle service  its database files, opened read-only (shuttle.db, directory.db)
//   Rental rates     its data files (usage.json, requests.json, site.json)
// Both give the same thing: "days", one entry per day with { views, sources, pages, taps, steps, devices }.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const N = require('./names');

const dayOf = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const back = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return dayOf(d); };
const add = (o, k, n) => { if (Number(n)) o[k] = (o[k] || 0) + Number(n); };
const blank = () => ({ views: 0, sources: {}, pages: {}, taps: {}, steps: {}, devices: {} });

// Opens one of the shuttle's databases for reading, hands it over, and always closes it.
function reading(file, fn) {
  if (!fs.existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try { db.exec('PRAGMA busy_timeout = 3000'); return fn(db, (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)); } finally { db.close(); }
}
const json = (f, other) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return other; throw e; } };

function createCollector({ settings, fetchIt = fetch }) {
  // The shuttle keeps its data in its data folder, unless DB_FILE in its .env says somewhere else.
  // Only that one line of the file is used.
  function shuttleDb() {
    let m = null; try { m = fs.readFileSync(path.join(settings.shuttleFolder, '.env'), 'utf8').match(/^\s*(?:export\s+)?DB_FILE[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^#\r\n]*))/m); } catch { /* no .env: the usual place */ }
    const f = m && (m[1] || m[2] || m[3] || '').trim();
    return f ? path.resolve(settings.shuttleFolder, f) : path.join(settings.shuttleFolder, 'data', 'shuttle.db');
  }
  const directory = () => path.join(path.dirname(shuttleDb()), 'directory.db');
  const rentalFile = (f) => path.join(settings.rentalsFolder, 'data', f);

  function shuttleDays(from) {
    const days = {}; const d = (r) => (days[r.day] = days[r.day] || blank());
    const ok = reading(shuttleDb(), (db, has) => {
      const each = (t, fn) => { if (has(t)) for (const r of db.prepare(`SELECT * FROM ${t} WHERE day >= ?`).all(from)) fn(r); };
      each('site_views', (r) => { d(r).views += r.views; add(d(r).pages, N.shuttlePage(r.page), r.views); });
      each('site_from', (r) => add(d(r).sources, N.shuttleSource(r.source), r.n));
      each('site_devices', (r) => add(d(r).devices, r.device, r.n));
      each('site_taps', (r) => add(d(r).taps, `${N.TAPS[r.tap] || r.tap}|${N.shuttlePage(r.page)}`, r.n));
      each('site_steps', (r) => add(d(r).steps, r.step, r.n));
      return true;
    });
    if (!ok) throw new Error(`Can’t find the shuttle’s data in ${settings.shuttleFolder}. Is the shuttle site on this PC?`);
    return days;
  }
  function pageNames() {
    const names = { main: 'Home page' };
    try { for (const c of json(rentalFile('site.json'), {}).partners || []) { names[c.slug] = c.label; for (const l of c.locations || []) names[l.slug] = l.name; } } catch { /* the short names do */ }
    return names;
  }
  function rentalDays(from) {
    if (!fs.existsSync(rentalFile(''))) throw new Error(`Can’t find the rentals site’s data in ${settings.rentalsFolder}. Is the rentals site on this PC?`);
    const usage = json(rentalFile('usage.json'), { days: {} }); const names = pageNames(); const days = {};
    const page = (k) => { const [kind, slug] = k.split(':'); const n = names[slug] || slug; return kind === 'kiosk' ? `Kiosk: ${slug === 'main' ? 'Front counter' : n}` : kind === 'brochure' ? `Brochure: ${n}` : n; };
    for (const [day, u] of Object.entries(usage.days || {})) {
      if (day < from) continue; const d = days[day] = blank();
      for (const [k, n] of Object.entries(u.pages || {})) { d.views += n; add(d.pages, page(k), n); }
      for (const [k, n] of Object.entries(u.sources || {})) add(d.sources, N.rentalSource(k), n);
      for (const [k, n] of Object.entries(u.taps || {})) { const [p, t] = k.split('|'); add(d.taps, `${N.RENTAL_TAPS[t] || t}|${page(p)}`, n); }
      for (const [k, n] of Object.entries(u.steps || {})) add(d.steps, k.split('|')[1], n);
      for (const [k, n] of Object.entries(u.devices || {})) add(d.devices, k, n);
    }
    return days;
  }

  // Is each site answering right now?
  async function health() {
    const ask = async (site, url) => { const t = Date.now(); try { const r = await fetchIt(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) }); return { site, up: r.status < 500, ms: Date.now() - t }; } catch { return { site, up: false, ms: null }; } };
    return Promise.all([ask('shuttle', `${settings.shuttleUrl}/healthz`), ask('rentals', `${settings.rentalsUrl}/robots.txt`)]);
  }

  // Businesses that asked for a demo, and the ones already on the shuttle's own list, for the CRM.
  function leads() {
    if (!fs.existsSync(directory())) throw new Error(`there’s no directory.db in ${path.dirname(directory())}`);
    return reading(directory(), (db, has) => {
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
  const counts = () => reading(directory(), (db, has) => {
    const n = (t) => (has(t) ? db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n : 0);
    return { demos: n('demo_requests'), prospects: n('prospects'), folder: path.dirname(directory()) };
  });
  // When demo requests came in, and the businesses signed up to the shuttle service.
  const signups = () => reading(directory(), (db, has) => ({
    demos: has('demo_requests') ? db.prepare('SELECT created_at AS at FROM demo_requests').all().map((r) => r.at) : [],
    businesses: has('businesses') ? db.prepare('SELECT name, created_at AS at, paused FROM businesses ORDER BY created_at DESC').all().map((b) => ({ name: b.name, at: b.at, paused: !!b.paused })) : [],
  })) || { demos: [], businesses: [] };

  // The rental requests, read from the rentals site's own file each time. Bloom keeps no copy of them,
  // so what's changed or removed there is changed or removed here too.
  function requests() {
    if (!fs.existsSync(rentalFile(''))) throw new Error(`there’s no data folder in ${settings.rentalsFolder}`);
    const list = json(rentalFile('requests.json'), []); const pages = pageNames();
    const t = (v, max = 200) => (v == null ? '' : String(v).slice(0, max)); const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
    return (Array.isArray(list) ? list : []).filter((r) => r && r.id && r.createdAt).map((r) => {
      const history = (Array.isArray(r.history) ? r.history : []).filter((h) => h && h.at); const first = history.find((h) => h.stage !== 'inquiry');
      return {
        id: t(r.id, 40), at: t(r.createdAt, 40), name: t(r.name), phone: t(r.phone, 40), email: t(r.email), message: t(r.message, 1000), stage: Object.hasOwn(N.RENTAL_STAGES, r.stage || '') ? r.stage : 'inquiry',
        from: { desk: 'Kiosk', staff: 'Logged by staff' }[r.origin] || 'Website', page: r.source ? t(pages[r.source] || r.source) : '',
        wants: [r.callback && `Call me back${r.bestTime && r.bestTime !== 'anytime' ? ` (${t(r.bestTime, 20)})` : ''}`, r.ready && 'Ready to rent', r.info && 'Just a question', r.match && 'Price match', (r.shuttle || r.ride === 'shuttle') && `Needs a ride${r.pickup ? ` from ${t(r.pickup)}` : ''}`, r.lang === 'es' && 'Prefers Spanish'].filter(Boolean),
        vehicles: (Array.isArray(r.options) ? r.options : []).filter(Boolean).map((o) => ({ name: t(o.itemName) || 'Vehicle', start: day(o.start), end: day(o.end), days: Number(o.days) || 0, total: Number(o.total) || 0 })),
        revenue: Number(r.revenue) || 0, lost: r.lostReason ? N.LOST[r.lostReason] || 'Other' : '', answered: r.origin !== 'staff' && first ? t(first.at, 40) : '',
      };
    }).sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  // Each visit from start to finish, newest first, as the websites kept it: a random number, never a person.
  const WHAT = { pricing: 'Looked at pricing', prices: 'Looked at prices', priced: 'Priced a rental', form: 'Started the form', sent: 'Sent a request' };
  function visits(from) {
    const out = []; const since = new Date(`${from}T00:00:00`).toISOString();
    const put = (site, v, source, steps) => {
      const outcome = steps.some((s) => s.what === 'sent') ? 'sent' : steps.some((s) => s.what === 'contact' || ['call', 'text-us', 'email', 'signup'].includes(s.what)) ? 'contact' : steps.some((s) => ['pricing', 'prices', 'priced', 'form'].includes(s.what)) ? 'prices' : 'looked';
      out.push({ site, at: v.at, secs: Math.max(0, Math.round((new Date(v.last) - new Date(v.at)) / 1000)), source, device: v.device, lang: v.lang, outcome, steps: steps.filter((s) => s.name).map(({ t, kind, name, on }) => ({ t, kind, name, on })) });
    };
    try {
      reading(shuttleDb(), (db, has) => {
        if (!has('site_journeys')) return; const by = {};
        for (const s of db.prepare('SELECT s.* FROM site_journey_steps s JOIN site_journeys j ON j.id = s.visit WHERE j.at >= ? ORDER BY s.id').iterate(since)) (by[s.visit] = by[s.visit] || []).push(s);
        for (const v of db.prepare('SELECT * FROM site_journeys WHERE at >= ?').all(since)) put('shuttle', { ...v, last: v.last_at }, N.shuttleSource(v.source), (by[v.id] || []).map((s) => ({ t: Math.round((new Date(s.at) - new Date(v.at)) / 1000), kind: s.kind, what: s.what, name: s.kind === 'view' ? N.shuttlePage(s.what) : s.kind === 'tap' ? N.TAPS[s.what] || s.what : WHAT[s.what], on: s.kind === 'tap' && s.page ? N.shuttlePage(s.page) : undefined })));
      });
    } catch { /* the other site's visits still show */ }
    try {
      const names = pageNames(); const page = (p) => { const k = String(p).split(':')[1]; return names[k] || k; };
      for (const v of json(rentalFile('visits.json'), { visits: [] }).visits || []) if (v.at >= since) put('rentals', v, N.rentalSource(v.source), (v.steps || []).map(([t, kind, what, p]) => ({ t, kind, what, name: kind === 'view' ? page(p) : kind === 'tap' ? N.RENTAL_TAPS[what] || what : WHAT[what], on: kind === 'tap' ? page(p) : undefined })));
    } catch { /* same */ }
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  // How booked each vehicle is on each of the next 60 days, and where busy-day pricing would raise its
  // rate. Worked out with the rentals site's own code (public/shared.js), so the two always agree.
  let rates = null;
  function busy() {
    const file = path.join(settings.rentalsFolder, 'public', 'shared.js'); if (!fs.existsSync(file)) return null;
    const at = `${file}|${fs.statSync(file).mtimeMs}`; if (!rates || rates.at !== at) { delete require.cache[require.resolve(file)]; rates = { at, R: require(file) }; }
    const { R } = rates; if (!['busyShare', 'surgePct', 'settingsOf', 'storeNow', 'fleetKey', 'fleetOf', 'allItems', 'addDaysIso'].every((k) => typeof R[k] === 'function')) return null; // an older rentals site
    const site = json(rentalFile('site.json'), null); if (!site) return null; const st = R.settingsOf(site); const own = st.surge || {};
    const steps = (own.steps && own.steps.length ? own.steps : [{ at: 75, pct: 10 }, { at: 90, pct: 20 }]).map((s) => ({ at: Number(s.at), pct: Number(s.pct) })).filter((s) => s.pct > 0).sort((a, b) => a.at - b.at);
    const from = R.storeNow().iso; const list = Array.from({ length: 60 }, (_, i) => R.addDaysIso(from, i)); const names = {}; for (const x of R.allItems({ sections: site.sections || [] })) names[R.fleetKey(x.item.name)] = names[R.fleetKey(x.item.name)] || x.item.name;
    const fleet = R.fleetOf(st); const share = R.busyShare(json(rentalFile('requests.json'), []), st, from, 60);
    const cars = [...new Set([...Object.keys(fleet).filter((k) => Number(fleet[k]) > 0), ...Object.keys(share)])].map((k) => ({ name: names[k] || k, own: Number(fleet[k]) || 0, days: list.map((d) => { const v = Number((share[k] || {})[d]) || 0; return { booked: Math.round(v * 100), up: R.surgePct({ steps }, v) || 0 }; }) }));
    return { on: !!own.on, steps, list, cars: cars.sort((a, b) => b.days.reduce((t, d) => t + d.booked, 0) - a.days.reduce((t, d) => t + d.booked, 0)) };
  }
  return { visits, busy, shuttleDays, rentalDays, health, leads, counts, signups, requests };
}
module.exports = { createCollector, dayOf, back, blank };
