// Works out what each column is for, then computes every number the dashboard, summary and plan use.

const DAY = 864e5;
const LOWER_IS_BETTER = /cost|expense|spend|churn|attrition|complain|defect|return|refund|cancel|\blate\b|delay|default|\bloss|error|wait|downtime|absen|turnover rate|readmi|risk|debt|fraud|accident|injur|death|emission|waste|overdue|exited|\bleft\b/i;
const HIGHER_IS_BETTER = /revenue|sales|profit|margin|rating|score|satisf|units|qty|quantity|orders|amount|total|income|conver|paid|attend|retention|growth|visits|bookings/i;
const ADDS_UP = /betrag|umsatz|jualan|montant|importe|amount|total|sales|revenue|profit|cost|expense|spend|qty|quantity|units|count|orders|income|budget|fee|volume|visits|clicks|impressions|donation|payment|hours|minutes|tax|jumlah|no\.? of|number of/i;
const AVERAGES = /price|rate|ratio|score|rating|age\b|average|avg|mean|per\b|percent|%|margin|duration|temperature|weight|height|index|balance|salary|discount|tenure|credit|limit|bmi/i;
const PRIORITY = [/revenue|net sales/i, /\bsales\b|total (amount|price|sales|value)/i, /total|amount|jumlah/i, /profit/i, /value|income|spend|payment|fee/i, /qty|quantity|units|orders|visits/i];

export const countMeasure = { id: '#rows', name: 'Number of rows', agg: 'sum', unit: '', currency: null, good: 1, goodKnown: false, rows: true };

export function describe(table) {
  const { n, columns } = table, dates = [], measures = [], cats = [];
  for (const c of columns) {
    const have = n - c.missing;
    if (!have) continue;
    if (c.kind === 'date') { dates.push({ col: c, score: (/order|transaction|invoice|sale|visit|date$/i.test(c.name) ? 1 : 0) - (/birth|dob|expir|due|updated/i.test(c.name) ? 2 : 0) + have / n }); continue; }
    if (c.kind === 'number') {
      let lo = Infinity, hi = -Infinity, whole = true;
      const few = new Set();
      for (const v of c.values) { if (Number.isNaN(v)) continue; if (v < lo) lo = v; if (v > hi) hi = v; if (v % 1) whole = false; if (few.size < 13) few.add(v); }
      if (/\byear\b|tahun/i.test(c.name) && whole && lo >= 1900 && hi <= 2100) {
        if (few.size > 1) dates.push({ col: { name: c.name, format: 'year', values: c.values.map((v) => Date.UTC(v, 0, 1)) }, score: -0.5 });
        continue;
      }
      if (/latitude|longitude|\blat\b|\blon\b|\blng\b/i.test(c.name) || lo === hi) continue;
      if (whole && lo === 0 && hi === 1) { measures.push(rate(c, c.name, c.values)); continue; }
      const agg = c.unit === '%' || AVERAGES.test(c.name) && !/^total|total$/i.test(c.name) ? 'mean' : ADDS_UP.test(c.name) ? 'sum' : 'mean';
      measures.push({ id: c.name, name: c.name.replace(/\s*\((rm|myr|usd|sgd|eur|gbp|[$€£¥%])\)$/i, ''), col: c, values: usable(c, table), agg, unit: c.unit, currency: c.currency, ...goal(c.name) });
      if (whole && few.size <= 12 && lo >= 0 && /rating|score|grade|level|tier|stars|quarter|size/i.test(c.name)) {
        const list = [...few].sort((a, b) => a - b);
        cats.push({ name: c.name, dict: list.map(String), codes: Int32Array.from(c.values, (v) => (Number.isNaN(v) ? -1 : list.indexOf(v))), ordered: true, own: c.name, outcome: true });
      }
      continue;
    }
    const k = c.dict.length;
    if (k === 2 && c.dict.includes('Yes') && c.dict.includes('No')) {
      const yes = c.dict.indexOf('Yes');
      measures.push(rate(c, c.name, Float64Array.from(c.codes, (x) => (x < 0 ? NaN : x === yes ? 1 : 0))));
      cats.push({ name: c.name, dict: c.dict, codes: c.codes, own: measures.at(-1).id, outcome: measures.at(-1).goodKnown });
    } else if (!c.isCurrency && k >= 2 && k <= 200 && k <= Math.max(2, have * 0.5) && !(c.idName && k > 60)) cats.push({ name: c.name, dict: c.dict, codes: c.codes });
  }
  dates.sort((a, b) => b.score - a.score);
  const rank = (m) => { const i = PRIORITY.findIndex((p) => p.test(m.name)); return (m.agg === 'sum' ? 0 : 20) + (m.rate ? (m.goodKnown ? -5 : 5) : m.goodKnown ? 0 : 5) + (i < 0 ? 10 : i); };
  measures.sort((a, b) => rank(a) - rank(b));
  dropDerivedPairs(measures);
  return { dates: dates.map((d) => d.col), measures: [...measures, countMeasure], cats };
}

