// All heavy work happens here, off the main thread, so the page never freezes.
import readXlsx from 'read-excel-file/web-worker';
import { readFile, UserError } from './parse.js';
import { cellText, clean, csvCell, toCsv } from './clean.js';
import { compute, describe } from './analyse.js';
import { charts, flagMatters, flagText, kpis, plan, summary } from './words.js';

let sheets, raw, table, report, roles, opts = {}, bytes = 0;

const tell = (stage, share) => postMessage({ progress: { stage, share } });

function runClean() {
  ({ table, report } = clean(raw, opts));
  roles = describe(table);
  const preview = Array.from({ length: Math.min(12, table.n) }, (_, i) => table.columns.map((c) => cellText(c, i)));
  const date = roles.dates[0];
  let lo = Infinity, hi = -Infinity;
  if (date) for (const t of date.values) { if (t < lo) lo = t; if (t > hi) hi = t; }
  return {
    report, preview,
    columns: table.columns.map((c) => ({ name: c.name, kind: c.kind, format: c.format, unit: c.unit, currency: c.currency, missing: c.missing, distinct: c.dict?.length, idName: c.idName, note: c.note })),
    flagged: table.flags.reduce((a, b) => a + b, 0),
    measures: roles.measures.map((m) => ({ id: m.id, name: m.rate ? `Share marked ${m.label}` : m.name, good: m.good, goodKnown: m.goodKnown })),
    filters: roles.cats.filter((c) => c.dict.length <= 200).slice(0, 6).map((c) => ({ name: c.name, values: c.ordered ? c.dict : [...c.dict].sort((a, b) => a.localeCompare(b)) })),
    dates: date && hi > lo ? { name: date.name, lo, hi } : null,
  };
}

const bare = (m) => m && { ...m, values: undefined, col: undefined, linked: undefined };

const actions = {
  async load({ buffer, name }) {
    tell('Reading your file', 0);
    let last = 0;
    bytes = buffer.byteLength;
    const file = await readFile(buffer, name, readXlsx, (s) => { if (s - last > 0.03) tell('Reading your file', (last = s)); });
    sheets = file.sheets;
    opts = {};
    // The sheet with the most data is usually the one people mean
    const best = sheets.reduce((b, s, i) => (s.raw.n * s.raw.cols.length > sheets[b].raw.n * sheets[b].raw.cols.length ? i : b), 0);
    return { ...actions.sheet({ index: best }), sheetNames: sheets.map((s) => s.name), encoding: file.encoding };
  },
  sheet({ index }) {
    raw = sheets[index].raw;
    tell('Cleaning');
    const out = runClean();
    if (!table.n || !table.columns.length) throw new UserError('This file has column names but no rows of data under them. Check the export settings, then try again.');
    return { ...out, sheet: index };
  },
  clean(next) {
    opts = { off: new Set(next.off), dateOrder: next.dateOrder };
    return runClean();
  },
  analyse({ filters, active }) {
    const a = compute(table, roles, filters);
    const strip = (c) => ({ ...c, m: bare(c.m), x: bare(c.x), y: bare(c.y) });
    return { rows: a.rows, of: a.of, flagged: a.flagged, flagText: a.flagged && a.rows ? flagText(a) : '', flagMatters: a.rows > 0 && flagMatters(a), measure: bare(a.measure), kpis: a.rows ? kpis(a, table) : [], charts: a.rows ? charts(a, roles).map(strip) : [], summary: summary(a, table, report, active), plan: a.rows ? plan(a, table, report) : null };
  },
  download() {
    return new Blob(toCsv(table), { type: 'text/csv' });
  },
  log() {
    const names = Object.fromEntries(report.rules.map((r) => [r.id, r.label])), parts = ['\ufeffRule,Row in original file,Column,Before,After\r\n'];
    let buf = '';
    clean(raw, { ...opts, log: (id, row, col, from, to) => { buf += [names[id], row, col, String(from), String(to)].map(csvCell).join(',') + '\r\n'; if (buf.length > 1 << 20) { parts.push(buf); buf = ''; } } });
    parts.push(buf);
    return new Blob(parts, { type: 'text/csv' });
  },
};

onmessage = async ({ data: { id, type, payload } }) => {
  try {
    postMessage({ id, result: await actions[type](payload ?? {}) });
  } catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    postMessage({ id, error: e instanceof UserError ? e.message : e instanceof RangeError && bytes > 10 * 1024 * 1024 ? 'This file is too big for this browser to hold in memory. Split it, for example by year, or close other tabs and try again.' : 'Something in this file could not be processed. Save a fresh copy as CSV and try again. If it still fails, remove unusual columns one at a time.' });
  }
};
