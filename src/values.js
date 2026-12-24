// Reading single values: numbers, currencies and dates written the many ways people write them.

export const CURRENCIES = {
  RM: 'MYR', MYR: 'MYR', 'US$': 'USD', USD: 'USD', $: 'USD', 'S$': 'SGD', SGD: 'SGD', 'A$': 'AUD', AUD: 'AUD', 'HK$': 'HKD', HKD: 'HKD',
  '€': 'EUR', EUR: 'EUR', '£': 'GBP', GBP: 'GBP', '¥': 'JPY', JPY: 'JPY', CNY: 'CNY', RMB: 'CNY', '₹': 'INR', INR: 'INR', RP: 'IDR', IDR: 'IDR',
  '฿': 'THB', THB: 'THB', '₱': 'PHP', PHP: 'PHP', '₩': 'KRW', KRW: 'KRW', '₫': 'VND', VND: 'VND', CAD: 'CAD', NZD: 'NZD', CHF: 'CHF',
};
export const CURRENCY_CODES = new Set(Object.values(CURRENCIES));
const esc = (s) => s.replace(/[$]/g, '\\$&');
const CUR = Object.keys(CURRENCIES).sort((a, b) => b.length - a.length).map(esc).join('|');
const CUR_START = new RegExp(`^(${CUR})\\.?\\s*(?=[\\d.(+-])`, 'i');
const CUR_END = new RegExp(`(?<=[\\d.)kmb])\\s*(${CUR})$`, 'i');
const CUR_HEADER = new RegExp(`(?:^|[\\s(\\[_/-])(${CUR})(?=$|[\\s)\\]_/-])`, 'i');

export const headerCurrency = (name) => {
  const m = CUR_HEADER.exec(name);
  return m ? CURRENCIES[m[1].toUpperCase()] : null;
};

