// Writes public/sample.csv: invented orders for a made-up home goods shop, messed up the way real exports are.
import { writeFileSync } from 'node:fs';

let seed = 20240117;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (list) => { let x = rnd() * list.reduce((a, [, w]) => a + w, 0); for (const [v, w] of list) if ((x -= w) < 0) return v; return list[0][0]; };
const between = (a, b) => a + rnd() * (b - a);

const PRODUCTS = { Kitchen: [25, 180], Furniture: [180, 900], Lighting: [40, 260], Bedding: [60, 320], Storage: [15, 120] };
const START = Date.UTC(2024, 0, 1), END = Date.UTC(2026, 0, 12), DAY = 864e5;
const orders = [];
for (let t = START; t <= END; t += DAY) {
  const d = new Date(t), month = d.getUTCMonth(), age = (t - START) / (END - START);
  const busy = month === 10 ? 1.7 : month === 11 ? 1.3 : month === 1 ? 0.8 : 1;
  const n = Math.floor(between(2.2, 6.4) * busy * (1 + age * 0.15));
  for (let i = 0; i < n; i++) {
    const store = pick([['Kuala Lumpur', 34], ['Penang', 22], ['Johor Bahru', age > 0.72 ? 9 : 24], ['Ipoh', 10], ['Kota Kinabalu', 10]]);
    const category = pick([['Kitchen', 30], ['Furniture', 14], ['Lighting', 16 + age * 14], ['Bedding', 20], ['Storage', 20]]);
    const channel = pick([['Walk-in', 45 - age * 15], ['Website', 30 + age * 10], ['Shopee', 25 + age * 8]]);
    const [lo, hi] = PRODUCTS[category], price = Math.round(between(lo, hi) * 10) / 10, qty = pick([[1, 60], [2, 24], [3, 10], [4, 6]]);
    const discount = pick([[0, 60], [5, 15], [10, 18], [20, 7]]);
    const returned = rnd() < (category === 'Lighting' ? 0.17 : 0.045);
    const rating = Math.max(1, Math.min(5, Math.round(between(3.4, 5.4) - (returned ? 1.6 : 0) - (store === 'Johor Bahru' ? 0.5 : 0))));
    orders.push({ t, store, category, channel, qty, price, discount, total: qty * price * (1 - discount / 100), pay: pick([['Card', 40], ['E-wallet', 35], ['Cash', 15], ['FPX', 10]]), rating, returned });
  }
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], two = (x) => String(x).padStart(2, '0');
const date = (t) => { const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate(); return pick([[`${two(day)}/${two(m + 1)}/${y}`, 62], [`${y}-${two(m + 1)}-${two(day)}`, 25], [`${day} ${MON[m]} ${y}`, 13]]); };
const name = (s) => { const x = rnd(); return x < 0.04 ? s.toUpperCase() : x < 0.08 ? s.toLowerCase() : x < 0.11 ? s + ' ' : x < 0.12 ? ' ' + s : s; };
const typo = { 'Kuala Lumpur': 'Kuala Lumpr', 'Johor Bahru': 'Johor Baru', Penang: 'Pennang', Furniture: 'Furnitre', Lighting: 'Lightning' };
const money = (v) => { const s = v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return pick([[`RM ${s}`, 45], [`RM${s}`, 15], [s, 40]]); };
const gap = (v, p) => (rnd() < p ? pick([['', 6], ['N/A', 3], ['-', 2]]) : v);

const head = ['Order ID', 'order_date', 'STORE', 'Product  Category', 'salesChannel', 'Qty', 'unit_price', 'Discount', 'Total Amount', 'Payment Method', 'customer_rating', 'Returned?', '', 'Remarks'];
const rows = orders.map((o, i) => [
  `HG-${100001 + i}`, date(o.t), rnd() < 0.005 && typo[o.store] ? typo[o.store] : name(o.store), rnd() < 0.005 && typo[o.category] ? typo[o.category] : name(o.category), name(o.channel),
  rnd() < 0.003 ? 'two' : o.qty, money(o.price), `${o.discount}%`, gap(money(o.total), 0.012), gap(name(o.pay), 0.03), gap(o.rating, 0.16), o.returned ? pick([['Yes', 6], ['Y', 3], ['yes', 1]]) : pick([['No', 6], ['N', 3], ['no', 1]]), '', '',
]);
rows[812][8] = 'RM 98,500.00'; // a decimal point in the wrong place
rows[1630][8] = 'RM 41,990.00';
rows[2044][1] = '31/02/2025';
const messy = [];
rows.forEach((r, i) => {
  messy.push(r);
  if (rnd() < 0.013) messy.push([...r]);
  if (rnd() < 0.004) messy.push(head.map(() => ''));
  if (i === 1200 || i === 2400) messy.push(head);
});
const grand = orders.reduce((a, o) => a + o.total, 0);
messy.push(['Grand Total', '', '', '', '', orders.reduce((a, o) => a + o.qty, 0), '', '', money(grand), '', '', '', '', '']);
const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
const out = [['Rumah Cantik Home - all stores order export'], ['Generated 12/01/2026, for internal use'], [], head, ...messy].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
writeFileSync(new URL('../public/sample.csv', import.meta.url), out);
console.log(`${messy.length} lines, ${orders.length} real orders, true total RM ${grand.toFixed(2)}`);
