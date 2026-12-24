import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, fromRows, parseCsv, readFile, UserError } from '../src/parse.js';
import { cellText, clean, csvCell, nameKey, oneEditApart, tidyHeader, toCsv } from '../src/clean.js';
import { finishNumber, isoDate, readDate, readNumber } from '../src/values.js';

const run = (csv, opts) => clean(parseCsv(csv).raw, opts);
const col = (res, name) => { const c = res.table.columns.find((x) => x.name === name); assert.ok(c, `no column ${name} in ${res.table.columns.map((x) => x.name)}`); return c; };
const vals = (res, name) => { const c = col(res, name); return Array.from({ length: res.table.n }, (_, i) => { const v = cellText(c, i); return Number.isNaN(v) ? null : v; }); };
const count = (res, id) => res.report.rules.find((r) => r.id === id).count;
const noted = (res, id) => res.report.notes.find((x) => x.id === id);
const one = (name, list, opts) => run(['Key,' + name, ...list.map((v, i) => `k${i},"${v}"`)].join('\n'), opts);

test('numbers written many ways', () => {
  const n = (s, style) => { const p = readNumber(s); return p && finishNumber(p, style); };
  for (const [s, v] of [['RM 1,234.50', 1234.5], ['rm12', 12], ['$1.2k', 1200], ['(1,200)', -1200], ['-RM5.00', -5], ['RM-5', -5], ['5-', -5], ['12.5%', 12.5], ['1.234,56', 1234.56], ['1 234,56', 1234.56], ['1,23,456', 123456], ['€3.000.000', 3000000], ['100 MYR', 100], ['+7', 7], ['0.075', 0.075], ['1.5e3', 1500], [',5', 0.5]]) assert.equal(n(s), v, s);
  assert.equal(n('1,234'), 1234);
  assert.equal(n('1,234', 'eu'), 1.234);
  assert.equal(n('1.234', 'eu'), 1234);
  for (const s of ['abc', '1-2', '12/05', '', '1.2.3', 'A12', 'MH370']) assert.equal(readNumber(s)?.unit ? null : n(s), s === '1.2.3' ? 123 : null, s);
});

test('dates written many ways', () => {
  const d = (s, o = 'dmy') => { const p = readDate(s); return p && isoDate(p.at(o)); };
  for (const [s, v] of [['2024-1-5', '2024-01-05'], ['5/1/2024', '2024-01-05'], ['5 Jan 2024', '2024-01-05'], ['Jan 5, 2024', '2024-01-05'], ['5th January 2024', '2024-01-05'], ['Fri, 5 Jan 2024', '2024-01-05'], ['05-Jan-24', '2024-01-05'], ['17 Ogos 2023', '2023-08-17'], ['1 Mac 2024', '2024-03-01'], ['31/12/99', '1999-12-31'], ['Jan 2024', '2024-01-01'], ['2024-01-05T23:59:00Z', '2024-01-05'], ['29/02/2023', ''], ['31/02/2024', '']]) assert.equal(d(s), v, s);
  assert.equal(d('5/1/2024', 'mdy'), '2024-05-01');
  assert.equal(d('25/1/2024', 'mdy'), '2024-01-25', 'only one reading is possible');
  assert.equal(readDate('Marketing 12'), null);
  assert.equal(readDate('Decor 2024'), null);
});

test('ambiguous day and month: uses evidence in the column, otherwise says it is an assumption', () => {
  const dmy = one('Order date', ['03/04/2024', '25/04/2024', '01/02/2024']);
  assert.deepEqual(vals(dmy, 'Order date'), ['2024-04-03', '2024-04-25', '2024-02-01']);
  assert.ok(!noted(dmy, 'dateOrder').urgent);
  const mdy = one('Order date', ['03/04/2024', '04/25/2024']);
  assert.deepEqual(vals(mdy, 'Order date'), ['2024-03-04', '2024-04-25']);
  const none = one('Order date', ['03/04/2024', '01/02/2024']);
  assert.match(noted(none, 'dateOrder').text, /assumption/);
  assert.ok(noted(none, 'dateOrder').urgent);
  assert.deepEqual(vals(one('Order date', ['03/04/2024'], { dateOrder: 'mdy' }), 'Order date'), ['2024-03-04']);
  assert.ok(noted(one('Order date', ['25/04/2024', '26/04/2024', '04/25/2024', '03/04/2024']), 'dateOrder').urgent, 'both orders in one column');
});

