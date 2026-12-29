const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { findSites } = require('../find');
test('finds the live copy of each website', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'find-')); const C = path.join(root, 'C'); const E = path.join(root, 'E');
  const make = (dir, marks, data, days) => { for (const f of [...marks, `data/${data}`]) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); } const t = new Date(Date.now() - days * 864e5); fs.utimesSync(path.join(dir, 'data', data), t, t); return dir; };
  const S = ['src/frontdoor.js', 'package.json']; const R = ['src/dealerware.js', 'src/usage.js', 'package.json'];
  const old = make(path.join(C, 'Shuttle'), S, 'shuttle.db', 9); const live = make(path.join(E, 'Shuttle 2'), S, 'directory.db-wal', 0);
  const rent = make(path.join(E, 'Sites', 'Rental pricing'), R, 'usage.json', 0); make(path.join(E, 'Other'), ['package.json'], 'shuttle.db', 0); make(path.join(E, 'New copy'), S, 'notes.txt', 0);
  const s = { shuttleFolder: old, rentalsFolder: path.join(C, 'Rentals') };
  try {
    assert.deepEqual(findSites(s, [C, E]), { shuttleFolder: live, rentalsFolder: rent });
    assert.deepEqual(findSites(s, [C]), { shuttleFolder: old }, 'keeps what’s set when there’s nothing better');
    assert.deepEqual(findSites({ ...s, findSites: false }, [C, E]), {}); assert.deepEqual(findSites(s, [path.join(root, 'none')]), { shuttleFolder: old });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
