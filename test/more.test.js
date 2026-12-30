const { test, before, after } = require('node:test'); const assert = require('node:assert/strict'); const crypto = require('node:crypto');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const http = require('node:http'); const { DatabaseSync } = require('node:sqlite');
const { createBloom } = require('../server'); const { dayOf, back } = require('../collect');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-more-')); const S = path.join(root, 'S', 'data'); const R = path.join(root, 'R', 'data'); let bloom; let port; let sdb; let ddb;
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const KEY = { type: 'service_account', client_email: 'bloom@sample.iam.gserviceaccount.com', private_key: privateKey, token_uri: 'https://elsewhere.test/' };
const sent = []; const seen = []; let ntfyDown = false; let sites = []; let up = true; const res = (status, d) => ({ status, ok: status < 400, json: async () => d });
const fetchIt = async (url, o = {}) => {
  seen.push(url);
  if (url === 'https://ntfy.sh/') { if (ntfyDown) return res(503, {}); sent.push(JSON.parse(o.body)); return res(200, {}); }
  if (url === 'https://oauth2.googleapis.com/token') { const [h, c, s] = new URLSearchParams(o.body).get('assertion').split('.'); const good = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')); const claims = JSON.parse(Buffer.from(c, 'base64url')); assert.match(claims.scope, /readonly$/); return good ? res(200, { access_token: 'tok' }) : res(400, { error_description: 'bad' }); }
  if (url.startsWith('https://searchconsole.googleapis.com/')) { assert.equal(o.headers.Authorization, 'Bearer tok'); if (url.endsWith('/sites')) return res(200, { siteEntry: sites }); const q = JSON.parse(o.body); return res(200, { rows: [{ keys: [{ query: 'shuttle software', page: 'https://turaslubtha.com/hotel-shuttle', date: back(3) }[q.dimensions[0]]], clicks: 2, impressions: 40, position: 8.23 }] }); }
  if (!up && url.startsWith('http://s.')) throw new Error('down'); return res(200, {});
};
const ask = (p, { method = 'GET', body, host = 'pc.sample.ts.net:3010' } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: host, 'Tailscale-User-Login': 'me@test', 'Content-Type': 'application/json' } }, (x) => { let t = ''; x.on('data', (d) => { t += d; }); x.on('end', () => ok({ status: x.statusCode, text: t, data: JSON.parse(t) })); }); r.on('error', no); r.end(body && JSON.stringify(body)); });
const demo = (at, name = 'Secret Motors') => ddb.prepare("INSERT INTO demo_requests (created_at, name, business, email) VALUES (?, 'Pat', ?, ?)").run(at, name, `${name[0]}@x.test`);
before(async () => {
  fs.mkdirSync(S, { recursive: true }); fs.mkdirSync(R, { recursive: true }); sdb = new DatabaseSync(path.join(S, 'shuttle.db')); ddb = new DatabaseSync(path.join(S, 'directory.db'));
  sdb.exec(`CREATE TABLE site_views (day, page, views); CREATE TABLE site_from (day, source, n); INSERT INTO site_from VALUES ('${dayOf()}', 'google', 6);
    CREATE TABLE site_journeys (id TEXT PRIMARY KEY, at, last_at, source, device, lang, n); CREATE TABLE site_journey_steps (id INTEGER PRIMARY KEY, visit, at, kind, what, page)`);
  ddb.exec('CREATE TABLE demo_requests (id INTEGER PRIMARY KEY, created_at, name, business, email, phone, kind, vans, best_time, message)'); demo('2026-01-02T00:00:00.000Z', 'Old Motors');
  bloom = createBloom({ settings: { shuttleFolder: path.dirname(S), rentalsFolder: path.dirname(R), shuttleUrl: 'http://s.test', rentalsUrl: 'http://r.test' }, dataDir: path.join(root, 'B'), fetchIt }); await new Promise((r) => { bloom.server.listen(0, '127.0.0.1', r); }); port = bloom.server.address().port;
});
after(() => { bloom.server.close(); bloom.store.close(); sdb.close(); ddb.close(); fs.rmSync(root, { recursive: true, force: true }); });

