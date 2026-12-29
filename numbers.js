// Turns what the websites recorded into what Bloom's charts show, for the last 7, 30, 90 or 365 days.
const N = require('./names');
const { dayOf, back } = require('./collect');
const sum = (o) => Object.values(o).reduce((t, n) => t + n, 0);
const ranked = (by) => Object.entries(by).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
const totals = (list) => list.reduce((t, d) => ({ views: t.views + d.views, visits: t.visits + d.visits, presses: t.presses + d.presses, leads: t.leads + d.leads }), { views: 0, visits: 0, presses: 0, leads: 0 });

function siteNumbers({ all, leadTimes, days, steps, kind }) {
  const list = Array.from({ length: days }, (_, i) => back(days - 1 - i)); const leads = {}; for (const at of leadTimes) { const d = dayOf(at); leads[d] = (leads[d] || 0) + 1; }
  const one = (day) => { const d = all[day]; return { day, views: d ? d.views : 0, visits: d ? sum(d.sources) : 0, presses: d ? sum(d.taps) : 0, leads: leads[day] || 0, sources: d ? d.sources : {} }; };
  const first = (k) => Object.keys(all).sort().find((d) => (k === 'views' ? all[d].views : sum(all[d][k]))) || null;
  const since = { views: first('views'), visits: first('sources'), presses: first('taps'), steps: first('steps'), devices: first('devices') };
  const by = { sources: {}, pages: {}, taps: {}, steps: {}, devices: {} };
  for (const day of list) if (all[day]) for (const k of Object.keys(by)) for (const [n, v] of Object.entries(all[day][k])) by[k][n] = (by[k][n] || 0) + v;
  const now = list.map(one); const earlier = totals(Array.from({ length: days }, (_, i) => one(back(days * 2 - 1 - i))));
  // "Up or down" only compares with days that were being counted.
  const before = {}; for (const k of ['views', 'visits', 'presses']) before[k] = since[k] && since[k] <= back(days * 2 - 1) ? earlier[k] : null;
  before.leads = since.views && since.views <= back(days * 2 - 1) ? earlier.leads : null;
  const week = Array(7).fill(0); const weeks = Array(7).fill(0); for (const d of now) if (since.views && d.day >= since.views && d.day < dayOf()) { const w = new Date(`${d.day}T12:00:00`).getDay(); week[w] += d.views; weeks[w]++; }
  const interest = {}; if (kind === 'shuttle') for (const [slug, name] of Object.entries(N.BUSINESS_PAGES)) { const label = N.shuttlePage(`/${slug}`); const n = (by.pages[label] || 0) + (by.pages[`${label} (Spanish)`] || 0); if (n) interest[name] = n; }
  return {
    ok: true, since, days: now, totals: totals(now), before, sources: ranked(by.sources), pages: ranked(by.pages), devices: ranked(by.devices),
    taps: Object.entries(by.taps).map(([k, n]) => ({ name: k.split('|')[0], on: k.split('|')[1], n })).sort((a, b) => b.n - a.n),
    steps: steps.map(([k, name]) => ({ name, n: by.steps[k] || 0 })), week: week.map((n, i) => (weeks[i] ? n / weeks[i] : 0)), interest: ranked(interest),
  };
}

// The rental requests as numbers.
function requestNumbers(list, days) {
  const from = back(days - 1); const inRange = list.filter((r) => dayOf(r.at) >= from); const vehicles = {}; const lost = {}; const pages = {};
  for (const r of inRange) { for (const v of r.vehicles) vehicles[v.name] = (vehicles[v.name] || 0) + 1; if (r.lost) lost[r.lost] = (lost[r.lost] || 0) + 1; const p = r.page || 'Home page'; pages[p] = (pages[p] || 0) + 1; }
  const done = inRange.filter((r) => ['completed', 'reserved', 'canceled'].includes(r.stage)); const waits = inRange.filter((r) => r.answered).map((r) => (new Date(r.answered) - new Date(r.at)) / 36e5).filter((h) => h >= 0).sort((a, b) => a - b);
  return {
    total: inRange.length, waiting: list.filter((r) => r.stage === 'inquiry').length, revenue: inRange.reduce((t, r) => t + r.revenue, 0), decided: done.length, won: done.filter((r) => r.stage !== 'canceled').length,
    reply_hours: waits.length ? waits[Math.floor(waits.length / 2)] : null, vehicles: ranked(vehicles), lost: ranked(lost), pages: ranked(pages),
    stages: Object.entries(N.RENTAL_STAGES).map(([k, name]) => ({ key: k, name, n: inRange.filter((r) => r.stage === k).length })), days: Array.from({ length: days }, (_, i) => { const d = back(days - 1 - i); return { day: d, n: inRange.filter((r) => dayOf(r.at) === d).length }; }),
  };
}

