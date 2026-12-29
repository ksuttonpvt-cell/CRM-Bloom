// Bloom's own record of when things happened. The websites only count per day; Bloom looks every minute
// and writes down what went up: "a visit from Google search", "Pricing pressed". Counts only, never who.
// It also notes whether each site answered, for the uptime charts.
const { dayOf, back } = require('./collect');
const LATE = 5 * 60000; // looked away longer than this (PC off, updating): the hour isn't known

function createWatch({ db, collector }) {
  db.exec(`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, day TEXT NOT NULL, dow INTEGER NOT NULL, hour INTEGER, site TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, n INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS events_day ON events(day);
    CREATE TABLE IF NOT EXISTS pings (at INTEGER NOT NULL, site TEXT NOT NULL, up INTEGER NOT NULL, ms INTEGER);
    CREATE INDEX IF NOT EXISTS pings_at ON pings(at);
    CREATE TABLE IF NOT EXISTS last_seen (site TEXT PRIMARY KEY, at INTEGER NOT NULL, v TEXT NOT NULL);`);
  const KINDS = [['sources', 'visit'], ['pages', 'view'], ['taps', 'press']];
  function look(now = new Date()) {
    for (const [site, read] of [['shuttle', collector.shuttleDays], ['rentals', collector.rentalDays]]) {
      try {
        const days = read(back(1)); const flat = {};
        for (const [day, d] of Object.entries(days)) for (const [from, kind] of KINDS) for (const [k, n] of Object.entries(d[from])) flat[`${day}\t${kind}\t${k}`] = n;
        const was = db.prepare('SELECT at, v FROM last_seen WHERE site = ?').get(site); const old = was ? JSON.parse(was.v) : null; const ups = [];
        if (old) for (const [k, n] of Object.entries(flat)) if (n > (old[k] || 0)) ups.push([...k.split('\t'), n - (old[k] || 0)]);
        const late = was && now.getTime() - was.at > LATE;
        db.exec('BEGIN IMMEDIATE');
        try {
          const put = db.prepare('INSERT INTO events (at, day, dow, hour, site, kind, label, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
          for (const [day, kind, label, n] of ups) put.run(now.toISOString(), day, new Date(`${day}T12:00:00`).getDay(), late || day !== dayOf(now) ? null : now.getHours(), site, kind, label, n);
          db.prepare('INSERT INTO last_seen (site, at, v) VALUES (?, ?, ?) ON CONFLICT(site) DO UPDATE SET at = excluded.at, v = excluded.v').run(site, now.getTime(), JSON.stringify(flat));
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
      } catch (e) { if (look.last !== e.message) console.error(new Date().toLocaleString(), `Watching ${site}:`, e.message); look.last = e.message; }
    }
  }
  async function ping() { const at = Date.now(); for (const h of await collector.health()) db.prepare('INSERT INTO pings (at, site, up, ms) VALUES (?, ?, ?, ?)').run(at, h.site, h.up ? 1 : 0, h.ms); }
  function trim() { db.prepare('DELETE FROM events WHERE day < ?').run(back(400)); db.prepare('DELETE FROM pings WHERE at < ?').run(Date.now() - 90 * 864e5); }

  // What happened lately, newest first: everything one site had in the same minute is one line.
  function feed(limit = 40) {
    const out = []; let last = null;
    for (const e of db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 600').iterate()) {
      if (!last || last.at !== e.at || last.site !== e.site) { if (out.length === limit) break; last = { at: e.at, site: e.site, late: e.hour === null, visits: [], views: [], presses: [] }; out.push(last); }
      last[`${e.kind === 'press' ? 'presse' : e.kind}s`].unshift({ name: e.label.split('|')[0], on: e.label.split('|')[1], n: e.n });
    }
    return out;
  }
  // Pages viewed by hour, and by weekday and hour.
  function hours(from) {
    const out = {}; for (const site of ['shuttle', 'rentals']) out[site] = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const r of db.prepare("SELECT site, dow, hour, SUM(n) AS n FROM events WHERE kind = 'view' AND hour IS NOT NULL AND day >= ? GROUP BY site, dow, hour").all(from)) if (out[r.site]) out[r.site][r.dow][r.hour] = r.n;
    return { ...out, since: (db.prepare('SELECT MIN(at) AS a FROM pings').get() || {}).a || null };
  }
  // Uptime: every check of the last 24 hours, and the share answered over 30 days.
  function uptime() {
    const out = {};
    for (const site of ['shuttle', 'rentals']) {
      const all = db.prepare('SELECT COUNT(*) AS n, SUM(up) AS up FROM pings WHERE site = ? AND at >= ?').get(site, Date.now() - 30 * 864e5);
      out[site] = { percent: all.n ? Math.floor((all.up / all.n) * 1000) / 10 : null, checks: all.n, day: db.prepare('SELECT at, up, ms FROM pings WHERE site = ? AND at >= ? ORDER BY at').all(site, Date.now() - 864e5) };
    }
    return out;
  }
  return { look, ping, trim, feed, hours, uptime };
}
module.exports = { createWatch };
