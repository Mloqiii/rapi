import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/gabarito/wght.css';
import './style.css';
import { chartCard, h, table, thumb } from './charts.js';
import { fmt, int } from './words.js';
import { icon } from './icons.js';
// Built into the page, so a tab left open during an update never asks for a file that is gone
import FileWorker from './worker.js?worker&inline';

const $ = (id) => document.getElementById(id), main = $('main');
/** Like replaceChildren, but skips parts that are not needed. */
const fill = (host, ...kids) => host.replaceChildren(...kids.filter(Boolean));
const say = (text) => { $('live').textContent = text; };
const VIEWS = [
  ['cleaning', 'Cleaning', 'See every fix with its count, and switch off any you disagree with.'],
  ['dashboard', 'Dashboard', 'Charts and key figures that all update when you filter.'],
  ['summary', 'Summary', 'What the numbers say, in plain English, and what to be careful about.'],
  ['plan', 'Business plan', 'What to do first, why, and how to tell if it worked.'],
];

// ---------- Worker ----------
let worker, calls = new Map(), nextId = 0, size = 0;
function startWorker() {
  worker?.terminate();
  calls = new Map();
  worker = new FileWorker();
  worker.onmessage = ({ data }) => {
    if (data.progress) return showProgress(data.progress);
    const c = calls.get(data.id);
    calls.delete(data.id);
    data.error ? c?.reject(new Error(data.error)) : c?.resolve(data.result);
  };
  // The browser ends the worker when it runs out of memory, which a small file does not cause
  worker.onerror = () => {
    const text = size > 10 * 1024 * 1024 ? 'This file is too big for this browser to hold in memory. Split it, for example by year, or close other tabs and try again.' : 'Rapi stopped unexpectedly. This is not caused by the size of your file. Refresh the page and try again.';
    for (const c of calls.values()) c.reject(new Error(text));
    calls.clear();
  };
}
const ask = (type, payload, transfer = []) => new Promise((resolve, reject) => { const id = ++nextId; calls.set(id, { resolve, reject }); worker.postMessage({ id, type, payload }, transfer); });

// ---------- State ----------
let data, file, off, dateOrder, filters, view, turn = 0;
const open = new Set();
const el = {};

