// Bloom's charts, drawn as SVG. Each takes an element and data, fills it, and shows the numbers on hover or tap.
const Charts = (() => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const num = (n) => Number(n || 0).toLocaleString([], { maximumFractionDigits: 1 });
  const day = (d, o = { month: 'short', day: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString([], o);
  const key = (c) => `<span class="key" style="--c:${c}"></span>`;
  const tip = document.createElement('div'); tip.id = 'tip'; tip.hidden = true; document.body.append(tip);
  function show(e, html) { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth; const h = tip.offsetHeight; tip.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, e.clientX + (e.clientX > innerWidth / 2 ? -w - 16 : 16)))}px`; tip.style.top = `${Math.max(6, Math.min(innerHeight - h - 6, e.clientY - h - 12))}px`; }
  const hide = () => { tip.hidden = true; };
  addEventListener('scroll', hide, { passive: true, capture: true });
  // Marks with data-i show tips[i] and stand out from the rest.
  function hover(el, tips) {
    const off = () => { hide(); el.classList.remove('on'); el.querySelectorAll('.hot').forEach((x) => x.classList.remove('hot')); };
    const on = (e) => { const m = e.target.closest('[data-i]'); off(); if (!m || !el.contains(m)) return; el.classList.add('on'); el.querySelectorAll(`.mk[data-i="${m.dataset.i}"]`).forEach((x) => x.classList.add('hot')); show(e, tips[m.dataset.i]); };
    el.onpointermove = on; el.onpointerdown = on; el.onpointerleave = off;
  }
  function scale(max) { const raw = Math.max(4, max) / 4; const p = 10 ** Math.floor(Math.log10(raw)); const step = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((x) => x >= raw)); return { step, top: Math.ceil(Math.max(4, max) / step) * step }; }
  const none = (el, text) => { el.innerHTML = `<p class="none">${text}</p>`; el.onpointermove = el.onpointerdown = null; };
  function frame(W, H, max, L = 38, B = 26, T = 14, R = 10) {
    const { step, top } = scale(max); const y = (v) => T + (1 - v / top) * (H - T - B); let g = '';
    for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`;
    return { g, y, L, R, T, B, base: y(0) };
  }
  const top4 = (x, y, w, h, r) => { r = Math.min(r, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
  let id = 0;

  // Lines with a soft fill, over days. series: [{ name, color, values }] (null = not counted yet)
  function area(el, { labels, series, H = 300, title = '' }) {
    if (!series.some((s) => s.values.some((v) => v != null))) return none(el, 'Nothing counted in these days yet.');
    const W = Math.max(280, el.clientWidth); const n = labels.length; const f = frame(W, H, Math.max(...series.flatMap((s) => s.values)));
    const x = (i) => f.L + (n === 1 ? 0 : (i * (W - f.L - f.R)) / (n - 1)); const every = Math.ceil(n / Math.max(3, Math.floor(W / 90))); let body = '';
    labels.forEach((l, i) => { if ((n - 1 - i) % every === 0 && x(i) > f.L + 16) body += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${esc(l)}</text>`; });
    for (const s of series) {
      const p = s.values.map((v, i) => (v == null ? null : [x(i), f.y(v)])).filter(Boolean); if (!p.length) continue; const g = `g${++id}`; const line = p.map((q) => q.map((c) => c.toFixed(1)).join(',')).join('L'); const [ex, ey] = p[p.length - 1];
      body += `<defs><linearGradient id="${g}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".34"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>${p.length > 1 ? `<path d="M${line}L${ex.toFixed(1)},${f.base}L${p[0][0].toFixed(1)},${f.base}Z" fill="url(#${g})"/><path d="M${line}" fill="none" stroke="${s.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>` : ''}<circle cx="${ex}" cy="${ey}" r="4.5" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`;
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(title)}">${f.g}${body}<g class="hov"></g></svg>`; const hov = el.querySelector('.hov');
    el.onpointermove = el.onpointerdown = (e) => {
      const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - el.getBoundingClientRect().left - f.L) / (W - f.L - f.R)) * (n - 1)))); const has = series.filter((s) => s.values[i] != null);
      hov.innerHTML = `<line class="hair" x1="${x(i)}" x2="${x(i)}" y1="${f.T}" y2="${f.base}"/>${has.map((s) => `<circle cx="${x(i)}" cy="${f.y(s.values[i])}" r="5" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`).join('')}`;
      show(e, `<b>${esc(labels[i])}</b>${has.map((s) => `<div><span>${key(s.color)}${esc(s.name)}</span><b>${num(s.values[i])}</b></div>`).join('') || '<div>Not counted yet</div>'}`);
    };
    el.onpointerleave = () => { hov.innerHTML = ''; hide(); };
  }
  // Bars standing up; more than one series is stacked. notes: a line under the number in the tip
  function columns(el, { labels, series, H = 250, title = '', values = false, notes = [], unit = '', empty = 'Nothing here for these days yet.' }) {
    const tot = labels.map((_, i) => series.reduce((t, s) => t + (s.values[i] || 0), 0)); if (!tot.some(Boolean)) return none(el, empty);
    const W = Math.max(260, el.clientWidth); const n = labels.length; const two = values && (W - 48) / n < Math.max(...labels.map((l) => l.length)) * 6.6 + 12; const f = frame(W, H, Math.max(...tot), 38, two ? 38 : 26, values ? 24 : 14); const slot = (W - f.L - f.R) / n; const w = Math.max(3, Math.min(values ? 54 : 24, slot * 0.66)); const longest = Math.max(...labels.map((l) => String(l).length)) * 6.6 + 12; const every = values && slot >= 44 ? 1 : Math.max(1, Math.ceil(longest / slot)); let body = '';
    labels.forEach((l, i) => {
      const x = f.L + slot * i + (slot - w) / 2; let up = 0; const last = series.map((s) => s.values[i] || 0).findLastIndex((v) => v > 0);
      series.forEach((s, k) => { const v = s.values[i] || 0; if (!v) return; const y0 = f.y(up); up += v; const y1 = f.y(up); const h = Math.max(1.5, y0 - y1 - (k < last ? 2 : 0)); const y = y0 - h; const c = Array.isArray(s.color) ? s.color[i] : s.color; body += `<path class="mk" data-i="${i}" fill="${c}" d="${k === last ? top4(x, y, w, h, 4) : `M${x},${y}h${w}v${h}h${-w}Z`}"/>`; });
      if (values) body += `<text class="val" x="${x + w / 2}" y="${f.y(tot[i]) - 7}" text-anchor="middle">${num(tot[i])}${unit}</text>`;
      if ((n - 1 - i) % every === 0) { const at = two ? l.indexOf(' ') : -1; const mid = (x + w / 2).toFixed(1); body += two ? `<text text-anchor="middle" style="font-size:10.5px" y="${H - 20}"><tspan x="${mid}">${esc(at < 0 ? l : l.slice(0, at))}</tspan>${at < 0 ? '' : `<tspan x="${mid}" dy="13">${esc(l.slice(at + 1))}</tspan>`}</text>` : `<text x="${mid}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`; }
      body += `<rect class="hit" data-i="${i}" x="${f.L + slot * i}" y="${f.T}" width="${slot}" height="${H - f.T}"/>`;
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(title)}">${f.g}${body}</svg>`;
    hover(el, labels.map((l, i) => `<b>${esc(l)}</b>${series.filter((s) => s.values[i]).map((s) => `<div><span>${series.length > 1 ? key(s.color) : ''}${esc(s.name)}</span><b>${num(s.values[i])}${unit}</b></div>`).join('') || '<div>Nothing</div>'}${notes[i] ? `<div class="muted">${esc(notes[i])}</div>` : ''}`));
  }
  // A ring split into shares, with its list beside it. parts: [{ name, n, color }]
  function donut(el, { parts, unit = '', title = '' }) {
    const list = parts.filter((p) => p.n); const all = list.reduce((t, p) => t + p.n, 0); if (!all) return none(el, 'Nothing counted in these days yet.');
    const R = 90; const r = 60; let at = -Math.PI / 2; const pt = (a, q) => `${(Math.cos(a) * q).toFixed(2)},${(Math.sin(a) * q).toFixed(2)}`;
    const arcs = list.map((p, i) => { const turn = (p.n / all) * Math.PI * 2; const a = at; at += turn; if (list.length === 1) return `<path class="mk" data-i="0" fill="${p.color}" fill-rule="evenodd" d="M${R},0A${R},${R} 0 1 1 ${-R},0A${R},${R} 0 1 1 ${R},0ZM${r},0A${r},${r} 0 1 0 ${-r},0A${r},${r} 0 1 0 ${r},0Z"/>`; const big = turn > Math.PI ? 1 : 0; return `<path class="mk" data-i="${i}" fill="${p.color}" stroke="var(--panel)" stroke-width="2" d="M${pt(a, R)}A${R},${R} 0 ${big} 1 ${pt(at, R)}L${pt(at, r)}A${r},${r} 0 ${big} 0 ${pt(a, r)}Z"/>`; }).join('');
    const share = (p) => { const s = (p.n / all) * 100; return s < 1 ? 'under 1%' : `${Math.round(s)}%`; };
    el.innerHTML = `<div class="donut"><svg viewBox="-92 -92 184 184" role="img" aria-label="${esc(title)}">${arcs}<text class="mid" y="${unit ? 4 : 9}" text-anchor="middle">${num(all)}</text>${unit ? `<text y="22" text-anchor="middle">${esc(unit)}</text>` : ''}</svg><ul>${list.map((p, i) => `<li data-i="${i}">${key(p.color)}<span>${esc(p.name)}</span><b>${num(p.n)}</b></li>`).join('')}</ul></div>`;
    hover(el, list.map((p) => `<b>${esc(p.name)}</b><div><span>${num(p.n)} ${esc(unit)}</span><b>${share(p)}</b></div>`));
  }
  const clock = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
  // The bloom: 24 petals, one an hour, midnight at the top. Longer means busier (by area, so it doesn't exaggerate).
  function bloom(el, { series, title = '', open = false }) {
    const tot = Array.from({ length: 24 }, (_, h) => series.reduce((t, s) => t + s.values[h], 0)); const max = Math.max(1, ...tot); const some = tot.some(Boolean);
    const r0 = 26; const len = (v) => (v ? 14 + Math.sqrt(v / max) * 92 : 0); const w = (r) => Math.max(3, r * 0.125);
    const petal = (a, b) => { const m = a + (b - a) * 0.66; return `M0,${-a}C${w(m) * 0.9},${-a - (b - a) * 0.25} ${w(m) * 1.25},${-m} 0,${-b}C${-w(m) * 1.25},${-m} ${-w(m) * 0.9},${-a - (b - a) * 0.25} 0,${-a}Z`; };
    let body = [0.25, 1].map((q) => `<circle r="${r0 + 14 + Math.sqrt(q) * 92}" fill="none" class="grid"/>`).join('');
    for (let h = 0; h < 24; h++) {
      const turn = `rotate(${h * 15})`; body += `<g transform="${turn}"><path d="${petal(r0, r0 + 106)}" fill="#ffffff08"/>`; const L = len(tot[h]);
      if (L) { const inner = series[0].values[h] / tot[h]; body += `<g class="petal" style="animation-delay:${h * 28}ms"><path class="mk" data-i="${h}" d="${petal(r0, r0 + L)}" fill="${inner >= 1 || series.length === 1 ? series[0].color : series[1].color}"/>${inner > 0 && inner < 1 ? `<path class="mk" data-i="${h}" d="${petal(r0, r0 + L * Math.sqrt(inner))}" fill="${series[0].color}"/>` : ''}</g>`; }
      body += `<path class="hit" data-i="${h}" d="M0,0L-19,-140L19,-140Z"/></g>`;
      if (h % 6 === 0) { const a = (h * 15 * Math.PI) / 180; body += `<text x="${Math.sin(a) * 148}" y="${-Math.cos(a) * 148 + 4}" text-anchor="${h === 6 ? 'start' : h === 18 ? 'end' : 'middle'}">${h === 0 ? 'Midnight' : h === 12 ? 'Noon' : clock(h)}</text>`; }
    }
    const best = tot.indexOf(Math.max(...tot));
    el.classList.toggle('open', open); el.innerHTML = `<svg viewBox="-196 -164 392 328" style="max-height:360px" role="img" aria-label="${esc(title)}">${body}<circle r="${r0 - 4}" fill="var(--lift)"/><text class="val" y="5" text-anchor="middle">${some ? clock(best) : ''}</text></svg>`;
    hover(el, tot.map((t, h) => `<b>${clock(h)} to ${clock((h + 1) % 24)}</b>${series.map((s) => `<div><span>${key(s.color)}${esc(s.name)}</span><b>${num(s.values[h])}</b></div>`).join('')}`));
  }
  // Weekday by hour: darker is quieter.
  function heat(el, { grid, title = '' }) {
    const W = Math.max(280, el.clientWidth); const L = 40; const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']; const cw = (W - L) / 24; const ch = Math.min(34, Math.max(22, cw)); const H = ch * 7 + 24; const max = Math.max(1, ...grid.flat()); const ramp = ['#2a1a44', '#3f2a68', '#57399a', '#7350c4', '#9477e6', '#bda6ff']; const tips = []; let body = '';
    grid.forEach((r, d) => { body += `<text x="0" y="${d * ch + ch / 2 + 4}">${names[d]}</text>`; r.forEach((v, h) => { body += `<rect class="mk" data-i="${tips.length}" x="${L + h * cw + 1}" y="${d * ch + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${v ? ramp[Math.min(5, 1 + Math.floor((v / max) * 4.99))] : ramp[0]}"/>`; tips.push(`<b>${names[d]}, ${clock(h)}</b><div>${num(v)} pages viewed</div>`); }); });
    for (let h = 0; h < 24; h += W < 520 ? 6 : 3) body += `<text x="${L + h * cw + 1}" y="${H - 6}">${clock(h)}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(title)}">${body}</svg>`; hover(el, tips);
  }
  // One row per vehicle, one square per day: brighter is more booked. A bar above a square: the price goes up that day.
  function strip(el, { list, cars, on }) {
    if (!cars.length) return none(el, 'No vehicles are counted yet. Set how many of each you own on the rentals site’s Calendar page.');
    const W = Math.max(280, el.clientWidth); const narrow = W < 720; const L = narrow ? 0 : 210; const per = narrow ? 30 : 60; const rows = Math.ceil(list.length / per); const cw = (W - L) / per; const ch = Math.min(26, Math.max(18, cw * 1.25)); const ramp = ['#2a1a44', '#3f2a68', '#57399a', '#7350c4', '#9477e6', '#bda6ff']; const tips = []; let y = 0; let body = '';
    for (const c of cars) {
      const name = `${c.name}${c.own ? ` (${c.own})` : ''}`; if (narrow) { body += `<text class="val" x="0" y="${y + 14}">${esc(name)}</text>`; y += 22; } else body += `<text class="val" x="0" y="${y + ch / 2 + 9}">${esc(name.length > 28 ? `${name.slice(0, 27)}…` : name)}</text>`;
      c.days.forEach((d, i) => { const x = L + (i % per) * cw; const top = y + 5 + Math.floor(i / per) * (ch + 7); if (d.up) body += `<rect x="${x + 1}" y="${top - 4}" width="${cw - 2}" height="3" rx="1.5" fill="#e76624"/>`; body += `<rect class="mk" data-i="${tips.length}" x="${x + 1}" y="${top}" width="${cw - 2}" height="${ch}" rx="3" fill="${d.booked ? ramp[Math.min(5, 1 + Math.floor(d.booked / 25))] : ramp[0]}"/>`; tips.push(`<b>${day(list[i], { weekday: 'short', month: 'short', day: 'numeric' })}</b><div>${esc(c.name)}</div><div><span>Booked</span><b>${d.booked}%</b></div>${d.up ? `<div><span>${on ? 'Price goes up' : 'Would go up'}</span><b>${d.up}%</b></div>` : ''}`); });
      y += rows * (ch + 7) + (narrow ? 10 : 6);
    }
    for (let i = 0; i < per - 3; i += 7) if (L + i * cw + 44 < W) body += `<text x="${L + i * cw + 1}" y="${y + 14}">${day(list[i])}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${y + 20}" height="${y + 20}" role="img" aria-label="How booked each vehicle is over the next 60 days">${body}</svg>`; hover(el, tips);
  }
  // A small line with no axes, for a tile.
  function spark(values, color) {
    const v = values.map((x) => x || 0); const max = Math.max(1, ...v); const p = v.map((q, i) => `${((i * 200) / Math.max(1, v.length - 1)).toFixed(1)},${(40 - (q / max) * 34).toFixed(1)}`).join('L');
    return `<svg viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true"><path d="M${p}L200,44L0,44Z" fill="${color}" opacity=".16"/><path d="M${p}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }
  function bars(el, { list, color, empty = 'Nothing counted in these days yet.', show: top = 7 }) {
    if (!list.some((r) => r.n)) return none(el, empty); const most = Math.max(...list.map((r) => r.n));
    const one = (r) => `<div class="bar" style="--c:${color}"><span>${esc(r.name)}${r.on ? ` <small>on ${esc(r.on)}</small>` : ''}</span><b>${num(r.n)}</b><i style="--w:${(r.n / most) * 100}%"></i></div>`;
    el.innerHTML = list.slice(0, top).map(one).join('') + (list.length > top ? `<details><summary>Show ${list.length - top} more</summary>${list.slice(top).map(one).join('')}</details>` : '');
  }
  // A ring that fills as you get closer. pace: where you'd be if the month went evenly (a small mark).
  function ring({ now, goal, pace, color, label }) {
    const share = Math.min(1, now / goal); const R = 52; const len = 2 * Math.PI * R; const a = pace * 2 * Math.PI; const done = now >= goal;
    return `<svg viewBox="-66 -66 132 132" role="img" aria-label="${esc(label)}: ${num(now)} of ${num(goal)}"><circle r="${R}" fill="none" stroke="var(--lift)" stroke-width="12"/>${share ? `<circle r="${R}" fill="none" stroke="${done ? '#0aac23' : color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(share * len).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90)"/>` : ''}<line x1="${Math.sin(a) * 43}" y1="${-Math.cos(a) * 43}" x2="${Math.sin(a) * 61}" y2="${-Math.cos(a) * 61}" stroke="var(--ink)" stroke-width="2"/><text class="mid" y="5" text-anchor="middle">${num(now)}</text><text y="23" text-anchor="middle">of ${num(goal)}</text></svg>`;
  }
  // Streams from left to right: rows of [left, middle, right] with a count. cols: [{ title, items: [{ key, name, color }] }]
  function flow(el, { cols, rows, title = '' }) {
    if (!rows.length) return none(el, 'No visits followed in these days yet.');
    const small = el.clientWidth < 560; if (small && cols.length === 3) { cols = [cols[0], cols[2]]; rows = rows.map((r) => ({ at: [r.at[0], r.at[2]], n: r.n })); } const end = cols.length - 1; const W = Math.max(300, el.clientWidth); const total = rows.reduce((t, r) => t + r.n, 0); const gap = 16; const top = 30; const most = Math.max(...cols.map((c, i) => c.items.filter((x) => rows.some((r) => r.at[i] === x.key)).length)); const H = Math.max(300, most * 58) + top; const w = 12; const xs = cols.map((_, i) => ((W - w) * i) / end);
    const nodes = cols.map((c, i) => { const items = c.items.map((x) => ({ ...x, n: rows.filter((r) => r.at[i] === x.key).reduce((t, r) => t + r.n, 0) })).filter((x) => x.n); const room = H - top - gap * (items.length - 1); let y = top; return Object.fromEntries(items.map((x) => { const h = Math.max(3, (x.n / total) * room); const o = { ...x, x: xs[i], y, h, out: y, in: y }; y += h + gap; return [x.key, o]; })); });
    const tips = []; let links = ''; let marks = '';
    for (let i = 0; i < end; i++) for (const a of Object.values(nodes[i])) for (const b of Object.values(nodes[i + 1])) {
      const n = rows.filter((r) => r.at[i] === a.key && r.at[i + 1] === b.key).reduce((t, r) => t + r.n, 0); if (!n) continue; const ha = (n / a.n) * a.h; const hb = (n / b.n) * b.h; const x1 = a.x + w; const x2 = b.x; const m = (x1 + x2) / 2; const p = (v) => v.toFixed(1);
      links += `<path class="mk" data-i="${tips.length}" fill="${(i ? b : a).color}" fill-opacity=".38" d="M${p(x1)},${p(a.out)}C${p(m)},${p(a.out)} ${p(m)},${p(b.in)} ${p(x2)},${p(b.in)}V${p(b.in + hb)}C${p(m)},${p(b.in + hb)} ${p(m)},${p(a.out + ha)} ${p(x1)},${p(a.out + ha)}Z"/>`; tips.push(`<b>${esc(a.name)} to ${esc(b.name)}</b><div>${num(n)} visit${n === 1 ? '' : 's'}</div>`); a.out += ha; b.in += hb;
    }
    nodes.forEach((col, i) => { marks += `<text x="${i === end ? W : xs[i]}" y="14" text-anchor="${i === end ? 'end' : 'start'}">${esc(cols[i].title)}</text>`; for (const o of Object.values(col)) { const cut = small && o.name.length > 17 ? `${o.name.slice(0, 16)}…` : o.name; marks += `<rect x="${o.x}" y="${o.y}" width="${w}" height="${o.h}" rx="3" fill="${o.color}"/><text class="val halo" style="font-size:${small ? 11.5 : 13}px" x="${i === end ? o.x - 7 : o.x + w + 7}" y="${o.y + o.h / 2 + 4}" text-anchor="${i === end ? 'end' : 'start'}">${esc(cut)} ${num(o.n)}</text>`; } });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(title)}">${links}${marks}</svg>`; hover(el, tips);
  }
  return { strip, ring, flow, area, columns, donut, bloom, heat, spark, bars, esc, num, day, key, clock, hide };
})();