function goal(name) {
  const down = LOWER_IS_BETTER.test(name), up = HIGHER_IS_BETTER.test(name);
  return { good: down ? -1 : 1, goodKnown: down || up };
}
function rate(c, name, values) {
  return { id: `${name} rate`, name: /rate$/i.test(name) ? name : `${name} rate`, label: name.replace(/\?$/, ''), col: c, values: values.map((v) => v * 100), agg: 'mean', unit: '%', currency: null, rate: true, ...goal(name) };
}
/** Hides values in other currencies, so a total never mixes them. */
function usable(c, table) {
  if (!c.currencyCol) return c.values;
  const cc = table.columns.find((x) => x.name === c.currencyCol);
  return c.values.map((v, i) => { const code = cc.codes[i] < 0 ? '' : cc.dict[cc.codes[i]].toUpperCase(); return (code === 'RM' ? 'MYR' : code) === c.currency ? v : NaN; });
}
/** Marks measures that are one another multiplied, such as total = quantity x price. Their link is arithmetic, not a finding. */
function dropDerivedPairs(ms) {
  const real = ms.filter((m) => !m.rate).slice(0, 8);
  const linked = (a, b) => { (a.linked ??= new Set()).add(b.id); (b.linked ??= new Set()).add(a.id); };
  for (const c of real) for (const a of real) for (const b of real) {
    if (a === c || b === c || a.id >= b.id) continue;
    let seen = 0, near = 0;
    const step = Math.max(1, Math.floor(c.values.length / 300));
    for (let i = 0; i < c.values.length; i += step) {
      const x = a.values[i], y = b.values[i], z = c.values[i];
      if (Number.isNaN(x + y + z)) continue;
      seen++;
      const close = (v) => Math.abs(z - v) <= Math.abs(z) * 0.35 && Math.abs(z) > 1; // allows discounts and tax
      if (close(x * y) || Math.abs(z - (x - y)) < 0.02 || Math.abs(z - (x + y)) < 0.02) near++;
    }
    if (seen >= 5 && near > seen * 0.8) { linked(a, c); linked(b, c); }
  }
}

// ---------- Periods ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const GRAINS = {
  day: { one: 'day', many: 'days', window: 7, start: (t) => Math.floor(t / DAY) * DAY, next: (t) => t + DAY, label: (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; } },
  week: { one: 'week', many: 'weeks', window: 4, start: (t) => { const d = Math.floor(t / DAY); return (d - ((((d + 3) % 7) + 7) % 7)) * DAY; }, next: (t) => t + 7 * DAY, label: (t) => 'week of ' + GRAINS.day.label(t) },
  month: { one: 'month', many: 'months', window: 3, start: (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }, next: (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }, label: (t) => { const d = new Date(t); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; } },
  quarter: { one: 'quarter', many: 'quarters', window: 1, start: (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); }, next: (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1); }, label: (t) => { const d = new Date(t); return `Q${d.getUTCMonth() / 3 + 1} ${d.getUTCFullYear()}`; } },
  year: { one: 'year', many: 'years', window: 1, start: (t) => Date.UTC(new Date(t).getUTCFullYear(), 0, 1), next: (t) => Date.UTC(new Date(t).getUTCFullYear() + 1, 0, 1), label: (t) => String(new Date(t).getUTCFullYear()) },
};
function pickGrain(lo, hi, format) {
  const days = (hi - lo) / DAY;
  if (format === 'year' || days > 365 * 12) return 'year';
  if (days > 365 * 5) return 'quarter';
  if (format === 'month' || days > 180) return 'month';
  return days > 45 ? 'week' : 'day';
}

