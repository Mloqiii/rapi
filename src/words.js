// Turns computed numbers into plain English. Every sentence is a template filled with figures from the data.
import { GRAINS, dayLabel } from './analyse.js';

const SIGNS = { MYR: 'RM ', USD: '$', SGD: 'S$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', IDR: 'Rp ', AUD: 'A$' };
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const int = (n) => Math.round(n).toLocaleString('en');
const count = (n, one, many = one + 's') => `${int(n)} ${n === 1 ? one : many}`;

export function fmt(v, m = {}, { short = false } = {}) {
  if (v == null || Number.isNaN(v)) return 'no data';
  const a = Math.abs(v), sign = v < 0 ? '-' : '';
  let s;
  if (short && a >= 1e4) { const [d, u] = a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : [1e3, 'K']; s = (a / d).toLocaleString('en', { maximumFractionDigits: a / d >= 100 ? 0 : 1 }) + u; }
  else s = a.toLocaleString('en', a >= 1000 || a % 1 === 0 ? { maximumFractionDigits: 0 } : m.currency ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: a >= 10 || (m.unit === '%' && a >= 1) ? 1 : a >= 1 ? 2 : 3 });
  if (m.unit === '%') return `${sign}${s}%`;
  return sign + (m.currency ? SIGNS[m.currency] ?? m.currency + ' ' : '') + s + (m.unit ? ' ' + m.unit : '');
}
/** Round axis steps for a chart. */
export function scale(lo, hi, want = 4) {
  if (lo === hi) { lo = Math.min(0, lo); hi = hi || 1; }
  const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw * 0.999) * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, ticks = [];
  for (let v = a; v <= b + step / 1e6; v += step) ticks.push(+v.toPrecision(12));
  return { lo: a, hi: b, ticks };
}
export const axis = (v, m) => fmt(v, { unit: m?.unit === '%' ? '%' : '' }, { short: true });
export const pct = (v) => { const a = Math.abs(v); return `${a < 10 && a % 1 ? a.toFixed(1) : int(a)}%`; };
const share = (x) => pct(x * 100);
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** "total sales" or "average rating" */
export const title = (m) => (m.rows ? 'Number of rows' : m.rate ? `Share marked ${m.label}` : m.agg === 'sum' ? (/^total/i.test(m.name) ? m.name : `Total ${lower(m.name)}`) : /^(average|avg|mean)/i.test(m.name) ? m.name : `Average ${lower(m.name)}`);
const the = (m) => (m.rate ? `the share marked ${m.label}` : lower(title(m)));
const dates = (d) => (d.format === 'year' ? `${GRAINS.year.label(d.lo)} to ${GRAINS.year.label(d.hi)}` : d.format === 'month' ? `${GRAINS.month.label(d.lo)} to ${GRAINS.month.label(d.hi)}` : `${dayLabel(d.lo)} to ${dayLabel(d.hi)}`);
const moved = (c, m) => (m.unit === '%' ? `${fmt(Math.abs(c.is - c.was), {})} percentage points` : c.pct == null ? fmt(Math.abs(c.change), m) : pct(c.pct));
const flat = (c, m) => !c.clear || (m.unit === '%' ? Math.abs(c.change) < 0.5 : c.pct != null && Math.abs(c.pct) < 2);

function entity(table) {
  if (!table.key) return null;
  const s = table.key.replace(/\b(id|no|num|number|code|ref|reference|uuid)\b\.?/gi, '').trim().toLowerCase();
  return s && s.length < 25 ? s : null;
}