/** Splits "RM (1,234.50)" into its parts. Returns null when the text is not a number. */
export function readNumber(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? { value: input } : null;
  let s = input.trim();
  if (!/\d/.test(s) || s.length > 40) return null;
  if (/^-?\d+(\.\d+)?$/.test(s) && !/^-?\d+\.\d{3}$/.test(s)) return { value: +s, dot: s.includes('.') };
  let sign = 1, currency = null, percent = false, unit = '', mult = 1, m;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1).trim(); }
  const minus = () => { if (/^[-−–]/.test(s)) { sign = -sign; s = s.slice(1).trim(); } else if (s[0] === '+') s = s.slice(1).trim(); };
  minus();
  if ((m = CUR_START.exec(s))) { currency = CURRENCIES[m[1].toUpperCase()]; s = s.slice(m[0].length).trim(); minus(); }
  else if ((m = CUR_END.exec(s))) { currency = CURRENCIES[m[1].toUpperCase()]; s = s.slice(0, m.index).trim(); }
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1).trim(); }
  if (/[\d.]-$/.test(s)) { sign = -1; s = s.slice(0, -1); }
  if (/%$/.test(s)) { percent = true; s = s.slice(0, -1).trim(); }
  if ((m = /^([\d.,\s]*\d)\s*(k|m|mil|bn|b)$/i.exec(s)) && (currency || m[2].toLowerCase() === 'k')) {
    mult = { k: 1e3, m: 1e6, mil: 1e6, bn: 1e9, b: 1e9 }[m[2].toLowerCase()];
    s = m[1];
  } else if (!currency && !percent && (m = /^([\d.,\s]*\d)\s*([a-zµ²³/]{1,8})\.?$/i.exec(s))) {
    unit = m[2].toLowerCase();
    s = m[1];
  }
  if (/^\d+(\.\d+)?e[+-]?\d+$/i.test(s)) return { value: sign * +s, currency, percent, unit };
  s = s.replace(/(?<=\d)['\s\u00a0\u202f](?=\d{3}(\D|$))/g, '');
  if (!/^(\d+([.,]\d+)*|[.,]\d+)$/.test(s)) return null;
  return { core: s, factor: sign * mult, currency, percent, unit, style: decimalStyle(s) };
}

/** 'us' = 1,234.50   'eu' = 1.234,50   'either' = cannot tell from this value alone */
function decimalStyle(s) {
  const commas = s.split(',').length - 1, dots = s.split('.').length - 1;
  if (!commas && !dots) return 'plain';
  if (commas && dots) return s.lastIndexOf('.') > s.lastIndexOf(',') ? 'us' : 'eu';
  if (commas > 1) return 'us';
  if (dots > 1) return 'eu';
  const after = s.length - 1 - s.search(/[.,]/), before = s.search(/[.,]/);
  if (after === 3 && before >= 1 && before <= 3 && s[0] !== '0') return 'either';
  return commas ? 'eu' : 'us';
}

export function finishNumber(p, columnStyle = 'us') {
  if (p.value !== undefined) return p.value;
  const style = p.style === 'either' || p.style === 'plain' ? columnStyle : p.style;
  const text = style === 'eu' ? p.core.replace(/\./g, '').replace(',', '.') : p.core.replace(/,/g, '');
  return +(+text * p.factor).toPrecision(15);
}

const MONTHS = { jan: 1, feb: 2, mar: 3, mac: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ogo: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dis: 12 };
const MON = '(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch)?|mac|apr(?:il)?|may|mei|june?|jul(?:y|ai)?|aug(?:ust)?|ogos|sept?(?:ember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dis(?:ember)?)';
const TIME = '(?:[T,\\s]+(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?\\s*(am|pm)?\\s*(?:Z|[+-]\\d{2}:?\\d{2})?)?';
const DOW = '(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?';
const re = (s) => new RegExp(`^${s}$`, 'i');
const YMD = re(`(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${TIME}`);
const NUMERIC = re(`(\\d{1,2})[-/. ](\\d{1,2})[-/. ](\\d{4}|\\d{2})${TIME}`);
const D_MON_Y = re(`${DOW}(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MON}\\.?,?[\\s\\-/.]*(\\d{4}|\\d{2})${TIME}`);
const MON_D_Y = re(`${DOW}${MON}\\.?[\\s\\-/.]*(\\d{1,2})(?:st|nd|rd|th)?[,\\s\\-/.]+(\\d{4})${TIME}`);
const MON_Y = re(`${MON}\\.?[,\\s\\-/']*(\\d{4}|\\d{2})`);
const Y_M = /^(\d{4})[-/](\d{1,2})$/;

const year = (y) => (y.length === 4 ? +y : +y <= (new Date().getUTCFullYear() % 100) + 10 ? 2000 + +y : 1900 + +y);

function stamp(y, mo, d, hh, mm, ss, ap) {
  let H = +(hh || 0);
  if (ap) { if (H > 12 || !H) return NaN; H = (H % 12) + (/pm/i.test(ap) ? 12 : 0); }
  if (mo < 1 || mo > 12 || d < 1 || H > 24 || +(mm || 0) > 59 || y < 1000) return NaN;
  const t = Date.UTC(y, mo - 1, d, H, +(mm || 0), +(ss || 0));
  return new Date(Date.UTC(y, mo - 1, d)).getUTCMonth() === mo - 1 ? t : NaN; // 31 Feb rolls over, so reject it
}

/**
 * Returns null when the text is not date-like, otherwise a reader.
 * `order` is 'dmy' or 'mdy' when only one is possible, 'either' when both are.
 */
export function readDate(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (s.length < 5 || s.length > 45 || !/\d/.test(s)) return null;
  let m;
  if ((m = YMD.exec(s))) return { iso: true, hasTime: !!m[4], at: () => stamp(+m[1], +m[2], +m[3], m[4], m[5], m[6], m[7]) };
  if ((m = NUMERIC.exec(s))) {
    const a = +m[1], b = +m[2], y = year(m[3]);
    const read = (mdy) => (mdy ? stamp(y, a, b, m[4], m[5], m[6], m[7]) : stamp(y, b, a, m[4], m[5], m[6], m[7]));
    const order = a > 12 && b > 12 ? undefined : a > 12 ? 'dmy' : b > 12 ? 'mdy' : a === b ? undefined : 'either';
    return { order, hasTime: !!m[4], at: (columnOrder) => read((order === 'either' ? columnOrder : order) === 'mdy') };
  }
  if ((m = D_MON_Y.exec(s))) return { hasTime: !!m[4], at: () => stamp(year(m[3]), MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1], m[4], m[5], m[6], m[7]) };
  if ((m = MON_D_Y.exec(s))) return { hasTime: !!m[4], at: () => stamp(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2], m[4], m[5], m[6], m[7]) };
  if ((m = MON_Y.exec(s))) return { monthOnly: true, at: () => stamp(year(m[2]), MONTHS[m[1].slice(0, 3).toLowerCase()], 1) };
  if ((m = Y_M.exec(s))) return { monthOnly: true, at: () => stamp(+m[1], +m[2], 1) };
  return null;
}

/** Dates stored as bare numbers: 20240131, or Excel's day count such as 45322. */
export function readDateNumber(input) {
  const s = String(input).trim();
  let m;
  if ((m = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(s))) return { at: () => stamp(+m[1], +m[2], +m[3]) };
  if (/^\d{5}(\.\d+)?$/.test(s) && +s >= 20000 && +s <= 65000) return { hasTime: s.includes('.'), at: () => Math.round((+s - 25569) * 86400) * 1000 };
  return null;
}

export function isoDate(t, format) {
  if (Number.isNaN(t)) return '';
  const s = new Date(t).toISOString();
  return format === 'month' ? s.slice(0, 7) : format === 'time' ? s.slice(0, 19).replace('T', ' ') : s.slice(0, 10);
}