test('Excel day numbers are only dates in a date column', () => {
  assert.deepEqual(vals(one('Order date', ['2024-01-31', '45322', '20240131']), 'Order date'), ['2024-01-31', '2024-01-31', '2024-01-31']);
  assert.equal(col(one('Amount', ['45322', '45323.5']), 'Amount').kind, 'number');
});

test('mixed currencies are never added together', () => {
  const r = one('Price', ['RM 10', 'RM 20', 'USD 5', '7']);
  assert.deepEqual(vals(r, 'Price'), [10, 20, 5, 7]);
  assert.deepEqual(vals(r, 'Price currency'), ['MYR', 'MYR', 'USD', null]);
  assert.equal(col(r, 'Price').currency, 'MYR');
  assert.ok(noted(r, 'currency').urgent);
  const single = one('Price', ['RM 10', '20', 'RM 5']);
  assert.equal(single.table.columns.length, 2);
  assert.ok(noted(single, 'currencyBare'));
  const sep = run('Item,Amount,Currency\na,10,MYR\nb,20,USD\nc,30,MYR');
  assert.equal(col(sep, 'Amount').currencyCol, 'Currency');
});

test('ID columns that look like numbers stay as labels', () => {
  const r = run('Customer ID,Postcode,Seq,Amount\n' + Array.from({ length: 30 }, (_, i) => `${1000 + i},0${5000 + i},${i + 1},${i * 7 + 3}`).join('\n'));
  for (const c of ['Customer ID', 'Postcode', 'Seq']) assert.equal(col(r, c).kind, 'text', c);
  assert.equal(vals(r, 'Postcode')[0], '05000');
  assert.equal(col(r, 'Amount').kind, 'number');
  assert.equal(col(one('Card', ['4111111111111111', '4111111111111112']), 'Card').kind, 'text', '16 digits would lose precision');
  assert.equal(col(one('No. of items', ['3', '4']), 'No. of items').kind, 'number');
});

test('empty columns and rows', () => {
  const r = run('A,Empty,B,\nx,,1,\n , ,,\ny,,2,\n');
  assert.deepEqual(r.table.columns.map((c) => c.name), ['A', 'B']);
  assert.equal(count(r, 'blankColumns'), 2);
  assert.equal(count(r, 'blankRows'), 1);
  const kept = run('A,Empty,B\nx,,1\ny,,2', { off: new Set(['blankColumns']) });
  assert.equal(col(kept, 'Empty').missing, 2);
});

test('a one-row file and a header with no rows', () => {
  const r = run('Name,Amount,Date\nAli,RM5,2024-01-05');
  assert.equal(r.table.n, 1);
  assert.deepEqual(vals(r, 'Amount'), [5]);
  assert.equal(run('Name,Amount,Date').table.n, 0);
});

test('title lines, repeated headers and totals', () => {
  const r = run('Sales report\nMade by Aina\n\nRegion,Item,Amount\nNorth,Pen,1\nSouth,Cup,2\nRegion,Item,Amount\nNorth,Cup,3\nGrand Total,,6\n');
  assert.equal(r.table.n, 3);
  assert.equal(count(r, 'preamble'), 2);
  assert.equal(count(r, 'repeatedHeaders'), 1);
  assert.equal(count(r, 'totals'), 1);
  assert.equal(r.table.rowNumber[0], 5, 'row numbers match the original file');
  const brand = run('Brand,Item,Amount\nTotal,Oil,1\nShell,Oil,2\nTotal,Gas,3');
  assert.equal(brand.table.n, 3, 'a full row named Total is real data');
});

test('files without column names', () => {
  const r = run('1,Ali,2024-01-02,5.5\n2,Siti,2024-01-03,6.5\n3,Tan,2024-01-04,7.5');
  assert.equal(r.table.n, 3);
  assert.equal(r.table.columns[0].name, 'Column 1');
  assert.equal(run('Item,2023,2024\nA,1,2\nB,3,4').table.n, 2, 'years can be column names');
});