/** The dashboard: which charts to show, each with a sentence on what it says. */
export function charts(a, roles) {
  const m = a.measure, out = [];
  if (a.trend) {
    const t = a.trend, vals = t.values.map((v, i) => [v, i]).filter(([v, i]) => v != null && i >= t.firstFull && i <= t.lastFull);
    const hi = vals.reduce((x, y) => (y[0] > x[0] ? y : x), vals[0] ?? [NaN, 0]), lo = vals.reduce((x, y) => (y[0] < x[0] ? y : x), vals[0] ?? [NaN, 0]);
    const says = vals.length > 1 ? `The highest full ${GRAINS[t.grain].one} was ${t.labels[hi[1]]} (${fmt(hi[0], m)}) and the lowest was ${t.labels[lo[1]]} (${fmt(lo[0], m)}).` : 'There are too few full periods to see a pattern.';
    const part = [t.partialFirst && t.labels[0], t.partialLast && t.labels.at(-1)].filter(Boolean);
    out.push({ type: 'line', title: `${title(m)} by ${GRAINS[t.grain].one}`, says: says + (part.length ? ` ${list(part)} ${part.length > 1 ? 'are' : 'is'} only partly covered by the data, so ${part.length > 1 ? 'they are' : 'it is'} left out of comparisons.` : ''), labels: t.labels, values: t.values, n: t.n, m, marks: vals.length > 2 && hi[1] !== lo[1] ? [hi[1], lo[1]] : [], dashFrom: t.partialLast ? t.lastFull : null, wide: true });
  }
  a.breakdowns.slice(0, 4).forEach((b) => {
    const items = b.items.slice(0, b.ordered ? 12 : 10), rest = b.items.slice(items.length);
    const total = b.items.reduce((s, x) => s + x.sum, 0) + (m.agg === 'sum' ? b.blank : 0);
    const by = b.ordered ? [...b.items].sort((x, y) => y.value - x.value) : b.items;
    const says = m.agg === 'sum' && total > 0 && by.at(-1).value >= 0
      ? `${by[0].name} makes up ${share(by[0].value / total)} of the total${by.length > 2 ? `, followed by ${by[1].name} with ${share(by[1].value / total)}` : ''}.`
      : `${by[0].name} is highest at ${fmt(by[0].value, m)} and ${by.at(-1).name} is lowest at ${fmt(by.at(-1).value, m)}.`;
    if (rest.length && m.agg === 'sum') items.push({ name: `${rest.length} others`, value: rest.reduce((s, x) => s + x.value, 0), n: rest.reduce((s, x) => s + x.n, 0), other: true });
    const hidden = rest.length && m.agg !== 'sum' ? ` The chart shows the top ${items.length} of ${b.items.length}.` : '';
    out.push({ type: 'bars', title: `${title(m)} by ${lower(b.cat)}`, says: says + hidden, items: items.map(({ name, value, n, other }) => ({ name, value, n, other })), total: m.agg === 'sum' ? total : null, m, cat: b.cat });
  });
  if (a.hist) {
    const h = a.hist, x = a.histOf;
    const skew = h.median && h.mean / h.median > 1.25 ? ` A few large values pull the average up to ${fmt(h.mean, x)}, so the middle value is the better guide to a typical row.` : '';
    out.push({ type: 'hist', title: `How ${lower(x.name)} is spread out`, says: `Half of all rows fall between ${fmt(h.q1, x)} and ${fmt(h.q3, x)}. The middle value is ${fmt(h.median, x)}.${skew}`, ...h, m: x });
  }
  if (a.link) {
    const { r, x, y } = a.link;
    const size = Math.abs(r) >= 0.7 ? 'strongly' : Math.abs(r) >= 0.5 ? 'clearly' : 'somewhat';
    const says = a.link.strong ? `When ${lower(x.name)} is higher, ${lower(y.name)} tends to be ${size} ${r > 0 ? 'higher too' : 'lower'}. This shows a link, not a cause.` : `There is little or no link between ${lower(x.name)} and ${lower(y.name)}.`;
    out.push({ type: 'scatter', title: `${x.name} and ${lower(y.name)}`, says, points: a.link.points, x, y, r, n: a.link.n });
  }
  return out;
}

export function kpis(a, table) {
  const m = a.measure, c = a.cmp, out = [];
  out.push({ label: title(m), value: fmt(a.all.value, m, { short: true }), full: fmt(a.all.value, m) });
  if (c) out.push({ label: `${c.now} compared with ${c.base}`, value: flat(c, m) ? 'No clear change' : `${c.change > 0 ? 'Up' : 'Down'} ${moved(c, m)}`, tone: flat(c, m) || !m.goodKnown ? '' : Math.sign(c.change) === m.good ? 'good' : 'bad' });
  if (m.agg === 'sum' && !m.rows) out.push({ label: `Average ${lower(m.name)} per ${entity(table) ?? 'row'}`, value: fmt(a.all.mean, m, { short: true }) });
  if (!m.rows) out.push({ label: 'Rows', value: int(a.rows) });
  for (const o of a.others) if (out.length < 5 && o.s.n) out.push({ label: title(o.m), value: fmt(o.s.value, o.m, { short: true }) });
  return out;
}