export const dayLabel = GRAINS.day.label;

// ---------- One pass per question ----------
function rowsFor(table, roles, f) {
  const { n } = table, date = roles.dates[0], keep = new Int32Array(n);
  const cats = Object.entries(f.cats ?? {}).map(([name, value]) => { const c = roles.cats.find((x) => x.name === name); return c && [c.codes, c.dict.indexOf(value)]; }).filter(Boolean);
  let m = 0;
  outer: for (let i = 0; i < n; i++) {
    if (f.skipFlagged && table.flags[i]) continue;
    if (date && (f.from || f.to)) { const t = date.values[i]; if (Number.isNaN(t) || (f.from && t < f.from) || (f.to && t >= f.to + DAY)) continue; }
    for (const [codes, want] of cats) if (codes[i] !== want) continue outer;
    keep[m++] = i;
  }
  return keep.subarray(0, m);
}

const at = (m) => (m.rows ? () => 1 : (i) => m.values[i]);

function stats(m, idx) {
  const get = at(m);
  let n = 0, sum = 0, sq = 0, lo = Infinity, hi = -Infinity;
  for (const i of idx) { const v = get(i); if (v !== v) continue; n++; const d = v - (n > 1 ? sum / (n - 1) : 0); sum += v; sq += d * (v - sum / n); if (v < lo) lo = v; if (v > hi) hi = v; }
  return { n, sum, mean: n ? sum / n : NaN, sd: n > 1 ? Math.sqrt(sq / (n - 1)) : 0, lo, hi, value: n ? (m.agg === 'sum' ? sum : sum / n) : NaN };
}

function groups(m, cat, idx) {
  const get = at(m), k = cat.dict.length, n = new Int32Array(k), sum = new Float64Array(k), sq = new Float64Array(k);
  let blank = 0;
  for (const i of idx) { const v = get(i), c = cat.codes[i]; if (v !== v) continue; if (c < 0) { blank += m.agg === 'sum' ? v : 1; continue; } n[c]++; const d = v - (n[c] > 1 ? sum[c] / (n[c] - 1) : 0); sum[c] += v; sq[c] += d * (v - sum[c] / n[c]); }
  const items = [];
  for (let c = 0; c < k; c++) if (n[c]) items.push({ name: cat.dict[c], n: n[c], sum: sum[c], mean: sum[c] / n[c], sd: n[c] > 1 ? Math.sqrt(sq[c] / (n[c] - 1)) : 0, value: m.agg === 'sum' ? sum[c] : sum[c] / n[c] });
  if (cat.ordered) return { items, blank };
  return { items: items.sort((a, b) => b.value - a.value), blank };
}

