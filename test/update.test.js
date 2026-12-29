const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const http = require('node:http'); const net = require('node:net');
const { execFileSync, spawn } = require('node:child_process');
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=T', '-c', 'user.email=t@x.test', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, what, ms = 25000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await wait(200); } assert.fail(`waited too long: ${what}`); }

test('installs what’s new on GitHub, keeps settings and data, and undoes a version that won’t start', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-up-')); const work = path.join(root, 'work'); const hub = path.join(root, 'hub.git'); const pc = path.join(root, 'pc');
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  fs.cpSync(path.join(__dirname, '..'), work, { recursive: true, filter: (f) => !/[\\/](\.git|data|settings\.json)$/.test(f) });
  git(work, 'init', '-q', '-b', 'main'); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'one'); git(root, 'clone', '-q', '--bare', work, hub); git(work, 'remote', 'add', 'origin', hub); git(root, 'clone', '-q', hub, pc);
  const mine = JSON.stringify({ port, shuttleFolder: path.join(root, 'none'), rentalsFolder: path.join(root, 'none') }); fs.writeFileSync(path.join(pc, 'settings.json'), mine);
  const ask = (body) => new Promise((ok) => { const r = http.request({ host: '127.0.0.1', port, path: '/api/leads', method: body ? 'POST' : 'GET', headers: { 'Tailscale-User-Login': 'me@test', 'Content-Type': 'application/json' } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, v: res.headers['x-new'], data: JSON.parse(t) })); }); r.on('error', () => ok(null)); r.end(body && JSON.stringify(body)); });
  const p = spawn(process.execPath, ['run.js'], { cwd: pc, env: { ...process.env, BLOOM_CHECK_MS: '700', BLOOM_START_MS: '8000' }, stdio: 'ignore' });
  const log = () => { try { return fs.readFileSync(path.join(pc, 'data', 'bloom.log'), 'utf8'); } catch { return ''; } };
  try {
    await until(async () => (await ask())?.status === 200, 'first start'); await ask({ business: 'Kept Motors' });
    const server = path.join(work, 'server.js'); const good = fs.readFileSync(server, 'utf8').replace("res.setHeader('Cache-Control'", "res.setHeader('X-New', 'yes'); res.setHeader('Cache-Control'");
    fs.writeFileSync(server, good); git(work, 'commit', '-qam', 'two'); git(work, 'push', '-q', 'origin', 'main'); const two = git(work, 'rev-parse', 'HEAD');
    await until(async () => (await ask())?.v === 'yes', 'the update'); assert.deepEqual((await ask()).data.leads.map((l) => l.business), ['Kept Motors']); assert.equal(fs.readFileSync(path.join(pc, 'settings.json'), 'utf8'), mine);
    fs.writeFileSync(server, 'this is broken('); git(work, 'commit', '-qam', 'bad'); git(work, 'push', '-q', 'origin', 'main');
    await until(() => /Going back/.test(log()), 'undoing'); await until(async () => (await ask())?.v === 'yes', 'the old version again'); assert.equal(git(pc, 'rev-parse', 'HEAD'), two);
    await wait(2000); assert.equal(log().match(/Installing it/g).length, 2, 'the bad one isn’t tried again'); assert.equal((await ask()).data.leads.length, 1);
    fs.writeFileSync(server, good.replace("'yes'", "'fixed'")); git(work, 'commit', '-qam', 'fixed'); git(work, 'push', '-q', 'origin', 'main'); await until(async () => (await ask())?.v === 'fixed', 'the fixed version');
  } finally { p.kill('SIGKILL'); await until(async () => (await ask()) === null, 'stopping with run.js'); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
});
