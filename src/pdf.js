// Writes the report straight to a PDF file, so it does not depend on a printer or a print window.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { axis, fmt, scale } from './words.js';

const W = 595.28, H = 841.89, M = 48, FOOT = 30;
const hex = (s) => rgb(...[1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255));
const INK = hex('#18203a'), SOFT = hex('#535c78'), GRID = hex('#dfe4f0'), AXIS = hex('#a9b2c9'), BLUE = hex('#3a56d6'), ORANGE = hex('#c2410c'), WHITE = rgb(1, 1, 1);
const HUE = { dashboard: hex('#2b45c4'), summary: hex('#7a3db8'), plan: hex('#b4530a') };

export async function buildReport(r, { name, scope }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Rapi report: ${name}`);
  doc.setLanguage('en');
  const fonts = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const pictures = [];
  let page, y = 0, dry = false;
  const newPage = () => { page = doc.addPage([W, H]); y = M; };

  // The built-in PDF fonts only cover Western European letters. Anything else is drawn by the browser and placed as a picture.
  const covers = (s) => { try { fonts[0].encodeText(s); return true; } catch { return false; } };
  const canvas = globalThis.document?.createElement('canvas').getContext('2d');
  const css = (size, b) => `${b ? 700 : 400} ${size}px Arial, sans-serif`;
  const width = (s, size, b) => {
    if (covers(s)) return fonts[+!!b].widthOfTextAtSize(s, size);
    if (!canvas) return s.length * size;
    canvas.font = css(size, b);
    return canvas.measureText(s).width;
  };
  const put = (s, x, top, size, b, color = INK) => {
    if (dry || !s) return;
    if (covers(s)) page.drawText(s, { x, y: H - top - size, size, font: fonts[+!!b], color });
    else pictures.push({ page, s, x, top, size, b, color });
  };
  const wrap = (s, size, b, w) => {
    const lines = [];
    let line = '';
    for (let word of s.replace(/\s+/g, ' ').trim().split(' ')) {
      if (line && width(`${line} ${word}`, size, b) <= w) { line += ' ' + word; continue; }
      if (line) lines.push(line);
      while (width(word, size, b) > w && word.length > 1) {
        let k = word.length - 1;
        while (k > 1 && width(word.slice(0, k), size, b) > w) k--;
        lines.push(word.slice(0, k)); word = word.slice(k);
      }
      line = word;
    }
    return [...lines, line];
  };
  const clip = (s, size, w) => { const l = wrap(s, size, false, w); return l.length > 1 ? wrap(s, size, false, w - width('...', size))[0] + '...' : l[0]; };
  const room = (h) => { if (!dry && y + h > H - M - FOOT) newPage(); };
  const text = (s, { size = 10.5, b, color, x = M, w = W - M - x, after = 5 } = {}) => {
    for (const l of wrap(s, size, b, w)) { room(size * 1.4); put(l, x, y, size, b, color); y += size * 1.4; }
    y += after;
  };
  const bullet = (s) => { room(15); put('•', M + 4, y, 10.5); text(s, { x: M + 18, after: 3 }); };
  const rect = (x, top, w, h, color) => dry || page.drawRectangle({ x, y: H - top - h, width: Math.max(0, w), height: Math.max(0, h), color });
  const rule = (x1, y1, x2, y2, color = GRID, thickness = 0.7) => dry || page.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, color, thickness });
  /** Moves the whole block to the next page when it would be cut in two. */
  const keep = (draw) => {
    const from = y;
    dry = true; draw(); dry = false;
    const h = y - from;
    y = from;
    if (h < H - 2 * M - FOOT) room(h);
    draw();
  };
  const section = (title, color) => {
    newPage();
    page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color });
    put(title, M, 26, 24, true, WHITE);
    put(clip(name, 10.5, W - 2 * M), M, 58, 10.5, false, WHITE);
    y = 110;
  };

  const frame = (h, s, m) => {
    const L = M + 44, top = y + 8, base = y + h - 18, Y = (v) => base - ((v - s.lo) / (s.hi - s.lo)) * (base - top);
    for (const v of s.ticks) { const t = axis(v, m); rule(L, Y(v), W - M, Y(v), v === s.lo || v === 0 ? AXIS : GRID); put(t, L - 6 - width(t, 8), Y(v) - 4, 8, false, SOFT); }
    return { L, Y, base, R: W - M };
  };
  const draw = {
    line(c) {
      const seen = c.values.filter((v) => v != null), n = c.values.length, h = 180;
      const { L, Y, base, R } = frame(h, scale(c.m.agg === 'sum' ? Math.min(0, ...seen) : Math.min(...seen), Math.max(...seen)), c.m), X = (i) => L + ((R - L) * i) / Math.max(1, n - 1);
      for (let i = 1; i < n; i++) if (c.values[i] != null && c.values[i - 1] != null) rule(X(i - 1), Y(c.values[i - 1]), X(i), Y(c.values[i]), c.dashFrom != null && i > c.dashFrom ? AXIS : BLUE, 1.6);
      const every = Math.max(1, Math.ceil(n / 6));
      for (let i = 0; i < n; i += every) { const w = width(c.labels[i], 8); put(c.labels[i], Math.min(R - w, Math.max(L, X(i) - w / 2)), base + 5, 8, false, SOFT); }
      y += h;
    },
    bars(c) {
      const v = c.items.map((i) => i.value), hi = Math.max(0, ...v), lo = Math.min(0, ...v), L = M + 160, w = W - M - 70 - L, X = (x) => L + ((x - lo) / (hi - lo || 1)) * w;
      for (const i of c.items) {
        put(clip(i.name, 9.5, 150), M, y + 2, 9.5);
        rect(Math.min(X(0), X(i.value)), y + 1, Math.max(1, Math.abs(X(i.value) - X(0))), 11, i.other ? AXIS : i.value < 0 ? ORANGE : BLUE);
        put(fmt(i.value, c.m, { short: true }), W - M - 62, y + 2, 9.5, true);
        y += 17;
      }
      y += 4;
    },
    hist(c) {
      const bins = [...c.bins, ...(c.above ? [{ n: c.above, from: c.aboveFrom, over: true }] : [])], h = 150;
      const { L, Y, base, R } = frame(h, scale(0, Math.max(...bins.map((b) => b.n)))), step = (R - L) / bins.length, every = Math.ceil(48 / step);
      bins.forEach((b, i) => {
        rect(L + i * step + 1, Y(b.n), step - 2, base - Y(b.n), b.over ? AXIS : BLUE);
        const t = axis(b.from, c.m) + (b.over ? '+' : '');
        if (b.over) put(t, R - width(t, 8), base + 5, 8, false, SOFT); else if (i % every === 0 && L + i * step < R - 60) put(t, L + i * step, base + 5, 8, false, SOFT);
      });
      y += h;
    },
    scatter(c) {
      const cap = (k) => { const s = c.points.map((p) => p[k]).sort((a, b) => a - b); return s[Math.floor((s.length - 1) * 0.99)]; }, mx = cap(0), my = cap(1), dots = c.points.filter((p) => p[0] <= mx && p[1] <= my), h = 180;
      const xs = scale(Math.min(...dots.map((p) => p[0])), mx, 5), { L, Y, base, R } = frame(h, scale(Math.min(...dots.map((p) => p[1])), my), c.y), X = (v) => L + ((v - xs.lo) / (xs.hi - xs.lo)) * (R - L);
      if (!dry) for (const [a, b] of dots.slice(0, 1500)) page.drawCircle({ x: X(a), y: H - Y(b), size: 1.7, color: BLUE, opacity: 0.45 });
      for (const v of xs.ticks) { const t = axis(v, c.x), w = width(t, 8); put(t, Math.min(R - w, X(v) - w / 2), base + 5, 8, false, SOFT); }
      y += h;
      text(`Across: ${c.x.name}. Up and down: ${c.y.name}. A sample of rows is shown, without the most extreme 1%.`, { size: 9, color: SOFT });
    },
  };

  section('Dashboard', HUE.dashboard);
  text(scope, { color: SOFT, after: 10 });
  if (r.flagMatters) text(r.flagText, { b: true, after: 12 });
  for (let i = 0; i < r.kpis.length; i += 3) keep(() => {
    const w = (W - 2 * M) / 3, top = y;
    let end = y;
    r.kpis.slice(i, i + 3).forEach((k, j) => { y = top; const x = M + j * w; text(k.value, { size: 17, b: true, x, w: w - 12, after: 0 }); text(k.label, { size: 9, color: SOFT, x, w: w - 12 }); end = Math.max(end, y); });
    y = end + 8;
  });
  for (const c of r.charts) keep(() => { y += 8; text(c.title, { size: 13, b: true, after: 2 }); text(c.says, { color: SOFT, after: 6 }); draw[c.type](c); y += 8; });

  const heading = (s) => { y += 10; room(60); text(s, { size: 14, b: true, after: 5 }); };
  section('Summary', HUE.summary);
  heading('What this data is');
  r.summary.about.forEach((t) => text(t));
  heading('Main findings');
  r.summary.findings.forEach((f) => keep(() => { text(f.head, { size: 11.5, b: true, after: 1 }); text(f.text, { color: SOFT, after: 9 }); }));
  heading('What to be careful about');
  if (r.summary.caveats.length) r.summary.caveats.forEach(bullet); else text('No problems were found that would change these results.');

  section('Business plan', HUE.plan);
  text(`Every number comes from the file. ${scope}`, { color: SOFT, after: 10 });
  if (!r.plan.actions.length) text('The data does not point to a clear action. No group or period stands out by more than chance would explain.');
  r.plan.actions.forEach((x, i) => keep(() => {
    text(`${i + 1}. ${x.title}`, { size: 13, b: true, after: 1 });
    text(`${x.priority} priority`, { size: 10, b: true, color: HUE.plan });
    text(x.why);
    x.steps.forEach(bullet);
    y += 3;
    for (const [a, b] of [['Success measure', x.measure], ['Timeframe', x.time], ['Risk', x.risk], ['Assumption', x.assume]]) { room(15); put(a, M, y, 10, true); text(b, { size: 10, x: M + 100, color: SOFT, after: 2 }); }
    y += 16;
  }));
  if (r.plan.missing.length) { heading('What would make this plan stronger'); r.plan.missing.forEach((t) => bullet(`Add ${t}.`)); }
  heading('Assumptions behind the plan');
  r.plan.assumptions.forEach(bullet);

  for (const p of pictures) {
    if (!canvas) continue;
    const z = 4, w = Math.ceil(width(p.s, p.size, p.b)) + 2, h = Math.ceil(p.size * 1.4), { red, green, blue } = p.color;
    canvas.canvas.width = w * z; canvas.canvas.height = h * z;
    canvas.scale(z, z); canvas.font = css(p.size, p.b); canvas.textBaseline = 'alphabetic';
    canvas.fillStyle = `rgb(${[red, green, blue].map((v) => Math.round(v * 255))})`;
    canvas.fillText(p.s, 0, p.size);
    p.page.drawImage(await doc.embedPng(canvas.canvas.toDataURL('image/png')), { x: p.x, y: H - p.top - h, width: w, height: h });
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Rapi report, page ${i + 1} of ${pages.length}`, { x: M, y: 28, size: 8.5, font: fonts[0], color: SOFT }));
  return doc.save();
}