export function summary(a, table, report, filters) {
  const m = a.measure, about = [], findings = [], caveats = [];
  const vs = (n1, v1, n2, v2, main, f = m) => [{ name: n1, value: v1, text: fmt(v1, f), main: main === 0 }, { name: n2, value: v2, text: fmt(v2, f), main: main === 1 }];
  const PCT = { unit: '%' };
  const e = entity(table), kinds = { number: [], text: [], date: [] };
  table.columns.forEach((c) => kinds[c.kind].push(c.name));
  about.push(`The cleaned file has ${count(table.n, 'row')} and ${count(table.columns.length, 'column')}.${e ? ` Each row looks like one ${e}, based on the ${table.key} column.` : ''}${a.date ? ` The data covers ${dates(a.date)}, using ${a.date.name}.` : ' It has no date column, so nothing can be said about change over time.'}`);
  const bits = [kinds.number.length && `amounts such as ${list(kinds.number.slice(0, 3))}`, kinds.text.length && `labels such as ${list(kinds.text.filter((x) => x !== table.key).slice(0, 3))}`].filter((x) => x && !x.endsWith('as '));
  if (bits.length) about.push(`It holds ${list(bits)}.`);
  about.push(`The main figure here is ${the(m)}${m.rows ? ', because no column suits adding up or averaging' : ''}. ${m.agg === 'mean' && !m.rate ? 'It is averaged, because adding it up would not mean anything.' : ''}`.trim());
  if (filters.length) about.push(`Filters are on (${filters.join(', ')}), so everything below covers ${int(a.rows)} of ${int(a.of)} rows.`);
  const facts = [['Rows', int(a.rows)], ['Columns', int(table.columns.length)], ...(a.date ? [['Dates covered', dates(a.date)]] : []), ...(e ? [['Each row is one', e]] : []),
    ...(m.agg === 'mean' && !m.rate ? [['Why an average', 'Adding it up would not mean anything']] : [])];
  if (!a.rows) return { about, facts, findings, caveats };

  findings.push({ kind: 'total', head: `${title(m)}: ${fmt(a.all.value, m)}`, text: m.agg === 'sum' && !m.rows ? `That is across ${count(a.all.n, 'row')} with a value, or ${fmt(a.all.mean, m)} on average.` : m.rows ? 'Each row counts once.' : `Based on ${count(a.all.n, 'row')} with a value.` });
  if (a.cmp) {
    const c = a.cmp;
    findings.push({ kind: flat(c, m) ? 'flat' : c.change > 0 ? 'up' : 'down', head: flat(c, m) ? `No clear change in ${the(m)}` : `${title(m)} is ${c.change > 0 ? 'up' : 'down'} ${moved(c, m)}`, text: `It was ${fmt(c.was, m)} in ${c.base} and ${fmt(c.is, m)} in ${c.now}. ${flat(c, m) && Math.abs(c.change) > 0 ? 'A difference this small is normal from one period to the next. ' : ''}${c.yearAgo ? `Comparing the same ${GRAINS[c.grain].many} a year apart avoids mistaking a seasonal swing for a real change.` : 'There is less than a year of history to compare, so part of this could be seasonal.'}`, compare: vs(c.base, c.was, c.now, c.is, 1) });
    const d = biggest(a, -1), u = biggest(a, 1);
    if (m.agg === 'sum' && u && c.change >= 0) findings.push({ kind: 'up', head: `${u.name} added the most`, text: `${u.name} (${lower(u.cat)}) went from ${fmt(u.was, m)} to ${fmt(u.is, m)} over the same periods.`, compare: vs(c.base, u.was, c.now, u.is, 1) });
    if (m.agg === 'sum' && d && !(u && d.cat === u.cat && d.name === u.name)) findings.push({ kind: 'down', head: `${d.name} fell the most`, text: `${d.name} (${lower(d.cat)}) went from ${fmt(d.was, m)} to ${fmt(d.is, m)} over the same periods.`, compare: vs(c.base, d.was, c.now, d.is, 1) });
  }
  if (m.agg === 'sum') for (const b of a.breakdowns.slice(0, 2)) {
    const total = b.items.reduce((s, x) => s + x.value, 0) + b.blank;
    if (!(total > 0) || b.items.at(-1).value < 0) continue;
    const by = [...b.items].sort((x, y) => y.value - x.value);
    let run = 0, k = 0;
    while (k < by.length && run < total * 0.8) run += by[k++].value;
    findings.push(b.k >= 5 && k <= b.k / 2 ? { kind: 'top', head: `${k} of ${b.k} ${lower(b.cat)} values make up ${share(run / total)}`, text: `They are ${list(by.slice(0, Math.min(k, 5)).map((x) => x.name))}${k > 5 ? ` and ${k - 5} more` : ''}.`, compare: vs(`Top ${k}`, (run / total) * 100, `Other ${b.k - k}`, (1 - run / total) * 100, 0, PCT) } : { kind: 'top', head: `${by[0].name} leads by ${lower(b.cat)}`, text: `It accounts for ${share(by[0].value / total)} of the total, compared with ${share(by.at(-1).value / total)} for ${by.at(-1).name}.`, compare: vs(by[0].name, (by[0].value / total) * 100, by.at(-1).name, (by.at(-1).value / total) * 100, 0, PCT) });
  }
  const seen = new Set();
  for (const g of a.uneven) {
    if (seen.has(g.m.id) || seen.size >= 3) continue;
    seen.add(g.m.id);
    findings.push({ kind: 'gap', head: `${g.name} stands out on ${lower(g.m.rate ? g.m.label : g.m.name)}`, text: `${title(g.m)} is ${fmt(g.mean, g.m)} for ${g.name} (${lower(g.cat)}, ${count(g.n, 'row')}) compared with ${fmt(g.rest, g.m)} for everything else. The gap is larger than chance alone would explain.`, compare: vs(g.name, g.mean, 'Everything else', g.rest, 0, g.m) });
  }
  if (a.season) findings.push({ kind: 'season', head: `${FULL_MONTHS[a.season.month]} is a peak month`, text: `It was among the top three months in ${list(a.season.years.map(String))}, about ${pct(a.season.lift)} above an average month.` });
  if (a.hist?.topShare > 0.25 && m.agg === 'sum' && a.histOf.id === m.id && a.hist.n >= 50) findings.push({ kind: 'top', head: `The largest 10% of rows bring in ${share(a.hist.topShare)}`, text: `Those are the ${count(a.hist.topCount, 'row')} of ${fmt(a.hist.p90, m)} or more.`, compare: vs('Largest 10%', a.hist.topShare * 100, 'Other 90%', (1 - a.hist.topShare) * 100, 0, PCT) });
  if (a.link?.strong) findings.push({ kind: 'link', head: `${a.link.x.name} and ${lower(a.link.y.name)} move together`, text: `The correlation is ${a.link.r.toFixed(2)}, where 0 is no link and ${a.link.r > 0 ? '1' : '-1'} is a perfect one. It does not show that one causes the other.` });

  const blank = table.n && m.col ? m.col.missing : 0;
  if (blank) caveats.push(`${m.col.name} is blank in ${count(blank, 'row')} (${share(blank / table.n)}), and those rows are left out of its figures. Nothing was filled in.`);
  if (a.date?.undated) caveats.push(`${count(a.date.undated, 'row')} had no usable ${a.date.name}, so ${a.date.undated === 1 ? 'it is' : 'they are'} missing from the trend but counted elsewhere.`);
  if (a.flagged) caveats.unshift(flagText(a));
  if (a.rows < 100) caveats.push(`With only ${count(a.rows, 'row')}, patterns here could easily be chance.`);
  for (const x of report.notes) if (!['missingMany', 'percent', 'dateSerial'].includes(x.id)) caveats.push(x.text);
  return { about, facts, findings, caveats: [...new Set(caveats)] };
}

