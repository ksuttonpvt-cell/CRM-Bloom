// Finds the two websites on this PC, wherever they're kept. If there are several copies of one, the
// live one is the copy whose data changed last. It looks at folder names and dates only.
const fs = require('node:fs');
const path = require('node:path');

const SITES = {
  shuttleFolder: { marks: ['src/frontdoor.js', 'package.json'], data: /^(shuttle|directory)\.db/ },
  rentalsFolder: { marks: ['src/dealerware.js', 'src/usage.js', 'package.json'], data: /^(usage|requests|site|users)\.json$/ },
};
const drives = () => (process.platform === 'win32' ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((d) => `${d}:\\`).filter((d) => fs.existsSync(d)) : []);
const folders = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^[$.]|^(Windows|ProgramData|Recovery|node_modules)$|^(Program Files|System Volume)/i.test(e.name)).map((e) => path.join(dir, e.name)); } catch { return []; } };
const is = (dir, site) => site.marks.every((m) => fs.existsSync(path.join(dir, m)));
// When a copy's data (or its daily log) last changed.
function changed(dir, site) {
  let at = 0;
  for (const [d, re] of [[path.join(dir, 'data'), site.data], [path.join(dir, 'data', 'logs'), /./]]) {
    let names = []; try { names = fs.readdirSync(d); } catch { /* none here */ }
    for (const n of names) if (re.test(n)) try { at = Math.max(at, fs.statSync(path.join(d, n)).mtimeMs); } catch { /* it just went away */ }
  }
  return at;
}
// The folders to use. What settings.json says is one of the choices, and is kept when nothing better is found.
function findSites(settings, roots = drives()) {
  if (settings.findSites === false) return {};
  const top = roots.flatMap(folders); const all = [...top, ...top.flatMap(folders)]; const out = {};
  for (const [name, site] of Object.entries(SITES)) {
    const best = [...new Set([settings[name], ...all])].filter((d) => d && is(d, site)).map((dir) => ({ dir, at: changed(dir, site) })).filter((x) => x.at).sort((a, b) => b.at - a.at)[0];
    if (best) out[name] = best.dir;
  }
  return out;
}
module.exports = { findSites };