// What needs doing, and what the numbers suggest. Each says the numbers it's based on, and small ones are left alone.
function advice({ sites, leads, requests, health, days, busy }) {
  const out = []; const put = (level, tab, title, text) => out.push({ level, tab, title, text }); const today = dayOf(); const old = (at, h) => Date.now() - new Date(at) > h * 36e5; const s = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
  const NAME = { shuttle: 'shuttle', rentals: 'rental' };
  for (const h of health) if (!h.up) put('now', h.site, `Your ${NAME[h.site]} website isn’t answering`, 'Open its control window on the PC and start it again.');
  const due = leads.filter((l) => l.follow_up && l.follow_up <= today && !['customer', 'lost'].includes(l.stage)); if (due.length) put('now', 'crm', `Follow up with ${due.length === 1 ? due[0].business : s(due.length, 'business', 'businesses')}`, 'The date you picked is here.');
  const fresh = leads.filter((l) => l.stage === 'new' && old(l.created_at, 24)); if (fresh.length) put('now', 'crm', `${fresh.length === 1 ? `${fresh[0].business} hasn’t` : `${fresh.length} new businesses haven’t`} been contacted`, 'They’ve been waiting more than a day.');
  const waiting = requests.filter((r) => r.stage === 'inquiry' && old(r.at, 24)); if (waiting.length) put('now', 'requests', `${s(waiting.length, 'rental request')} waiting for an answer`, 'Still marked Inquiry after more than a day.');
  if (busy && !busy.on) { const tight = busy.cars.map((c) => ({ name: c.name, n: c.days.slice(0, 30).filter((d) => d.up).length })).filter((c) => c.n >= 3); if (tight.length) put('idea', 'requests', `${tight.length === 1 ? tight[0].name : `${tight.length} kinds of vehicle`} will be nearly booked out`, `On ${Math.max(...tight.map((c) => c.n))} of the next 30 days. Busy-day pricing is off, so those days cost the same as quiet ones.`); }
  for (const [k, x] of Object.entries(sites)) {
    if (!x.ok) continue; const v = x.totals.visits; const src = Object.fromEntries(x.sources.map((q) => [q.name, q.n])); const pct = (n, of) => Math.round((n / of) * 100);
    if (v >= 30) {
      const direct = src.Direct || 0; const google = (src['Google search'] || 0) + (src['Google Maps'] || 0) + (src['Google Business Profile'] || 0);
      if (direct / v >= 0.7) put('idea', k, `${pct(direct, v)}% of ${NAME[k]} visits don’t say where they came from`, 'Use a tracked link everywhere you post, so you can see which one works. Make one below.');
      if (google / v < 0.1) put('idea', k, `Google sent ${google ? `only ${google}` : 'none'} of ${v} ${NAME[k]} visits`, k === 'rentals' ? 'Post an update and new photos on your Google Business Profile, and ask happy renters for a review.' : 'Add the site to Google Search Console, and write a page for the kind of business you want most.');
      const best = x.sources.find((q) => q.name !== 'Direct' && q.n >= 5); if (best) put('good', k, `${best.name} is your best source for the ${NAME[k]} site`, `${s(best.n, 'visit')} in ${days} days. Do more there.`);
    }
    const st = x.steps; if (st[0].n >= 30) {
      const form = st.find((q) => /^Started/.test(q.name)); const sent = st.find((q) => q.name === 'Sent it');
      if (form.n >= 5 && sent.n / form.n < 0.5) put('idea', k, `${form.n - sent.n} of ${form.n} people started the ${NAME[k]} form and didn’t send it`, 'Send a test yourself, then see if any question could go.');
      const prices = st.find((q) => /^Looked at pric/.test(q.name)); if (prices.n / st[0].n < 0.4) put('idea', k, `Only ${pct(prices.n, st[0].n)}% of ${NAME[k]} visits get to the prices`, 'Move prices higher on the home page, or add a button to them at the top.');
    }
    if (x.before.views >= 30) { const c = pct(x.totals.views - x.before.views, x.before.views); if (Math.abs(c) >= 20) put(c > 0 ? 'good' : 'idea', k, `The ${NAME[k]} site is ${c > 0 ? 'up' : 'down'} ${Math.abs(c)}%`, `${x.totals.views} pages viewed, against ${x.before.views} in the ${days} days before.`); }
    if (x.interest[0] && x.interest[0].n >= 5) put('good', k, `${x.interest[0].name} are looking at you most`, `${s(x.interest[0].n, 'view')} of their page. Call a few this week.`);
    if (days >= 30 && x.totals.views >= 100 && x.since.views <= back(21)) { const top = x.week.indexOf(Math.max(...x.week)); if (x.week[top] * 7 >= 1.2 * x.week.reduce((t, w) => t + w, 0)) put('good', k, `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][top]} is the ${NAME[k]} site’s busiest day`, `About ${Math.round(x.week[top])} pages viewed each time. Post the day before.`); }
  }
  return out.sort((a, b) => ['now', 'idea', 'good'].indexOf(a.level) - ['now', 'idea', 'good'].indexOf(b.level));
}
// This month's goals: how far along, and how far along you'd be if the month went evenly.
const GOALS = { demos: 'Demo requests', customers: 'New shuttle customers', shuttle_visits: 'Visits to the shuttle site', rentals: 'Rental requests', rental_visits: 'Visits to the rentals site' };
function goalNumbers({ goals, collector, store }) {
  const d = new Date(); const first = new Date(d.getFullYear(), d.getMonth(), 1); const from = dayOf(first); const month = (list) => list.filter((at) => dayOf(at) >= from).length; const visits = (days) => Object.values(days).reduce((t, x) => t + sum(x.sources), 0);
  const read = { demos: () => month(collector.signups().demos), customers: () => store.wonSince(first.toISOString()), shuttle_visits: () => visits(collector.shuttleDays(from)), rentals: () => month(collector.requests().filter((r) => r.from !== 'Logged by staff').map((r) => r.at)), rental_visits: () => visits(collector.rentalDays(from)) };
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return { left: last - d.getDate(), pace: d.getDate() / last, list: Object.keys(GOALS).filter((k) => goals[k]).map((k) => { let now = 0; try { now = read[k](); } catch { /* that site can't be read: its own page says so */ } return { key: k, name: GOALS[k], goal: goals[k], now }; }) };
}
module.exports = { goalNumbers, GOALS, siteNumbers, requestNumbers, advice };
