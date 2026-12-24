import { CURRENCY_CODES, finishNumber, headerCurrency, isoDate, readDate, readDateNumber, readNumber } from './values.js';

export const RULES = [
  ['preamble', 'Skip title lines above the table', 'Report titles and notes above the column names are not data.'],
  ['headers', 'Tidy column names', 'Consistent names are easier to read and to use in formulas.'],
  ['blankColumns', 'Remove empty columns', 'These columns have no values in any row.'],
  ['blankRows', 'Remove empty rows', 'These rows have no values in any column.'],
  ['repeatedHeaders', 'Remove repeated header rows', 'Joining several exports often leaves the column names in the middle of the data.'],
  ['totals', 'Remove total rows', 'Total rows would be counted twice when the data is added up.'],
  ['spaces', 'Remove stray spaces', 'Extra spaces make identical values look different.'],
  ['missing', 'Turn "N/A" and similar into blanks', 'Words that mean "no value" are treated as missing. Nothing is filled in.'],
  ['numbers', 'Convert text to numbers', 'Currency signs, commas and percent signs stop values from being added up.'],
  ['dates', 'Put dates in one format', 'All dates become year-month-day, which sorts correctly everywhere.'],
  ['unreadable', 'Blank out values that do not fit', 'A word in a number column, or an impossible date, cannot be used. The original is kept in the change log.'],
  ['categories', 'Match upper and lower case', 'The same name written with different capitals or punctuation becomes one name.'],
  ['typos', 'Fix likely spelling mistakes', 'A rare name one letter away from a common one is taken to be the common one.'],
  ['duplicates', 'Remove duplicate rows', 'Only rows that match in every column are removed. The first copy stays.'],
  ['outliers', 'Flag unusual numbers', 'Values far outside the normal range are marked for you to check. They are not removed.'],
].map(([id, label, why]) => ({ id, label, why }));

