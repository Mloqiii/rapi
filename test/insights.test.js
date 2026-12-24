import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, readFile } from '../src/parse.js';
import { clean } from '../src/clean.js';
import { compute, describe } from '../src/analyse.js';
import { PDFDocument } from 'pdf-lib';
import { buildReport } from '../src/pdf.js';
import { charts, flagMatters, flagText, fmt, kpis, plan, summary } from '../src/words.js';

const load = (csv) => { const { table, report } = clean(parseCsv(csv).raw); return { table, report, roles: describe(table) }; };
const all = (d, f = {}, filters = []) => { const a = compute(d.table, d.roles, f); return { a, charts: charts(a, d.roles), kpis: kpis(a, d.table), summary: summary(a, d.table, d.report, filters), plan: plan(a, d.table, d.report) }; };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${msg ?? ''} ${a} should be ${b}`);
const month = (i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;

/** 24 months, two shops. North falls by half in the last three months, South grows. */
const shops = () => {
  const rows = ['Order ID,Date,Shop,Amount,Late'];
  let id = 0;
  for (let i = 0; i < 24; i++) for (let d = 1; d <= 28; d++) for (const shop of ['North', 'South', 'East']) rows.push(`T${++id},${month(i)}-${String(d).padStart(2, '0')},${shop},${shop === 'North' ? (i >= 21 ? 50 : 100) : shop === 'South' ? (i >= 21 ? 120 : 100) : 100 + (d % 5)},${shop === 'East' && d % 2 ? 'Yes' : d % 20 === 0 ? 'Yes' : 'No'}`);
  return load(rows.join('\n'));
};

test('totals, shares and comparisons match a hand calculation', () => {
  const { a } = all(shops());
  const north = 28 * (21 * 100 + 3 * 50), south = 28 * (21 * 100 + 3 * 120);
  let east = 0; for (let d = 1; d <= 28; d++) east += 24 * (100 + (d % 5));
  near(a.all.sum, north + south + east);
  const by = Object.fromEntries(a.breakdowns[0].items.map((x) => [x.name, x.value]));
  near(by.North, north); near(by.South, south); near(by.East, east);
  assert.equal(a.trend.grain, 'month');
  near(a.trend.values.reduce((x, y) => x + y, 0), a.all.sum, 'months add up to the total');
  assert.equal(a.cmp.yearAgo, true);
  near(a.cmp.is - a.cmp.was, 3 * 28 * (-50 + 20));
  near(a.hist.bins.reduce((x, b) => x + b.n, a.hist.above), a.rows);
});

test('the plan names the group that fell, and its target is a number from the data', () => {
  const { plan: p } = all(shops());
  const act = p.actions.find((x) => /North/.test(x.title));
  assert.equal(act.title, 'Win back North');
  assert.match(act.why, /8,400.*4,200/);
  assert.match(act.measure, /2,800 a month/);
  assert.ok(p.actions.some((x) => /Cut the share marked Late in East/.test(x.title)));
  for (const x of p.actions) for (const k of ['why', 'measure', 'time', 'risk', 'assume', 'priority']) assert.ok(x[k], `${x.title} has ${k}`);
});

test('for costs, lower is better', () => {
  const d = shops();
  const csv = ['ID,Date,Shop,Cost', ...Array.from({ length: d.table.n }, (_, i) => `C${i},${new Date(d.table.columns[1].values[i]).toISOString().slice(0, 10)},${d.table.columns[2].dict[d.table.columns[2].codes[i]]},${d.table.columns[3].values[i]}`)].join('\n');
  const r = all(load(csv));
  assert.equal(r.a.measure.good, -1);
  assert.ok(r.plan.actions.some((x) => x.title === 'Bring South back down'));
  assert.ok(r.plan.actions.some((x) => x.title === 'Copy what lowered North'));
  assert.ok(!r.plan.actions.some((x) => /Win back|Protect|Look after/.test(x.title)));
});

test('a partly covered last month is not treated as a fall', () => {
  const rows = ['Date,Shop,Amount'];
  for (let i = 0; i < 9; i++) for (let d = 1; d <= (i === 8 ? 4 : 28); d++) rows.push(`${month(i)}-${String(d).padStart(2, '0')},A${d % 3},10`);
  const { a, charts: c } = all(load(rows.join('\n')));
  assert.equal(a.trend.partialLast, true);
  assert.equal(a.cmp.pct, 0);
  assert.match(c[0].says, /Sep 2023 is only partly covered/);
});

test('mixed currencies: totals use one currency only', () => {
  const { a } = all(load('Item,Amount\n' + ['RM 10', 'RM 20', 'USD 500', 'RM 5'].map((x, i) => `i${i},${x}`).join('\n')));
  assert.equal(a.all.sum, 35);
  assert.equal(a.all.n, 3);
});

test('filters apply to everything', () => {
  const d = shops(), r = all(d, { cats: { Shop: 'North' }, from: Date.UTC(2024, 9, 1), to: Date.UTC(2024, 11, 28) }, ['Shop: North']);
  assert.equal(r.a.rows, 84);
  near(r.a.all.sum, 4200);
  assert.ok(!r.a.breakdowns.some((b) => b.cat === 'Shop'));
  assert.match(r.summary.about.join(' '), /84 of 2,016 rows/);
  assert.equal(all(d, { cats: { Shop: 'North' }, from: Date.UTC(1990, 0, 1), to: Date.UTC(1990, 1, 1) }).a.rows, 0);
});

test('quantity x price = total is arithmetic, so it is not reported as a finding', () => {
  const rows = ['Qty,Price,Total,Region'];
  for (let i = 0; i < 200; i++) { const q = 1 + (i % 7), p = 10 + ((i * 37) % 90); rows.push(`${q},${p},${q * p},R${i % 4}`); }
  const { a } = all(load(rows.join('\n')));
  assert.ok(!a.link || !['Total'].includes(a.link.x.id) && a.link.y.id !== 'Total');
});

test('random groups do not produce a finding', () => {
  let s = 7; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const rows = ['Team,City,Rating score'];
  for (let i = 0; i < 3000; i++) rows.push(`T${Math.floor(rnd() * 8)},C${Math.floor(rnd() * 5)},${(rnd() * 100).toFixed(1)}`);
  const r = all(load(rows.join('\n')));
  assert.equal(r.a.uneven.length, 0);
  assert.deepEqual(r.plan.actions.filter((x) => !x.data).map((x) => x.title), []);
});

test('odd files still give an honest result instead of an error', () => {
  for (const [name, csv] of Object.entries({
    'one row': 'Name,Amount,Date\nAli,5,2024-01-05',
    'text only': 'Name,City\nAli,Ipoh\nSiti,Johor\nTan,Ipoh',
    'one column': 'City\nIpoh\nIpoh\nJohor\nJohor',
    'all the same': 'A,B\nx,1\nx,1\nx,1',
    'all negative': 'Region,Profit\n' + Array.from({ length: 40 }, (_, i) => `R${i % 4},-${i + 1}`).join('\n'),
    'years only': 'Year,Sales\n2020,5\n2021,7\n2022,9',
    'ids only': 'ID\n1\n2\n3',
    'all missing': 'A,B\nN/A,-\nnull,-\nx,-',
    'one date': 'Date,Amount\n2024-01-05,1\n2024-01-05,2',
  })) {
    const r = all(load(csv)), text = JSON.stringify([r.kpis, r.summary, r.plan, r.charts.map((c) => [c.title, c.says])]);
    assert.doesNotMatch(text, /NaN|undefined|Infinity|null%/, name + text);
  }
  assert.ok(all(load('Name,Amount,Date\nAli,5,2024-01-05')).plan.missing.length > 0);
});

test('changes that chance could explain are not reported as changes', () => {
  let s = 99; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  let alarms = 0;
  for (let k = 0; k < 40; k++) {
    const rows = ['Date,Shop,Amount,Score'];
    for (let i = 0; i < 900; i++) rows.push(`${month(Math.floor(rnd() * 12))}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')},S${Math.floor(rnd() * 4)},${(rnd() * 500).toFixed(2)},${(rnd() * 10).toFixed(1)}`);
    const d = load(rows.join('\n'));
    for (const measure of ['Amount', 'Score']) alarms += all(d, { measure }).plan.actions.filter((x) => !x.data && !/Protect|Look after/.test(x.title)).length;
  }
  assert.ok(alarms <= 2, `${alarms} false alarms in 80 plans`);
});