/** How much the flagged rows change the headline figure. */
export function flagText(a) {
  const m = a.measure, one = a.flagged === 1, gap = Math.abs(a.all.value / a.without - 1);
  return `${count(a.flagged, 'row')} ${one ? 'has' : 'have'} an unusually high or low value and ${one ? 'is' : 'are'} included. ${a.without && gap > 0.005 ? `Without ${one ? 'it' : 'them'}, ${the(m)} would be ${fmt(a.without, m)} instead of ${fmt(a.all.value, m)}.` : `Leaving ${one ? 'it' : 'them'} out barely changes ${the(m)}.`}`;
}
/** True when a handful of odd values moves the headline figure enough to mislead. */
export const flagMatters = (a) => a.flagged > 0 && Math.abs(a.all.value / a.without - 1) > 0.03;

/** The single group with the largest move in one direction. Groups must be big enough to matter. */
function biggest(a, dir) {
  const c = a.cmp, pool = a.change.filter((d) => Math.sign(d.change) === dir && d.clear && d.n >= 3 && Math.abs(d.change) > Math.abs(a.measure.agg === 'sum' ? c.was * 0.03 : d.was * 0.05));
  return pool.sort((x, y) => Math.abs(y.change) - Math.abs(x.change))[0];
}

/** Prioritised actions. Every number comes from the data; anything else is listed as an assumption. */
export function plan(a, table, report) {
  const m = a.measure, acts = [], c = a.cmp, good = m.good, rows = a.rows;
  const per = c && GRAINS[c.grain], monthly = c ? (v) => fmt(m.agg === 'sum' ? v / c.w : v, m) : null, each = c && (m.agg === 'sum' ? ` a ${per.one}` : '');
  const used = new Set();
  const add = (x) => { if (x.key && used.has(x.key)) return; used.add(x.key); acts.push(x); };
  const caution = c?.yearAgo ? 'This compares the same time of year, but only two years. One-off events can still explain it.' : 'There is less than a year of comparable history, so this may be a seasonal swing.';

  if (rows >= 20 && c && m.agg === 'sum' && !m.rows || (rows >= 20 && c && m.rows)) {
    const worse = biggest(a, -good), better = biggest(a, good);
    if (worse) add({
      key: worse.name, weight: Math.abs(worse.change / c.was) * 3, title: good > 0 ? `Win back ${worse.name}` : `Bring ${worse.name} back down`,
      why: `${worse.name} (${lower(worse.cat)}) went from ${fmt(worse.was, m)} in ${c.base} to ${fmt(worse.is, m)} in ${c.now}. That is the largest ${good > 0 ? 'fall' : 'rise'} of any group in the data.`,
      steps: [`List what changed for ${worse.name} since ${c.base.split(' to ')[0]}: price, stock, staff, promotion, competitors.`, `Compare its rows in the two periods to see whether there are fewer of them or each is ${good > 0 ? 'smaller' : 'larger'}.`, 'Fix the clearest cause first, then check again after one full period.'],
      measure: `${title(m)} for ${worse.name}, each ${per.one}. Aim to get back to ${monthly(worse.was)}${each}, its own earlier level. It is now ${monthly(worse.is)}.`, time: 'Find the cause in 2 weeks, review after 3 months', risk: caution, assume: `The earlier level is still achievable for ${worse.name}.`,
    });
    if (better) add({
      key: better.name, weight: Math.abs(better.change / c.was) * 2, title: good > 0 ? `Build on what works in ${better.name}` : `Copy what lowered ${better.name}`,
      why: `${better.name} (${lower(better.cat)}) moved from ${fmt(better.was, m)} in ${c.base} to ${fmt(better.is, m)} in ${c.now}, the largest improvement of any group.`,
      steps: [`Find out what drove it, starting with anything ${better.name} did differently.`, 'Try the same thing in one similar group before spreading it further.'],
      measure: `${title(m)} for ${better.name} and for the group where you try it, each ${per.one}. ${better.name} should hold at least ${monthly(better.is)}${each}.`, time: 'Start within 1 month, judge after 3 months', risk: caution, assume: 'The cause can be repeated elsewhere. The data shows the change, not the reason.',
    });
  }
  if (c && m.agg === 'mean' && rows >= 60 && !flat(c, m) && Math.sign(c.change) !== good) add({
    key: 'trend', weight: 1, title: `Stop the ${good > 0 ? 'slide' : 'rise'} in ${lower(m.rate ? m.label : m.name)}`, why: `${title(m)} went from ${fmt(c.was, m)} in ${c.base} to ${fmt(c.is, m)} in ${c.now}.`,
    steps: ['Check whether the mix of rows changed or every group moved.', 'Start with the group that moved most.'], measure: `${title(m)}, each ${per.one}. Aim to return to ${fmt(c.was, m)}.`, time: 'Find the cause in 1 month', risk: caution, assume: 'The earlier level is a fair target.',
  });

  // Groups that do worse than the rest, sized by what closing the gap would mean
  const perMeasure = new Set();
  for (const g of a.uneven) {
    if (Math.sign(g.mean - g.rest) === (g.m.id === m.id ? good : g.m.good) || !(g.m.goodKnown || g.m.id === m.id) || perMeasure.has(g.m.id) || perMeasure.size >= 2) continue;
    perMeasure.add(g.m.id);
    const cases = g.m.rate ? Math.round((Math.abs(g.mean - g.rest) / 100) * g.n) : 0, label = lower(g.m.name), up = (g.m.id === m.id ? good : g.m.good) > 0;
    add({
      key: g.name + g.m.id, weight: g.share * Math.min(2, Math.abs(g.rel)) * 2 + 0.1, title: g.m.rate ? `${g.m.good < 0 ? 'Cut' : 'Raise'} the share marked ${g.m.label} in ${g.name}` : `${up ? 'Raise' : 'Lower'} ${label} in ${g.name}`,
      why: `${title(g.m)} is ${fmt(g.mean, g.m)} for ${g.name} compared with ${fmt(g.rest, g.m)} elsewhere, across ${count(g.n, 'row')}.${cases ? ` If ${g.name} had matched the rest, about ${int(cases)} ${up ? 'more' : 'fewer'} rows would be marked ${g.m.label}. That is arithmetic on past data, not a forecast.` : ''}`,
      steps: [`Read a sample of the ${g.name} rows ${g.m.rate ? `marked ${up ? 'No' : 'Yes'}` : `with the ${up ? 'lowest' : 'highest'} values`} and note the common reasons.`, 'Change one thing at a time so you can tell what worked.'],
      measure: `${title(g.m)} for ${g.name}. Aim for ${fmt(g.rest, g.m)}, the level everywhere else already reaches.`, time: 'Review a sample in 2 weeks, judge after 3 months', risk: `${g.name} may differ for reasons you cannot change, such as the type of customer or product.`, assume: `${g.name} can reasonably be compared with the rest.`,
    });
  }

  if (m.agg === 'sum' && !m.rows && good > 0) {
    const b = a.breakdowns.find((x) => x.k >= 3 && x.items.at(-1).value >= 0), total = b?.items.reduce((s, x) => s + x.value, b.blank);
    if (b && total > 0) {
      const top = b.items.reduce((x, y) => (y.value > x.value ? y : x)), s = top.value / total;
      if (s >= 0.35 && s >= 2 / b.k) add({ key: top.name, weight: s - 0.1, title: `Protect ${top.name}, and rely on it less`, why: `${top.name} brings in ${fmt(top.value, m)}, or ${share(s)} of ${the(m)} by ${lower(b.cat)}. A problem there would affect the whole result.`, steps: [`Check supply, staffing and customer feedback for ${top.name} first.`, `Pick one smaller ${lower(b.cat)} to grow as a second pillar.`], measure: `Share of ${the(m)} from ${top.name}, now ${share(s)}. Its amount should hold while its share slowly falls.`, time: 'Review every 3 months', risk: `Attention moved away from ${top.name} could weaken it.`, assume: 'Relying on one group is a risk here. In some businesses it is a deliberate choice.' });
    }
    if (a.hist?.topShare > 0.3 && a.histOf.id === m.id && a.hist.n >= 100) add({ key: 'top10', weight: a.hist.topShare / 2, title: `Look after your largest ${entity(table) ? `${entity(table)}s` : 'records'}`, why: `The largest 10% (${count(a.hist.topCount, 'row')} of ${fmt(a.hist.p90, m)} or more) bring in ${share(a.hist.topShare)} of ${the(m)}.`, steps: ['Find out who or what is behind them.', 'Give them faster service or a personal contact.'], measure: `Number of rows at ${fmt(a.hist.p90, m)} or more each ${per?.one ?? 'month'}.`, time: 'Start within 1 month', risk: 'Some may be one-off purchases that will not repeat, or data errors.', assume: 'Large ones can be recognised early enough to act on.' });
  }
  if (a.season && good > 0) add({ key: 'season', weight: a.season.lift / 100, title: `Prepare early for ${FULL_MONTHS[a.season.month]}`, why: `${FULL_MONTHS[a.season.month]} was a top-three month in ${list(a.season.years.map(String))}, about ${pct(a.season.lift)} above an average month.`, steps: ['Plan stock and staff for it two months ahead.', 'Run promotions in quieter months instead of the peak.'], measure: `${title(m)} in ${FULL_MONTHS[a.season.month]} compared with the year before.`, time: `Begin two months before ${FULL_MONTHS[a.season.month]}`, risk: `The pattern rests on ${a.season.years.length} years.`, assume: 'The next year will follow the same pattern.' });
  if (a.link?.strong && (a.link.y.id === m.id || a.link.x.id === m.id) && rows >= 50) { const { x, y, r } = a.link; add({ key: 'link', weight: Math.abs(r) * 0.4, title: `Test whether ${lower(x.name)} really affects ${lower(y.name)}`, why: `They move ${r > 0 ? 'together' : 'in opposite directions'}, with a correlation of ${r.toFixed(2)} across ${count(a.link.n, 'row')}.`, steps: [`Change ${lower(x.name)} for one group only, and leave a similar group as it is.`, 'Compare the two groups before changing anything else.'], measure: `Difference in ${lower(y.name)} between the two groups.`, time: 'One test of 4 to 8 weeks', risk: 'A third factor may drive both. Acting without a test could waste money.', assume: `${x.name} is something you can change.` }); }

  acts.sort((x, y) => y.weight - x.weight);
  const top = acts.slice(0, 5).map((x) => ({ ...x, priority: x.weight >= 0.3 ? 'High' : x.weight >= 0.12 ? 'Medium' : 'Low' }));

  // Data problems that limit the plan itself
  const urgent = report.notes.filter((x) => x.urgent), gappy = table.columns.filter((x) => x.missing > table.n * 0.05 && x.missing < table.n).sort((x, y) => y.missing - x.missing)[0];
  const fixes = [...urgent.slice(0, 3).map((x) => x.text), ...(gappy ? [`${gappy.name} is blank in ${share(gappy.missing / table.n)} of rows.`] : []), ...(a.flagged ? [`${count(a.flagged, 'row')} flagged as unusual ${a.flagged === 1 ? 'needs' : 'need'} a check against the source.`] : [])];
  if (fixes.length) top[urgent.length ? 'unshift' : 'push']({ title: 'Fix these data problems at the source', why: fixes.join(' '), steps: ['Confirm the points above with whoever owns the data.', 'Add a drop-down list or required field where people type freely.'], measure: gappy ? `Share of rows with ${gappy.name} filled in, now ${share(1 - gappy.missing / table.n)}.` : 'Number of items on the "Please check" list next time you load this file.', time: 'Within 1 month', risk: 'If these are wrong, the actions above may rest on wrong numbers.', assume: 'The source system can be corrected.', priority: urgent.length ? 'High' : 'Medium', data: true });

  const missing = [];
  if (!a.date) missing.push('a date for each row, to see change over time');
  if (m.rows) missing.push('an amount or quantity, to see value and not only counts');
  if (!a.breakdowns.length) missing.push('labels such as product, place or customer type, to compare groups');
  if (rows < 20) missing.push('more rows. Below about 20, patterns are mostly chance');
  const assumptions = [m.goodKnown ? `${good > 0 ? 'Higher' : 'Lower'} ${lower(m.rate ? m.label : m.name)} is better.` : `Higher ${lower(m.name)} is better. This was not clear from the column name, so change it in the filters if it is wrong.`, 'The file is complete and represents normal business.', 'Timeframes are general suggestions and do not come from the data.', 'The data cannot show costs, competitors or customer opinions unless they are columns in the file.'];
  return { actions: top, missing, assumptions };
}
