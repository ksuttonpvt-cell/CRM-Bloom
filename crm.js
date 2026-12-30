// Bloom's CRM: businesses for the shuttle service. Kept in Bloom's own database (data/bloom.db).
// New ones are copied in from the shuttle website; nothing is ever written back to it.
const { DatabaseSync } = require('node:sqlite');
const STAGES = { new: 'New', contacted: 'Contacted', demo: 'Demo', trial: 'Trying it', customer: 'Customer', lost: 'Not now' };
const TOUCHES = ['call', 'email', 'text', 'visit', 'meeting', 'note'];
const FIELDS = { business: 120, contact: 100, phone: 40, email: 200, city: 80, vans: 20, source: 60, about: 5000, kind: 20 };
const KINDS = ['dealership', 'body_shop', 'repair', 'hotel', 'parking', 'airport', 'other'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      ${Object.keys(FIELDS).map((f) => `${f} TEXT`).join(', ')}, stage TEXT NOT NULL DEFAULT 'new', follow_up TEXT, deleted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, text TEXT);
    CREATE INDEX IF NOT EXISTS history_lead ON history(lead_id, at);
    CREATE TABLE IF NOT EXISTS prefs (k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
  if (!db.prepare('PRAGMA table_info(leads)').all().some((c) => c.name === 'kind')) db.exec('ALTER TABLE leads ADD COLUMN kind TEXT'); // before 3.3
  const now = () => new Date().toISOString();
  const get = (id) => db.prepare('SELECT * FROM leads WHERE id = ? AND deleted = 0').get(id) || null;
  const note = (id, kind, text, at = now()) => db.prepare('INSERT INTO history (lead_id, at, kind, text) VALUES (?, ?, ?, ?)').run(id, at, kind, text || null);
  const all = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  // Tidies what a form sent. Returns the changes, or a sentence saying what's wrong.
  function clean(b, creating) {
    const out = {};
    for (const [f, max] of Object.entries(FIELDS)) if (b[f] !== undefined) out[f] = String(b[f] == null ? '' : b[f]).trim().slice(0, max) || null;
    if (creating ? !out.business : out.business === null) return 'Give the business a name.';
    if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) return 'That email doesn’t look right.';
    if (out.kind && !KINDS.includes(out.kind)) return 'Pick the kind of business from the list.';
    if (b.stage !== undefined) { if (!Object.hasOwn(STAGES, b.stage)) return 'Pick a stage from the list.'; out.stage = b.stage; }
    if (b.follow_up !== undefined) { if (b.follow_up && !DAY.test(b.follow_up)) return 'Pick the follow-up date from the calendar.'; out.follow_up = b.follow_up || null; }
    return out;
  }
  function insert(p, key = null) {
    const cols = [...Object.keys(FIELDS), 'stage', 'follow_up'];
    return Number(db.prepare(`INSERT INTO leads (key, created_at, updated_at, ${cols.join(', ')}) VALUES (?, ?, ?, ${cols.map(() => '?').join(', ')})`)
      .run(key, p.created_at || now(), now(), ...cols.map((c) => (c === 'stage' ? (Object.hasOwn(STAGES, p.stage || '') ? p.stage : 'new') : p[c] == null ? null : String(p[c])))).lastInsertRowid);
  }
  return {
    db,
    prefs: {
      get: (k) => { const r = db.prepare('SELECT v FROM prefs WHERE k = ?').get(k); return r ? JSON.parse(r.v) : null; },
      set: (k, v) => (v == null ? db.prepare('DELETE FROM prefs WHERE k = ?').run(k) : db.prepare('INSERT INTO prefs (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, JSON.stringify(v))),
    },
    // How many businesses became customers since a time.
    wonSince: (iso) => db.prepare("SELECT COUNT(DISTINCT h.lead_id) AS n FROM history h JOIN leads l ON l.id = h.lead_id WHERE h.kind = 'stage' AND h.text LIKE '%→ Customer' AND h.at >= ? AND l.stage = 'customer' AND l.deleted = 0").get(iso).n,
    list: () => db.prepare('SELECT * FROM leads WHERE deleted = 0 ORDER BY follow_up IS NULL, follow_up, updated_at DESC').all(),
    one: (id) => { const lead = get(id); return lead && { lead, history: db.prepare('SELECT * FROM history WHERE lead_id = ? ORDER BY at DESC, id DESC').all(id) }; },
    add: (b) => { const c = clean(b, true); if (typeof c === 'string') return c; return all(() => insert({ source: 'Added by hand', ...c })); },
    change: (id, b) => {
      const old = get(id); if (!old) return null; const c = clean(b, false); if (typeof c === 'string') return c;
      const keys = Object.keys(c); if (!keys.length) return id;
      return all(() => {
        db.prepare(`UPDATE leads SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => c[k]), now(), id);
        if (c.stage && c.stage !== old.stage) note(id, 'stage', `${STAGES[old.stage]} → ${STAGES[c.stage]}`);
        return id;
      });
    },
    log: (id, b) => {
      const old = get(id); if (!old) return null; const text = String(b.text || '').trim().slice(0, 3000);
      if (!TOUCHES.includes(b.kind)) return 'Pick what happened.'; if (b.kind === 'note' && !text) return 'Type the note first.';
      return all(() => { note(id, b.kind, text); db.prepare('UPDATE leads SET updated_at = ? WHERE id = ?').run(now(), id); return id; });
    },
    // Removed ones are only hidden, so the website's copy doesn't bring them back.
    remove: (id) => db.prepare('UPDATE leads SET deleted = 1, updated_at = ? WHERE id = ? AND deleted = 0').run(now(), id).changes > 0,
    // Copies in businesses Bloom hasn't seen; ones it has are left as they are here.
    take: (list) => all(() => {
      let n = 0; const seen = db.prepare('SELECT 1 FROM leads WHERE key = ?'); const kind = db.prepare('UPDATE leads SET kind = ? WHERE key = ? AND kind IS NULL');
      for (const p of list) { p.kind = KINDS.includes(p.kind) ? p.kind : null; if (p.kind && p.kind !== 'other') kind.run(p.kind, p.key); if (!p.business || seen.get(p.key)) continue; const id = insert(p, p.key); for (const h of p.log || []) note(id, h.kind, h.text, h.at); n++; }
      return n;
    }),
    backup: (to) => db.prepare('VACUUM INTO ?').run(to),
    close: () => db.close(),
  };
}
module.exports = { openStore, STAGES, TOUCHES };