function trend(m, date, idx) {
  let lo = Infinity, hi = -Infinity;
  for (const i of idx) { const t = date.values[i]; if (t < lo) lo = t; if (t > hi) hi = t; }
  if (!(hi > lo)) return null;
  const key = pickGrain(lo, hi, date.format), g = GRAINS[key], starts = [];
  for (let t = g.start(lo); t <= hi; t = g.next(t)) starts.push(t);
  if (starts.length < 2) return null;
  const pos = new Map(starts.map((t, i) => [t, i])), sum = new Float64Array(starts.length), n = new Int32Array(starts.length), get = at(m);
  const periodOf = new Int32Array(idx.length).fill(-1), cache = new Map();
  idx.forEach((i, j) => {
    const t = date.values[i];
    if (t !== t) return;
    const day = Math.floor(t / DAY);
    let p = cache.get(day);
    if (p === undefined) cache.set(day, (p = pos.get(g.start(t))));
    periodOf[j] = p;
    const v = get(i);
    if (v === v) { sum[p] += v; n[p]++; }
  });
  // The first and last period may only be partly covered. Comparing them with full ones would mislead.
  const slack = { day: 0, week: 1, month: 3, quarter: 8, year: 20 }[key] * DAY;
  const byPeriod = date.format === 'year' || date.format === 'month';
  const firstFull = byPeriod || lo - starts[0] <= slack ? 0 : 1;
  const lastFull = byPeriod || g.next(starts.at(-1)) - DAY - hi <= slack ? starts.length - 1 : starts.length - 2;
  return {
    grain: key, starts, labels: starts.map((t) => (key === 'week' ? GRAINS.day.label(t) : g.label(t))), n: [...n],
    values: starts.map((_, p) => (m.agg === 'sum' ? sum[p] : n[p] ? sum[p] / n[p] : null)),
    firstFull, lastFull, partialLast: lastFull < starts.length - 1, partialFirst: firstFull > 0, periodOf,
  };
}

/**
 * How big a change is compared with the noise in the rows behind it. Around 3 or more is unlikely to be chance.
 * For totals the number of rows also varies by luck, unless both sides have the same number, as in a table of monthly figures.
 */
function signal(m, a, b) {
  const noise = (x, y) => {
    const mean = x.sum / x.n, spread = Math.max(0, x.sq / x.n - mean * mean);
    return m.agg === 'sum' ? x.n * spread + (x.n === y.n ? 0 : x.n * mean * mean) : spread / x.n;
  };
  const value = (x) => (m.agg === 'sum' ? x.sum : x.sum / x.n), diff = Math.abs(value(b) - value(a));
  return diff < 1e-9 * Math.abs(value(a)) ? 0 : diff / Math.sqrt(noise(a, b) + noise(b, a));
}

/** Recent full periods against the same periods a year earlier when there is enough history, otherwise the ones just before. */
function compare(t, m, idx) {
  if (!t) return null;
  const g = GRAINS[t.grain], full = t.lastFull - t.firstFull + 1;
  let w = g.window, gap = w, yearAgo = false;
  const perYear = { month: 12, quarter: 4, week: 52 }[t.grain];
  if (perYear && full >= perYear + w) { gap = perYear; yearAgo = true; } else if (full < 2 * w) { w = gap = Math.floor(full / 2); }
  if (w < 1) return null;
  const end = t.lastFull, now = [end - w + 1, end], base = [end - gap - w + 1, end - gap];
  const get = at(m), acc = [{ sum: 0, n: 0, sq: 0 }, { sum: 0, n: 0, sq: 0 }];
  const side = (p) => (p >= now[0] && p <= now[1] ? 1 : p >= base[0] && p <= base[1] ? 0 : -1);
  idx.forEach((i, j) => { const s = side(t.periodOf[j]); if (s < 0) return; const v = get(i); if (v === v) { acc[s].sum += v; acc[s].n++; acc[s].sq += v * v; } });
  if (!acc[0].n || !acc[1].n) return null;
  const val = (a) => (m.agg === 'sum' ? a.sum : a.sum / a.n);
  const was = val(acc[0]), is = val(acc[1]);
  // The same number of rows on both sides suggests a table of totals. Its noise is the swing from one period to the next.
  const steadyRows = m.agg === 'sum' && acc[0].n === acc[1].n && w >= 3;
  const swing = ([a, b]) => { const v = t.values.slice(a, b + 1), mean = v.reduce((x, y) => x + y, 0) / w; return v.reduce((x, y) => x + (y - mean) ** 2, 0) / (w - 1); };
  const steady = steadyRows && is !== was ? Math.abs(is - was) / Math.sqrt(w * (swing(now) + swing(base))) : 0;
  const name = ([a, b]) => (a === b ? t.labels[a] : `${t.labels[a]} to ${t.labels[b]}`);
  return { was, is, clear: (steadyRows ? steady : signal(m, ...acc)) >= 2.5, change: is - was, pct: was > 0 ? (is / was - 1) * 100 : null, w, yearAgo, now: name(now), base: name(base), side, nowN: acc[1].n, baseN: acc[0].n, grain: t.grain };
}