// ---------- Start page ----------
const FIXES = [
  ['Store', 'JOHOR  bahru', 'Johor Bahru'], ['Order date', '3 Mac 2025', '2025-03-03'], ['Total', 'RM 1,250.00', '1250'], ['Category', 'Furnitre', 'Furniture'], ['Rating', 'N/A', 'blank'],
];
function startPage(error) {
  view = null;
  $('filename').textContent = '';
  $('restart').hidden = true;
  const input = h('input', { type: 'file', id: 'file', accept: '.csv,.tsv,.txt,.xlsx,.xlsm,text/csv', class: 'sr' });
  input.onchange = () => input.files[0] && load(input.files[0]);
  main.replaceChildren(
    h('div', { class: 'hero' }, h('div', { class: 'wrap start' },
      h('div', { class: 'pitch' },
        h('h1', {}, 'Drop in a messy file. Get a clean one, a dashboard and a plan.'),
        h('div', { class: 'drop' },
          error ? h('div', { class: 'error', role: 'alert' }, h('strong', {}, 'That file did not work'), h('p', {}, error)) : null,
          h('p', { class: 'big' }, icon('file', 30), 'Drag a CSV or Excel file here'),
          h('div', { class: 'row' }, input, h('label', { for: 'file', class: 'button' }, 'Choose a file'), h('button', { type: 'button', class: 'second', onclick: loadSample }, 'Try a sample')),
          h('p', { class: 'small' }, 'Up to 1,000,000 rows. CSV up to 200 MB, Excel (.xlsx) up to 40 MB.')),
        h('p', { class: 'private' }, icon('lock'), h('span', {}, h('strong', {}, 'Your file stays on this device.'), ' All the work happens in this browser tab, and nothing is uploaded.'))),
      h('figure', { class: 'marked' },
        h('table', {}, h('caption', { class: 'sr' }, 'Examples of what gets fixed'), h('thead', {}, h('tr', {}, ['Column', 'Before', 'After'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, FIXES.map(([c, a, b], i) => h('tr', { style: `--i:${i}` }, h('th', { scope: 'row' }, c), h('td', {}, h('del', {}, a)), h('td', {}, b === 'blank' ? h('i', {}, b) : h('ins', {}, b)))))),
        h('figcaption', {}, 'Every fix is listed with its count, and you can switch any of them off.')))),
    h('section', { class: 'wrap tour' }, h('h2', {}, 'Four steps, done for you'),
      h('ol', {}, VIEWS.map(([id, label, what]) => h('li', { class: 'hue-' + id }, h('h3', {}, label), h('div', {}, icon(id, 40), h('p', {}, what)))))));
}

function busy(name) {
  main.replaceChildren(h('div', { class: 'wrap busy' }, h('h1', {}, 'Working on ' + name), h('p', { id: 'stage' }, 'Reading your file'), h('progress', { id: 'bar', 'aria-label': 'Progress' })));
}
function showProgress({ stage, share }) {
  if (!$('stage')) return;
  $('stage').textContent = stage;
  if (share) $('bar').value = share; else $('bar').removeAttribute('value');
}

async function load(f) {
  const mine = ++turn;
  busy(f.name);
  try {
    if (f.size > 200 * 1024 * 1024) throw new Error(`This file is ${Math.round(f.size / 1048576)} MB. The limit is 200 MB. Split it, for example by year, or remove columns you do not need.`);
    size = f.size;
    startWorker();
    const buffer = await f.arrayBuffer().catch(() => { throw new Error('The browser could not read this file. If it is open in another program or stored online, save a copy on this device and try again.'); });
    const result = await ask('load', { buffer, name: f.name }, [buffer]);
    if (mine !== turn) return;
    file = { name: f.name, sheets: result.sheetNames, encoding: result.encoding };
    off = new Set(); dateOrder = 'auto'; open.clear();
    $('filename').textContent = f.name;
    $('restart').hidden = false;
    show(result);
    layout();
    go('cleaning', true);
    say(`${int(result.report.rowsOut)} clean rows are ready.`);
  } catch (e) {
    if (mine !== turn) return;
    startPage(e.message);
  }
}
async function loadSample() {
  const mine = turn;
  try {
    const r = await fetch('./sample.csv');
    if (!r.ok) throw new Error();
    const blob = await r.blob();
    if (mine === turn) load(new File([blob], 'sample.csv'));
  } catch { startPage('The sample could not be loaded. Check your connection and try again, or choose your own file.'); }
}

// ---------- Layout after a file is loaded ----------
function layout() {
  el.nav = h('nav', { class: 'steps', 'aria-label': 'Steps' }, h('ol', { class: 'wrap' }, VIEWS.map(([id, label]) => h('li', { class: 'hue-' + id }, h('a', { href: '#' + id }, label)))));
  el.filters = h('div', { class: 'filters wrap' });
  for (const [id] of VIEWS) el[id] = h('section', { class: 'view hue-' + id, id: 'view-' + id }, h('div', { class: 'band' }), h('div', { class: 'slot' }), h('div', { class: 'body wrap' }));
  main.replaceChildren(el.nav, ...VIEWS.map(([id]) => el[id]));
  getPdf().catch(() => {});
  drawCleaning(); drawFilters(); analyse();
}
/** Each step is a coloured band with the heading, then the filters, then the content. */
function page(id, band, ...body) {
  const [top, , rest] = el[id].children;
  top.replaceChildren(h('div', { class: 'wrap' }, band));
  fill(rest, ...body);
}
// Fetched as soon as a file is opened, so saving still works if the connection drops later
const getPdf = () => import('./pdf.js');
function show(result) {
  data = result;
  const m = data.measures[0];
  filters = { measure: m.id, good: m.good, cats: {}, from: null, to: null, skipFlagged: false };
}
function go(id, replace) {
  view = id;
  if (location.hash !== '#' + id) history[replace ? 'replaceState' : 'pushState'](null, '', '#' + id);
  for (const [v] of VIEWS) el[v].hidden = v !== id;
  if (id !== 'cleaning') el[id].children[1].append(el.filters);
  el.nav.querySelectorAll('a').forEach((a) => (a.hash === '#' + id ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
addEventListener('popstate', () => { const id = location.hash.slice(1); if (view && VIEWS.some(([v]) => v === id)) go(id, true); });
const next = (id, label) => h('div', { class: 'next' }, h('button', { type: 'button', onclick: () => go(id) }, label));

// ---------- Cleaning ----------
async function reclean() {
  el.cleaning.setAttribute('aria-busy', 'true');
  const mine = ++turn;
  try {
    const result = await ask('clean', { off: [...off], dateOrder });
    if (mine !== turn) return;
    show(result);
    drawCleaning(); drawFilters(); analyse();
    say(`Updated. ${int(data.report.rowsOut)} rows.`);
  } catch (e) { if (mine === turn) startPage(e.message); }
}
async function save(make, name, button) {
  const label = [...button.childNodes];
  button.disabled = true; button.textContent = 'Preparing';
  try {
    const url = URL.createObjectURL(await make());
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { say(e.message); $('problem')?.remove(); button.parentElement.after(h('p', { id: 'problem', role: 'alert' }, 'The file could not be made. Check your connection and try again.')); }
  button.disabled = false; button.replaceChildren(...label);
  button.focus();
}
const kindName = (c) => (c.kind === 'date' ? 'Date' : c.kind === 'number' ? ['Number', c.currency ?? c.unit].filter(Boolean).join(', ') : c.idName ? 'Label or ID' : 'Text');

function drawCleaning() {
  const { report, columns, preview } = data, focus = document.activeElement?.id, stem = file.name.replace(/\.[^.]+$/, '');
  const fixes = report.rules.filter((r) => r.id !== 'outliers').reduce((a, r) => a + r.count, 0);
  const active = report.rules.filter((r) => r.count || !r.on), quiet = report.rules.filter((r) => !r.count && r.on);
  const notes = [...report.notes].sort((a, b) => !!b.urgent - !!a.urgent);
  const orderPicker = () => {
    const s = h('select', { id: 'dateOrder' }, [['auto', 'Work it out'], ['dmy', 'Day first (31/12)'], ['mdy', 'Month first (12/31)']].map(([v, t]) => h('option', { value: v, selected: v === dateOrder }, t)));
    s.onchange = () => { dateOrder = s.value; reclean(); };
    return h('label', { class: 'inline' }, 'Read dates as ', s);
  };
  const dateNotes = notes.filter((x) => x.control === 'dateOrder');
  const rule = (r) => {
    const id = 'rule-' + r.id;
    const box = h('input', { type: 'checkbox', role: 'switch', id, checked: r.on, 'aria-describedby': id + '-why' });
    box.onchange = () => { box.checked ? off.delete(r.id) : off.add(r.id); reclean(); };
    const examples = r.examples.length ? h('details', { open: open.has(r.id) }, h('summary', {}, r.examples.length < r.count ? 'See examples' : 'See what changed'),
      h('ul', { class: 'examples' }, r.examples.map((x) => h('li', {}, h('span', { class: 'where' }, [x.row && `Row ${int(x.row)}`, x.column].filter(Boolean).join(', ') || 'Column'), r.id === 'outliers' ? h('span', {}, fmt(+x.from, columns.find((c) => c.name === x.column))) : h('del', {}, x.from || 'blank'), h('span', { class: 'to' }, x.to === 'blank' || r.id === 'outliers' || /^(Removed|Skipped)/.test(x.to) ? x.to : h('ins', {}, x.to)))))) : null;
    if (examples) examples.ontoggle = () => (examples.open ? open.add(r.id) : open.delete(r.id));
    return h('li', { class: r.on ? '' : 'off' }, box, h('div', {}, h('label', { for: id }, r.label), h('p', { id: id + '-why', class: 'small' }, r.why), examples), h('b', { class: 'count' }, r.on ? int(r.count) : 'Off'));
  };
  const clean = h('button', { type: 'button', class: 'second', id: 'dl-clean' }, icon('download'), 'Download cleaned file'), log = h('button', { type: 'button', class: 'quiet', id: 'dl-log' }, 'Download change log');
  clean.onclick = () => save(() => ask('download'), `${stem}-clean.csv`, clean);
  log.onclick = () => save(() => ask('log'), `${stem}-changes.csv`, log);
  const sheets = file.sheets?.length > 1 ? h('label', { class: 'inline' }, 'Sheet ', h('select', { id: 'sheet', onchange: async (e) => {
    const mine = ++turn; off = new Set(); dateOrder = 'auto';
    try { const r = await ask('sheet', { index: +e.target.value }); if (mine === turn) { show(r); drawCleaning(); drawFilters(); analyse(); } } catch (x) { if (mine === turn) startPage(x.message); }
  } }, file.sheets.map((s, i) => h('option', { value: i, selected: i === data.sheet || (data.sheet == null && i === file.sheet) }, s)))) : null;
  if (data.sheet != null) file.sheet = data.sheet;

  el.cleaning.removeAttribute('aria-busy');
  page('cleaning', [
    h('h1', {}, `${int(report.rowsOut)} clean ${report.rowsOut === 1 ? 'row' : 'rows'}, ready to use`),
    h('p', { class: 'lede' }, fixes ? 'Every fix is listed below, and you can switch any of them off.' : 'Nothing needed fixing.'),
    h('dl', { class: 'tally' }, [['Rows in your file', report.rowsIn], ['Rows removed', report.rowsIn - report.rowsOut], ['Fixes made', fixes], [data.flagged === 1 ? 'Row to check' : 'Rows to check', data.flagged]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, int(v))))),
    h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => go('dashboard') }, 'See the dashboard'), clean, log, sheets)],
    notes.length ? h('section', { class: 'check' + (notes[0].urgent ? ' now' : '') }, h('h2', {}, notes[0].urgent ? 'Please check' : 'How unclear values were read'), h('ul', {}, notes.map((x) => h('li', { class: x.urgent ? 'urgent' : '' }, x.text))), dateNotes.length || dateOrder !== 'auto' ? orderPicker() : null) : null,
    h('section', {}, h('h2', {}, 'What was changed'), h('p', { class: 'small' }, 'Switch off anything you do not want. The dashboard, summary and plan update to match.'),
      h('ul', { class: 'rules' }, active.map(rule)),
      quiet.length ? h('details', { class: 'quietrules', open: open.has('quiet'), ontoggle: (e) => (e.target.open ? open.add('quiet') : open.delete('quiet')) }, h('summary', {}, `${quiet.length} other checks found nothing to fix`), h('ul', { class: 'rules' }, quiet.map(rule))) : null),
    h('section', {}, h('h2', {}, 'How each column was read'), table(['Column', 'Read as', 'Different values', 'Blank'], columns.map((c) => [c.name, kindName(c), c.distinct == null ? '' : int(c.distinct), c.missing ? `${int(c.missing)} (${((c.missing / report.rowsOut) * 100).toFixed(1)}%)` : 'None']))),
    h('section', {}, h('h2', {}, `First ${preview.length === 1 ? 'row' : preview.length + ' rows'} after cleaning`), table(columns.map((c) => c.name), preview.map((r) => r.map((v) => (v == null || v !== v ? '' : v))))),
    next('dashboard', 'See the dashboard'));
  if (focus?.startsWith('rule-') || focus === 'dateOrder' || focus === 'sheet') $(focus)?.focus({ preventScroll: true });
}

// ---------- Filters ----------
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
/** Quick date choices, counted back from the last date in the file rather than from today. */
function periods({ lo, hi }) {
  const end = new Date(hi + 864e5), back = (n) => Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - n, end.getUTCDate());
  const from = new Date(lo).getUTCFullYear(), to = new Date(hi).getUTCFullYear(), years = to > from && to - from < 8 ? Array.from({ length: to - from + 1 }, (_, i) => to - i) : [];
  return [['Latest 3 months', back(3), null], ['Latest 6 months', back(6), null], ['Latest 12 months', back(12), null]].filter((p) => p[1] > lo)
    .concat(years.map((y) => [String(y), Date.UTC(y, 0, 1), Date.UTC(y, 11, 31)]));
}
function drawFilters() {
  const d = data.dates, wasOpen = el.filters.querySelector('details')?.open ?? innerWidth > 760;
  const pick = (label, options, value, onchange) => {
    const s = h('select', { class: value ? 'on' : '' }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
    s.onchange = () => { s.classList.toggle('on', s.value !== ''); onchange(s.value); analyse(); };
    return h('label', {}, label, s);
  };
  const goal = () => h('fieldset', { class: 'goal' }, h('legend', {}, 'What is better?'), h('div', {}, [[1, 'Higher'], [-1, 'Lower']].map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'goal', checked: filters.good === v, onchange: () => { filters.good = v; analyse(); } }), h('span', {}, t)))));
  const measure = h('select', {}, data.measures.map((m) => h('option', { value: m.id, selected: m.id === filters.measure }, m.name)));
  measure.onchange = () => { filters.measure = measure.value; filters.good = data.measures.find((m) => m.id === measure.value).good; el.filters.querySelector('.goal').replaceWith(goal()); analyse(); };

  let when = null;
  if (d) {
    const choices = periods(d), at = choices.findIndex(([, a, b]) => a === filters.from && b === filters.to), own = at < 0 && (filters.from || filters.to);
    const day = (label, key) => { const i = h('input', { type: 'date', min: isoDay(d.lo), max: isoDay(d.hi), value: filters[key] ? isoDay(filters[key]) : null }); i.onchange = () => { filters[key] = i.value ? Date.parse(i.value) : null; analyse(); }; return h('label', {}, label, i); };
    const custom = h('div', { class: 'custom', hidden: !own }, day('From', 'from'), day('To', 'to'));
    when = [pick('Dates', [['', 'All dates'], ...choices.map(([t], i) => [String(i), t]), ['own', 'Choose dates']], own ? 'own' : at < 0 ? '' : String(at), (v) => {
      custom.hidden = v !== 'own';
      if (v !== 'own') [, filters.from, filters.to] = choices[v] ?? [null, null, null];
      custom.querySelectorAll('input').forEach((i, k) => { const t = [filters.from, filters.to][k]; i.value = t ? isoDay(t) : ''; });
    }), custom];
  }
  const box = h('input', { type: 'checkbox', role: 'switch', id: 'skip', checked: filters.skipFlagged });
  box.onchange = () => { filters.skipFlagged = box.checked; analyse(); };
  el.skip = box;
  el.chips = h('div', { class: 'chips' });
  el.filters.replaceChildren(h('details', { open: wasOpen }, h('summary', {}, icon('filter'), 'Filters'),
    h('div', { class: 'controls' },
      h('div', { class: 'measure', role: 'group', 'aria-label': 'What to measure' }, h('h3', {}, 'What to measure'), h('div', {}, data.measures.length > 1 ? h('label', {}, 'Main figure', measure) : null, goal())),
      h('div', { class: 'narrow', role: 'group', 'aria-label': 'Which rows to include' }, h('h3', {}, 'Which rows to include'), h('div', {}, when,
        data.filters.map((c) => pick(c.name, [['', 'All'], ...c.values.map((v) => [v, v])], filters.cats[c.name] ?? '', (v) => { if (v) filters.cats[c.name] = v; else delete filters.cats[c.name]; }))),
        data.flagged ? h('label', { class: 'tick' }, box, `Leave out ${int(data.flagged)} unusual ${data.flagged === 1 ? 'row' : 'rows'}`) : null))), el.chips);
}
/** What is switched on, always in view. Each tag removes itself. */
function drawChips(r) {
  const drop = (change) => () => { change(); drawFilters(); analyse(); el.filters.querySelector('summary').focus(); };
  const d = data.dates, named = d && periods(d).find(([, a, b]) => a === filters.from && b === filters.to);
  const on = [
    ...(filters.from || filters.to ? [[named ? named[0] : [filters.from && `From ${isoDay(filters.from)}`, filters.to && `${filters.from ? 'to' : 'To'} ${isoDay(filters.to)}`].filter(Boolean).join(' '), () => (filters.from = filters.to = null)]] : []),
    ...Object.entries(filters.cats).map(([k, v]) => [`${k}: ${v}`, () => delete filters.cats[k]]),
    ...(filters.skipFlagged ? [['Unusual rows left out', () => (filters.skipFlagged = false)]] : []),
  ];
  fill(el.chips, h('span', {}, on.length ? `${int(r.rows)} of ${int(r.of)} rows` : `All ${int(r.of)} rows included`),
    ...on.map(([t, undo]) => h('button', { type: 'button', class: 'chip', 'aria-label': `Remove filter: ${t}`, onclick: drop(undo) }, t, icon('close', 16))),
    on.length > 1 ? h('button', { type: 'button', class: 'quiet', onclick: drop(() => { filters.cats = {}; filters.from = filters.to = null; filters.skipFlagged = false; }) }, 'Clear all') : null);
}
function activeFilters() {
  return [...Object.entries(filters.cats).map(([k, v]) => `${k}: ${v}`), ...(filters.from ? [`from ${isoDay(filters.from)}`] : []), ...(filters.to ? [`to ${isoDay(filters.to)}`] : []), ...(filters.skipFlagged ? ['unusual rows left out'] : [])];
}