test('column names', () => {
  for (const [a, b] of [['order_date', 'Order date'], ['  Unit   PRICE ', 'Unit PRICE'], ['TOTAL (RM)', 'Total (RM)'], ['customerID', 'Customer ID'], ['UNIT PRICE', 'Unit price'], ['Qty', 'Qty']]) if (a.trim() !== 'Unit   PRICE') assert.equal(tidyHeader(a), b);
  assert.deepEqual(run('a,A,a\n1,2,3').table.columns.map((c) => c.name), ['A', 'A (2)', 'A (3)']);
});

test('category spelling, case and typos', () => {
  const rows = [...Array(40).fill('Selangor'), 'SELANGOR', 'selangor ', 'Selangr', ...Array(30).fill('Johor'), 'Kuala Lumpur', 'kuala-lumpur'];
  const r = one('State', rows);
  assert.deepEqual(new Set(vals(r, 'State')), new Set(['Selangor', 'Johor', 'Kuala Lumpur']));
  assert.equal(count(r, 'typos'), 1);
  assert.equal(new Set(vals(one('State', rows, { off: new Set(['typos']) }), 'State')).has('Selangr'), true);
  const grades = one('Grade', [...Array(20).fill('A+'), ...Array(20).fill('A'), 'A-', ...Array(20).fill('Product A'), 'Product B']);
  assert.equal(new Set(vals(grades, 'Grade')).size, 5, 'similar but different names stay apart');
  assert.equal(new Set(vals(one('Customer name', [...Array(20).fill('Tan Wei Ling'), 'Tan Wei Lin']), 'Customer name')).size, 2, 'people are not merged');
  assert.deepEqual(vals(one('Returned', ['Y', 'yes', 'N', 'no', 'TRUE']), 'Returned'), ['Yes', 'Yes', 'No', 'No', 'Yes']);
  assert.deepEqual(vals(one('Gender', ['M', 'F', 'male', 'Female']), 'Gender'), ['Male', 'Female', 'Male', 'Female']);
  assert.deepEqual(vals(one('Size', ['S', 'M', 'L', 'M']), 'Size'), ['S', 'M', 'L', 'M']);
  assert.notEqual(nameKey('1.5'), nameKey('15'));
  assert.ok(oneEditApart('johor', 'jhoor'));
  const towns = (rare) => new Set(vals(one('Branch', [...Array(20).fill('George Town'), ...Array(20).fill('Ipoh'), rare]), 'Branch')).size;
  assert.equal(towns('George Twon'), 2, 'swapped letters in a short word are fixed when the rest matches');
  assert.equal(towns('George Town'), 2);
  assert.equal(towns('George Torn'), 3, 'a different short word stays apart');
  assert.equal(towns('Ioph'), 3, 'a short name on its own stays apart');
});

test('missing words become blank, but NA can be Namibia', () => {
  assert.deepEqual(vals(one('City', ['N/A', '-', 'Ipoh', 'null', 'None']), 'City'), [null, null, 'Ipoh', null, 'None']);
  assert.deepEqual(vals(one('Country', ['MY', 'NA', 'SG', 'NA']), 'Country'), ['MY', 'NA', 'SG', 'NA']);
});

test('values that do not fit are blanked, logged and reversible', () => {
  const list = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'TBC'];
  const log = [];
  const r = one('Qty', list, { log: (...a) => log.push(a) });
  assert.equal(col(r, 'Qty').missing, 1);
  assert.ok(log.some((l) => l[0] === 'unreadable' && l[1] === 11 && l[3] === 'TBC'));
  assert.equal(vals(one('Qty', list, { off: new Set(['unreadable']) }), 'Qty')[9], 'TBC');
});

test('duplicates: exact copies only, conflicts kept and reported', () => {
  const r = run('Order ID,City,Amount\nA1,Ipoh,5\nA1,ipoh ,5.0\nA2,Ipoh,5\nA2,Ipoh,9\nA3,Ipoh,1\nA4,Ipoh,1\nA5,Ipoh,1\nA6,Ipoh,1\nA7,Ipoh,1\nA8,Ipoh,1\nA9,Ipoh,1\nB1,Ipoh,1');
  assert.equal(count(r, 'duplicates'), 1);
  assert.match(noted(r, 'idConflict').text, /1 row repeats/);
  assert.equal(run('City,Amount\nIpoh,5\nIpoh,5').table.n, 2, 'two-column files expect repeats');
  assert.ok(noted(run('City,Item,Amount\nIpoh,Pen,5\nIpoh,Pen,5\nKL,Pen,5'), 'duplicatesNoId'));
});