test('a small table of monthly totals still shows its real change', () => {
  const rows = ['Month,Region,Sales'];
  for (let i = 0; i < 6; i++) rows.push(`${month(i)},East,${i < 3 ? 1000 : 400}`, `${month(i)},West,${1000 + (i % 3)}`);
  const { a, summary: s } = all(load(rows.join('\n')));
  assert.equal(a.cmp.clear, true);
  assert.ok(s.findings.some((x) => x.head === 'East fell the most'));
});

test('yes/no and 0/1 columns become a share', () => {
  const { a } = all(load('Plan,Churn\n' + Array.from({ length: 40 }, (_, i) => `P${i % 2},${i % 4 === 0 ? 1 : 0}`).join('\n')));
  assert.equal(a.measure.good, -1);
  near(a.all.value, 25);
});

test('findings carry the numbers behind their comparison bars', () => {
  const { summary: s } = all(shops()), fell = s.findings.find((f) => f.head === 'North fell the most');
  assert.deepEqual(fell.compare.map((x) => [x.value, x.main]), [[8400, false], [4200, true]]);
  assert.deepEqual(s.facts[0], ['Rows', '2,016']);
});

test('money and percent formatting', () => {
  assert.equal(fmt(1234.5, { currency: 'MYR' }), 'RM 1,235');
  assert.equal(fmt(-5.5, { currency: 'USD' }), '-$5.50');
  assert.equal(fmt(1250000, { currency: 'MYR' }, { short: true }), 'RM 1.3M');
  assert.equal(fmt(12.34, { unit: '%' }), '12.3%');
});