test('visits from both websites, in order', async () => {
  const t = Date.now() - 6e5; const at = (s) => new Date(t + s * 1000).toISOString();
  sdb.prepare('INSERT INTO site_journeys VALUES (?, ?, ?, ?, ?, ?, ?)').run('a1', at(0), at(90), 'google', 'phone', 'es', 3); const st = sdb.prepare('INSERT INTO site_journey_steps (visit, at, kind, what, page) VALUES (?, ?, ?, ?, ?)'); st.run('a1', at(0), 'view', '/es/hotel-shuttle', '/es/hotel-shuttle'); st.run('a1', at(20), 'tap', 'demo', '/es/hotel-shuttle'); st.run('a1', at(80), 'step', 'sent', null);
  fs.writeFileSync(path.join(R, 'visits.json'), JSON.stringify({ visits: [{ id: 'b2', at: at(60), last: at(75), source: 'Flyer', device: 'computer', lang: 'en', steps: [[0, 'view', '', 'page:main'], [5, 'step', 'contact', 'page:main'], [5, 'tap', 'call', 'page:main']] }, { id: 'c3', at: '2020-01-01T00:00:00Z', last: '2020-01-01T00:00:00Z', source: 'x', steps: [] }] }));
  const d = (await ask('/api/visits?days=7')).data; assert.equal(d.total, 2); const [b, a] = d.visits;
  assert.deepEqual([b.site, b.source, b.outcome, b.secs, b.steps], ['rentals', 'Flyer', 'contact', 15, [{ t: 0, kind: 'view', name: 'Home page' }, { t: 5, kind: 'tap', name: 'Call', on: 'Home page' }]]);
  assert.deepEqual([a.source, a.outcome, a.lang, a.steps.map((s) => s.name)], ['Google search', 'sent', 'es', ['Hotel shuttle (Spanish)', 'Book a demo', 'Sent a request']]);
});
test('goals', async () => {
  demo(new Date().toISOString(), 'Now Motors'); let s = (await ask('/api/settings/goals', { method: 'PUT', body: { demos: '4', shuttle_visits: 10, customers: 2, rentals: '', nope: 3, rental_visits: -1 } })).data; assert.deepEqual(s.goals, { demos: 4, customers: 2, shuttle_visits: 10 });
  const id = (await ask('/api/leads', { method: 'POST', body: { business: 'Won Inn' } })).data.lead.id; await ask(`/api/leads/${id}`, { method: 'PUT', body: { stage: 'customer' } });
  const g = (await ask('/api/numbers')).data.goals; assert.deepEqual(g.list.map((x) => [x.key, x.now, x.goal]), [['demos', 1, 4], ['customers', 1, 2], ['shuttle_visits', 6, 10]]); assert.ok(g.pace > 0 && g.pace <= 1);
});
test('alerts: off at first, no names in them, once each, tried again when they fail', async () => {
  const a = bloom.alerts; const at = new Date(); at.setHours(12); await a.check(at); assert.equal(sent.length, 0);
  let s = (await ask('/api/settings/alerts', { method: 'PUT', body: { on: true } })).data.alerts; assert.match(s.topic, /^bloom-[a-f0-9]{24}$/); assert.equal(s.url, 'http://pc.sample.ts.net:3010/'); await a.check(at); assert.equal(sent.length, 0, 'what was there already isn’t news');
  ntfyDown = true; demo(new Date(Date.now() + 1000).toISOString()); await a.check(at); assert.ok((await ask('/api/settings')).data.alerts.error); ntfyDown = false; await a.check(at); await a.check(at);
  assert.deepEqual(sent.map((m) => m.title), ['New demo request']); assert.equal(sent[0].topic, s.topic); assert.equal(sent[0].click, s.url); assert.ok(!/Secret|Pat|@/.test(JSON.stringify(sent)));
  fs.writeFileSync(path.join(R, 'requests.json'), JSON.stringify([{ id: '1', createdAt: new Date().toISOString(), name: 'Hidden Name' }, { id: '2', createdAt: new Date().toISOString(), name: 'x', origin: 'staff' }])); await a.check(at); assert.equal(sent.at(-1).title, 'New rental request'); assert.ok(!JSON.stringify(sent).includes('Hidden'));
  up = false; await bloom.watch.ping(); await a.check(at); assert.equal(sent.length, 2, 'one miss isn’t down'); await bloom.watch.ping(); await a.check(at); await a.check(at); assert.equal(sent.at(-1).title, 'Your shuttle website is down'); up = true; await bloom.watch.ping(); await a.check(at); assert.equal(sent.at(-1).title, 'Your shuttle website is back'); assert.equal(sent.length, 4);
  await ask('/api/leads', { method: 'POST', body: { business: 'Later Co', follow_up: dayOf() } }); const next = new Date(at.getTime() + 864e5); await a.check(new Date(new Date(next).setHours(7))); assert.equal(sent.length, 4); await a.check(next); await a.check(next); assert.equal(sent.at(-1).title, '1 business to follow up with'); assert.equal(sent.length, 5);
  assert.equal((await ask('/api/settings/alerts/test', { method: 'POST', body: {} })).status, 200); s = (await ask('/api/settings/alerts', { method: 'PUT', body: { on: false } })).data.alerts; demo(new Date(Date.now() + 9000).toISOString()); await a.check(at); assert.equal(sent.length, 6);
});
test('Google: a bad key, a site not shared, connected, and never sent to the page', async () => {
  const put = (key) => ask('/api/settings/google', { method: 'POST', body: { key } }); assert.match((await put('nope')).data.error, /whole key file/); assert.match((await put('{"type":"x"}')).data.error, /service account/); assert.match((await put(JSON.stringify({ ...KEY, private_key: 'x' }))).data.error, /damaged/);
  sites = [{ siteUrl: 'sc-domain:turaslubtha.com', permissionLevel: 'siteUnverifiedUser' }]; assert.match((await put(JSON.stringify(KEY))).data.error, /can’t see your sites yet.*gserviceaccount/s); assert.equal((await ask('/api/settings')).data.google.connected, false);
  sites = [{ siteUrl: 'https://turaslubtha.com/', permissionLevel: 'siteRestrictedUser' }, { siteUrl: 'sc-domain:turaslubtha.com', permissionLevel: 'siteRestrictedUser' }]; const ok = await put(JSON.stringify(KEY)); assert.equal(ok.status, 200); assert.deepEqual(ok.data.google.sites, { shuttle: true, rentals: false });
  assert.ok(seen.some((u) => u.includes('sc-domain%3Aturaslubtha.com'))); assert.ok(!seen.some((u) => u.includes('elsewhere')));
  const n = await ask('/api/numbers'); assert.deepEqual(n.data.google.sites.shuttle.words, [{ name: 'shuttle software', clicks: 2, shown: 40, place: 8.2 }]); assert.equal(n.data.google.sites.shuttle.pages[0].name, '/hotel-shuttle'); assert.ok(!/PRIVATE KEY/.test(n.text + ok.text + (await ask('/api/settings')).text));
  assert.equal((await ask('/api/settings/google', { method: 'DELETE' })).data.google.connected, false); assert.equal((await ask('/api/numbers')).data.google, null);
});
test('locks to one login, and settings.json can open it again', async () => {
  const as = (who, p = '/api/settings', o = {}) => new Promise((ok) => { const r = http.request({ host: '127.0.0.1', port, path: p, method: o.method || 'GET', headers: { 'Tailscale-User-Login': who, 'Content-Type': 'application/json' } }, (x) => { let t = ''; x.on('data', (d) => { t += d; }); x.on('end', () => ok({ status: x.statusCode, t })); }); r.end(o.body && JSON.stringify(o.body)); });
  assert.equal((await as('other@test')).status, 200); assert.equal(JSON.parse((await as('Me@Test', '/api/settings/lock', { method: 'PUT', body: { on: true } })).t).locked, 'me@test');
  assert.equal((await as('other@test')).status, 403); assert.equal((await as('me@test')).status, 200); assert.equal((await as('other@test', '/api/settings/lock', { method: 'PUT', body: { on: false } })).status, 403);
  bloom.settings.onlyThisLogin = '*'; assert.equal((await as('other@test')).status, 200); bloom.settings.onlyThisLogin = ''; await as('me@test', '/api/settings/lock', { method: 'PUT', body: { on: false } }); assert.equal((await as('other@test')).status, 200);
});
test('a second copy of the backup, somewhere else', async () => {
  const dir = path.join(root, 'Other drive', 'Bloom backups'); assert.equal((await ask('/api/settings')).data.copy.dir, null, 'same drive: no copy by itself');
  assert.equal((await ask('/api/settings/copy', { method: 'PUT', body: { dir: 'backups' } })).status, 400);
  const c = (await ask('/api/settings/copy', { method: 'PUT', body: { dir } })).data.copy; assert.equal(c.dir, dir); assert.ok(c.at); for (let i = 1; i < 33; i++) fs.writeFileSync(path.join(dir, `bloom-2025-01-${String(i).padStart(2, '0')}.db`), ''); fs.writeFileSync(path.join(dir, 'mine.txt'), ''); bloom.backup();
  const left = fs.readdirSync(dir); assert.equal(left.filter((f) => /^bloom/.test(f)).length, 30); assert.ok(left.includes(`bloom-${dayOf()}.db`) && left.includes('mine.txt'));
  const b = new DatabaseSync(path.join(dir, `bloom-${dayOf()}.db`), { readOnly: true }); b.prepare('SELECT COUNT(*) FROM leads').get(); b.close();
  fs.writeFileSync(path.join(root, 'afile'), ''); assert.equal((await ask('/api/settings/copy', { method: 'PUT', body: { dir: path.join(root, 'afile', 'x') } })).status, 400); assert.equal((await ask('/api/settings/copy', { method: 'PUT', body: { dir: '' } })).data.copy.dir, null);
});
test('busy days ahead, worked out with the rentals site’s own code', async () => {
  assert.equal((await ask('/api/numbers')).data.busy, null, 'an older rentals site');
  fs.mkdirSync(path.join(root, 'R', 'public'), { recursive: true });
  fs.writeFileSync(path.join(root, 'R', 'public', 'shared.js'), `const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};module.exports={addDaysIso:add,storeNow:()=>({iso:'2027-01-01'}),settingsOf:s=>s.settings,fleetKey:n=>n.toLowerCase(),fleetOf:s=>Object.fromEntries(Object.entries(s.fleet).map(([k,v])=>[k.toLowerCase(),v])),allItems:s=>s.sections.flatMap(x=>x.items).map(item=>({item})),busyShare:()=>({'big suv':{'2027-01-02':0.8,'2027-01-03':1}}),surgePct:(g,v)=>g.steps.reduce((p,s)=>v*100>=s.at?s.pct:p,0)}`);
  const site = (surge) => fs.writeFileSync(path.join(R, 'site.json'), JSON.stringify({ settings: { fleet: { 'Big SUV': 5, compact: 2, none: 0 }, surge }, sections: [{ items: [{ name: 'Big SUV' }, { name: 'Compact' }] }] }));
  site(); let b = (await ask('/api/numbers')).data.busy; assert.equal(b.on, false); assert.deepEqual(b.cars.map((c) => [c.name, c.own]), [['Big SUV', 5], ['Compact', 2]]); assert.deepEqual(b.cars[0].days.slice(0, 4), [{ booked: 0, up: 0 }, { booked: 80, up: 10 }, { booked: 100, up: 20 }, { booked: 0, up: 0 }]); assert.equal(b.list.length, 60);
  site({ on: true, steps: [{ at: 95, pct: 30 }] }); b = (await ask('/api/numbers')).data.busy; assert.equal(b.on, true); assert.deepEqual(b.cars[0].days.slice(1, 3).map((d) => d.up), [0, 30]);
  fs.writeFileSync(path.join(root, 'R', 'public', 'shared.js'), 'broken('); assert.equal((await ask('/api/numbers')).data.busy, null, 'and the rest still works');
});
test('ready-made messages, and the kind of business', async () => {
  const M = require('../public/messages'); const lead = { business: 'Pine $& Hotel', contact: 'Pat Lee', kind: 'hotel', stage: 'new', source: 'Demo request' };
  assert.equal(M.pick(lead, []), 'asked'); assert.equal(M.pick(lead, [{ kind: 'email' }]), 'hello'); assert.equal(M.pick({ ...lead, stage: 'demo' }, []), 'after');
  for (const id of Object.keys(M.LIST)) for (const how of ['email', 'text']) for (const kind of [...Object.keys(M.KIND), null]) { const m = M.fill(id, how, { ...lead, kind }, 'Sam'); assert.ok(!/[{}]|undefined/.test(m.subject + m.body), `${id} ${how} ${kind}`); assert.match(m.body, /^Hi Pat,/); }
  assert.match(M.fill('hello', 'email', lead, 'Sam').body, /turaslubtha\.com\/hotel-shuttle\?src=email/); assert.match(M.fill('hello', 'email', { ...lead, contact: '' }, 'Sam').body, /^Hi,/);
  const add = (body) => ask('/api/leads', { method: 'POST', body }); assert.equal((await add({ business: 'A', kind: 'castle' })).status, 400); assert.equal((await add({ business: 'A', kind: 'hotel' })).data.lead.kind, 'hotel'); assert.equal((await add({ business: 'B', kind: '' })).data.lead.kind, null);
  assert.equal((await ask('/api/settings/me', { method: 'PUT', body: { me: ' Sam ' } })).data.me, 'Sam');
});