function drivers(m, cat, idx, t, cmp) {
  const k = cat.dict.length, s = [new Float64Array(k), new Float64Array(k)], q = [new Float64Array(k), new Float64Array(k)], n = [new Int32Array(k), new Int32Array(k)], get = at(m);
  idx.forEach((i, j) => { const x = cmp.side(t.periodOf[j]), c = cat.codes[i], v = get(i); if (x < 0 || c < 0 || v !== v) return; s[x][c] += v; q[x][c] += v * v; n[x][c]++; });
  return cat.dict.map((name, c) => {
    const was = m.agg === 'sum' ? s[0][c] : s[0][c] / n[0][c], is = m.agg === 'sum' ? s[1][c] : s[1][c] / n[1][c];
    const side = (x) => ({ sum: s[x][c], sq: q[x][c], n: n[x][c] || 1 });
    return { cat: cat.name, name, was, is, change: is - was, clear: signal(m, side(0), side(1)) >= 3, n: Math.max(n[0][c], n[1][c]) };
  }).filter((d) => d.change === d.change);
}

export function histogram(m, idx) {
  const get = at(m), v = [];
  for (const i of idx) { const x = get(i); if (x === x) v.push(x); }
  if (v.length < 5) return null;
  const s = Float64Array.from(v).sort(), q = (p) => s[Math.round((s.length - 1) * p)];
  let lo = s[0], hi = s.at(-1), cut = false;
  if (lo === hi) return null;
  const p99 = q(0.99);
  if (hi > p99 + (p99 - lo) * 0.5 && p99 > lo) { hi = p99; cut = true; }
  const raw = (hi - lo) / 14, p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].find((x) => x * p >= raw) * p;
  if (s.every((x) => x % 1 === 0)) step = Math.max(1, Math.round(step));
  const from = Math.floor(lo / step) * step, count = Math.max(1, Math.ceil((hi - from) / step + 1e-9) + (hi % step === 0 && !cut ? 1 : 0));
  const bins = Array.from({ length: Math.min(count, 60) }, (_, i) => ({ from: +(from + i * step).toPrecision(12), to: +(from + (i + 1) * step).toPrecision(12), n: 0 }));
  let above = 0;
  for (const x of s) { const b = Math.floor((x - from) / step + 1e-9); if (b < bins.length) bins[Math.max(0, b)].n++; else above++; }
  while (bins.length > 1 && !bins.at(-1).n) bins.pop();
  const total = s.reduce((a, x) => a + x, 0), top = Math.max(1, Math.round(s.length * 0.1));
  let topSum = 0;
  for (let i = s.length - top; i < s.length; i++) topSum += s[i];
  return { bins, above, aboveFrom: bins.at(-1).to, max: s.at(-1), median: (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2, q1: q(0.25), q3: q(0.75), p90: s[s.length - top], n: s.length, mean: total / s.length, topShare: s[0] >= 0 && total > 0 ? topSum / total : null, topCount: top };
}