const EXAMPLES = 5;
const MISSING = /^(n\s*[/.]\s*a\.?|na|nan|null|nil|#n\/a|#value!|#ref!|#div\/0!|#name\?|#num!|\(?blank\)?|missing|not available|tiada|-+|–|—|\?+|\.+)$/i;
const ID_NAME = /\b(id|ids|code|kod|ref|reference|phone|tel|telephone|mobile|fax|postcode|zip|poskod|ic|nric|passport|sku|barcode|isbn|serial|account|acct|uuid|guid|email|e-mail|url)\b|\b(no|num|number|nombor)\b\.?\s*$|\b(invoice|order|receipt|ticket|transaction|phone|account|staff|employee|customer|member|student|patient|house|unit)\s+(no|num|number)\b/i;
const MEASURE_NAME = /amount|total|price|cost|sales|revenue|profit|qty|quantity|score|value|salary|income|balance|count|weight|spend|budget|units sold|jumlah|harga/i;
const DATE_NAME = /date|tarikh|time|day|dob|birth|month|period|created|updated/i;
const PERSON_NAME = /customer|client|person|patient|staff|employee|first name|last name|full name|student|surname|member|contact|address|email/i;
const KEEP_CAPS = new Set(['id', 'rm', 'usd', 'myr', 'sgd', 'eur', 'gbp', 'sku', 'kl', 'ic', 'dob', 'url', 'gst', 'sst', 'vat', 'kpi', 'ltv', 'roi', 'bmi', 'hr', 'uk', 'us', 'usa', 'pos', 'b2b', 'b2c', 'cpi', 'gdp']);
const YES = new Set(['yes', 'y', 'true', 't', 'ya']), NO = new Set(['no', 'n', 'false', 'f', 'tidak']);

const GENDER = new Map([['m', 'Male'], ['male', 'Male'], ['f', 'Female'], ['female', 'Female']]);

const tidySpaces = (s) => s.replace(/[\u200b-\u200d\ufeff\u00ad\u0000-\u0008\u000e-\u001f]/g, '').replace(/[\s\u00a0\u3000]+/g, ' ').trim();
const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function tidyHeader(raw) {
  const spaced = tidySpaces(String(raw).replace(/_+/g, ' ').replace(/([a-z\d])([A-Z][a-z])/g, '$1 $2').replace(/([a-z])(ID)\b/g, '$1 $2'));
  const shouting = spaced === spaced.toUpperCase();
  const words = spaced.split(' ').map((w) => {
    const bare = w.toLowerCase().replace(/[^a-z\d]/g, '');
    if (KEEP_CAPS.has(bare)) return w.toUpperCase();
    return !shouting && w === w.toUpperCase() && bare.length <= 4 ? w : w.toLowerCase();
  });
  const s = words.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Two spellings with the same key are the same name. "+" and "-" endings are kept so A+ and A- stay apart. */
export const nameKey = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’`]/g, '')
    .replace(/(?<=\p{L})[\s_.\-/]+(?=\p{L})/gu, '').replace(/(?<=\p{L}\p{L})\.$/u, '').replace(/\s+/g, ' ').trim();

/** True when one insert, delete, swap or replacement turns a into b. */
export function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.slice(i) === l.slice(i + 1);
}

function likelyTypo(rare, common) {
  if (/\d/.test(rare + common)) return false;
  const a = rare.toLowerCase().split(/[\s\-/]+/), b = common.toLowerCase().split(/[\s\-/]+/);
  if (a.length !== b.length) return false;
  const diff = a.map((w, i) => i).filter((i) => a[i] !== b[i]);
  if (diff.length !== 1) return false;
  const [x, y] = [a[diff[0]], b[diff[0]]];
  // Four-letter words are easy to confuse, so they need swapped letters and another word that matches: George Twon
  const swapped = a.length > 1 && y.length === 4 && [...x].sort().join('') === [...y].sort().join('');
  return (y.length >= 5 || swapped) && x[0] === y[0] && oneEditApart(x, y);
}

const median = (sorted) => { const h = (sorted.length - 1) / 2; return (sorted[Math.floor(h)] + sorted[Math.ceil(h)]) / 2; };

/**
 * Cleans a raw table.
 * opts.off: Set of rule ids to skip. opts.dateOrder: 'auto' | 'dmy' | 'mdy'. opts.log: function called for every single change.
 */
export function clean(raw, opts = {}) {
  const off = opts.off ?? new Set(), on = (id) => !off.has(id), dateOrder = opts.dateOrder ?? 'auto';
  const n = raw.n, rules = Object.fromEntries(RULES.map((r) => [r.id, { ...r, on: on(r.id), count: 0, examples: [], detail: '' }]));
  const notes = [];
  const note = (id, text, extra = {}) => notes.push({ id, text, ...extra });
  const hit = (id, count, ex) => {
    const r = rules[id];
    r.count += count;
    if (ex && r.examples.length < EXAMPLES) r.examples.push(ex);
  };

  // --- Find the table: which rows are blank, where the header is ---
  const blankOf = raw.cols.map((c) => Uint8Array.from(c.dict, (v) => (typeof v === 'string' && tidySpaces(v) === '' ? 1 : 0)));
  const fill = new Uint16Array(n);
  raw.cols.forEach((c, k) => { const b = blankOf[k], codes = c.codes; for (let r = 0; r < n; r++) if (!b[codes[r]]) fill[r]++; });
  const cell = (r, k) => { const c = raw.cols[k]; return c.dict[c.codes[r]]; };
  const rowText = (r) => raw.cols.map((_, k) => tidySpaces(String(cell(r, k)))).filter(Boolean).join(' | ').slice(0, 120);

  const sample = Array.from(fill.subarray(0, 300)).filter(Boolean).sort((a, b) => a - b);
  const typical = sample.length ? median(sample) : 0;
  let head = 0;
  if (on('preamble')) {
    const found = fill.subarray(0, 40).findIndex((f) => f >= Math.max(1, typical * 0.6) && (typical < 2 || f >= 2));
    head = Math.max(0, found);
  } else while (head < n && !fill[head]) head++;
  for (let r = 0; r < head; r++) if (fill[r]) {
    hit('preamble', 1, { row: r + 1, from: rowText(r), to: 'Skipped' });
    opts.log?.('preamble', r + 1, '', rowText(r), '');
  }

  const looksValue = (v) => typeof v === 'number' || !!readNumber(v) || !!readDate(v);
  const yearLike = (v) => /^(19|20)\d{2}$/.test(String(v).trim());
  let headerVotes = 0, dataVotes = 0;
  raw.cols.forEach((_, k) => {
    if (head >= n || blankOf[k][raw.cols[k].codes[head]]) return;
    const below = [];
    for (let r = head + 1; r < Math.min(n, head + 40); r++) if (!blankOf[k][raw.cols[k].codes[r]]) below.push(cell(r, k));
    if (!below.length || below.filter(looksValue).length < below.length * 0.7 || yearLike(cell(head, k))) return;
    looksValue(cell(head, k)) ? dataVotes++ : headerVotes++;
  });
  const headless = dataVotes > headerVotes;
  const start = headless ? head : head + 1;
  if (headless) note('headless', 'The file has no column names, so the columns are called Column 1, Column 2 and so on. Add names to the file for a clearer dashboard.');

  const alive = new Uint8Array(n).fill(1, Math.min(start, n));
  const bodyRows = Math.max(0, n - start);
  if (on('blankRows')) for (let r = start; r < n; r++) if (!fill[r]) { alive[r] = 0; hit('blankRows', 1, { row: r + 1, from: 'Empty row', to: 'Removed' }); opts.log?.('blankRows', r + 1, '', '', ''); }

  // --- Repeated headers and totals ---
  const headerCells = headless ? [] : raw.cols.map((_, k) => tidySpaces(String(cell(head, k))).toLowerCase());
  const headerFill = headerCells.filter(Boolean).length;
  const dropRow = (id, r) => { alive[r] = 0; hit(id, 1, { row: r + 1, from: rowText(r), to: 'Removed' }); opts.log?.(id, r + 1, '', rowText(r), ''); };
  if (!headless && on('repeatedHeaders') && headerFill) {
    const k = headerCells.findIndex(Boolean);
    const same = Uint8Array.from(raw.cols[k].dict, (v) => (tidySpaces(String(v)).toLowerCase() === headerCells[k] ? 1 : 0));
    for (let r = start; r < n; r++) if (alive[r] && same[raw.cols[k].codes[r]] && fill[r] === headerFill && raw.cols.every((_, j) => tidySpaces(String(cell(r, j))).toLowerCase() === headerCells[j])) dropRow('repeatedHeaders', r);
  }
  if (on('totals') && typical >= 3) {
    const isTotal = raw.cols.map((c) => Uint8Array.from(c.dict, (v) => (typeof v === 'string' && /^\s*((grand|sub|overall|running)[\s-]*)?(total|jumlah)s?\s*:?\s*$/i.test(v) ? 1 : 0)));
    const some = isTotal.map((d) => d.includes(1));
    for (let r = start; r < n; r++) {
      if (!alive[r] || fill[r] > typical * 0.7) continue;
      const first = raw.cols.findIndex((c, k) => !blankOf[k][c.codes[r]]);
      if (first >= 0 && some[first] && isTotal[first][raw.cols[first].codes[r]]) dropRow('totals', r);
    }
  }

  // --- Columns ---
  const used = new Set();
  const cols = [];
  let rowsAlive = 0;
  for (let r = start; r < n; r++) rowsAlive += alive[r];

  raw.cols.forEach((c, k) => {
    const freq = new Int32Array(c.dict.length), firstRow = new Int32Array(c.dict.length).fill(-1);
    for (let r = start; r < n; r++) if (alive[r]) { const code = c.codes[r]; if (!freq[code]++) firstRow[code] = r; }
    const hasData = freq.some((f, i) => f && !blankOf[k][i]);
    const original = headless || head >= n ? '' : String(cell(head, k));
    const tidied = tidyHeader(original);
    if (!hasData && !tidied) { if (rowsAlive && on('blankColumns')) { hit('blankColumns', 1, { row: '', from: `Column ${k + 1}, no name`, to: 'Removed' }); opts.log?.('blankColumns', '', `Column ${k + 1}`, '', 'removed'); } return; }
    if (!hasData && on('blankColumns') && rowsAlive) { hit('blankColumns', 1, { row: '', from: tidied, to: 'Removed' }); opts.log?.('blankColumns', '', tidied, '', 'removed'); return; }
    let name = on('headers') ? tidied : original;
    if (!name.trim()) {
      name = `Column ${k + 1}`;
      if (!headless) note('unnamed', `Column ${k + 1} has values in ${plural(freq.reduce((a, f, i) => a + (blankOf[k][i] ? 0 : f), 0), 'row')} but no name. ${k >= headerFill ? 'This can happen when a value contains an extra comma, which pushes the rest of that row to the right.' : ''}`.trim());
    }
    const base = name;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})`;
    used.add(name.toLowerCase());
    if (!headless && name !== original && original.trim()) { hit('headers', 1, { row: head + 1, from: original, to: name }); opts.log?.('headers', head + 1, name, original, name); }
    cols.push(cleanColumn({ name, k, dict: c.dict, codes: c.codes, freq, firstRow, blank: blankOf[k] }));
  });

  function cleanColumn(col) {
    const { name, dict, freq, firstRow, blank } = col, size = dict.length;
    const changes = opts.log ? new Map() : null; // distinct value -> list of [rule, from, to]
    const change = (id, i, from, to) => {
      hit(id, freq[i], { row: firstRow[i] + 1, column: name, from: String(from), to: String(to) });
      if (changes) changes.has(i) ? changes.get(i).push([id, from, to]) : changes.set(i, [[id, from, to]]);
    };

    // Spaces and placeholders
    const text = new Array(size);
    let twoLetters = true;
    for (let i = 0; i < size; i++) {
      if (!freq[i] || blank[i]) { text[i] = null; continue; }
      const v = dict[i];
      text[i] = v;
      if (typeof v !== 'string') { twoLetters = false; continue; }
      const t = tidySpaces(v);
      if (t !== v && on('spaces')) { change('spaces', i, v, t); text[i] = t; }
      if (!/^[A-Z]{2}$/.test(t)) twoLetters = false;
    }
    if (on('missing')) for (let i = 0; i < size; i++) {
      // "NA" in a column of two-letter codes is Namibia, not a blank
      if (typeof text[i] === 'string' && MISSING.test(text[i].trim()) && !(twoLetters && freq.length > 3)) { change('missing', i, text[i], 'blank'); text[i] = null; }
    }

    const out = { name, codes: col.codes, kind: 'text', unit: '', currency: null, changes };
    const live = [];
    let total = 0;
    for (let i = 0; i < size; i++) if (text[i] !== null) { live.push(i); total += freq[i]; }
    const str = (i) => (typeof text[i] === 'string' ? text[i].trim() : text[i]);

    // Does this column hold identifiers that only look like numbers?
    const ints = live.filter((i) => /^\d+$/.test(String(str(i)))), intShare = sum(ints) / (total || 1);
    const leadingZero = live.some((i) => typeof text[i] === 'string' && /^0\d+$/.test(str(i)));
    const tooLong = ints.some((i) => String(str(i)).length > 15);
    let idLike = tooLong || leadingZero || (ID_NAME.test(name) && !MEASURE_NAME.test(name));
    if (!idLike && intShare > 0.98 && ints.length >= 20 && ints.length >= total * 0.95 && !MEASURE_NAME.test(name) && !DATE_NAME.test(name)) {
      let lo = Infinity, hi = -Infinity;
      for (const i of ints) { const v = +str(i); if (v < lo) lo = v; if (v > hi) hi = v; }
      idLike = hi - lo < ints.length * 1.5 || (String(lo).length === String(hi).length && String(lo).length >= 6);
    }
    function sum(list) { let s = 0; for (const i of list) s += freq[i]; return s; }

    // Dates
    if (live.length && !(idLike && !DATE_NAME.test(name))) {
      const read = new Map();
      let share = 0, months = 0, times = 0, serials = 0;
      const hinted = DATE_NAME.test(name);
      for (const i of live) { const p = readDate(str(i)); if (p) { read.set(i, p); share += freq[i]; } }
      if (hinted || share > total * 0.5) for (const i of live) if (!read.has(i)) { const p = readDateNumber(str(i)); if (p) { read.set(i, p); share += freq[i]; serials += freq[i]; } }
      const misfit = share < total || [...read.values()].some((p) => Number.isNaN(p.at('dmy')) && Number.isNaN(p.at('mdy')));
      const allIso = [...read.values()].every((p) => p.iso);
      if (share >= total * 0.8 && (on('unreadable') || !misfit) && (on('dates') || allIso)) {
        let dmy = 0, mdy = 0, either = 0;
        for (const [i, p] of read) { if (p.order === 'dmy') dmy += freq[i]; else if (p.order === 'mdy') mdy += freq[i]; else if (p.order === 'either') either += freq[i]; if (p.monthOnly) months += freq[i]; if (p.hasTime) times += freq[i]; }
        const order = dateOrder !== 'auto' ? dateOrder : mdy > dmy ? 'mdy' : 'dmy';
        const num = new Float64Array(size).fill(NaN), format = months === share ? 'month' : times ? 'time' : 'date';
        for (const i of live) {
          const p = read.get(i), t = p ? p.at(order) : NaN;
          num[i] = t;
          if (Number.isNaN(t)) change('unreadable', i, text[i], 'blank');
          else if (isoDate(t, format) !== text[i]) change('dates', i, text[i], isoDate(t, format));
        }
        if (either) {
          const pick = order === 'dmy' ? 'day first (31/12)' : 'month first (12/31)';
          const why = dateOrder !== 'auto' ? 'because you chose it' : dmy && mdy ? `because most of the clear dates are written that way, but ${plural(Math.min(dmy, mdy), 'date')} in the same column ${Math.min(dmy, mdy) === 1 ? 'is' : 'are'} written the other way, so check a few` : dmy || mdy ? 'because the other dates in this column can only be read that way' : 'as an assumption, because nothing in this column shows which is right';
          note('dateOrder', `${name}: ${plural(either, 'date')} such as ${dict[[...read].find(([, p]) => p.order === 'either')[0]]} could be read two ways. Read as ${pick} ${why}.`, { control: 'dateOrder', urgent: dateOrder === 'auto' && !(!!dmy !== !!mdy) });
        }
        if (serials) note('dateSerial', `${name}: ${plural(serials, 'date')} stored as plain numbers, the way Excel stores dates, ${serials === 1 ? 'was' : 'were'} converted.`);
        if (months && months !== share) note('dateMonth', `${name}: ${plural(months, 'date')} had only a month and year, so the first day of that month is used.`);
        return Object.assign(out, { kind: 'date', format }, encodeNumbers(num));
      }
    }

    // Numbers
    if (live.length && !idLike) {
      const read = new Map();
      let share = 0, us = 0, eu = 0, either = 0, pct = 0;
      const curr = new Map(), units = new Map();
      for (const i of live) {
        const p = readNumber(str(i));
        if (!p) continue;
        read.set(i, p); share += freq[i];
        if (p.style === 'us' || p.dot) us += freq[i]; else if (p.style === 'eu') eu += freq[i]; else if (p.style === 'either') either += freq[i];
        if (p.percent) pct += freq[i];
        if (p.currency) curr.set(p.currency, (curr.get(p.currency) ?? 0) + freq[i]);
        if (p.unit) units.set(p.unit, (units.get(p.unit) ?? 0) + freq[i]);
      }
      const plainOnly = live.every((i) => typeof text[i] === 'number' || /^-?\d+(\.\d+)?$/.test(str(i)));
      const unitOk = units.size === 0 || (units.size === 1 && share > 0); // "5 kg" and "300 g" must not be added together
      if (units.size > 1 && share >= total * 0.8) note('units', `${name}: values use different units (${[...units.keys()].slice(0, 4).join(', ')}), so they were left as text instead of being added together.`);
      if (share >= total * 0.8 && unitOk && (on('unreadable') || share === total) && (on('numbers') || plainOnly)) {
        const style = eu > us ? 'eu' : 'us', num = new Float64Array(size).fill(NaN);
        const mixed = curr.size > 1, codes = mixed ? new Array(size).fill(null) : null;
        for (const i of live) {
          const p = read.get(i), v = p ? finishNumber(p, style) : NaN;
          num[i] = v;
          if (!p) change('unreadable', i, text[i], 'blank');
          else if (typeof text[i] === 'string' && Number(text[i]) !== v || typeof text[i] === 'string' && !/^-?[\d.]+$/.test(text[i])) change('numbers', i, text[i], v);
          if (mixed && p) codes[i] = p.currency;
        }
        const bare = share - sumMap(curr);
        out.unit = pct || /%|percent|peratus/i.test(name) ? '%' : [...units.keys()][0] ?? '';
        out.currency = mixed ? null : [...curr.keys()][0] ?? headerCurrency(name);
        if (mixed) {
          out.currencyCodes = codes;
          note('currency', `${name} mixes currencies (${[...curr].sort((a, b) => b[1] - a[1]).map(([c, x]) => `${c} in ${plural(x, 'row')}`).join(', ')}${bare ? `, ${plural(bare, 'row')} with no currency sign` : ''}). No exchange rate is applied. A "${name} currency" column was added, and totals use only the most common currency.`, { urgent: true });
        } else if (curr.size && bare) note('currencyBare', `${name}: ${plural(bare, 'value')} had no currency sign and ${bare === 1 ? 'is' : 'are'} assumed to be ${[...curr.keys()][0]} like the rest.`);
        if (pct && pct < share) note('percent', `${name}: ${plural(share - pct, 'value')} had no % sign and ${share - pct === 1 ? 'was' : 'were'} read as a percentage like the rest, so 0.5 means 0.5%.`);
        if (us && eu) note('decimals', `${name} uses both 1,234.50 and 1.234,50 styles. Each clear value was read on its own. Unclear ones such as 1,234 were read ${style === 'eu' ? 'with a decimal comma' : 'as thousands'}.`, { urgent: true });
        else if (eu && either) note('decimals', `${name} uses decimal commas, so 1.234 was read as one thousand two hundred and thirty-four.`);
        return Object.assign(out, { kind: 'number' }, encodeNumbers(num));
      }
    }

    // Text
    if (idLike && intShare > 0.5) out.note = 'Looks like a number but is a label, so it is never added up.';
    const final = text.map((v) => (v === null ? null : String(v)));
    out.idName = idLike;
    const distinct = live.length, hasDigits = live.slice(0, 200).filter((i) => /\d/.test(final[i])).length > Math.min(200, live.length) * 0.8;
    if (!idLike && total >= 10 && distinct > total * 0.9 && hasDigits && !live.slice(0, 200).some((i) => /\s/.test(final[i]))) out.idName = idLike = true;
    if (!idLike && live.length) {
      const groups = new Map();
      for (const i of live) { const key = nameKey(final[i]); const g = groups.get(key); if (g) g.push(i); else groups.set(key, [i]); }
      const keys = [...groups.keys()], yesNo = keys.length >= 2 && keys.every((x) => YES.has(x) || NO.has(x) || x === '1' || x === '0') && keys.some((x) => YES.has(x) || NO.has(x));
      const count = (list) => sum(list);
      // "M" can mean medium, so it only becomes Male next to a word that settles it
      const gender = keys.length >= 3 && keys.every((x) => GENDER.has(x)) ? GENDER : null;
      if (on('categories')) {
        for (const [key, list] of groups) {
          let to;
          if (gender) to = gender.get(key);
          else if (yesNo) to = YES.has(key) || key === '1' ? 'Yes' : 'No';
          else if (list.length > 1) {
            const messy = (s) => (s === s.toUpperCase() && s.length > 3) || s === s.toLowerCase() ? 1 : 0;
            const best = [...list].sort((a, b) => messy(final[a]) - messy(final[b]) || freq[b] - freq[a])[0];
            to = final[best];
            if (messy(to) && to.length > 3 && !PERSON_NAME.test(name)) to = to.toLowerCase().replace(/(^|[\s\-/])\p{L}/gu, (c) => c.toUpperCase());
          } else continue;
          for (const i of list) if (final[i] !== to) { change('categories', i, final[i], to); final[i] = to; }
        }
      }
      if (on('typos') && !yesNo && groups.size <= 200 && groups.size < total * 0.5 && !PERSON_NAME.test(name)) {
        const byName = new Map();
        for (const i of live) { const g = byName.get(final[i]); if (g) g.push(i); else byName.set(final[i], [i]); }
        const ranked = [...byName].map(([v, list]) => ({ v, list, n: count(list) })).sort((a, b) => b.n - a.n);
        for (const rare of ranked) {
          const target = ranked.find((c) => c.n >= 5 && c.n >= rare.n * 10 && likelyTypo(rare.v, c.v));
          if (target) for (const i of rare.list) { change('typos', i, final[i], target.v); final[i] = target.v; }
        }
      }
    }
    // Same text gets the same number, so grouping and duplicate checks are simple comparisons
    const words = [], seen = new Map(), id = new Int32Array(size).fill(-1);
    for (let i = 0; i < size; i++) if (final[i] !== null) { let x = seen.get(final[i]); if (x === undefined) { x = words.length; words.push(final[i]); seen.set(final[i], x); } id[i] = x; }
    return Object.assign(out, { id, words });
  }

  function sumMap(m) { let s = 0; for (const v of m.values()) s += v; return s; }
  function encodeNumbers(num) {
    const seen = new Map(), id = new Int32Array(num.length).fill(-1);
    num.forEach((v, i) => { if (Number.isNaN(v)) return; let x = seen.get(v); if (x === undefined) seen.set(v, (x = seen.size)); id[i] = x; });
    return { id, num };
  }

  // --- Duplicates ---
  const key = cols.find((c) => c.kind === 'text' && c.idName);
  if (on('duplicates') && cols.length >= 3) {
    const seen = new Map();
    const firstCol = cols[0].name;
    for (let r = start; r < n; r++) {
      if (!alive[r]) continue;
      let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
      for (const c of cols) { const x = c.id[c.codes[r]]; h1 = Math.imul(h1 ^ x, 16777619); h2 = Math.imul(h2 ^ (x + 0x7f4a7c15), 2246822519) ^ (h2 >>> 13); }
      const hash = (h1 >>> 0) * 2097152 + (h2 >>> 11);
      const first = seen.get(hash);
      if (first === undefined) seen.set(hash, r);
      else if (cols.every((c) => c.id[c.codes[r]] === c.id[c.codes[first]])) {
        alive[r] = 0;
        hit('duplicates', 1, { row: r + 1, column: firstCol, from: rowText(r), to: `Removed, same as row ${first + 1}` });
        opts.log?.('duplicates', r + 1, '', rowText(r), `same as row ${first + 1}`);
      }
    }
    if (rules.duplicates.count && !key) note('duplicatesNoId', `No ID column was found, so some of the ${plural(rules.duplicates.count, 'duplicate row')} could be real repeats. Switch the rule off if repeats are normal in this data.`, { urgent: true });
  } else if (cols.length && cols.length < 3) rules.duplicates.detail = 'Skipped, because repeats are expected in a file with only one or two columns.';

  if (opts.log) for (const c of cols) if (c.changes.size) for (let r = start; r < n; r++) { const list = c.changes.get(c.codes[r]); if (list && fill[r] && (alive[r] || on('duplicates'))) for (const [id, from, to] of list) opts.log(id, r + 1, c.name, from, to); }

  // --- Compact the kept rows ---
  let m = 0;
  for (let r = start; r < n; r++) m += alive[r];
  const rowNumber = new Int32Array(m);
  for (let r = start, i = 0; r < n; r++) if (alive[r]) rowNumber[i++] = r + 1;
  const table = { n: m, rowNumber, columns: [], flags: new Uint8Array(m) };
  for (const c of cols) {
    const col = { name: c.name, kind: c.kind, unit: c.unit, currency: c.currency, format: c.format, idName: c.idName, note: c.note, missing: 0 };
    if (c.kind === 'text') {
      const codes = new Int32Array(m), map = new Int32Array(c.words.length).fill(-1), dict = [];
      for (let i = 0; i < m; i++) {
        const x = c.id[c.codes[rowNumber[i] - 1]];
        if (x < 0) { codes[i] = -1; col.missing++; } else { if (map[x] < 0) { map[x] = dict.length; dict.push(c.words[x]); } codes[i] = map[x]; }
      }
      Object.assign(col, { codes, dict });
    } else {
      const values = new Float64Array(m);
      for (let i = 0; i < m; i++) { values[i] = c.num[c.codes[rowNumber[i] - 1]]; if (Number.isNaN(values[i])) col.missing++; }
      col.values = values;
    }
    table.columns.push(col);
    if (c.currencyCodes) {
      const dict = [...new Set(c.currencyCodes.filter(Boolean))], codes = new Int32Array(m);
      for (let i = 0; i < m; i++) codes[i] = dict.indexOf(c.currencyCodes[c.codes[rowNumber[i] - 1]]);
      const extra = { name: `${c.name} currency`, kind: 'text', unit: '', currency: null, codes, dict, missing: codes.reduce((a, x) => a + (x < 0), 0), isCurrency: true };
      table.columns.push(extra);
      col.currencyCol = extra.name;
      const counts = dict.map((_, x) => codes.reduce((a, y) => a + (x === y), 0));
      col.currency = dict[counts.indexOf(Math.max(...counts))];
    }
  }

  // A separate currency column applies to every money column without its own signs
  const cc = table.columns.find((c) => c.kind === 'text' && !c.isCurrency && c.dict.length && c.dict.length <= 12 && c.dict.every((d) => CURRENCY_CODES.has(d.toUpperCase()) || d === 'RM'));
  if (cc) {
    const counts = new Array(cc.dict.length).fill(0);
    for (const x of cc.codes) if (x >= 0) counts[x]++;
    const main = cc.dict[counts.indexOf(Math.max(...counts))];
    const money = table.columns.filter((c) => c.kind === 'number' && !c.currency && !c.currencyCol && !c.unit && /amount|total|price|cost|sales|revenue|profit|value|fee|salary|income|spend|budget/i.test(c.name));
    for (const c of money) { c.currency = main === 'RM' ? 'MYR' : main.toUpperCase(); if (cc.dict.length > 1) c.currencyCol = cc.name; }
    if (money.length && cc.dict.length > 1) note('currency', `${cc.name} lists several currencies (${cc.dict.slice(0, 6).join(', ')}). No exchange rate is applied, so totals use only ${main}, the most common one.`, { urgent: true });
  }

  // --- Outliers: far outside the middle half of the values ---
  for (const col of table.columns) {
    if (col.kind !== 'number' || !on('outliers')) continue;
    const v = Array.from(col.values).filter((x) => !Number.isNaN(x));
    if (v.length < 20 || new Set(v.slice(0, 5000)).size <= 12) continue; // a 1 to 5 rating has no unusual values
    const s = Float64Array.from(v).sort(), q = (p) => s[Math.round((s.length - 1) * p)];
    // Money is usually lopsided, so positive lopsided columns are judged by ratio instead of distance
    const logScale = s[0] > 0 && q(0.75) - q(0.5) > (q(0.5) - q(0.25)) * 1.2;
    const f = logScale ? Math.log : (x) => x, g = logScale ? Math.exp : (x) => x;
    const iqr = f(q(0.75)) - f(q(0.25));
    if (!(iqr > 0)) continue;
    const lo = g(f(q(0.25)) - 3 * iqr), hi = g(f(q(0.75)) + 3 * iqr);
    col.outliers = 0;
    for (let i = 0; i < m; i++) if (col.values[i] < lo || col.values[i] > hi) {
      col.outliers++; table.flags[i] = 1;
      hit('outliers', 1, { row: rowNumber[i], column: col.name, from: String(col.values[i]), to: `Kept. Most values are between ${+q(0.25).toPrecision(4)} and ${+q(0.75).toPrecision(4)}` });
      opts.log?.('outliers', rowNumber[i], col.name, col.values[i], 'kept, flagged');
    }
  }

  // --- Things worth a look that were not changed ---
  const idCol = table.columns.find((c) => c.kind === 'text' && c.idName && c.dict.length >= (m - c.missing) * 0.9 && m - c.missing > 1);
  if (idCol) {
    table.key = idCol.name;
    const extra = m - idCol.missing - idCol.dict.length;
    if (extra) note('idConflict', `${plural(extra, 'row')} ${extra === 1 ? 'repeats' : 'repeat'} an earlier ${idCol.name} but ${extra === 1 ? 'has' : 'have'} different details. ${extra === 1 ? 'It was' : 'They were'} kept, because it is not clear which is right.`, { urgent: true });
  }
  const tomorrow = Date.now() + 864e5;
  for (const c of table.columns) {
    if (c.kind === 'date' && !/due|expir|end|renew|deliver|next/i.test(c.name)) { let x = 0; for (const t of c.values) x += t > tomorrow; if (x) note('future', `${c.name}: ${plural(x, 'date')} ${x === 1 ? 'is' : 'are'} in the future.`); }
    if (c.kind === 'number' && /price|qty|quantity|age|units|amount|sales|revenue|total/i.test(c.name)) { let x = 0; for (const t of c.values) x += t < 0; if (x) note('negative', `${c.name}: ${plural(x, 'value')} below zero, possibly refunds or corrections. ${x === 1 ? 'It is' : 'They are'} included in totals.`); }
    if (c.missing > m * 0.2 && c.missing < m) note('missingMany', `${c.name} is blank in ${Math.round((c.missing / m) * 100)}% of rows.`);
  }

  const report = { rowsIn: bodyRows, colsIn: raw.cols.length, rowsOut: m, colsOut: table.columns.length, rules: Object.values(rules), notes, headerRow: headless ? 0 : head + 1 };
  return { table, report };
}

const FORMULA = /^[=+\-@\t\r]/;
/** Quotes a value for CSV. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isNaN(v) ? '' : String(v);
  if (FORMULA.test(v)) v = "'" + v;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function cellText(col, i) {
  return col.kind === 'text' ? (col.codes[i] < 0 ? null : col.dict[col.codes[i]]) : col.kind === 'date' ? isoDate(col.values[i], col.format) : col.values[i];
}

/** Returns the cleaned file as text parts, ready for a Blob. */
export function toCsv(table) {
  const flag = table.flags.includes(1);
  const parts = ['\ufeff' + [...table.columns.map((c) => c.name), ...(flag ? ['Flagged as unusual'] : [])].map(csvCell).join(',') + '\r\n'];
  let buf = '';
  for (let i = 0; i < table.n; i++) {
    buf += table.columns.map((c) => csvCell(cellText(c, i))).join(',') + (flag ? (table.flags[i] ? ',Yes' : ',') : '') + '\r\n';
    if (buf.length > 1 << 20) { parts.push(buf); buf = ''; }
  }
  parts.push(buf);
  return parts;
}