// ---------- Dashboard, summary and plan ----------
let latest = 0;
async function analyse() {
  const mine = ++latest;
  let r;
  try { r = await ask('analyse', { filters, active: activeFilters() }); } catch (e) { if (mine === latest) startPage(e.message); return; }
  if (mine !== latest) return;
  drawChips(r); drawDashboard(r); drawSummary(r); drawPlan(r);
  if (view !== 'cleaning') say(`Showing ${int(r.rows)} of ${int(r.of)} rows.`);
}
const scope = (r) => { const on = activeFilters(); return on.length ? `Showing ${int(r.rows)} of ${int(r.of)} rows (${on.join(', ')}).` : `Showing all ${int(r.of)} rows.`; };
const empty = (title) => [[h('h1', {}, title)], h('div', { class: 'card' }, h('h3', {}, 'No rows match these filters'), h('p', {}, 'Widen the dates or set a filter back to All.'))];

const stat = (k) => h('div', { class: k.tone ?? '' }, h('dt', {}, k.label), h('dd', { title: k.full }, k.value));
function drawDashboard(r) {
  if (!r.rows) return page('dashboard', ...empty('Dashboard'));
  const warn = r.flagMatters ? h('div', { class: 'warn' }, h('p', {}, r.flagText), h('button', { type: 'button', class: 'second', onclick: () => { el.skip.checked = filters.skipFlagged = true; analyse(); } }, 'Leave them out')) : null;
  page('dashboard', [h('h1', {}, 'Dashboard'), h('p', { class: 'lede' }, scope(r))], warn,
    h('div', { class: 'kpis' }, h('dl', { class: 'lead' }, stat(r.kpis[0])), h('dl', { class: 'more' }, r.kpis.slice(1).map(stat))),
    r.charts.length ? h('div', { class: 'cards' }, r.charts.map(chartCard)) : h('div', { class: 'card' }, h('h3', {}, 'There is not enough here to chart'), h('p', {}, 'Charts need at least a few rows with a number, a date or a repeated label.')),
    next('summary', 'Read the summary'));
}
/** Two or more bars that show the comparison a finding talks about. */
const compare = (rows) => {
  const max = Math.max(...rows.map((x) => x.value));
  return max > 0 && rows.every((x) => x.value >= 0) ? h('div', { class: 'compare' }, rows.map((x) => h('div', { class: x.main ? 'main' : '' }, h('span', {}, x.name), h('span', { class: 'track' }, h('i', { style: `width:max(2px,${(x.value / max) * 100}%)` })), h('b', {}, x.text)))) : null;
};
function drawSummary(r) {
  if (!r.rows) return page('summary', ...empty('Summary'));
  const s = r.summary, [total, ...rest] = s.findings;
  const seeChart = (i) => { go('dashboard'); const card = el.dashboard.querySelectorAll('.cards > .card')[i]; card.scrollIntoView(); card.focus({ preventScroll: true }); };
  page('summary', [h('h1', {}, 'Summary'), h('p', { class: 'lede' }, scope(r))],
    h('section', {}, h('h2', {}, 'Main findings'),
      h('div', { class: 'headline' }, h('div', {}, h('h3', {}, total.head), h('p', {}, total.text)), h('dl', {}, s.facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))))),
      h('ul', { class: 'findings' }, rest.map((f) => h('li', { class: 'is-' + f.kind }, h('h3', {}, icon(f.kind), f.head), f.compare ? compare(f.compare) : null, h('p', {}, f.text))))),
    r.charts.length ? h('section', {}, h('h2', {}, 'What each chart shows'), h('ul', { class: 'explain' }, r.charts.map((c, i) => h('li', {}, thumb(c), h('div', {}, h('h3', {}, c.title), h('p', {}, c.says)), h('button', { type: 'button', class: 'second', 'aria-label': `See the chart: ${c.title}`, onclick: () => seeChart(i) }, 'See chart'))))) : null,
    h('section', { class: 'check now' }, h('h2', {}, 'What to be careful about'), s.caveats.length ? h('ul', {}, s.caveats.map((t) => h('li', {}, t))) : h('p', {}, 'No problems were found that would change these results.')),
    next('plan', 'See the business plan'));
}
function drawPlan(r) {
  if (!r.rows) return page('plan', ...empty('Business plan'));
  const p = r.plan;
  const pdf = h('button', { type: 'button', id: 'dl-pdf' }, icon('download'), 'Download report (PDF)');
  pdf.onclick = () => save(async () => new Blob([await (await getPdf()).buildReport(r, { name: file.name, scope: scope(r) })], { type: 'application/pdf' }), `${file.name.replace(/\.[^.]+$/, '')}-report.pdf`, pdf);
  const print = h('button', { type: 'button', class: 'quiet', onclick: () => window.print() }, 'Print');
  page('plan', [h('h1', {}, 'Business plan'),
    h('p', { class: 'lede' }, `${p.actions.length ? 'The most pressing actions come first. ' : ''}Every number comes from your file. ${scope(r)}`),
    h('div', { class: 'row noprint' }, pdf, print)],
    p.actions.length ? h('ol', { class: 'actions' }, p.actions.map((x) => h('li', {},
      h('div', { class: 'head' }, h('h2', {}, x.title), h('span', { class: 'priority ' + x.priority.toLowerCase() }, x.priority + ' priority')),
      h('p', {}, x.why), h('ul', {}, x.steps.map((s) => h('li', {}, s))),
      h('dl', {}, [['target', 'How to measure success', x.measure], ['clock', 'Suggested timeframe', x.time], ['gap', 'Risk', x.risk], ['assume', 'Assumption', x.assume]].map(([i, a, b]) => h('div', {}, h('dt', {}, icon(i, 20), a), h('dd', {}, b))))))) : h('div', { class: 'card' }, h('h3', {}, 'The data does not point to a clear action'), h('p', {}, 'No group or period stands out by more than chance would explain. That is a result too: there is no reason here to change course.')),
    p.missing.length ? h('section', {}, h('h2', {}, 'What would make this plan stronger'), h('ul', {}, p.missing.map((t) => h('li', {}, `Add ${t}.`)))) : null,
    h('section', {}, h('h2', {}, 'Assumptions behind the plan'), h('ul', {}, p.assumptions.map((t) => h('li', {}, t)))));
}

// Hidden charts have no width, so draw them all at page width before printing
addEventListener('beforeprint', () => document.querySelectorAll('.chart').forEach((c) => c.redraw(c.closest('.wide') ? 680 : 330)));
addEventListener('afterprint', () => document.querySelectorAll('.chart').forEach((c) => c.clientWidth && c.redraw(c.clientWidth)));

// ---------- Drag and drop anywhere on the page ----------
let depth = 0;
const dragging = (on) => document.body.classList.toggle('dragging', on);
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { depth++; dragging(true); } });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; dragging(false); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault(); depth = 0; dragging(false);
  const f = e.dataTransfer?.files;
  if (f?.length > 1) { turn++; return startPage('Drop one file at a time. To look at several together, join them into one file first.'); }
  if (f?.length) load(f[0]);
});

const reset = () => { turn++; worker?.terminate(); history.replaceState(null, '', location.pathname); startPage(); main.focus({ preventScroll: true }); };
$('restart').onclick = $('home').onclick = reset;
if (location.hash) history.replaceState(null, '', location.pathname);
startPage();