test('the sample file: planted problems and stories are found', async () => {
  const buf = readFileSync(new URL('../public/sample.csv', import.meta.url));
  const { sheets } = await readFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), 'sample.csv');
  const { table, report } = clean(sheets[0].raw), d = { table, report, roles: describe(table) };
  assert.equal(table.n, 3327, 'every real order, once');
  const n = Object.fromEntries(report.rules.map((r) => [r.id, r.count]));
  assert.equal(n.totals, 1); assert.equal(n.repeatedHeaders, 2); assert.equal(n.outliers, 2);
  assert.ok(flagMatters(all(d).a));
  const r = all(d, { skipFlagged: true }), titles = r.plan.actions.map((x) => x.title).join('|');
  assert.match(titles, /Lighting/); assert.match(titles, /Win back Johor Bahru/); assert.match(titles, /November/);
});

test('the report is a real PDF, whatever the names contain', async () => {
  const csv = (name) => 'Order ID,Date,Shop,Amount\n' + Array.from({ length: 200 }, (_, i) => `T${i},${month(i % 20)}-05,${i % 3 ? name : 'North'},${50 + (i % 7) * 10}`).join('\n');
  for (const name of ['South', '\u5409\u9686\u5761', 'x'.repeat(300)]) {
    const d = load(csv(name)), r = all(d);
    const bytes = await buildReport({ ...r, flagMatters: true, flagText: flagText(r.a) }, { name: `${name}.csv`, scope: 'Showing all 200 rows.' });
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
    assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 3);
  }
});
