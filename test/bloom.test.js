const { test, before, after } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const http = require('node:http'); const { DatabaseSync } = require('node:sqlite');
const { createBloom } = require('../server'); const { dayOf, back } = require('../collect');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-')); const S = path.join(root, 'Shuttle'); const R = path.join(root, 'Rentals');
let bloom; let port; let sdb; let ddb; const asked = []; let down = false;
const settings = { port: 0, shuttleFolder: S, shuttleUrl: 'http://shuttle.test', rentalsFolder: R, rentalsUrl: 'http://rentals.test', onlyThisLogin: '' };
const fetchIt = async (url) => {
  asked.push(url); if (down) throw new Error('offline'); return { status: 200, ok: true };
};
const usage = { days: { [dayOf()]: { pages: { 'page:main': 5, 'kiosk:main': 2 }, devices: { phone: 7 }, sources: { 'Google search': 3, 'Direct (typed, bookmark or app)': 1 }, taps: { 'page:main|start': 2 }, steps: { 'page:main|landed': 4, 'page:main|prices': 1 } }, [back(1)]: { pages: { 'page:main': 4 }, devices: {}, sources: { 'Google search': 1 } } } };
const writeUsage = () => fs.writeFileSync(path.join(R, 'data', 'usage.json'), JSON.stringify(usage));
const ask = (p, { method = 'GET', body, who = 'me@test', headers = {} } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { ...(who ? { 'Tailscale-User-Login': who } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => { let data = null; try { data = JSON.parse(t); } catch { /* a page */ } ok({ status: res.statusCode, data, text: t }); }); });
  r.on('error', no); r.end(body && JSON.stringify(body));
});
before(async () => {
  for (const d of [S, R]) fs.mkdirSync(path.join(d, 'data'), { recursive: true }); writeUsage();
  sdb = new DatabaseSync(path.join(S, 'data', 'shuttle.db')); // left open, like the running shuttle
  sdb.exec("PRAGMA journal_mode = WAL; CREATE TABLE site_views (day, page, views); CREATE TABLE site_from (day, source, n)");
  sdb.prepare('INSERT INTO site_views VALUES (?, ?, ?)').run(dayOf(), '/hotel-shuttle', 5); sdb.prepare('INSERT INTO site_from VALUES (?, ?, ?)').run(dayOf(), 'google', 2);
  ddb = new DatabaseSync(path.join(S, 'data', 'directory.db'));
  ddb.exec(`PRAGMA journal_mode = WAL; CREATE TABLE demo_requests (id INTEGER PRIMARY KEY, created_at, name, business, email, phone, kind, vans, best_time, message);
    CREATE TABLE prospects (id INTEGER PRIMARY KEY, created_at, business, contact, phone, email, city, vans, stage, source, demo_id, follow_up, about); CREATE TABLE prospect_log (id INTEGER PRIMARY KEY, prospect_id, at, kind, text);
    INSERT INTO demo_requests VALUES (1, '${new Date().toISOString()}', 'Pat', 'Maple Motors', 'pat@x.test', '', 'hotel', '2-3', '', 'Hi');
    INSERT INTO prospects VALUES (1, '2026-12-01T00:00:00Z', 'Maple Motors', 'Pat', '', 'pat@x.test', '', '2-3', 'contacted', 'Demo request', 1, NULL, NULL), (2, '2026-12-02T00:00:00Z', 'Oak Hotel', '', '', '', '', '', 'new', 'walk-in', NULL, NULL, NULL);
    INSERT INTO prospect_log VALUES (1, 1, '2026-12-03T00:00:00Z', 'call', 'Left a message')`);
  bloom = createBloom({ settings, dataDir: path.join(root, 'data'), fetchIt }); await new Promise((r) => { bloom.server.listen(0, '127.0.0.1', r); }); port = bloom.server.address().port;
});
after(() => { bloom.server.close(); bloom.store.close(); sdb.close(); ddb.close(); fs.rmSync(root, { recursive: true, force: true }); });