function ranks(v) {
  const order = Array.from(v.keys()).sort((a, b) => v[a] - v[b]), r = new Float64Array(v.length);
  for (let i = 0; i < order.length;) { let j = i; while (j + 1 < order.length && v[order[j + 1]] === v[order[i]]) j++; for (let k = i; k <= j; k++) r[order[k]] = (i + j) / 2; i = j + 1; }
  return r;
}
function pearson(a, b) {
  const n = a.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += a[i]; y += b[i]; } x /= n; y /= n;
  let xy = 0, xx = 0, yy = 0; for (let i = 0; i < n; i++) { const p = a[i] - x, q = b[i] - y; xy += p * q; xx += p * p; yy += q * q; }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}
/** Rank correlation, so a few extreme values cannot create a link. Uses an even sample on big files. */
function relationship(ms, main, idx) {
  const list = ms.filter((m) => !m.rows && !m.rate).slice(0, 8);
  if (list.length < 2 || idx.length < 30) return null;
  const step = Math.max(1, Math.ceil(idx.length / 20000));
  let best = null;
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    if (list[a].linked?.has(list[b].id)) continue;
    const x = [], y = [], id = [];
    for (let j = 0; j < idx.length; j += step) { const i = idx[j], p = list[a].values[i], q = list[b].values[i]; if (p === p && q === q) { x.push(p); y.push(q); id.push(i); } }
    if (x.length < 30) continue;
    const r = pearson(ranks(x), ranks(y)), score = Math.abs(r) + (list[a].id === main.id || list[b].id === main.id ? 0.05 : 0);
    if (!best || score > best.score) best = { score, r, x: list[a], y: list[b], xs: x, ys: y, n: x.length };
  }
  if (!best) return null;
  // Results go on the vertical axis. A cost is something you choose, so it goes on the horizontal one
  if (main.good < 0 ? best.y.id === main.id : best.x.id === main.id) [best.x, best.y, best.xs, best.ys] = [best.y, best.x, best.ys, best.xs];
  const every = Math.max(1, Math.ceil(best.n / 600)), points = [];
  for (let i = 0; i < best.n; i += every) points.push([best.xs[i], best.ys[i]]);
  return { x: best.x, y: best.y, r: best.r, n: best.n, strong: Math.abs(best.r) >= 0.3, points };
}

/** Groups whose average differs from everyone else by more than chance would explain. */
function gaps(m, cat, idx) {
  const { items } = groups(m, cat, idx), all = items.reduce((a, g) => ({ n: a.n + g.n, sum: a.sum + g.sum }), { n: 0, sum: 0 });
  const total = items.reduce((a, g) => a + g.n * (g.sd ** 2 + g.mean ** 2), 0);
  return items.map((g) => {
    const n = all.n - g.n, mean = (all.sum - g.sum) / n, sd = Math.sqrt(Math.max(0, (total - g.n * (g.sd ** 2 + g.mean ** 2)) / n - mean ** 2));
    const t = (g.mean - mean) / Math.sqrt(g.sd ** 2 / g.n + sd ** 2 / n);
    return { m, cat: cat.name, name: g.name, n: g.n, mean: g.mean, rest: mean, t, rel: mean ? (g.mean - mean) / Math.abs(mean) : 0, share: g.n / all.n };
  }).filter((g) => g.n >= 30 && all.n - g.n >= 30 && Math.abs(g.t) >= 4 && Math.abs(g.rel) >= 0.1 && Number.isFinite(g.t));
}

