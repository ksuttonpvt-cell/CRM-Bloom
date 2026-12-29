// Updates from GitHub. run.js loads this file fresh for every check, so changes to it apply right away.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

function git(dir, ...args) {
  return new Promise((ok, no) => {
    execFile('git', ['-c', 'safe.directory=*', '-c', 'core.autocrlf=false', '-C', dir, ...args], { timeout: 120000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } },
      (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n').pop())) : ok(out.trim())));
  });
}
const badFile = (dir) => path.join(dir, 'data', 'bad-update.txt');

// Is there something new on main? Gives { from, to }, or null.
async function check(dir) {
  if (!fs.existsSync(path.join(dir, '.git'))) return null; // not connected to GitHub (setup does that)
  await git(dir, 'fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  const from = await git(dir, 'rev-parse', 'HEAD'); const to = await git(dir, 'rev-parse', 'refs/remotes/origin/main');
  if (from === to) return null;
  try { if (fs.readFileSync(badFile(dir), 'utf8').trim() === to) return null; } catch { /* none was bad */ }
  return { from, to };
}
const go = (dir, id) => git(dir, 'reset', '-q', '--hard', id);
const markBad = (dir, id) => fs.writeFileSync(badFile(dir), `${id}\n`);
module.exports = { check, go, markBad };
