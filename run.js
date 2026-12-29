// Keeps Bloom running: starts server.js, starts it again if it stops, and installs updates from GitHub.
// (A change to this one file applies the next time the PC restarts.)
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { fork } = require('node:child_process');

const dir = __dirname; const dataDir = path.join(dir, 'data'); fs.mkdirSync(dataDir, { recursive: true });
const every = Number(process.env.BLOOM_CHECK_MS) || 5 * 60000; const patience = Number(process.env.BLOOM_START_MS) || 45000;
const logFile = path.join(dataDir, 'bloom.log');
const write = (t) => { process.stdout.write(t); try { if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1e6) fs.renameSync(logFile, `${logFile}.old`); fs.appendFileSync(logFile, t); } catch { /* keep running */ } };
const say = (t) => write(`${new Date().toLocaleString()} ${t}\n`);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const fresh = (f) => { const p = path.join(dir, f); delete require.cache[p]; return require(p); };

let child = null; let wanted = true;
function start() {
  const c = fork(path.join(dir, 'server.js'), { cwd: dir, silent: true, windowsHide: true }); child = c; const at = Date.now();
  c.stdout.on('data', (d) => write(String(d))); c.stderr.on('data', (d) => { if (!/ExperimentalWarning|--trace-warnings/.test(d)) write(String(d)); });
  c.on('error', (e) => say(`Bloom couldn't start: ${e.message}`));
  c.on('exit', (code) => {
    c.gone = true; if (child !== c || !wanted) return;
    if (code === 3) { say('Another Bloom is already running, so this one is stopping.'); process.exit(0); }
    say(`Bloom stopped (${code}). Starting it again.`); setTimeout(() => { if (child === c && wanted) start(); }, Date.now() - at > 60000 ? 1000 : 10000);
  });
}
async function stop() { wanted = false; const c = child; if (!c || c.gone) return; await new Promise((r) => { c.once('exit', r); c.kill(); }); }
// Bloom answers "403, only through Tailscale" to this PC itself: that means it's running.
function answers() {
  return new Promise((ok) => {
    let port; try { port = fresh('settings.js').load(dir).port; } catch { return ok(false); }
    const r = http.get({ host: '127.0.0.1', port, path: '/', timeout: 3000 }, (res) => { res.resume(); ok(res.statusCode === 403); }); r.on('timeout', () => r.destroy()); r.on('error', () => ok(false));
  });
}
async function comesUp() { const c = child; const end = Date.now() + patience; while (Date.now() < end) { if (c.gone) return false; if (await answers()) { await wait(1500); return !c.gone && await answers(); } await wait(500); } return false; }

let lastProblem = '';
async function update() {
  try {
    if (fresh('settings.js').load(dir).autoUpdate === false) return;
    const u = fresh('update.js'); const found = await u.check(dir); lastProblem = ''; if (!found) return;
    say('A new version is on GitHub. Installing it.');
    await stop();
    const db = path.join(dataDir, 'bloom.db');
    try {
      const old = path.join(dataDir, 'before-update.db'); // Bloom's data as it was
      if (fs.existsSync(db)) { const { DatabaseSync } = require('node:sqlite'); fs.rmSync(old, { force: true }); const d = new DatabaseSync(db); try { d.prepare('VACUUM INTO ?').run(old); } finally { d.close(); } }
      await u.go(dir, found.to); wanted = true; start();
      if (await comesUp()) { say(`Updated to ${JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version}.`); return; }
      say('The new version didn’t start. Going back to the one before.');
      await stop(); u.markBad(dir, found.to); await u.go(dir, found.from);
    } finally { if (!wanted) { wanted = true; start(); } }
  } catch (e) { if (e.message !== lastProblem) say(`Couldn't update: ${e.message}`); lastProblem = e.message; }
}
async function loop() { for (;;) { await wait(every); await update(); } }
say('Starting Bloom.'); start(); loop();