export function compute(table, roles, f = {}) {
  const idx = rowsFor(table, roles, f), m0 = roles.measures.find((x) => x.id === f.measure) ?? roles.measures[0];
  const good = f.good ?? m0.good, m = { ...m0, good, goodKnown: m0.goodKnown || f.good != null };
  const all = stats(m, idx), date = roles.dates[0];
  let t = date && idx.length ? trend(m, date, idx) : null;
  const cmp = compare(t, m, idx);

  const groupsOk = roles.cats.filter((c) => !c.outcome); // results such as a rating are measured, not grouped by
  const breakdowns = (groupsOk.length ? groupsOk : roles.cats).filter((c) => !(f.cats && c.name in f.cats) && c.own !== m.id).map((cat) => {
    const g = groups(m, cat, idx), k = g.items.length;
    if (k < 2) return null;
    let score;
    if (m.agg === 'sum') { const tot = g.items.reduce((a, x) => a + Math.max(0, x.value), 0) || 1; score = g.items.reduce((a, x) => a + (Math.max(0, x.value) / tot - 1 / k) ** 2, 0) + (k <= 12 ? 0.05 : 0); }
    else score = (g.items.reduce((a, x) => a + x.n * (x.mean - all.mean) ** 2, 0) / (all.n * all.sd ** 2 || 1)) - (k - 1) / all.n;
    if (/product|categor|region|state|store|branch|outlet|channel|segment|department|type|country|city/i.test(cat.name)) score += 0.1; // the groups people can act on come first
    return { cat: cat.name, ordered: !!cat.ordered, k, score, ...g };
  }).filter(Boolean).sort((a, b) => b.score - a.score);

  const change = cmp ? groupsOk.filter((c) => c.own !== m.id && c.dict.length <= 60 && !(f.cats && c.name in f.cats)).flatMap((c) => drivers(m, c, idx, t, cmp)) : [];
  const others = roles.measures.filter((x) => !x.rows && x.id !== m.id);
  const averages = [...(m.agg === 'mean' ? [m] : []), ...others.filter((x) => x.agg === 'mean' && x.goodKnown).slice(0, 4)];
  const uneven = averages.flatMap((x) => groupsOk.filter((c) => c.own !== x.id && c.dict.length <= 60 && c.name !== x.col?.name).flatMap((c) => gaps(x, c, idx))).sort((a, b) => Math.abs(b.t) - Math.abs(a.t)).slice(0, 30);

  // Months that lead every year on record. Needs two full years.
  let season = null;
  if (t?.grain === 'month' && m.agg === 'sum') {
    const years = new Map();
    for (let p = t.firstFull; p <= t.lastFull; p++) { const d = new Date(t.starts[p]), y = d.getUTCFullYear(); if (!years.has(y)) years.set(y, []); years.get(y).push([d.getUTCMonth(), t.values[p]]); }
    const full = [...years].filter(([, v]) => v.length === 12);
    if (full.length >= 2) {
      const share = Array(12).fill(0), top = full.map(([, v]) => [...v].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]));
      full.forEach(([, v]) => { const tot = v.reduce((a, x) => a + x[1], 0) || 1; v.forEach(([mo, x]) => (share[mo] += x / tot / full.length)); });
      const best = share.indexOf(Math.max(...share));
      if (top.every((l) => l.includes(best)) && share[best] > 1.2 / 12) season = { month: best, lift: (share[best] * 12 - 1) * 100, years: full.map(([y]) => y) };
    }
  }

  const hist = histogram(m.rows ? roles.measures.find((x) => !x.rows && !x.rate) ?? m : m.rate ? others.find((x) => !x.rate) ?? m : m, idx);
  const histOf = m.rows || m.rate ? (m.rows ? roles.measures.find((x) => !x.rows && !x.rate) : others.find((x) => !x.rate)) : m;
  let lo = Infinity, hi = -Infinity, undated = 0;
  if (date) for (const i of idx) { const v = date.values[i]; if (v !== v) undated++; else { if (v < lo) lo = v; if (v > hi) hi = v; } }
  let flagged = 0;
  for (const i of idx) flagged += table.flags[i];
  const without = flagged ? stats(m, idx.filter((i) => !table.flags[i])).value : null;
  if (t) t = { ...t, periodOf: undefined };
  return {
    rows: idx.length, of: table.n, measure: m, all, date: date && hi >= lo ? { name: date.name, lo, hi, undated, format: date.format } : null, trend: t, cmp: cmp && { ...cmp, side: undefined },
    breakdowns, change, uneven, season, hist: histOf ? hist : null, histOf, link: relationship(roles.measures, m, idx), flagged, without,
    others: others.slice(0, 3).map((x) => ({ m: x, s: stats(x, idx) })),
  };
}
