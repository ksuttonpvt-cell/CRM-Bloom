// Bloom: a private page with the CRM and both websites' numbers.
// It listens only inside this PC (127.0.0.1). Tailscale Serve is the way in: it adds the name of the
// person asking to every request, and Bloom refuses anything that comes without one.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createCollector, dayOf, RENTAL_STAGES } = require('./collect');
const { openStore, STAGES, TOUCHES } = require('./crm');
const VERSION = require('./package.json').version;

function createBloom({ settings, dataDir, fetchIt }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const store = openStore(path.join(dataDir, 'bloom.db'));
  const collector = createCollector({ settings, store, fetchIt });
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
    } catch (e) { console.error('Backup failed:', e.message); }
  }
  const HTML = path.join(__dirname, 'public', 'index.html');
  const only = String(settings.onlyThisLogin || '').trim().toLowerCase();
  const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  const body = (req) => new Promise((ok, no) => {
    let t = ''; req.setEncoding('utf8'); req.on('data', (d) => { t += d; if (t.length > 50000) { no(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { const b = JSON.parse(t || '{}'); ok(b && typeof b === 'object' ? b : {}); } catch (e) { no(e); } }); req.on('error', no);
  });

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const who = String(req.headers['tailscale-user-login'] || '').toLowerCase();
    if (!who || (only && who !== only)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Bloom only opens through Tailscale.'); }
    const url = new URL(req.url, 'http://bloom'); const p = url.pathname; const get = req.method === 'GET';
    if (get && p === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(HTML)); }
    if (!get && (!/^application\/json/.test(req.headers['content-type'] || '') || req.headers['sec-fetch-site'] === 'cross-site')) return send(res, 403, { error: 'Not allowed.' });
    if (get && p === '/api/numbers') {
      const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
      const [rentals, health] = await Promise.all([collector.rentals(days), collector.health()]);
      return send(res, 200, { days, at: new Date().toISOString(), today: dayOf(), sites: { shuttle: collector.shuttle(days), rentals }, health, crm: status, version: VERSION });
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
  return { server, store, collectLeads, backup };
}

if (require.main === module) {
  let settings; try { settings = require('./settings').load(__dirname); } catch (e) { console.error(e.message); process.exit(1); }
  if (process.send) process.on('disconnect', () => process.exit(0)); // run.js stopped: so does this
  // Where the two websites are: looked up now and every hour, in case one is moved.
  const { findSites } = require('./find'); const first = { ...settings };
  const locate = () => { const t = Date.now(); try { for (const [k, dir] of Object.entries(findSites(first))) if (settings[k] !== dir) { console.log(new Date().toLocaleString(), `Using ${dir} (was ${settings[k]}).`); settings[k] = dir; } } catch (e) { console.error('Looking for the websites failed:', e.message); } if (Date.now() - t > 5000) console.log(`Looking for the websites took ${Date.now() - t} ms.`); };
  locate(); setInterval(locate, 3600000);
  const bloom = createBloom({ settings, dataDir: path.join(__dirname, 'data') });
  bloom.collectLeads(); bloom.backup(); setInterval(bloom.collectLeads, 5 * 60000); setInterval(bloom.backup, 3600000);
  bloom.server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'Bloom is already running.' : e.message); process.exit(e.code === 'EADDRINUSE' ? 3 : 1); });
  bloom.server.listen(settings.port, '127.0.0.1', () => console.log(`Bloom is running. Open it through Tailscale.`));
}
module.exports = { createBloom };
