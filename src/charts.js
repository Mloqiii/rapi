// Small dependency-free SVG and HTML charts, with tooltips, keyboard access and a table for each.
import { axis, fmt, int, scale } from './words.js';

const NS = 'http://www.w3.org/2000/svg', SVG = new Set(['svg', 'path', 'line', 'circle', 'rect', 'text', 'g']);
export function h(tag, attrs = {}, ...kids) {
  const e = SVG.has(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
  return e;
}

const tip = document.body.appendChild(h('div', { id: 'tip', 'aria-hidden': 'true' }));
function showTip(x, y, title, rows) {
  tip.replaceChildren(h('strong', {}, title), ...rows.map((r) => h('div', {}, r)));
  tip.classList.add('on');
  const w = tip.offsetWidth, t = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + 'px';
  tip.style.top = (y - t - 12 < 8 ? y + 18 : y - t - 12) + 'px';
}
const hideTip = () => tip.classList.remove('on');
addEventListener('scroll', hideTip, { passive: true });

export function table(head, rows) {
  return h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Table' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, String(c ?? ''))))))));
}

/** Redraws a chart whenever its box changes width. */
function responsive(draw) {
  const host = h('div', { class: 'chart' });
  let last = 0;
  host.redraw = (w) => host.replaceChildren(draw((last = w)));
  new ResizeObserver(() => { const w = host.clientWidth; if (w && w !== last) host.redraw(w); }).observe(host);
  return host;
}

function frame(W, H, L, R, T, B, y, m, label) {
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': label });
  const Y = (v) => T + (H - T - B) * (1 - (v - y.lo) / (y.hi - y.lo));
  y.ticks.forEach((v) => svg.append(h('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v === 0 || v === y.lo ? 'var(--axis)' : 'var(--grid)' }), h('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axis(v, m))));
  return { svg, Y };
}

function line(c) {
  const { labels, values, m, n } = c, seen = values.filter((v) => v != null);
  return responsive((W) => {
    const H = 280, L = 54, R = 16, T = 26, B = 30, N = labels.length;
    const y = scale(m.agg === 'sum' ? Math.min(0, ...seen) : Math.min(...seen), Math.max(...seen));
    const { svg, Y } = frame(W, H, L, R, T, B, y, m, `${c.title}. ${c.says}`), X = (i) => L + ((W - L - R) * i) / (N - 1);
    svg.setAttribute('tabindex', 0);
    const every = Math.max(1, Math.ceil(N / Math.max(2, Math.floor((W - L) / 92))));
    for (let i = 0; i < N; i += every) if (i === 0 || X(N - 1) - X(i) > 40 || i === N - 1) svg.append(h('text', { x: X(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === N - 1 ? 'end' : 'middle' }, labels[i]));
    const path = (a, b) => { let d = '', pen = false; for (let i = a; i <= b; i++) { if (values[i] == null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(values[i]).toFixed(1)}`; pen = true; } return d; };
    const solid = c.dashFrom ?? N - 1;
    const stroke = { fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    if (y.lo === 0 && values.every((v) => v != null)) svg.append(h('path', { d: `${path(0, solid)}L${X(solid).toFixed(1)} ${Y(0)}L${X(0)} ${Y(0)}z`, fill: 'var(--s1)', 'fill-opacity': 0.12 }));
    svg.append(h('path', { d: path(0, solid), ...stroke }));
    c.marks.forEach((i, k) => {
      const low = k && Y(values[i]) < H - B - 24, s = fmt(values[i], m, { short: true }), side = Math.min(X(i) - L, W - R - X(i)) < 30 ? (X(i) < W / 2 ? 'start' : 'end') : 'middle';
      svg.append(h('circle', { cx: X(i), cy: Y(values[i]), r: 5, fill: 'var(--s1)', stroke: 'var(--surface)', 'stroke-width': 2 }), h('text', { x: X(i), y: Y(values[i]) + (low ? 21 : -11), 'text-anchor': side, class: 'mark' }, s));
    });
    if (solid < N - 1) svg.append(h('path', { d: path(solid, N - 1), ...stroke, 'stroke-dasharray': '3 5' }));
    if (N <= 40) values.forEach((v, i) => { if (v != null && values[i - 1] == null && values[i + 1] == null) svg.append(h('circle', { cx: X(i), cy: Y(v), r: 4, fill: 'var(--s1)' })); });
    const cur = svg.appendChild(h('g'));
    let at = N - 1;
    const move = (i, x, yy) => {
      at = Math.max(0, Math.min(N - 1, i));
      const v = values[at];
      cur.replaceChildren(h('line', { x1: X(at), x2: X(at), y1: T, y2: H - B, stroke: 'var(--axis)' }), ...(v == null ? [] : [h('circle', { cx: X(at), cy: Y(v), r: 5, fill: 'var(--s1)', stroke: 'var(--surface)', 'stroke-width': 2 })]));
      showTip(x, yy, labels[at], [fmt(v, m), `${int(n[at])} rows`, ...(solid < N - 1 && at > solid ? ['Only partly covered by the data'] : [])]);
    };
    const key = () => { const r = svg.getBoundingClientRect(); move(at, r.left + X(at), r.top + 30); };
    svg.onpointermove = (e) => move(Math.round(((e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R)) * (N - 1)), e.clientX, e.clientY);
    svg.onpointerleave = svg.onblur = () => { cur.replaceChildren(); hideTip(); };
    svg.onfocus = () => svg.matches(':focus-visible') && key();
    svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); at = Math.max(0, Math.min(N - 1, at + d)); key(); } };
    return svg;
  });
}

function bars(c) {
  const max = Math.max(0, ...c.items.map((i) => i.value)), min = Math.min(0, ...c.items.map((i) => i.value)), span = max - min || 1, zero = (-min / span) * 100;
  return h('div', { class: 'bars' }, c.items.map((i) => {
    const w = (Math.abs(i.value) / span) * 100, neg = i.value < 0, share = c.total > 0 && min === 0 ? `, ${((i.value / c.total) * 100).toFixed(1)}% of the total` : '';
    const row = h('div', { class: 'bar' }, h('span', { class: 'l' }, i.name), h('span', { class: 't' }, h('span', { class: 'f' + (neg ? ' neg' : '') + (i.other ? ' other' : ''), style: `left:${neg ? zero - w : zero}%;width:max(2px,${w}%)` })), h('b', {}, fmt(i.value, c.m, { short: true })));
    row.onpointermove = (e) => showTip(e.clientX, e.clientY, i.name, [fmt(i.value, c.m) + share, `${int(i.n)} rows`]);
    row.onpointerleave = hideTip;
    return row;
  }));
}

function hist(c) {
  const bins = [...c.bins.map((b) => ({ ...b, label: `${fmt(b.from, c.m)} to ${fmt(b.to, c.m)}` })), ...(c.above ? [{ n: c.above, label: `${fmt(c.aboveFrom, c.m)} or more, up to ${fmt(c.max, c.m)}`, over: true }] : [])];
  return responsive((W) => {
    const H = 240, L = 54, R = 10, T = 12, B = 30, y = scale(0, Math.max(...bins.map((b) => b.n)));
    const { svg, Y } = frame(W, H, L, R, T, B, y, null, `${c.title}. ${c.says}`), step = (W - L - R) / bins.length;
    const every = Math.ceil(64 / step);
    bins.forEach((b, i) => {
      const x = L + i * step, w = Math.max(1, step - 2), top = Y(b.n), base = Y(0), r = Math.min(4, w / 2, base - top);
      if (b.n) svg.append(h('path', { d: `M${x + 1} ${base}V${top + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${base}z`, fill: b.over ? 'var(--mute)' : 'var(--s1)' }));
      if (b.over) svg.append(h('text', { x: W - R, y: H - 6, 'text-anchor': 'end' }, `${axis(c.aboveFrom, c.m)}+`));
      else if (i % every === 0 && (!c.above || x < W - R - 90)) svg.append(h('text', { x: x + 1, y: H - 6, 'text-anchor': i ? 'middle' : 'start' }, axis(b.from, c.m)));
      const hit = h('rect', { x, y: T, width: step, height: H - T - B, fill: 'transparent' });
      hit.onpointermove = (e) => showTip(e.clientX, e.clientY, b.label, [`${int(b.n)} rows`]);
      hit.onpointerleave = hideTip;
      svg.append(hit);
    });
    return svg;
  });
}

function scatter(c) {
  const xs = c.points.map((p) => p[0]), ys = c.points.map((p) => p[1]);
  // Trim the axis at the 99th percentile when a few extreme points would squash the rest
  const cap = (v) => { const s = [...v].sort((a, b) => a - b), q = s[Math.floor(s.length * 0.99)], hi = s.at(-1); return hi > q + (q - s[0]) ? q : hi; };
  const mx = cap(xs), my = cap(ys), shown = c.points.filter(([a, b]) => a <= mx && b <= my), hidden = c.points.length - shown.length;
  return h('div', {}, responsive((W) => {
    const H = 280, L = 54, R = 16, T = 12, B = 46, y = scale(Math.min(...ys), my), x = scale(Math.min(...xs), mx, Math.max(2, Math.floor(W / 130)));
    const { svg, Y } = frame(W, H, L, R, T, B, y, c.y, `${c.title}. ${c.says}`), X = (v) => L + ((W - L - R) * (v - x.lo)) / (x.hi - x.lo);
    x.ticks.forEach((v, i) => svg.append(h('text', { x: X(v), y: H - 24, 'text-anchor': i === x.ticks.length - 1 ? 'end' : 'middle' }, axis(v, c.x))));
    svg.append(h('text', { x: (L + W - R) / 2, y: H - 5, 'text-anchor': 'middle' }, c.x.name));
    shown.forEach(([a, b]) => svg.append(h('circle', { cx: X(a), cy: Y(b), r: 4, fill: 'var(--s1)', 'fill-opacity': 0.45 })));
    svg.onpointermove = (e) => {
      const r = svg.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      let best, d = 400;
      for (const p of shown) { const k = (X(p[0]) - px) ** 2 + (Y(p[1]) - py) ** 2; if (k < d) { d = k; best = p; } }
      best ? showTip(e.clientX, e.clientY, `${c.x.name}: ${fmt(best[0], c.x)}`, [`${c.y.name}: ${fmt(best[1], c.y)}`]) : hideTip();
    };
    svg.onpointerleave = hideTip;
    return svg;
  }), h('p', { class: 'small' }, `Up and down: ${c.y.name}. Each dot is one row${c.points.length < c.n ? `, showing ${int(shown.length)} of ${int(c.n)}` : ''}.${hidden && c.points.length >= c.n ? ` ${int(hidden)} extreme ${hidden === 1 ? 'row is' : 'rows are'} outside the view.` : ''}`));
}

const tables = {
  line: (c) => table(['Period', c.title, 'Rows'], c.labels.map((l, i) => [l, fmt(c.values[i], c.m), int(c.n[i])])),
  bars: (c) => table([c.cat, c.title, 'Rows'], c.items.map((i) => [i.name, fmt(i.value, c.m), int(i.n)])),
  hist: (c) => table(['Range', 'Rows'], [...c.bins.map((b) => [`${fmt(b.from, c.m)} to ${fmt(b.to, c.m)}`, int(b.n)]), ...(c.above ? [[`${fmt(c.aboveFrom, c.m)} or more`, int(c.above)]] : [])]),
  scatter: (c) => table([c.x.name, c.y.name], c.points.slice(0, 50).map((p) => [fmt(p[0], c.x), fmt(p[1], c.y)])),
};

/** A small picture of a chart, to recognise it by. */
export function thumb(c) {
  const W = 132, H = 72, P = 8, w = W - 2 * P, b = H - P, svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'thumb', 'aria-hidden': 'true' });
  const up = (v, lo, hi) => b - ((v - lo) / (hi - lo || 1)) * (H - 2 * P);
  if (c.type === 'line') {
    const seen = c.values.map((v, i) => [v, i]).filter(([v]) => v != null), vs = seen.map((x) => x[0]), lo = c.m.agg === 'sum' ? Math.min(0, ...vs) : Math.min(...vs), hi = Math.max(...vs);
    svg.append(h('path', { d: seen.map(([v, i], k) => `${k ? 'L' : 'M'}${(P + (w * i) / (c.values.length - 1)).toFixed(1)} ${up(v, lo, hi).toFixed(1)}`).join(''), fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  } else if (c.type === 'bars') {
    const items = c.items.slice(0, 5), max = Math.max(...items.map((i) => Math.abs(i.value))) || 1, step = (H - 2 * P) / items.length;
    items.forEach((i, k) => svg.append(h('rect', { x: P, y: P + k * step + 1, width: Math.max(2, (w * Math.abs(i.value)) / max), height: Math.min(12, step - 2), rx: 2, fill: 'currentColor' })));
  } else if (c.type === 'hist') {
    const max = Math.max(...c.bins.map((x) => x.n)), step = w / c.bins.length;
    c.bins.forEach((x, i) => svg.append(h('rect', { x: P + i * step, y: up(x.n, 0, max), width: Math.max(1, step - 1.5), height: b - up(x.n, 0, max), fill: 'currentColor' })));
  } else {
    const few = c.points.filter((_, i) => i % Math.ceil(c.points.length / 70) === 0), [x, y] = [0, 1].map((k) => few.map((p) => p[k])), [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    few.forEach((p) => svg.append(h('circle', { cx: P + (w * (p[0] - x0)) / (x1 - x0 || 1), cy: up(p[1], y0, y1), r: 2.2, fill: 'currentColor', 'fill-opacity': 0.55 })));
  }
  return svg;
}

export function chartCard(c) {
  const more = h('details', {}, h('summary', {}, c.type === 'scatter' ? 'Show the first 50 dots as a table' : 'Show as a table'));
  more.ontoggle = () => { if (more.open && more.childElementCount === 1) more.append(tables[c.type](c)); };
  return h('article', { tabindex: -1, class: 'card' + (c.wide ? ' wide' : '') }, h('h3', {}, c.title), h('p', { class: 'says' }, c.says), { line, bars, hist, scatter }[c.type](c), more);
}