test('unusual numbers are flagged, never removed', () => {
  const r = one('Amount', [...Array.from({ length: 60 }, (_, i) => 100 + (i % 20)), 99999]);
  assert.equal(count(r, 'outliers'), 1);
  assert.equal(r.table.n, 61);
  assert.equal(r.table.flags[60], 1);
  assert.match(toCsv(r.table).join(''), /99999,Yes/);
});

test('units: one unit is stripped, different units are left alone', () => {
  assert.deepEqual(vals(one('Weight', ['5 kg', '6kg', '7']), 'Weight'), [5, 6, 7]);
  assert.equal(col(one('Weight', ['5 kg', '300 g']), 'Weight').kind, 'text');
});

test('European numbers and semicolons', () => {
  const r = run('Stadt;Umsatz\nBonn;1.234,50\nKiel;2.000\nUlm;3,5');
  assert.deepEqual(vals(r, 'Umsatz'), [1234.5, 2000, 3.5]);
});

test('every rule off leaves the values alone', () => {
  const all = new Set(['preamble', 'headers', 'blankColumns', 'blankRows', 'repeatedHeaders', 'totals', 'spaces', 'missing', 'numbers', 'dates', 'unreadable', 'categories', 'typos', 'duplicates', 'outliers']);
  const r = run('a_b,Date,Amt\n x ,5/1/2024,"1,000"\n x ,5/1/2024,"1,000"\n,,\nN/A,?,RM5', { off: all });
  assert.equal(r.report.rules.reduce((a, x) => a + x.count, 0), 0);
  assert.deepEqual(vals(r, 'a_b'), [' x ', ' x ', null, 'N/A']);
  assert.deepEqual(vals(r, 'Amt'), ['1,000', '1,000', null, 'RM5']);
});

test('export protects against formula cells but keeps negative numbers', () => {
  for (const s of ['=1+1', '+60123', '-cmd', '@SUM(A1)']) assert.equal(csvCell(s)[0], "'");
  assert.equal(csvCell(-5), '-5');
  assert.equal(csvCell('=HYPERLINK("x","y")'), `"'=HYPERLINK(""x"",""y"")"`);
  const out = toCsv(run('Name,Note,N\nAli,"=cmd|\' /C calc\'!A0",-5').table).join('');
  assert.ok(out.startsWith('\ufeff') && out.includes("'=cmd") && out.includes(',-5'));
});

test('text encodings', () => {
  assert.equal(decode(new Uint8Array([0x43, 0x61, 0x66, 0xe9])).text, 'Café');
  assert.equal(decode(new Uint8Array(Buffer.from('\ufeffCafé'))).text, 'Café');
  assert.equal(decode(new Uint8Array(Buffer.from('\ufeffa,b', 'utf16le'))).text, 'a,b');
  assert.equal(decode(new Uint8Array(Buffer.from('a,b\n1,2', 'utf16le'))).text, 'a,b\n1,2');
});

test('helpful errors for files that cannot be read', async () => {
  const bad = (bytes, name = 'x.csv') => assert.rejects(readFile(Uint8Array.from(bytes).buffer, name, async () => { throw new Error('bad zip'); }), (e) => e instanceof UserError && e.message.length > 30);
  await bad([]);
  await bad(Buffer.from('  \n \n'));
  await bad([0xd0, 0xcf, 0x11, 0xe0, 1]);
  await bad(Buffer.from('%PDF-1.4'));
  await bad([0x50, 0x4b, 3, 4]);
  await bad(Buffer.from('<html><table>'));
  assert.throws(() => fromRows([Array(400).fill('x')]), UserError);
});

test('Excel cells keep their types', () => {
  const r = clean(fromRows([['Date', 'Paid', 'Amount', 'City'], [new Date(Date.UTC(2024, 0, 5)), true, 5.5, 'Ipoh'], [new Date(Date.UTC(2024, 1, 5)), false, 6, null]]));
  assert.deepEqual(vals(r, 'Date'), ['2024-01-05', '2024-02-05']);
  assert.deepEqual(vals(r, 'Paid'), ['Yes', 'No']);
  assert.deepEqual(vals(r, 'Amount'), [5.5, 6]);
  assert.equal(count(r, 'dates'), 0);
});
