// settings.json is this PC's own (never in GitHub). It starts as a copy of settings.example.json,
// and anything missing from it uses the example's value.
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
function load(dir) {
  const mine = path.join(dir, 'settings.json'); const example = path.join(dir, 'settings.example.json');
  if (!fs.existsSync(mine)) fs.copyFileSync(example, mine);
  try { return { ...read(example), ...read(mine) }; } catch (e) { throw new Error(`settings.json has a mistake in it: ${e.message}`); }
}
module.exports = { load };
