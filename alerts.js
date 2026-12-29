// Phone alerts through ntfy (ntfy.sh), a free app for Android and iPhone. Off until you switch them on.
// A message passes through ntfy's server, so it never has a name, phone number or business in it:
// it says something came in, and opens Bloom.
const crypto = require('node:crypto');
const { dayOf } = require('./collect');
const KINDS = ['requests', 'down', 'follow'];
const NAME = { shuttle: 'shuttle', rentals: 'rental' };

function createAlerts({ prefs, collector, store, watch, fetchIt = fetch }) {
  const get = () => ({ on: false, topic: '', url: '', kinds: { requests: true, down: true, follow: true }, ...prefs.get('alerts') });
  async function send(title, message, { tag = 'cherry_blossom', high = false } = {}) {
    const a = get(); if (!a.topic) throw new Error('Alerts aren’t set up yet.');
    let r; try { r = await fetchIt('https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: a.topic, title, message, tags: [tag], priority: high ? 5 : 4, ...(a.url ? { click: a.url } : {}) }), signal: AbortSignal.timeout(15000) }); } catch { throw new Error('ntfy.sh couldn’t be reached.'); }
    if (!r.ok) throw new Error(`ntfy.sh answered with an error (${r.status}).`);
  }
  // What's there already isn't news.
  function mark() { const seen = {}; try { seen.demos = collector.signups().demos.length ? collector.signups().demos.reduce((a, b) => (a > b ? a : b)) : ''; } catch { seen.demos = ''; } try { const q = collector.requests()[0]; seen.rentals = q ? q.at : ''; } catch { seen.rentals = ''; } prefs.set('alerts_seen', { ...seen, down: {}, follow: dayOf() }); }
  function change(b, url) {
    const a = get(); const was = a.on; if (typeof b.on === 'boolean') a.on = b.on; for (const k of KINDS) if (b.kinds && typeof b.kinds[k] === 'boolean') a.kinds[k] = b.kinds[k];
    if (a.on && !a.topic) a.topic = `bloom-${crypto.randomBytes(12).toString('hex')}`; if (a.on && url) a.url = url; if (a.on && !was) mark(); prefs.set('alerts', a); return a;
  }
  // Every minute. A message that couldn't be sent is tried again next time.
  let running = false;
  async function check(now = new Date()) {
    const a = get(); if (!a.on || running) return; running = true;
    try {
      const seen = { demos: '', rentals: '', down: {}, follow: '', ...prefs.get('alerts_seen') }; const save = () => prefs.set('alerts_seen', seen);
      const news = async (k, list, title) => { const fresh = list.filter((at) => at > seen[k]); if (!fresh.length) return; if (a.kinds.requests) await send(fresh.length > 1 ? `${fresh.length} new ${title}s` : `New ${title}`, 'Open Bloom to see who it is.'); seen[k] = fresh.reduce((x, y) => (x > y ? x : y)); save(); };
      let d = []; let r = []; try { d = collector.signups().demos; } catch { /* next time */ } try { r = collector.requests().filter((x) => x.from !== 'Logged by staff').map((x) => x.at); } catch { /* next time */ }
      await news('demos', d, 'demo request'); await news('rentals', r, 'rental request');
      for (const site of ['shuttle', 'rentals']) {
        const last = watch.uptime()[site].day.slice(-2); const down = last.length === 2 && last.every((p) => !p.up); const up = last.length && last[last.length - 1].up;
        if (down && !seen.down[site]) { if (a.kinds.down) await send(`Your ${NAME[site]} website is down`, 'It hasn’t answered twice in a row.', { tag: 'rotating_light', high: true }); seen.down[site] = true; save(); } else if (up && seen.down[site]) { if (a.kinds.down) await send(`Your ${NAME[site]} website is back`, 'It’s answering again.', { tag: 'white_check_mark' }); seen.down[site] = false; save(); }
      }
      const day = dayOf(now); if (now.getHours() >= 8 && seen.follow !== day) { const n = store.list().filter((l) => l.follow_up && l.follow_up <= day && !['customer', 'lost'].includes(l.stage)).length; if (n && a.kinds.follow) await send(n > 1 ? `${n} businesses to follow up with` : '1 business to follow up with', 'Open Bloom’s CRM to see.'); seen.follow = day; save(); }
      prefs.set('alerts_error', null);
    } catch (e) { prefs.set('alerts_error', e.message); } finally { running = false; }
  }
  return { get, change, send, check, error: () => prefs.get('alerts_error') || null };
}
module.exports = { createAlerts };
