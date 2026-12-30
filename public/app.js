(() => {
  const { esc, num, day, key } = Charts; const $ = (s, el = document) => el.querySelector(s);
  const SITE = { shuttle: { name: 'Shuttle service', color: '#9887ef', leads: 'Demo requests', url: 'https://turaslubtha.com/' }, rentals: { name: 'Rental rates', color: '#e76624', leads: 'Rental requests', url: 'https://rentalsaroundtown.com/' } };
  // A source keeps its color everywhere. Direct (nobody knows where from) stays quiet.
  const SRC = [['Google search', '#338ced'], ['Facebook or Instagram', '#e76624'], ['Google Maps and Business Profile', '#00a888'], ['Links you tagged', '#d28e05'], ['Other websites', '#e24d8b'], ['Direct', '#6f5f8f']];
  const GROUP = { 'Google search': 0, 'Facebook or Instagram': 1, Facebook: 1, Instagram: 1, 'Google Maps': 2, 'Google Business Profile': 2, 'QR code': 3, Flyer: 3, 'Email link': 3, 'Text message link': 3, 'Other tagged link': 3, Direct: 5 };
  const group = (name) => GROUP[name] ?? 4;
  const PIE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23']; const STAGE = ['#6f5f8f', '#338ced', '#d28e05', '#00a888', '#e24d8b'];
  const METRIC = [['views', 'Pages viewed'], ['visits', 'Visits'], ['presses', 'Button presses'], ['leads', 'Requests']];
  const ICON = { visits: '<circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="6" r="2.2"/><path d="M7.7 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7.3"/>', settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', home: '<path d="M4 11.5 12 4l8 7.5V20h-5.5v-5h-5v5H4z"/>', crm: '<rect x="3.5" y="5" width="5" height="14" rx="1.5"/><rect x="10" y="5" width="5" height="9" rx="1.5"/><rect x="16.5" y="5" width="4" height="6" rx="1.5"/>', requests: '<path d="M4 6.5h16v11H13l-4 3v-3H4z"/><path d="M8 10.5h8M8 13.5h5"/>', shuttle: '<path d="M3 7h12.5l4.5 5v5H3z"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16" cy="17.5" r="2"/><path d="M3 12h17M9 7v5"/>', rentals: '<path d="M4 16v-3.5l2-5h12l2 5V16z"/><path d="M4 12.5h16"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>' };
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const TABS = [['home', 'Home', 'Home'], ['visits', 'Visits', 'Visits'], ['crm', 'CRM', 'CRM'], ['requests', 'Requests', 'Rental requests'], ['shuttle', 'Shuttle', 'Shuttle service website'], ['rentals', 'Rentals', 'Rental rates website'], ['settings', '', 'Settings']];
  const time = (d) => new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const clock = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const many = (n, w, ws = `${w}s`) => `${num(n)} ${n === 1 ? w : ws}`; const money = (n) => Number(n).toLocaleString([], { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 });
  const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(`bloom-${k}`); localStorage.setItem(`bloom-${k}`, v); } catch { return null; } };
  async function api(path, method = 'GET', body) {
    let r; try { r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); } catch { throw new Error('Bloom isn’t answering. Check that Tailscale is on and the PC is running.'); }
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'That didn’t work. Try again.'); return d;
  }
  let D = null; let V = null; let P = null; let C = null; let Q = null; let F = []; let tab = TABS.some((t) => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'home'; let days = [7, 30, 90, 365].includes(Number(remember('days'))) ? Number(remember('days')) : 30; let metric = 'views'; let srcSite = 'both'; let bloomSite = 'both'; let opened = false; let asked = 0;

  // ---------- shared pieces ----------
  const panel = (span, id, title, extra = '', sub = '') => `<section class="panel ${span}"><header><h2>${title}</h2>${extra}${sub ? `<p class="small muted">${sub}</p>` : ''}</header><div id="${id}" class="chart"></div></section>`;
  const legend = (list) => `<div class="legend">${list.map(([n, c]) => `<span>${key(c)}${esc(n)}</span>`).join('')}</div>`;
  const chips = (name, list, on) => `<div class="row pick" data-pick="${name}">${list.map(([k, v]) => `<button data-v="${k}" aria-pressed="${k === on}">${esc(v)}</button>`).join('')}</div>`;
  const BOTH = [['both', 'Both'], ['shuttle', 'Shuttle'], ['rentals', 'Rentals']];
  const okSites = (which = 'both') => ['shuttle', 'rentals'].filter((k) => D.sites[k].ok && (which === 'both' || which === k));
  function delta(now, before, short) {
    if (before == null) return ''; if (!before) return now ? `<span class="delta muted">none in the ${D.days} days before</span>` : ''; const p = Math.round(((now - before) / before) * 100);
    return `<span class="delta ${p > 0 ? 'up' : p < 0 ? 'down' : 'muted'}">${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${Math.abs(p)}%</span>${short ? '' : ` <span class="delta muted">from the ${D.days} days before</span>`}`;
  }
  // Long ranges are drawn by week, so bars stay wide enough to read.
  function buckets(list, from = 45) {
    if (list.length <= from) return list.map((d) => ({ label: day(d.day), items: [d] }));
    const out = []; for (let i = list.length; i > 0; i -= 7) { const items = list.slice(Math.max(0, i - 7), i); out.unshift({ label: `${day(items[0].day)}`, items }); } return out;
  }
  const per = () => (days > 45 ? 'by week' : 'by day');
  const total = (b, fn) => b.items.reduce((t, d) => t + fn(d), 0);
  // One line for one site and one number; days before counting began are left empty.
  function line(k, m) {
    const s = D.sites[k]; const since = m === 'leads' ? s.since.views : s.since[m]; const b = buckets(s.days, 100);
    return { name: SITE[k].name, color: SITE[k].color, values: b.map((x) => (since && x.items[x.items.length - 1].day >= since ? total(x, (d) => d[m]) : null)), labels: b.map((x, i) => (x.items.length > 1 ? `Week of ${x.label}` : i === b.length - 1 ? 'Today' : x.label)) };
  }
  const table = (keys, m) => `<details><summary>Show as a table</summary><div class="scroll"><table><tr><th>Day</th>${keys.map((k) => `<th>${SITE[k].name}</th>`).join('')}</tr>${D.sites[keys[0]].days.map((d, i) => `<tr><td>${day(d.day)}</td>${keys.map((k) => `<td>${num(D.sites[k].days[i][m])}</td>`).join('')}</tr>`).reverse().join('')}</table></div></details>`;
  function sourceParts(keys) { const n = SRC.map(() => 0); for (const k of keys) for (const s of D.sites[k].sources) n[group(s.name)] += s.n; return SRC.map(([name, color], i) => ({ name, color, n: n[i] })); }
  function drawSources(keys, donutId, colsId) {
    Charts.donut($(donutId), { parts: sourceParts(keys), unit: 'visits', title: 'Where visits came from' });
    const b = keys.map((k) => buckets(D.sites[k].days)); const g = (b[0] || []).map((_, i) => { const n = SRC.map(() => 0); for (const x of b) for (const d of x[i].items) for (const [name, v] of Object.entries(d.sources)) n[group(name)] += v; return n; });
    Charts.columns($(colsId), { labels: (b[0] || []).map((x) => x.label), series: SRC.map(([name, color], j) => ({ name, color, values: g.map((n) => n[j]) })), title: `Visits ${per()} and where they came from` });
  }
  const hourSum = (k) => Array.from({ length: 24 }, (_, h) => D.hours[k].reduce((t, r) => t + r[h], 0));
  const began = () => (D.hours.since ? `Bloom started timing visits ${time(D.hours.since)}, so this fills in as days go by.` : 'Bloom has just started timing visits.');
  const broken = (k) => `<section class="panel"><h2>${SITE[k].name}</h2><p class="err">${esc(D.sites[k].error)}</p></section>`;

  // ---------- Home ----------
  const LEVEL = { now: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16v.2"/>', idea: '<path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.6 10.8c.6.5.9 1.1.9 1.9v.3h5.4v-.3c0-.8.3-1.4.9-1.9A6 6 0 0 0 12 3.5z"/>', good: '<path d="M4 16l5-5 4 3 7-8M15 6h5v5"/>' };
  const fold = (x) => x.slice(0, 6).join('') + (x.length > 6 ? `<details><summary>Show ${x.length - 6} more</summary>${x.slice(6).join('')}</details>` : '');
  const todo = (list) => list.length ? fold(list.map((a) => `<button class="todo" data-go="${a.tab}"><span class="${a.level}">${svg(LEVEL[a.level])}</span><span><b>${esc(a.title)}</b><span class="muted">${esc(a.text)}</span></span></button>`)) : '<p class="none">Nothing needs you right now. Ideas show up here once there are enough visits to say something useful.</p>';
  function feedHtml() {
    const item = (x) => `${esc(x.name)}${x.on ? ` <span class="muted">on ${esc(x.on)}</span>` : ''}${x.n > 1 ? ` ×${num(x.n)}` : ''}`;
    if (!F.length) return `<p class="none">Nothing since Bloom started watching. As soon as someone opens either site, you’ll see where they came from, what they looked at and what they pressed.</p>`;
    let last = ''; const today = new Date().toDateString();
    return F.map((e) => { const d = new Date(e.at).toDateString(); const head = d === last ? '' : `<h3 style="margin:.6rem 0 .4rem" class="small muted">${d === today ? 'Today' : day(e.at.slice(0, 10), { weekday: 'long', month: 'short', day: 'numeric' })}</h3>`; last = d;
      return `${head}<div style="--c:${SITE[e.site].color}"><time>${clock(e.at)}</time><div>${e.visits.length ? `<b>${many(e.visits.reduce((t, x) => t + x.n, 0), 'visit')}</b> from ${e.visits.map(item).join(', ')}<br>` : ''}${e.views.length ? `Looked at ${e.views.map(item).join(', ')}<br>` : ''}${e.presses.length ? `Pressed ${e.presses.map(item).join(', ')}<br>` : ''}<span class="small muted">${SITE[e.site].name}${e.late ? ', some time before this' : ''}</span></div></div>`; }).join('');
  }
  let nowBy = 'visits';
  const drawNow = () => { $('#feed').innerHTML = V.total && nowBy === 'visits' ? `${V.visits.slice(0, 12).map(visitHtml).join('')}<p><button data-go="visits">See every visit</button></p>` : feedHtml(); };
  const goalsHtml = () => D.goals.list.length ? `<div class="goals">${D.goals.list.map((g) => `<div>${Charts.ring({ now: g.now, goal: g.goal, pace: D.goals.pace, color: /rental/.test(g.key) ? SITE.rentals.color : SITE.shuttle.color, label: g.name })}<b>${esc(g.name)}</b><span class="small muted">${g.now >= g.goal ? 'Reached it' : g.now >= g.goal * D.goals.pace ? 'On track' : `${num(g.goal - g.now)} to go`}</span></div>`).join('')}</div>` : '<p class="none">Pick what you want to reach each month, like 10 demo requests, and watch the rings fill up.</p>';

  // ---------- Visits, one at a time ----------
  const OUT = { sent: ['Sent a request', '#00a888'], contact: ['Called, texted or emailed', '#338ced'], prices: ['Looked at prices', '#e76624'], looked: ['Just looked around', '#6f5f8f'] };
  const long = (s) => s < 60 ? `${s} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${num(s / 3600)} hr`;
  const into = (s) => (s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : long(s)); // how far into the visit
  function visitHtml(v) {
    const word = { view: 'Opened', tap: 'Pressed' }; const steps = v.steps.map((s) => `<li><span class="muted">${s.t ? into(s.t) : 'Start'}</span><span>${word[s.kind] ? `${word[s.kind]} <b>${esc(s.name)}</b>${s.on ? ` <span class="muted">on ${esc(s.on)}</span>` : ''}` : `<b>${esc(s.name)}</b>`}</span></li>`);
    return `<div class="visit" style="--c:${SITE[v.site].color}"><time>${time(v.at)}</time><div><div class="row between"><span>From <b>${esc(v.source)}</b></span><span class="tag">${key(OUT[v.outcome][1])}${OUT[v.outcome][0]}</span></div><div class="small muted">${SITE[v.site].name}, ${esc(v.device)}${v.lang === 'es' ? ', in Spanish' : ''}${v.secs ? `, stayed ${long(v.secs)}` : ''}</div><ol>${steps.slice(0, 5).join('')}</ol>${steps.length > 5 ? `<details><summary>${many(steps.length - 5, 'more step')}</summary><ol>${steps.slice(5).join('')}</ol></details>` : ''}</div></div>`;
  }
  let vSite = 'both'; let vOut = '';
  function visits(el) {
    if (!V.total) { el.innerHTML = `<section class="panel"><h2>No visits followed yet</h2><p>From now on, each visit to your websites shows up here in order: where it came from, every page opened, every button pressed, and how it ended.</p><p class="muted">Visits from before this was switched on can’t be put back together, so this starts empty. Browsers that ask not to be tracked are only in the totals.</p></section>`; return; }
    const all = V.visits.filter((v) => vSite === 'both' || v.site === vSite); const good = all.filter((v) => v.outcome === 'sent' || v.outcome === 'contact'); const stay = all.map((v) => v.secs).filter(Boolean).sort((a, b) => a - b); const one = all.filter((v) => v.steps.filter((s) => s.kind === 'view').length < 2 && v.outcome === 'looked'); const pct = (n) => (all.length ? `${Math.round((n / all.length) * 100)}%` : '–');
    const tile = (n, v, t) => `<section class="panel tile s3"><span class="small muted">${n}</span><span class="num">${v}</span><span class="small muted">${t}</span></section>`;
    el.innerHTML = `<div style="grid-column:1/-1">${chips('vSite', BOTH, vSite)}</div>${tile('Visits followed', num(all.length), V.total > V.visits.length ? `the newest of ${num(V.total)}` : `in ${days > 90 ? 90 : days} days`)}${tile('Got in touch', pct(good.length), `${num(good.length)} sent a request, called, texted or emailed`)}${tile('Usual stay', stay.length ? long(stay[Math.floor(stay.length / 2)]) : '–', 'half stay longer, half shorter')}${tile('Left after one page', pct(one.length), `${many(one.length, 'visit')} looked at one page and left`)}
      ${panel('s8', 'flow', innerWidth < 720 ? 'From where, to how it ended' : 'From where, to what, to how it ended')}${panel('s4', 'ends', 'How visits end')}
      <section class="panel"><header><h2>Which sources bring people who get in touch</h2></header><div class="scroll" id="works"></div></section>
      <section class="panel"><header><h2>Every visit</h2><div class="row pick" id="vOuts"></div></header><div id="vList" class="trail"></div></section>`;
    const pages = {}; for (const v of all) { const f = v.steps.find((s) => s.kind === 'view'); const n = f ? f.name : 'Unknown'; pages[n] = (pages[n] || 0) + 1; } const top = Object.entries(pages).sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]); const first = (v) => { const f = v.steps.find((s) => s.kind === 'view'); return f && top.includes(f.name) ? f.name : 'Other pages'; };
    const rows = {}; for (const v of all) { const at = [group(v.source), first(v), v.outcome]; const k = at.join('|'); (rows[k] = rows[k] || { at, n: 0 }).n++; }
    Charts.flow($('#flow'), { cols: [{ title: 'Came from', items: SRC.map(([name, color], i) => ({ key: i, name, color })) }, { title: 'First page', items: [...top, ...(top.includes('Other pages') ? [] : ['Other pages'])].map((name) => ({ key: name, name, color: '#9887ef' })) }, { title: 'How it ended', items: Object.entries(OUT).map(([k, [name, color]]) => ({ key: k, name, color })) }], rows: Object.values(rows), title: 'Visits from source to first page to how they ended' });
    Charts.donut($('#ends'), { parts: Object.entries(OUT).map(([k, [name, color]]) => ({ name, color, n: all.filter((v) => v.outcome === k).length })), unit: 'visits', title: 'How visits end' });
    const src = {}; for (const v of all) { const s = (src[v.source] = src[v.source] || { n: 0, good: 0 }); s.n++; if (v.outcome === 'sent' || v.outcome === 'contact') s.good++; }
    $('#works').innerHTML = `<table><tr><th>Source</th><th>Visits</th><th>Got in touch</th><th>Share</th></tr>${Object.entries(src).sort((a, b) => b[1].good - a[1].good || b[1].n - a[1].n).map(([n, s]) => `<tr><td>${esc(n)}</td><td>${num(s.n)}</td><td>${num(s.good)}</td><td>${s.n >= 10 ? `${Math.round((s.good / s.n) * 100)}%` : '<span class="muted">too few to say</span>'}</td></tr>`).join('')}</table>`;
    $('#vOuts').innerHTML = [['', 'All', all.length], ...Object.entries(OUT).map(([k, [n]]) => [k, n, all.filter((v) => v.outcome === k).length])].map(([k, n, c]) => `<button data-v="${k}" aria-pressed="${k === vOut}">${n} ${num(c)}</button>`).join('');
    const list = () => { const x = all.filter((v) => !vOut || v.outcome === vOut); $('#vList').innerHTML = x.slice(0, 60).map(visitHtml).join('') + (x.length > 60 ? `<p class="muted">Showing the newest 60 of ${num(x.length)}.</p>` : '') || '<p class="none">None ended that way in these days.</p>'; }; list();
    $('#vOuts').onclick = (e) => { const b = e.target.closest('button'); if (b) { vOut = b.dataset.v; $('#vOuts').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); list(); } };
  }

  // ---------- Google searches, on each website's page ----------
  function googleHtml(k) {
    const g = D.google; if (!g) return `<section class="panel"><header><h2>What people typed into Google</h2><button data-go="settings">Connect Google</button></header><p class="muted">See the exact words people searched, how often you showed up, and how high.</p></section>`;
    const s = g.sites[k]; if (!s) return `<section class="panel"><header><h2>What people typed into Google</h2><button data-go="settings">Settings</button></header><p class="muted">Google is connected, but this website isn’t shared with it yet. Settings says how.</p></section>`;
    const words = (list, first) => list.length ? `<table><tr><th>${first}</th><th>Clicks</th><th>Shown</th><th>Usual place</th></tr>${list.map((w) => `<tr><td>${esc(w.name)}</td><td>${num(w.clicks)}</td><td>${num(w.shown)}</td><td>${num(w.place)}</td></tr>`).join('')}</table>` : '<p class="none">Google has nothing to show yet. It leaves out searches made by only a few people.</p>';
    return `${panel('s8', 'gDays', 'Times you showed up on Google', '', 'Last 90 days. Google’s numbers run 2 to 3 days behind.')}${panel('s4', 'gClicks', 'Clicks from Google')}<section class="panel s6"><header><h2>What people typed into Google</h2><p class="small muted">Last 28 days. Place 1 is the top of the page; past 10 is usually page two.</p></header><div class="scroll" style="max-height:380px">${words(s.words, 'Search')}</div></section><section class="panel s6"><header><h2>Pages Google shows</h2><p class="small muted">Last 28 days</p></header><div class="scroll" style="max-height:380px">${words(s.pages, 'Page')}</div></section>`;
  }
  function drawGoogle(k) {
    const s = D.google && D.google.sites[k]; if (!s) return; const c = SITE[k].color; const b = buckets(s.days.map((d) => ({ ...d, day: d.name })));
    Charts.area($('#gDays'), { labels: s.days.map((d) => day(d.name)), series: [{ name: 'Times shown', color: c, values: s.days.map((d) => d.shown) }], H: 250, title: 'Times shown on Google' });
    Charts.columns($('#gClicks'), { labels: b.map((x) => x.label), series: [{ name: 'Clicks', color: c, values: b.map((x) => total(x, (d) => d.clicks)) }], title: 'Clicks from Google', empty: 'No clicks from Google yet.' });
  }

  // ---------- Settings ----------
  function settings(el) {
    const a = P.alerts; const g = P.google; const tick = (k, t) => `<label class="tick"><input type="checkbox" data-kind="${k}"${a.kinds[k] ? ' checked' : ''}>${t}</label>`;
    el.innerHTML = `<section class="panel s6"><header><h2>Goals for each month</h2></header><form id="goalF"><div class="form">${Object.entries(P.goal_names).map(([k, n]) => `<label>${esc(n)}<input name="${k}" type="number" min="0" max="1000000" step="1" inputmode="numeric" placeholder="No goal" value="${P.goals[k] || ''}"></label>`).join('')}</div><p class="row"><button class="main">Save goals</button><span class="say small" role="status"></span></p></form></section>
      <section class="panel s6"><header><h2>Alerts on your phone</h2><span class="tag">${a.on ? 'On' : 'Off'}</span></header>${a.on ? `<ol class="how"><li>Install the free app called <b>ntfy</b> from the Play Store or App Store.</li><li>In it, press <b>+</b>, type this topic name exactly, and subscribe.<input id="topic" readonly value="${esc(a.topic)}" aria-label="Your topic name"></li><li>Come back here and send a test.</li></ol>${tick('requests', 'New demo and rental requests')}${tick('down', 'A website stops answering, and when it’s back')}${tick('follow', 'Businesses to follow up with, each morning at 8')}${a.error ? `<p class="err">The last alert didn’t go out: ${esc(a.error)}</p>` : ''}<p class="row"><button class="main" id="aTest">Send a test</button><button id="aCopy">Copy the topic name</button><button class="plain" id="aOff">Turn off</button></p>` : `<p>Your phone buzzes when a demo or rental request comes in, or a website goes down.</p><p class="row"><button class="main" id="aOn">Turn on alerts</button></p>`}<p class="say small" id="aSay" role="status"></p><p class="small muted">Alerts go through a free service called ntfy. They only say something came in, never a name or phone number. Keep the topic name to yourself: anyone who has it can read them.</p></section>
      <section class="panel s6"><header><h2>Who can open Bloom</h2><span class="tag">${P.locked ? 'Locked to you' : 'Anyone on your Tailscale'}</span></header><p>You’re signed in as <b style="overflow-wrap:anywhere">${esc(P.you)}</b>.</p><p class="row">${P.locked ? '<button id="unlock">Unlock</button>' : '<button class="main" id="lock">Lock Bloom to me</button>'}<span class="say small" role="status"></span></p><p class="small muted">${P.locked ? 'Nobody else on your Tailscale can open it.' : 'It has names and phone numbers in it. Locked, it only opens on devices signed in to Tailscale with that login, so check your phone and computer use the same one.'}</p></section>
      <section class="panel s6"><header><h2>Second copy of the backups</h2><span class="tag">${P.copy.error ? 'Not working' : P.copy.dir ? 'On' : 'Off'}</span></header>${P.copy.error ? `<p class="err">${esc(P.copy.error)}</p>` : ''}<form id="copyF"><label>Folder on another drive<input name="dir" placeholder="E:\\Bloom backups" value="${esc(P.copy.dir)}"></label><p class="row"><button class="main">Save</button><span class="say small" role="status"></span></p></form><p class="small muted">Bloom backs itself up every day on its own drive, and puts a copy here${P.copy.at ? ` (the newest is from ${time(P.copy.at)})` : ''}. Empty means no copy. A OneDrive or Google Drive folder keeps it safe even if the PC is lost.</p></section>
      <section class="panel"><header><h2>Google searches</h2><span class="tag">${g.connected ? 'Connected' : 'Not connected'}</span></header>${g.connected ? `<p>Reading as <b style="overflow-wrap:anywhere">${esc(g.email)}</b>${g.at ? `, last checked ${time(g.at)}` : ''}.</p>${['shuttle', 'rentals'].map((k) => `<p>${g.sites[k] ? '<span class="up">✓</span>' : '<span class="down">✕</span>'} ${SITE[k].name}${g.sites[k] ? '' : ': add that email as a user in Search Console → Settings → Users and permissions'}</p>`).join('')}${g.error ? `<p class="err">${esc(g.error)}</p>` : ''}<p><button class="plain" id="gOff">Disconnect Google</button></p>` : `<p>Shows the words people typed into Google to find you. It takes about 10 minutes on a computer, once.</p><ol class="how"><li>Open <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Search Console</a> and make sure both websites are listed there. Add any that’s missing.</li><li>Open <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noopener noreferrer">this Google Cloud page</a>, make a project if it asks (call it Bloom), and press <b>Enable</b>.</li><li>Open <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener noreferrer">Service accounts</a>, press <b>Create service account</b>, name it bloom, and press <b>Done</b>. It doesn’t need any roles.</li><li>Click it, then <b>Keys → Add key → Create new key → JSON</b>. A file downloads.</li><li>Copy its email address (it ends in gserviceaccount.com). In Search Console, for each website: <b>Settings → Users and permissions → Add user</b>, paste it, and choose <b>Restricted</b>.</li><li>Open the downloaded file in Notepad, copy everything, and paste it here.</li></ol><form id="gF"><label>The whole key file<textarea name="key" required spellcheck="false" autocomplete="off"></textarea></label><p class="row"><button class="main">Connect Google</button><span class="say small" role="status"></span></p></form><p class="small muted">The key can only read search numbers. It stays in Bloom’s folder on your PC. Delete the downloaded file once this says Connected.</p>`}</section>`;
    const put = async (say, fn, done) => { say.className = 'say small'; say.textContent = 'One moment…'; try { P = await fn(); if (done === true) { D = await api(`/api/numbers?days=${days}`); draw(); } else say.textContent = done; } catch (e) { say.className = 'say small down'; say.textContent = e.message; } };
    $('#goalF').onsubmit = (e) => { e.preventDefault(); const f = e.target; const b = Object.fromEntries(new FormData(f)); put($('.say', f), async () => { const p = await api('/api/settings/goals', 'PUT', b); D = await api(`/api/numbers?days=${days}`); return p; }, 'Saved. See them on Home.'); };
    const lock = $('#lock') || $('#unlock'); lock.onclick = () => put($('.say', lock.parentNode), () => api('/api/settings/lock', 'PUT', { on: lock.id === 'lock' }), true);
    $('#copyF').onsubmit = (e) => { e.preventDefault(); const f = e.target; put($('.say', f), () => api('/api/settings/copy', 'PUT', { dir: f.elements.dir.value }), true); };
    const say = $('#aSay'); const alertsPut = (b, d) => put(say, () => api('/api/settings/alerts', 'PUT', b), d); if ($('#aOn')) $('#aOn').onclick = () => alertsPut({ on: true }, true);
    if (a.on) { $('#aOff').onclick = () => alertsPut({ on: false }, true); $('#aTest').onclick = () => put(say, () => api('/api/settings/alerts/test', 'POST', {}), 'Sent. It should be on your phone in a few seconds.'); $('#aCopy').onclick = () => { $('#topic').select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* by hand */ } say.textContent = ok ? 'Copied' : 'Press and hold the name to copy it.'; }; el.querySelectorAll('[data-kind]').forEach((x) => { x.onchange = () => alertsPut({ kinds: { [x.dataset.kind]: x.checked } }, 'Saved'); }); }
    if ($('#gF')) $('#gF').onsubmit = (e) => { e.preventDefault(); const f = e.target; put($('.say', f), () => api('/api/settings/google', 'POST', { key: f.elements.key.value }), true); }; if ($('#gOff')) $('#gOff').onclick = () => put(say, () => api('/api/settings/google', 'DELETE', {}), true);
  }
  function uptimeHtml() {
    return ['shuttle', 'rentals'].map((k) => { const u = D.uptime[k]; const ups = u.day.filter((p) => p.up && p.ms != null); return `<div style="margin-bottom:1rem"><div class="row between"><b>${key(SITE[k].color)}${SITE[k].name}</b><span>${u.percent == null ? 'No checks yet' : `up ${u.percent}% of ${many(u.checks, 'check')}`}</span></div><div class="chart" id="up-${k}"></div><p class="small muted">${ups.length ? `Usually answers in ${num(ups.map((p) => p.ms).sort((a, b) => a - b)[Math.floor(ups.length / 2)])} ms. Last 24 hours; red is when it didn’t answer.` : 'Checked every 5 minutes.'}</p></div>`; }).join('');
  }
  function drawUptime(k) {
    const el = $(`#up-${k}`); const slots = Array.from({ length: 48 }, () => null); const start = Date.now() - 864e5; for (const p of D.uptime[k].day) { const i = Math.min(47, Math.max(0, Math.floor((p.at - start) / 18e5))); slots[i] = slots[i] === 0 || !p.up ? 0 : 1; }
    el.innerHTML = `<svg viewBox="0 0 480 26" height="26" preserveAspectRatio="none" role="img" aria-label="${SITE[k].name} over the last 24 hours">${slots.map((s, i) => `<rect x="${i * 10 + 1}" width="8" y="${s === 0 ? 0 : 4}" height="${s === 0 ? 26 : 22}" rx="2" fill="${s == null ? 'var(--lift)' : s ? '#0aac23' : '#dc3c3d'}"/>`).join('')}</svg>`;
  }
  function home(el) {
    const keys = okSites(); const sum = (m) => keys.reduce((t, k) => t + D.sites[k].totals[m], 0); const was = (m) => (keys.length && keys.every((k) => D.sites[k].before[m] != null) ? keys.reduce((t, k) => t + D.sites[k].before[m], 0) : null);
    el.innerHTML = `${['shuttle', 'rentals'].filter((k) => !D.sites[k].ok).map(broken).join('')}
      <section class="panel s8"><div class="metrics">${METRIC.map(([k, n]) => `<button data-metric="${k}" aria-pressed="${k === metric}"><span class="small muted">${n}</span><span class="num">${num(sum(k))}</span>${delta(sum(k), was(k), true)}</button>`).join('')}</div><div class="row between">${legend(keys.map((k) => [`${SITE[k].name}, ${num(D.sites[k].totals[metric])}`, SITE[k].color]))}${METRIC.some(([k]) => was(k)) ? `<span class="small muted">Compared with the ${D.days} days before</span>` : ''}</div><div class="chart" id="big" style="margin-top:.6rem"></div>${keys.length ? table(keys, metric) : ''}</section>
      ${panel('s4', 'flower', 'When people look', chips('bloomSite', BOTH, bloomSite), 'Each petal is an hour. Longer is busier.')}
      <section class="panel"><header><h2>Goals this month</h2>${D.goals.list.length ? `<span class="small muted">${many(D.goals.left, 'day')} left. The white mark is where an even month would be by today.</span>` : ''}<button data-go="settings">${D.goals.list.length ? 'Change' : 'Set goals'}</button></header>${goalsHtml()}</section>
      <section class="panel s5"><header><h2>What to do next</h2></header>${todo(D.advice)}</section>
      <section class="panel s7"><header><h2>Happening now</h2>${V.total ? chips('now', [['visits', 'Visits'], ['minutes', 'Every minute']], nowBy) : '<span class="small muted">Checked every minute</span>'}</header><div class="feed" id="feed"></div></section>
      ${panel('s5', 'srcPie', 'Where people come from', chips('srcSite', BOTH, srcSite))}
      ${panel('s7', 'srcCols', `Where from, ${per()}`)}
      ${panel('s4 half', 'pipe', 'CRM', '<button data-go="crm">Open</button>', `${many(D.crm.total, 'business', 'businesses')} for your shuttle service`)}
      ${panel('s4 half', 'reqs', 'Rental requests', '<button data-go="requests">Open</button>', per() === 'by day' ? 'Each day' : 'Each week')}
      <section class="panel s4"><header><h2>Are the sites up?</h2></header>${uptimeHtml()}</section>
      ${panel('s7', 'heat', 'Busiest times', '', began())}
      <section class="panel s5"><header><h2>Make a tracked link</h2><p class="small muted">Post this link instead of the plain one, and Bloom can tell you who it brought in.</p></header><div class="form"><label>Website<select id="lnSite"><option value="shuttle">Shuttle service</option><option value="rentals">Rental rates</option></select></label><label>Where you’ll put it<select id="lnTag"><option value="flyer">Flyer</option><option value="qr">QR code</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="gbp">Google Business Profile</option><option value="email">Email</option><option value="text">Text message</option></select></label><label class="wide">Your link<input id="ln" readonly></label></div><p class="row"><button class="main" id="lnCopy">Copy link</button><span id="lnSay" role="status" class="small"></span></p></section>`;
    drawNow(); drawBig(); drawFlower(); drawSrc(); drawUptime('shuttle'); drawUptime('rentals');
    Charts.columns($('#pipe'), { labels: D.crm.stages.map((s) => s.name), series: [{ name: 'Businesses', color: SITE.shuttle.color, values: D.crm.stages.map((s) => s.n) }], values: true, H: 220, title: 'Businesses at each stage', empty: 'No businesses yet. Demo requests land here by themselves.' });
    const rb = buckets(D.requests.days); Charts.columns($('#reqs'), { labels: rb.map((b) => b.label), series: [{ name: 'Requests', color: SITE.rentals.color, values: rb.map((b) => total(b, (d) => d.n)) }], H: 220, title: 'Rental requests' });
    Charts.heat($('#heat'), { grid: D.hours.shuttle.map((r, d) => r.map((v, h) => v + D.hours.rentals[d][h])), title: 'Pages viewed by weekday and hour' });
    const ln = () => { $('#ln').value = `${SITE[$('#lnSite').value].url}?src=${$('#lnTag').value}`; $('#lnSay').textContent = ''; }; ln(); $('#lnSite').onchange = $('#lnTag').onchange = ln;
    $('#lnCopy').onclick = () => { $('#ln').select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* copy it by hand */ } $('#lnSay').textContent = ok ? 'Copied' : 'Press and hold the link to copy it.'; };
  }
  function drawBig() { const s = okSites().map((k) => line(k, metric)); if (s.length) Charts.area($('#big'), { labels: s[0].labels, series: s, H: innerWidth < 720 ? 230 : 320, title: METRIC.find((m) => m[0] === metric)[1] }); }
  function drawFlower() { const keys = bloomSite === 'both' ? ['shuttle', 'rentals'] : [bloomSite]; Charts.bloom($('#flower'), { series: keys.map((k) => ({ name: SITE[k].name, color: SITE[k].color, values: hourSum(k) })), title: 'Pages viewed in each hour of the day', open: !opened }); opened = true; $('#flower').insertAdjacentHTML('beforeend', `${legend(keys.map((k) => [SITE[k].name, SITE[k].color]))}<p class="small muted">${began()}</p>`); }
  function drawSrc() { drawSources(okSites(srcSite), '#srcPie', '#srcCols'); }

  // ---------- One website ----------
  function website(el, k) {
    const s = D.sites[k]; if (!s.ok) { el.innerHTML = broken(k); return; } const c = SITE[k].color;
    const presses = Object.entries(s.taps.reduce((o, t) => ({ ...o, [t.name]: (o[t.name] || 0) + t.n }), {})).sort((a, b) => b[1] - a[1]); const pie = (list) => { const top = list.slice(0, 5); const rest = list.slice(5).reduce((t, x) => t + x[1], 0); return [...top, ...(rest ? [['Everything else', rest]] : [])].map(([name, n], i) => ({ name, n, color: i === 5 ? '#6f5f8f' : PIE[i] })); };
    const old = (m) => (s.since[m] && s.since[m] > s.days[0].day ? `Counted since ${day(s.since[m])}.` : '');
    el.innerHTML = `${METRIC.map(([m, n]) => `<section class="panel tile s3"><span class="small muted">${m === 'leads' ? SITE[k].leads : n}</span><span class="num">${num(s.totals[m])}</span>${delta(s.totals[m], s.before[m])}${Charts.spark(buckets(s.days, 100).map((b) => total(b, (d) => d[m])), c)}</section>`).join('')}
      <section class="panel s8"><header><h2>Day by day</h2>${chips('metric', METRIC, metric)}</header><div class="chart" id="big"></div>${table([k], metric)}</section>
      ${panel('s4', 'flower', 'When people look', '', 'Each petal is an hour. Longer is busier.')}
      ${panel('s5', 'srcPie', 'Where people come from')}${panel('s7', 'srcCols', `Where from, ${per()}`)}
      ${googleHtml(k)}
      ${panel('s7', 'steps', 'How far visits get', '', `Hover or tap a bar for its share of all visits. ${old('steps')}`)}${panel('s5', 'pressPie', 'What they press', '', old('presses'))}
      ${panel('s6', 'taps', 'Which button, on which page')}${panel('s6', 'pages', 'Most viewed pages')}
      ${panel('s4 half', 'week', 'A usual week', '', 'Average pages viewed on each weekday')}${panel('s4 half', 'dev', 'Phone or computer', '', old('devices'))}${panel('s4', 'extra', k === 'shuttle' ? 'Which businesses are looking' : 'Vehicles asked for')}
      <section class="panel s7"><header><h2>What to do next</h2></header>${todo(D.advice.filter((a) => a.tab === k))}</section>
      <section class="panel s5"><header><h2>Every source</h2></header><div id="srcAll"></div>${k === 'shuttle' ? `<h3>Businesses signed up</h3>${D.businesses.length ? D.businesses.map((b) => `<div class="bar"><span>${esc(b.name)}${b.paused ? ' <small>paused</small>' : ''}</span><b class="small muted">${day(b.at.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</b></div>`).join('') : '<p class="none">Nobody yet. The first one will show here.</p>'}` : ''}<p class="small muted">Read from ${esc(s.folder)}</p></section>`;
    const l = line(k, metric); Charts.area($('#big'), { labels: l.labels, series: [l], H: innerWidth < 720 ? 220 : 390, title: METRIC.find((m) => m[0] === metric)[1] });
    Charts.bloom($('#flower'), { series: [{ name: SITE[k].name, color: c, values: hourSum(k) }], title: 'Pages viewed in each hour of the day' }); $('#flower').insertAdjacentHTML('beforeend', `<p class="small muted">${began()}</p>`);
    drawSources([k], '#srcPie', '#srcCols'); drawGoogle(k);
    const first = s.steps[0].n; Charts.columns($('#steps'), { labels: s.steps.map((x) => x.name.replace('Opened the demo page', 'Demo page').replace('Went to see it live', 'Saw it live').replace('Looked at ', 'Saw ').replace('Started the form', 'Started form').replace('Started a form', 'Started form')), series: [{ name: 'Visits', color: c, values: s.steps.map((x) => x.n) }], values: true, H: 270, title: 'How far visits get', notes: s.steps.map((x) => (first ? `${Math.round((x.n / first) * 100)}% of visits` : '')) });
    Charts.donut($('#pressPie'), { parts: pie(presses), unit: 'presses', title: 'Buttons pressed' });
    Charts.bars($('#taps'), { list: s.taps, color: c }); Charts.bars($('#pages'), { list: s.pages, color: c }); Charts.bars($('#srcAll'), { list: s.sources, color: c, show: 10 });
    Charts.columns($('#week'), { labels: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], series: [{ name: 'Pages viewed', color: c, values: s.week.map((v) => Math.round(v * 10) / 10) }], H: 220, title: 'Average pages viewed by weekday' });
    Charts.donut($('#dev'), { parts: ['computer', 'phone', 'tablet'].map((d, i) => ({ name: d[0].toUpperCase() + d.slice(1), n: (s.devices.find((x) => x.name === d) || {}).n || 0, color: PIE[i] })), unit: 'views', title: 'Devices' });
    Charts.bars($('#extra'), { list: k === 'shuttle' ? s.interest : D.requests.vehicles, color: c, empty: k === 'shuttle' ? 'Nobody has opened a page for one kind of business in these days.' : 'No rental requests in these days.' });
  }

  // ---------- Rental requests ----------
  let rStage = ''; let rFind = '';
  function busyHtml() {
    const b = D.busy; if (!b) return ''; const runs = []; const nice = (d) => day(d, { month: 'short', day: 'numeric' });
    for (const c of b.cars) c.days.forEach((d, i) => { if (!d.up) return; const r = runs[runs.length - 1]; if (r && r.name === c.name && r.up === d.up && r.to === i - 1) r.to = i; else runs.push({ name: c.name, up: d.up, from: i, to: i }); }); runs.sort((x, y) => x.from - y.from);
    const row = (r) => `<div class="bar"><span>${esc(r.name)} <small>${nice(b.list[r.from])}${r.to !== r.from ? ` to ${nice(b.list[r.to])}` : ''}</small></span><b>+${r.up}%</b></div>`;
    return `<section class="panel"><header><h2>Busy days ahead</h2><span class="tag">Busy-day pricing is ${b.on ? 'on' : 'off'}</span><p class="small muted">The next 60 days. Brighter is more booked. An orange bar means the price ${b.on ? 'goes' : 'would go'} up that day: ${b.steps.map((s) => `+${num(s.pct)}% from ${num(s.at)}% booked`).join(', ')}.</p></header><div id="busy" class="chart"></div>${runs.length ? `<h3>${b.on ? 'Going up' : 'Would go up if you turn it on'}</h3>${runs.slice(0, 6).map(row).join('')}${runs.length > 6 ? `<details><summary>Show ${runs.length - 6} more</summary>${runs.slice(6).map(row).join('')}</details>` : ''}` : '<p class="none">No days are busy enough to change a price.</p>'}<p class="small muted">Turn it on or change the numbers on the rentals site: <a href="https://rentalsaroundtown.com/staff" target="_blank" rel="noopener noreferrer">Staff → Prices</a>.</p></section>`;
  }
  function requests(el) {
    const r = D.requests; const tile = (n, v, t) => `<section class="panel tile s3"><span class="small muted">${n}</span><span class="num">${v}</span><span class="small muted">${t}</span></section>`;
    el.innerHTML = `${tile('Requests', num(r.total), `in ${D.days} days`)}${tile('Waiting for an answer', num(r.waiting), 'still marked Inquiry')}${tile('Went on to rent', r.decided ? `${Math.round((r.won / r.decided) * 100)}%` : '–', r.decided ? `${r.won} of ${r.decided} decided` : 'none decided yet')}${r.revenue ? tile('Charged', money(r.revenue), 'on completed rentals') : tile('Usual time to answer', r.reply_hours == null ? '–' : r.reply_hours < 1 ? `${Math.round(r.reply_hours * 60)} min` : `${num(r.reply_hours)} hr`, 'from the request to the first step')}
      ${panel('s7', 'rDays', `Requests ${per()}`)}${panel('s5', 'rPie', 'Where they stand')}${busyHtml()}${panel('s4 half', 'rCars', 'Vehicles asked for')}${panel('s4 half', 'rPages', 'Which page they used')}${panel('s4', 'rLost', 'Why some didn’t rent')}
      <section class="panel"><header><h2>Every request</h2><div id="rStages" class="row pick"></div></header><input id="rFind" type="search" placeholder="Find a name, phone, email or vehicle" aria-label="Find a rental request" value="${esc(rFind)}"><div id="rList" class="cards"></div></section>`;
    const c = SITE.rentals.color; const b = buckets(r.days); Charts.columns($('#rDays'), { labels: b.map((x) => x.label), series: [{ name: 'Requests', color: c, values: b.map((x) => total(x, (d) => d.n)) }], title: 'Rental requests' });
    Charts.donut($('#rPie'), { parts: r.stages.map((s, i) => ({ name: s.name, n: s.n, color: STAGE[i] })), unit: 'requests', title: 'Rental requests by stage' });
    if (D.busy) Charts.strip($('#busy'), D.busy);
    Charts.bars($('#rCars'), { list: r.vehicles, color: c, empty: 'None in these days.' }); Charts.bars($('#rPages'), { list: r.pages, color: c, empty: 'None in these days.' }); Charts.bars($('#rLost'), { list: r.lost, color: c, empty: 'No reasons picked. Choose one on the rentals site’s Staff page when a request doesn’t rent.' });
    $('#rFind').oninput = (e) => { rFind = e.target.value; listRequests(); }; $('#rStages').onclick = (e) => { const x = e.target.closest('[data-s]'); if (x) { rStage = x.dataset.s; listRequests(); } }; listRequests();
  }
  function listRequests() {
    if (!Q || !$('#rList')) return; const q = rFind.trim().toLowerCase();
    $('#rStages').innerHTML = [['', 'All', Q.requests.length], ...Object.entries(Q.stages).map(([k, v]) => [k, v, Q.requests.filter((r) => r.stage === k).length])].map(([k, v, n]) => `<button data-s="${k}" aria-pressed="${k === rStage}">${v} ${n}</button>`).join('');
    const list = Q.requests.filter((r) => (!rStage || r.stage === rStage) && (!q || [r.name, r.phone, r.email, r.page, r.message, ...r.vehicles.map((v) => v.name)].join(' ').toLowerCase().includes(q)));
    const car = (v) => `<div>${esc(v.name)}${v.start ? ` <span class="muted">${day(v.start)}${v.end && v.end !== v.start ? ` to ${day(v.end)}` : ''}</span>` : v.days ? ` <span class="muted">${many(v.days, 'day')}</span>` : ''}${v.total ? `, ${money(v.total)}` : ''}</div>`; const tel = (p) => esc(p.replace(/[^\d+]/g, ''));
    $('#rList').innerHTML = list.slice(0, 200).map((r) => `<div class="req"><div class="row between"><b>${esc(r.name)}</b><span class="tag" style="background:var(--panel)">${esc(Q.stages[r.stage])}</span></div><div class="small muted">${time(r.at)}, ${esc(r.from)}${r.page ? `, ${esc(r.page)}` : ''}</div>
      ${r.phone || r.email ? `<p class="row small">${r.phone ? `<a href="tel:${tel(r.phone)}">Call ${esc(r.phone)}</a> <a href="sms:${tel(r.phone)}">Text</a>` : ''} ${r.email ? `<a href="mailto:${esc(r.email)}">Email ${esc(r.email)}</a>` : ''}</p>` : ''}${r.vehicles.map(car).join('')}${r.wants.length ? `<p class="row small">${r.wants.map((w) => `<span class="tag" style="background:var(--panel)">${esc(w)}</span>`).join('')}</p>` : ''}${r.lost ? `<p class="small muted">Didn’t rent: ${esc(r.lost)}</p>` : ''}${r.message ? `<p class="small" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(r.message)}</p>` : ''}</div>`).join('')
      + (list.length > 200 ? `<p class="muted">Showing the newest 200 of ${num(list.length)}. Search to find older ones.</p>` : '') || `<p class="none">${Q.problem ? `Bloom couldn’t read the rental requests: ${esc(Q.problem)}` : Q.requests.length ? 'Nothing matches that.' : 'No rental requests yet. They show up here by themselves.'}</p>`;
  }

  // ---------- CRM ----------
  let find = ''; const TOUCH = { call: 'Call', email: 'Email', text: 'Text', visit: 'Visit', meeting: 'Meeting', note: 'Note', stage: 'Stage' };
  const due = (l) => l.follow_up && l.follow_up <= C.today && !['customer', 'lost'].includes(l.stage);
  function empty() {
    const s = C.status || {}; if (s.problem) return `Bloom couldn’t read your shuttle website’s list: ${esc(s.problem)}`; const f = s.found || { demos: 0, prospects: 0 };
    return `${f.demos || f.prospects ? 'Everything here was removed.' : 'No businesses yet.'} Your shuttle website has ${many(f.demos, 'demo request')} and ${many(f.prospects, 'prospect')}${f.folder ? ` in ${esc(f.folder)}` : ''}. New ones show up here within a minute, or add one yourself.`;
  }
  function crm(el) {
    el.innerHTML = `<section class="panel"><header><h2>Businesses for your shuttle service</h2><button class="main" id="add">Add a business</button></header><input id="find" type="search" placeholder="Find a business, person, phone or city" aria-label="Find in the CRM" value="${esc(find)}"><p class="small muted">On a computer, drag a card to move it along. Tap one to log a call or set a follow-up.</p><div id="board"></div></section>`;
    $('#add').onclick = () => open(null); $('#find').oninput = (e) => { find = e.target.value; board(); }; board();
    const b = $('#board'); let drag = null;
    b.onclick = async (e) => { const x = e.target.closest('[data-id]'); if (x) try { open(await api(`/api/leads/${x.dataset.id}`)); } catch (err) { $('#when').textContent = err.message; } };
    b.ondragstart = (e) => { const x = e.target.closest('[data-id]'); if (x) { drag = x.dataset.id; e.dataTransfer.setData('text/plain', drag); e.dataTransfer.effectAllowed = 'move'; } };
    const over = (s) => b.querySelectorAll('.stage').forEach((x) => x.classList.toggle('over', x === s));
    b.ondragover = (e) => { const s = e.target.closest('.stage'); if (s && drag) { e.preventDefault(); over(s); } }; b.ondragend = () => { drag = null; over(null); };
    b.ondrop = async (e) => { const s = e.target.closest('.stage'); if (!s || !drag) return; e.preventDefault(); const id = drag; drag = null; over(null); try { await api(`/api/leads/${id}`, 'PUT', { stage: s.dataset.stage }); C = await api('/api/leads'); board(); rail(); } catch (err) { $('#when').textContent = err.message; } };
  }
  function board() {
    const el = $('#board'); if (!el || !C) return; const q = find.trim().toLowerCase(); const list = C.leads.filter((l) => !q || [l.business, l.contact, l.phone, l.email, l.city].join(' ').toLowerCase().includes(q));
    if (!list.length) { el.innerHTML = `<p class="none">${C.leads.length ? 'Nobody matches that.' : empty()}</p>`; return; }
    const card = (l) => `<button class="lead" draggable="true" data-id="${l.id}"><b>${esc(l.business)}</b>${[l.contact, l.city, l.vans && `${l.vans} ${String(l.vans).trim() === '1' ? 'van' : 'vans'}`].filter(Boolean).map((x) => `<br><span class="small muted">${esc(x)}</span>`).join('')}${l.follow_up ? `<br><span class="small ${due(l) ? 'down' : 'muted'}">Follow up ${l.follow_up === C.today ? 'today' : day(l.follow_up)}</span>` : ''}</button>`;
    el.innerHTML = `<div class="board">${Object.entries(C.stages).map(([k, v]) => { const x = list.filter((l) => l.stage === k); return `<div class="stage${x.length ? '' : ' empty'}" data-stage="${k}"><h3>${v}<span class="muted">${x.length}</span></h3>${x.map(card).join('')}</div>`; }).join('')}</div>`;
  }
  const inputs = (l = {}) => `<label>Business<input name="business" required maxlength="120" value="${esc(l.business)}"></label><label>Person<input name="contact" maxlength="100" value="${esc(l.contact)}"></label><label>Phone<input name="phone" type="tel" maxlength="40" value="${esc(l.phone)}"></label><label>Email<input name="email" type="email" maxlength="200" value="${esc(l.email)}"></label><label>City<input name="city" maxlength="80" value="${esc(l.city)}"></label><label>Vans<input name="vans" maxlength="20" value="${esc(l.vans)}"></label><label>Kind of business<select name="kind"><option value="">Not sure</option>${Object.entries(Messages.KIND).map(([k, [n]]) => `<option value="${k}"${k === l.kind ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Stage<select name="stage">${Object.entries(C.stages).map(([k, v]) => `<option value="${k}"${k === (l.stage || 'new') ? ' selected' : ''}>${v}</option>`).join('')}</select></label><label>Follow up on<input name="follow_up" type="date" value="${esc(l.follow_up)}"></label><label class="wide">About them<textarea name="about" maxlength="5000">${esc(l.about)}</textarea></label>`;
  function open(d) {
    const l = d ? d.lead : null; const dlg = $('#dlg');
    dlg.innerHTML = `<div class="row between"><h2 id="dlgName">${l ? esc(l.business) : 'Add a business'}</h2><button data-x>Close</button></div>${l ? `<p class="row small">${l.phone ? `<a href="tel:${esc(l.phone.replace(/[^\d+]/g, ''))}">Call ${esc(l.phone)}</a>` : ''} ${l.email ? `<a href="mailto:${esc(l.email)}">Email ${esc(l.email)}</a>` : ''} <span class="muted">${esc(l.source)}</span></p>
      <h3>Send a message</h3><div class="form"><label>Message<select id="mWhich">${Object.entries(Messages.LIST).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>How<select id="mHow"><option value="email">Email</option><option value="text">Text</option></select></label><label class="wide" id="mSubW">Subject<input id="mSub"></label><label class="wide">Words <span class="muted">(change anything)</span><textarea id="mBody" style="min-height:190px"></textarea></label><label>Your name in messages<input id="mMe" maxlength="80" value="${esc(P.me)}"></label><label>Remind me to follow up<select id="mWhen"><option value="2">In 2 days</option><option value="3" selected>In 3 days</option><option value="7">In a week</option><option value="30">In a month</option><option value="">Don’t remind me</option></select></label></div><p class="row"><a class="btn main" id="mOpen" style="text-decoration:none;display:inline-flex;align-items:center"></a><button id="mSent">I sent it</button><span class="say small" id="mSay" role="status"></span></p>
      <form id="logF"><h3>What happened?</h3><div class="form"><label>Kind<select name="kind">${C.touches.map((t) => `<option value="${t}">${TOUCH[t]}</option>`).join('')}</select></label><label class="wide">Notes<textarea name="text" maxlength="3000"></textarea></label></div><p><button class="main">Save to history</button></p></form>${d.history.length ? `<h3>History</h3>${d.history.map((h) => `<div class="hist"><span class="small muted">${TOUCH[h.kind] || 'Note'}, ${time(h.at)}</span>\n${esc(h.text)}</div>`).join('')}` : ''}<h3>Details</h3>` : ''}
      <form id="leadF" style="margin-top:.8rem"><div class="form">${inputs(l || {})}</div><p class="row between" style="margin-top:1rem"><button class="main">${l ? 'Save details' : 'Add business'}</button>${l ? '<button type="button" class="plain" data-del>Remove</button>' : ''}</p></form><p class="err" role="alert"></p>`;
    if (!dlg.open) dlg.showModal(); const say = (t) => { const e = $('.err', dlg); e.textContent = t; if (t) e.scrollIntoView({ block: 'nearest' }); };
    const run = async (fn) => { try { say(''); await fn(); C = await api('/api/leads'); board(); rail(); } catch (e) { say(e.message); } }; const data = (f) => Object.fromEntries(new FormData(f));
    $('[data-x]', dlg).onclick = () => dlg.close(); $('#leadF').onsubmit = (e) => { e.preventDefault(); const b = data(e.target); run(async () => { await api(l ? `/api/leads/${l.id}` : '/api/leads', l ? 'PUT' : 'POST', b); dlg.close(); }); };
    if (!l) return;
    // The message opens in the phone's or computer's own app; Bloom never sends anything itself.
    $('#mWhich').value = Messages.pick(l, d.history); $('#mHow').value = l.email || !l.phone ? 'email' : 'text'; const say2 = (t, bad) => { $('#mSay').textContent = t; $('#mSay').className = `say small${bad ? ' down' : ''}`; };
    const link = () => { const how = $('#mHow').value; const to = how === 'email' ? l.email : l.phone; const b = $('#mBody').value; $('#mSubW').hidden = how !== 'email'; $('#mOpen').textContent = how === 'email' ? 'Open in your email' : 'Open in your texts'; $('#mOpen').href = how === 'email' ? `mailto:${encodeURIComponent(to || '').replace('%40', '@')}?subject=${encodeURIComponent($('#mSub').value)}&body=${encodeURIComponent(b.replace(/\n/g, '\r\n'))}` : `sms:${(to || '').replace(/[^\d+]/g, '')}${/iPhone|iPad/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(b)}`; say2(to ? '' : `No ${how === 'email' ? 'email address' : 'phone number'} saved for them yet.`); };
    const write = () => { const m = Messages.fill($('#mWhich').value, $('#mHow').value, l, $('#mMe').value.trim()); $('#mSub').value = m.subject; $('#mBody').value = m.body; link(); }; write();
    $('#mWhich').onchange = $('#mHow').onchange = write; $('#mBody').oninput = $('#mSub').oninput = link;
    $('#mMe').onchange = () => { write(); api('/api/settings/me', 'PUT', { me: $('#mMe').value }).then((p) => { P = p; }).catch((e) => say2(e.message, true)); };
    $('#mOpen').onclick = (e) => { if (/\[your name\]/.test($('#mBody').value)) { e.preventDefault(); say2('Put your name in first.', true); $('#mMe').focus(); } else say2('Sent it? Press “I sent it” so Bloom remembers.'); };
    $('#mSent').onclick = () => run(async () => {
      const how = $('#mHow').value; const days2 = $('#mWhen').value; const change = {}; if (l.stage === 'new') change.stage = 'contacted'; if (days2) { const t = new Date(); t.setDate(t.getDate() + Number(days2)); change.follow_up = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
      await api(`/api/leads/${l.id}/log`, 'POST', { kind: how, text: `${how === 'email' ? `${$('#mSub').value}\n\n` : ''}${$('#mBody').value}` }); if (Object.keys(change).length) await api(`/api/leads/${l.id}`, 'PUT', change); dlg.close();
    });
    $('#logF').onsubmit = (e) => { e.preventDefault(); const b = data(e.target); run(async () => open(await api(`/api/leads/${l.id}/log`, 'POST', b))); };
    $('[data-del]', dlg).onclick = (e) => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Remove ${l.business}?`; return; } run(async () => { await api(`/api/leads/${l.id}`, 'DELETE'); dlg.close(); }); };
  }

  // ---------- the frame ----------
  function rail() {
    const n = { crm: C ? C.leads.filter((l) => due(l) || l.stage === 'new').length : 0, requests: Q ? Q.requests.filter((r) => r.stage === 'inquiry').length : 0 };
    $('#rail').innerHTML = `<svg class="mark" viewBox="-16 -17 32 34" aria-hidden="true"><g fill="#b794ff">${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cy="-9" rx="4" ry="7" transform="rotate(${a})"/>`).join('')}</g><circle r="4" fill="#e76624"/></svg>${TABS.filter((t) => t[1]).map(([k, v]) => `<button data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${svg(ICON[k])}${v}${n[k] ? `<i>${n[k]}</i>` : ''}</button>`).join('')}`;
  }
  function draw() {
    rail(); $('#title').textContent = TABS.find((t) => t[0] === tab)[2]; $('#range').hidden = ['crm', 'settings'].includes(tab); $('#gear').innerHTML = `${svg(ICON.settings)}<span>Settings</span>`; $('#gear').setAttribute('aria-pressed', tab === 'settings'); $('#range').innerHTML = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'Year']].map(([d, v]) => `<button data-d="${d}" aria-pressed="${d === days}">${v}</button>`).join('');
    if (!D || !C || !Q || !V || !P) return; Charts.hide(); const el = $('#view');
    ({ home, crm, requests, visits, settings, shuttle: (e) => website(e, 'shuttle'), rentals: (e) => website(e, 'rentals') })[tab](el);
    $('#health').innerHTML = D.health.map((h) => `<span class="${h.up ? 'up' : 'down'}">${h.up ? '✓' : '✕'} ${SITE[h.site].name} ${h.up ? 'is up' : 'isn’t answering'}</span>`).join(' ');
    $('#when').textContent = `${D.crm.problem ? `New demo requests couldn’t be collected: ${D.crm.problem}. ` : ''}Updated ${time(D.at)}. Refreshes every minute. Bloom ${D.version}.`;
  }
  const go = (t) => { tab = t; try { history.replaceState(null, '', `#${t}`); } catch { /* fine */ } draw(); scrollTo(0, 0); };
  // Typing or looking inside something open: don't redraw under them.
  const busy = () => $('#dlg').open || /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '') || !!$('#view details[open]') || !$('#tip').hidden || !!$('.board .over');
  async function load(quiet) {
    const mine = ++asked;
    try {
      const [d, c, q, f, v, p] = await Promise.all([api(`/api/numbers?days=${days}`), api('/api/leads'), api('/api/requests'), api('/api/feed'), api(`/api/visits?days=${days}`), api('/api/settings')]); if (mine !== asked) return;
      if (D && d.version !== D.version) { if (!busy()) location.reload(); return; } // Bloom updated itself: get the new page
      if (quiet && (busy() || tab === 'settings')) return; D = d; C = c; Q = q; F = f.feed; V = v; P = p; const y = scrollY; draw(); if (quiet) scrollTo(0, y);
    } catch (e) { if (mine === asked) $('#when').textContent = e.message; }
  }
  $('#gear').onclick = () => go('settings');
  $('#rail').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
  $('#range').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { days = Number(b.dataset.d); remember('days', days); $('#when').textContent = 'Loading…'; $('#range').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); load(); } };
  $('#view').addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go); const m = e.target.closest('[data-metric]'); if (m) { metric = m.dataset.metric; const y = scrollY; draw(); scrollTo(0, y); return; }
    const p = e.target.closest('[data-pick] button'); if (!p) return; const name = p.parentNode.dataset.pick; p.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === p));
    if (name === 'srcSite') { srcSite = p.dataset.v; drawSrc(); } else if (name === 'bloomSite') { bloomSite = p.dataset.v; opened = false; drawFlower(); } else if (name === 'now') { nowBy = p.dataset.v; drawNow(); } else if (name === 'vSite') { vSite = p.dataset.v; draw(); } else if (name === 'metric') { metric = p.dataset.v; const y = scrollY; draw(); scrollTo(0, y); }
  });
  let wide = innerWidth; let later; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; clearTimeout(later); later = setTimeout(() => { if (!busy()) draw(); }, 150); });
  setInterval(() => { if (!document.hidden) load(true); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D && Date.now() - new Date(D.at) > 50000) load(true); });
  draw(); load();
})();