test('only through Tailscale', async () => {
  for (const p of ['/', '/app.js', '/api/leads', '/api/numbers', '/api/feed']) assert.equal((await ask(p, { who: '' })).status, 403, p);
  assert.match((await ask('/')).text, /<title>Bloom<\/title>/);
  assert.equal((await ask('/api/leads', { method: 'POST', body: { business: 'X' }, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await ask('/api/leads', { method: 'POST', body: { business: 'X' }, headers: { 'Content-Type': 'text/plain' } })).status, 403);
  const locked = createBloom({ settings: { ...settings, onlyThisLogin: 'Me@Test' }, dataDir: path.join(root, 'data2'), fetchIt }); await new Promise((r) => { locked.server.listen(0, '127.0.0.1', r); });
  const mine = port; port = locked.server.address().port; assert.equal((await ask('/')).status, 200); assert.equal((await ask('/', { who: 'other@test' })).status, 403); port = mine; locked.server.close(); locked.store.close();
});
test('the CRM: collects once, keeps Bloom’s changes, add, log, follow up, remove', async () => {
  let d = (await ask('/api/leads')).data; assert.deepEqual(d.leads.map((l) => l.business).sort(), ['Maple Motors', 'Oak Hotel']);
  const maple = d.leads.find((l) => l.business === 'Maple Motors'); assert.equal(maple.stage, 'contacted');
  let one = (await ask(`/api/leads/${maple.id}`)).data; assert.equal(one.history[0].text, 'Left a message');
  one = (await ask(`/api/leads/${maple.id}`, { method: 'PUT', body: { stage: 'demo', follow_up: '2026-12-30' } })).data; assert.equal(one.lead.stage, 'demo'); assert.equal(one.history[0].text, 'Contacted → Demo');
  one = (await ask(`/api/leads/${maple.id}/log`, { method: 'POST', body: { kind: 'visit', text: 'Met Pat' } })).data; assert.equal(one.history[0].text, 'Met Pat');
  assert.equal((await ask('/api/leads', { method: 'POST', body: { business: 'New Inn', phone: '555' } })).data.lead.source, 'Added by hand');
  for (const b of [{}, { business: ' ' }, { business: 'A', stage: 'constructor' }, { business: 'A', email: 'nope' }, { business: 'A', follow_up: 'soon' }]) assert.equal((await ask('/api/leads', { method: 'POST', body: b })).status, 400, JSON.stringify(b));
  assert.equal(d.status.found.demos, 1); assert.equal(d.status.found.prospects, 2); assert.equal(d.status.found.folder, path.join(S, 'data')); assert.equal(d.status.problem, null);
  const oak = d.leads.find((l) => l.business === 'Oak Hotel'); assert.equal((await ask(`/api/leads/${oak.id}`, { method: 'DELETE' })).status, 200); assert.equal((await ask(`/api/leads/${oak.id}`, { method: 'DELETE' })).status, 404);
  ddb.exec(`INSERT INTO demo_requests VALUES (2, '${new Date().toISOString()}', 'Lee', 'Birch Body Shop', 'lee@x.test', '', 'other', '1', 'Mornings', '')`);
  d = (await ask('/api/leads')).data; assert.deepEqual(d.leads.map((l) => l.business).sort(), ['Birch Body Shop', 'Maple Motors', 'New Inn'], 'new one collected, removed one stays removed');
  assert.equal(d.leads.find((l) => l.id === maple.id).stage, 'demo'); assert.equal((await ask('/api/leads/999')).status, 404);
});
test('both websites’ numbers, from their own files', async () => {
  let d = (await ask('/api/numbers?days=7')).data; const s = d.sites.shuttle; const r = d.sites.rentals;
  assert.equal(s.totals.views, 5); assert.equal(s.totals.visits, 2); assert.equal(s.totals.leads, 2); assert.equal(s.since.presses, null); assert.deepEqual(s.interest, [{ name: 'Hotels', n: 5 }]); assert.deepEqual(s.sources, [{ name: 'Google search', n: 2 }]);
  assert.deepEqual(r.totals, { views: 11, visits: 5, presses: 2, leads: 0 }); assert.equal(r.before.views, null, 'nothing to compare with'); assert.equal(r.days.length, 7); assert.equal(r.days[6].views, 7); assert.equal(r.days[5].views, 4);
  assert.deepEqual(r.sources, [{ name: 'Google search', n: 4 }, { name: 'Direct', n: 1 }]); assert.deepEqual(r.taps, [{ name: 'Start your rental', on: 'Home page', n: 2 }]); assert.deepEqual(r.pages[1], { name: 'Kiosk: Front counter', n: 2 }); assert.deepEqual(r.steps.map((x) => x.n), [4, 1, 0, 0, 0]);
  assert.deepEqual(d.health.map((h) => h.up), [true, true]);
  down = true; d = (await ask('/api/numbers?days=30')).data; assert.deepEqual(d.health.map((h) => h.up), [false, false]); assert.equal(d.sites.rentals.ok, true); assert.equal(d.advice[0].level, 'now'); assert.match(d.advice[0].title, /isn’t answering/); down = false;
  sdb.exec(`CREATE TABLE site_taps (day, page, tap, n); CREATE TABLE site_steps (day, step, n); INSERT INTO site_taps VALUES ('${dayOf()}', '/', 'demo', 3); INSERT INTO site_steps VALUES ('${dayOf()}', 'visit', 9)`);
  d = (await ask('/api/numbers?days=7')).data; assert.deepEqual(d.sites.shuttle.taps, [{ name: 'Book a demo', on: 'Home page', n: 3 }]); assert.equal(d.sites.shuttle.steps[0].n, 9);
  const f = path.join(R, 'data', 'usage.json'); fs.writeFileSync(f, '{'); d = (await ask('/api/numbers')).data; assert.equal(d.sites.rentals.ok, false); assert.equal(d.sites.shuttle.ok, true); writeUsage();
});
test('writes down what happens, minute by minute', async () => {
  const w = bloom.watch; const t = new Date(); const at = (m) => new Date(t.getTime() + m * 1000);
  w.look(at(0)); assert.deepEqual(w.feed(), [], 'the first look only learns where things stand');
  const today = usage.days[dayOf()]; today.pages['page:main'] += 2; today.sources['Google search'] += 1; today.taps['page:main|call'] = 1; writeUsage(); w.look(at(60)); w.look(at(120));
  const f = (await ask('/api/feed')).data.feed; assert.equal(f.length, 1); assert.equal(f[0].site, 'rentals'); assert.deepEqual(f[0].visits, [{ name: 'Google search', n: 1 }]); assert.deepEqual(f[0].views, [{ name: 'Home page', n: 2 }]); assert.deepEqual(f[0].presses, [{ name: 'Call', on: 'Home page', n: 1 }]);
  const all = () => w.hours(back(6)).rentals.flat().reduce((a, b) => a + b, 0); const timed = all(); assert.ok(timed === 2 || new Date(t).getHours() !== at(60).getHours());
  today.pages['page:main'] += 5; writeUsage(); w.look(at(3600)); assert.equal(w.feed()[0].late, true); assert.equal(all(), timed, 'after a gap the hour isn’t guessed');
  await w.ping(); down = true; await w.ping(); down = false; assert.equal(w.uptime().shuttle.percent, 50); assert.equal(w.uptime().rentals.day.length, 2); w.trim(); assert.equal(w.feed().length, 2);
});
test('a daily copy of Bloom’s data', () => { bloom.backup(); bloom.backup(); const [f] = fs.readdirSync(path.join(root, 'data', 'backups')); const b = new DatabaseSync(path.join(root, 'data', 'backups', f)); assert.ok(b.prepare('SELECT COUNT(*) AS n FROM leads').get().n >= 3); b.close(); });
test('says so when the shuttle’s list isn’t there', async () => {
  const b = createBloom({ settings: { ...settings, shuttleFolder: path.join(root, 'nowhere') }, dataDir: path.join(root, 'data3'), fetchIt }); await new Promise((r) => { b.server.listen(0, '127.0.0.1', r); });
  const mine = port; port = b.server.address().port; const d = (await ask('/api/leads')).data; port = mine; b.server.close(); b.store.close();
  assert.deepEqual(d.leads, []); assert.match(d.status.problem, /no directory\.db/);
});
test('follows the shuttle to another data folder', () => {
  const { createCollector } = require('../collect');
  for (const line of [`DB_FILE=${path.join(S, 'data', 'shuttle.db')}`, `DB_FILE="${path.join(S, 'data', 'shuttle.db')}"`, 'DB_FILE = ../Shuttle/data/shuttle.db # moved']) {
    const other = path.join(root, 'Other'); fs.mkdirSync(other, { recursive: true }); fs.writeFileSync(path.join(other, '.env'), `PORT=3000\r\n# DB_FILE=wrong\r\n${line}\r\nX=1\r\n`);
    const c = createCollector({ settings: { ...settings, shuttleFolder: other }, fetchIt }); assert.ok(Object.keys(c.shuttleDays(back(7))).length, line); assert.ok(c.leads().length, line); assert.equal(c.counts().folder, path.join(S, 'data'));
  }
  const c = createCollector({ settings: { ...settings, shuttleFolder: S }, fetchIt }); fs.writeFileSync(path.join(S, '.env'), 'DB_FILE=\nPORT=3000\n'); assert.ok(Object.keys(c.shuttleDays(back(7))).length, 'blank means the usual place');
});
test('rental requests: read live, tidied, and never changed or kept', async () => {
  let d = (await ask('/api/requests')).data; assert.deepEqual(d.requests, []);
  const f = path.join(R, 'data', 'requests.json'); fs.writeFileSync(path.join(R, 'data', 'site.json'), JSON.stringify({ partners: [{ slug: 'hotels', label: 'Hotel guests', locations: [{ slug: 'inn', name: 'The Inn' }] }] }));
  const text = JSON.stringify([{ id: 'a', createdAt: '2026-12-01T00:00:00Z', name: 'Old Pat', stage: 'constructor', origin: 'desk' }, { id: 'b', createdAt: '2026-12-20T00:00:00Z', name: 'Lee <b>', phone: '303-555-0100', source: 'inn', stage: 'quoted', ready: true, match: { proof: 'secret.png' }, history: [{ by: 'someone' }], options: [{ itemName: 'SUV', start: '2026-12-24', end: '2026-12-26', days: 2, total: 150 }, null] }, null]);
  fs.writeFileSync(f, text); d = (await ask('/api/requests')).data;
  assert.deepEqual(d.requests.map((r) => [r.name, r.stage, r.from, r.page]), [['Lee <b>', 'quoted', 'Website', 'The Inn'], ['Old Pat', 'inquiry', 'Kiosk', '']]);
  assert.deepEqual(d.requests[0].vehicles, [{ name: 'SUV', start: '2026-12-24', end: '2026-12-26', days: 2, total: 150 }]); assert.deepEqual(d.requests[0].wants, ['Ready to rent', 'Price match']);
  const n = (await ask('/api/numbers?days=365')).data; assert.equal(n.requests.total, 2); assert.equal(n.requests.waiting, 1); assert.deepEqual(n.requests.vehicles, [{ name: 'SUV', n: 1 }]); assert.ok(n.advice.some((a) => a.tab === 'requests')); assert.equal(n.sites.rentals.totals.leads, 2);
  assert.ok(!/secret|someone/.test(JSON.stringify(d))); assert.equal(fs.readFileSync(f, 'utf8'), text); assert.equal((await ask('/api/requests', { who: '' })).status, 403); assert.equal((await ask('/api/requests', { method: 'POST', body: {} })).status, 404);
  fs.writeFileSync(f, '['); assert.ok((await ask('/api/requests')).data.problem); fs.rmSync(f);
  assert.ok(!(await ask('/api/leads')).text.includes('Lee <b>'), 'not mixed into the CRM');
});
