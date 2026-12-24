import Papa from 'papaparse';

export const MAX_BYTES = 200 * 1024 * 1024;
export const MAX_XLSX_BYTES = 40 * 1024 * 1024;
export const MAX_ROWS = 1_000_000;
export const MAX_COLS = 300;

/** An error whose message is written for the person using the app. */
export class UserError extends Error {}

const mb = (b) => `${Math.round(b / 1048576)} MB`;

/**
 * Stores each column as a list of distinct values plus one small number per row.
 * Cleaning then works on distinct values, which is what keeps big files fast.
 */
export class RawTable {
  constructor() {
    this.cols = [];
    this.n = 0;
    this.capacity = 1024;
  }
  addRow(row) {
    if (this.n >= MAX_ROWS + 50) throw new UserError(`This file has more than ${MAX_ROWS.toLocaleString('en')} rows, which is the most Rapi can handle. Split it, for example by year, and try one part.`);
    if (row.length > MAX_COLS) {
      let last = row.length;
      while (last && (row[last - 1] === '' || row[last - 1] == null)) last--;
      if (last > MAX_COLS) throw new UserError(`This file has more than ${MAX_COLS} columns. Keep the ones you need and try again.`);
      row = row.slice(0, last);
    }
    if (this.n === this.capacity) {
      this.capacity *= 2;
      for (const c of this.cols) {
        const bigger = new Int32Array(this.capacity);
        bigger.set(c.codes);
        c.codes = bigger;
      }
    }
    while (this.cols.length < row.length) this.cols.push({ dict: [''], map: new Map([['', 0]]), codes: new Int32Array(this.capacity) });
    for (let i = 0; i < row.length; i++) {
      let v = row[i];
      if (v === '' || v == null) continue; // code 0 already means empty
      if (v instanceof Date) v = isNaN(v) ? '' : v.toISOString().replace(/T00:00:00\.000Z$/, '').replace(/\.\d+Z$/, '').replace('T', ' ');
      else if (typeof v === 'boolean') v = v ? 'TRUE' : 'FALSE';
      const c = this.cols[i];
      let code = c.map.get(v);
      if (code === undefined) {
        code = c.dict.length;
        c.dict.push(v);
        c.map.set(v, code);
      }
      c.codes[this.n] = code;
    }
    this.n++;
  }
  finish() {
    for (const c of this.cols) delete c.map;
    return this;
  }
}

export function fromRows(rows) {
  const t = new RawTable();
  for (const r of rows) t.addRow(r);
  return t.finish();
}

export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'UTF-16' };
  const head = bytes.subarray(0, 4000);
  if (head.filter((b) => b === 0).length > head.length / 4) {
    // Plain English text in UTF-16 has a zero in every second byte
    if (head.every((b, i) => i % 2 === 0 || b === 0)) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16' };
    throw new UserError('This does not look like a data file. Export your data as CSV or Excel (.xlsx) and try again.');
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252' };
  }
}

export function parseCsv(text, onProgress = () => {}) {
  const table = new RawTable();
  let delimiter = '';
  const sep = /^sep=(.)\r?\n/i.exec(text.slice(0, 10));
  if (sep) text = text.slice(sep[0].length);
  let failure;
  Papa.parse(text, {
    delimiter: sep ? sep[1] : '',
    chunkSize: 4 * 1024 * 1024,
    chunk({ data, meta }, parser) {
      delimiter ||= meta.delimiter;
      try {
        for (const row of data) table.addRow(row);
      } catch (e) {
        failure = e;
        parser.abort();
      }
      onProgress(meta.cursor / text.length);
    },
    error(e) { failure = e; },
  });
  if (failure) throw failure;
  // A final line break is not a blank row
  if (table.n && table.cols.every((c) => c.codes[table.n - 1] === 0)) table.n--;
  return { raw: table.finish(), delimiter };
}

const starts = (bytes, ...sig) => sig.every((b, i) => bytes[i] === b);

/** Reads a file into raw tables. `readXlsx` is passed in so tests and the worker can use different builds. */
export async function readFile(buffer, name, readXlsx, onProgress) {
  const bytes = new Uint8Array(buffer);
  if (!bytes.length) throw new UserError('This file is empty. Check that the export finished, then try again.');
  if (bytes.length > MAX_BYTES) throw new UserError(`This file is ${mb(bytes.length)}. The limit is ${mb(MAX_BYTES)}. Split it, for example by year, or remove columns you do not need.`);

  if (starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)) throw new UserError('This is an older Excel file (.xls) or a password-protected one. Open it in Excel, remove any password, save it as .xlsx or CSV, and try again.');
  if (starts(bytes, 0x25, 0x50, 0x44, 0x46)) throw new UserError('This is a PDF. Rapi reads CSV and Excel (.xlsx) files. Export the data from where the PDF was made.');

  if (starts(bytes, 0x50, 0x4b)) {
    if (bytes.length > MAX_XLSX_BYTES) throw new UserError(`This Excel file is ${mb(bytes.length)}. The limit for Excel is ${mb(MAX_XLSX_BYTES)}. Save it as CSV, which can be up to ${mb(MAX_BYTES)}.`);
    let sheets;
    try {
      sheets = await readXlsx(buffer);
    } catch (e) {
      console.error(e);
      throw new UserError('This Excel file could not be opened. It may be damaged. Open it in Excel, save a new copy as .xlsx or CSV, and try again.');
    }
    const used = sheets.filter((s) => s.data.some((r) => r.some((v) => v !== null && v !== '')));
    if (!used.length) throw new UserError('This Excel file has no data in any sheet.');
    return { sheets: used.map((s) => ({ name: s.sheet, raw: fromRows(s.data) })), encoding: 'Excel' };
  }

  const { text, encoding } = decode(bytes);
  if (!text.trim()) throw new UserError('This file is empty. Check that the export finished, then try again.');
  if (/^\s*(<!doctype html|<html|<table|<\?xml)/i.test(text.slice(0, 500))) throw new UserError('This file is a web page saved with a spreadsheet name. Open it in Excel, save it as .xlsx or CSV, and try again.');
  if (/^\s*[[{]/.test(text.slice(0, 50)) && /\.json$/i.test(name)) throw new UserError('This is a JSON file. Rapi reads CSV and Excel (.xlsx) files.');
  const { raw, delimiter } = parseCsv(text, onProgress);
  return { sheets: [{ name: '', raw }], encoding, delimiter };
}
