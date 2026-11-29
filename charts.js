// Kleine SVG-Diagramm-Bibliothek für das Laufbuch – ohne externe Abhängigkeiten.
// Tooltip-Inhalte werden als fertiges, bereits escaptes HTML übergeben.

const NS = 'http://www.w3.org/2000/svg';

export const C = {
  surface: '#fcfcfb',
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  muted: '#898781',
  ink: '#0b0b0b',
  ink2: '#52514e',
  // Kategoriale Reihenfolge – feste Zuordnung, nie zyklisch
  series: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'],
  blue250: '#86b6ef',
};

const CHAR_W = 6.4; // grobe Breite einer Ziffer bei 11px

function svgEl(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function text(parent, x, y, str, anchor = 'middle', cls = 'tick') {
  const t = svgEl('text', { x, y, 'text-anchor': anchor, class: cls }, parent);
  t.textContent = str;
  return t;
}

// ---------- Skalen ----------

function niceStep(span, count, steps) {
  const raw = span / Math.max(1, count);
  if (steps) {
    const s = steps.find(s => s >= raw);
    if (s) return s;
    const last = steps[steps.length - 1];
    return last * Math.ceil(raw / last);
  }
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

export function scaleTicks(min, max, count = 4, steps) {
  if (!(max > min)) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const step = niceStep(max - min, count, steps);
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, step, ticks };
}

function decimalsOf(step) {
  const s = String(+step.toPrecision(6));
  return s.includes('.') ? s.split('.')[1].length : 0;
}

export function numTick(step) {
  const d = decimalsOf(step);
  return v => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
}

const MONTH = new Intl.DateTimeFormat('de-DE', { month: 'short' });
const DAYMONTH = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

function dateTicks(min, max, maxCount) {
  const day = 864e5;
  const span = (max - min) / day;
  const out = [];
  if (span <= 120) {
    const stepDays = [1, 2, 7, 14, 28].find(s => span / s <= maxCount) || 28;
    const d = new Date(min);
    d.setHours(0, 0, 0, 0);
    if (d.getTime() < min) d.setDate(d.getDate() + 1);
    if (stepDays >= 7) {
      const wd = (d.getDay() + 6) % 7;
      if (wd) d.setDate(d.getDate() + 7 - wd);
    }
    while (d.getTime() <= max) {
      out.push({ t: d.getTime(), label: DAYMONTH.format(d) });
      d.setDate(d.getDate() + stepDays);
    }
  } else if (span <= 1100) {
    const stepM = [1, 2, 3, 6, 12].find(s => span / 30.44 / s <= maxCount) || 12;
    const d = new Date(min);
    d.setHours(0, 0, 0, 0);
    if (d.getDate() !== 1) d.setMonth(d.getMonth() + 1, 1);
    while (d.getMonth() % stepM) d.setMonth(d.getMonth() + 1);
    while (d.getTime() <= max) {
      const yy = String(d.getFullYear()).slice(2);
      out.push({ t: d.getTime(), label: `${MONTH.format(d)} ${yy}` });
      d.setMonth(d.getMonth() + stepM);
    }
  } else {
    const stepY = Math.max(1, Math.ceil(span / 365 / maxCount));
    let y = new Date(min).getFullYear() + 1;
    while (new Date(y, 0, 1).getTime() <= max) {
      out.push({ t: new Date(y, 0, 1).getTime(), label: String(y) });
      y += stepY;
    }
  }
  return out;
}

// ---------- Rahmen & Achsen ----------

function frame(container, { height = 220, left = 40, right = 12, top = 14, bottom = 26 } = {}) {
  container.innerHTML = '';
  const W = Math.max(240, Math.floor(container.clientWidth));
  const svg = svgEl('svg', {
    width: W, height, viewBox: `0 0 ${W} ${height}`, class: 'chart-svg', role: 'img',
  });
  container.appendChild(svg);
  return { svg, W, H: height, x0: left, x1: W - right, y0: height - bottom, y1: top };
}

function yGrid(f, y, ticks, fmt) {
  const g = svgEl('g', {}, f.svg);
  for (const v of ticks) {
    const py = Math.round(y(v)) + 0.5;
    svgEl('line', { x1: f.x0, x2: f.x1, y1: py, y2: py, stroke: C.grid, 'stroke-width': 1 }, g);
    text(g, f.x0 - 6, py + 4, fmt(v), 'end');
  }
  return g;
}

function leftMargin(labels) {
  return Math.max(26, Math.max(...labels.map(l => l.length)) * CHAR_W + 10);
}

// ---------- Hover-Ebene ----------

const tips = new Map();
document.addEventListener('pointerdown', e => {
  for (const [wrap, hide] of tips) {
    if (!wrap.isConnected) tips.delete(wrap);
    else if (!wrap.contains(e.target)) hide();
  }
}, true);

function hover(container, f, targets, mode) {
  container.style.position = 'relative';
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  container.appendChild(tip);
  const back = svgEl('g', { 'pointer-events': 'none' });
  f.svg.insertBefore(back, f.svg.firstChild);
  const front = svgEl('g', { 'pointer-events': 'none' }, f.svg);
  // Unsichtbare Fläche, damit der ganze Plotbereich Zeigerereignisse bekommt
  svgEl('rect', { x: 0, y: 0, width: f.W, height: f.H, fill: 'transparent' }, f.svg);
  let cur = -1;

  function nearest(px, py) {
    let best = -1, bd = Infinity;
    targets.forEach((t, i) => {
      const d = mode === 'x' ? Math.abs(t.x - px) : Math.hypot(t.x - px, t.y - py);
      if (d < bd) { bd = d; best = i; }
    });
    if (mode === 'xy' && bd > 28) return -1;
    return best;
  }

  function show(i) {
    if (i === cur) return;
    cur = i;
    back.replaceChildren();
    front.replaceChildren();
    if (i < 0) { tip.hidden = true; return; }
    const t = targets[i];
    if (t.band) {
      svgEl('rect', { x: t.band.x, y: f.y1 - 4, width: t.band.w, height: f.y0 - f.y1 + 4, fill: C.ink, opacity: 0.045, rx: 4 }, back);
    }
    if (t.cross) {
      svgEl('line', { x1: t.x, x2: t.x, y1: f.y1, y2: f.y0, stroke: C.axis, 'stroke-width': 1 }, back);
    }
    for (const d of t.dots || []) {
      svgEl('circle', { cx: d.x, cy: d.y, r: 5, fill: d.color, stroke: C.surface, 'stroke-width': 2 }, front);
    }
    tip.innerHTML = t.html;
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = Math.max(0, Math.min(f.W - tw, t.x - tw / 2));
    const anchorY = t.y;
    let top = anchorY - th - 14;
    if (top < 0) top = anchorY + 14;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  const pos = e => {
    const r = f.svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  f.svg.addEventListener('pointermove', e => show(nearest(...pos(e))));
  f.svg.addEventListener('pointerdown', e => show(nearest(...pos(e))));
  f.svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') show(-1); });
  tips.set(container, () => show(-1));
}

function roundTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

// ---------- Säulendiagramm (gestapelt) ----------

export function barChart(container, { labels, series, fmt, tipHtml, height = 220 }) {
  const n = labels.length;
  const totals = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0));
  const max = Math.max(0, ...totals);
  const sc = scaleTicks(0, max || 1, 4);
  const tf = numTick(sc.step);
  const f = frame(container, { height, left: leftMargin(sc.ticks.map(tf)) });
  const y = v => f.y0 - (v / sc.hi) * (f.y0 - f.y1);
  yGrid(f, y, sc.ticks, tf);

  const bandW = (f.x1 - f.x0) / n;
  const bw = Math.max(1.5, Math.min(24, bandW * 0.62));
  const g = svgEl('g', {}, f.svg);
  const targets = [];
  const maxI = totals.indexOf(max);

  for (let i = 0; i < n; i++) {
    const cx = f.x0 + bandW * (i + 0.5);
    const x = cx - bw / 2;
    const segs = series.filter(se => se.values[i] > 0);
    let acc = 0;
    segs.forEach((se, k) => {
      const v = se.values[i];
      const yb = y(acc), yt = y(acc + v);
      acc += v;
      const h = yb - (k > 0 ? 2 : 0) - yt; // 2px Flächenabstand zwischen Segmenten
      if (h < 0.5) return;
      const d = k === segs.length - 1 ? roundTop(x, yt, bw, h, 4) : `M${x},${yt}h${bw}v${h}h${-bw}Z`;
      svgEl('path', { d, fill: se.color }, g);
    });
    targets.push({ x: cx, y: y(totals[i]), band: { x: f.x0 + bandW * i, w: bandW }, html: tipHtml(i) });
  }

  svgEl('line', { x1: f.x0, x2: f.x1, y1: f.y0 + 0.5, y2: f.y0 + 0.5, stroke: C.axis, 'stroke-width': 1 }, f.svg);

  // X-Beschriftungen ausdünnen, damit nichts überlappt
  const lw = Math.max(...labels.map(l => l.length)) * CHAR_W + 10;
  const every = Math.max(1, Math.ceil(lw / bandW));
  const lg = svgEl('g', {}, f.svg);
  for (let i = n - 1; i >= 0; i -= every) {
    text(lg, f.x0 + bandW * (i + 0.5), f.y0 + 17, labels[i]);
  }

  // Direktes Label nur am höchsten Balken
  if (max > 0) {
    const lx = Math.max(f.x0 + 20, Math.min(f.x1 - 20, f.x0 + bandW * (maxI + 0.5)));
    text(f.svg, lx, y(max) - 6, fmt(max), 'middle', 'val');
  }

  hover(container, f, targets, 'x');
}

// ---------- Verlauf (Punkte + gleitender Durchschnitt) ----------

export function trendChart(container, { points, avg, fmt, tickFmt, steps, invert, height = 220 }) {
  const ys = points.map(p => p.y).concat(avg ? avg.map(p => p.y) : []);
  const sc = scaleTicks(Math.min(...ys), Math.max(...ys), 4, steps);
  const tf = tickFmt || numTick(sc.step);
  const endLabel = avg && avg.length ? fmt(avg[avg.length - 1].y) : '';
  const f = frame(container, {
    height,
    left: leftMargin(sc.ticks.map(tf)),
    right: endLabel ? endLabel.length * CHAR_W + 16 : 14,
  });
  const span = sc.hi - sc.lo || 1;
  const y = v => invert
    ? f.y1 + ((v - sc.lo) / span) * (f.y0 - f.y1)
    : f.y0 - ((v - sc.lo) / span) * (f.y0 - f.y1);

  let xmin = points[0].x, xmax = points[points.length - 1].x;
  if (xmax - xmin < 864e5) { xmin -= 3 * 864e5; xmax += 3 * 864e5; }
  const pad = (xmax - xmin) * 0.02;
  xmin -= pad; xmax += pad;
  const x = t => f.x0 + ((t - xmin) / (xmax - xmin)) * (f.x1 - f.x0);

  yGrid(f, y, sc.ticks, tf);
  const xg = svgEl('g', {}, f.svg);
  const maxCount = Math.max(2, Math.floor((f.x1 - f.x0) / 70));
  for (const t of dateTicks(xmin, xmax, maxCount)) {
    text(xg, x(t.t), f.y0 + 17, t.label);
  }
  svgEl('line', { x1: f.x0, x2: f.x1, y1: f.y0 + 0.5, y2: f.y0 + 0.5, stroke: C.axis, 'stroke-width': 1 }, f.svg);

  const dots = svgEl('g', {}, f.svg);
  for (const p of points) {
    svgEl('circle', { cx: x(p.x), cy: y(p.y), r: 4, fill: C.blue250, stroke: C.surface, 'stroke-width': 2 }, dots);
  }
  if (avg && avg.length > 1) {
    const d = avg.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
    svgEl('path', { d, fill: 'none', stroke: C.series[0], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, f.svg);
    const last = avg[avg.length - 1];
    text(f.svg, x(last.x) + 8, y(last.y) + 4, endLabel, 'start', 'val');
  }

  const targets = points.map((p, i) => {
    const dl = [{ x: x(p.x), y: y(p.y), color: C.blue250 }];
    if (avg && avg[i]) dl.push({ x: x(avg[i].x), y: y(avg[i].y), color: C.series[0] });
    return { x: x(p.x), y: Math.min(...dl.map(d => d.y)), cross: true, dots: dl, html: p.html };
  });
  hover(container, f, targets, 'x');
}

// ---------- Streudiagramm ----------

export function scatterChart(container, { points, xm, ym, height = 250 }) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const sx = scaleTicks(Math.min(...xs), Math.max(...xs), 4, xm.steps);
  const sy = scaleTicks(Math.min(...ys), Math.max(...ys), 4, ym.steps);
  const xtf = xm.tick || numTick(sx.step);
  const ytf = ym.tick || numTick(sy.step);
  const f = frame(container, { height, left: leftMargin(sy.ticks.map(ytf)), top: 26, bottom: 40, right: 16 });
  const lin = (v, s, a, b, inv) => {
    const r = (v - s.lo) / (s.hi - s.lo || 1);
    return inv ? b + r * (a - b) : a + r * (b - a);
  };
  const x = v => lin(v, sx, f.x0, f.x1, xm.invert);
  const y = v => lin(v, sy, f.y0, f.y1, ym.invert);

  yGrid(f, y, sy.ticks, ytf);
  const xg = svgEl('g', {}, f.svg);
  for (const v of sx.ticks) {
    const px = Math.round(x(v)) + 0.5;
    svgEl('line', { x1: px, x2: px, y1: f.y1, y2: f.y0, stroke: C.grid, 'stroke-width': 1 }, xg);
    text(xg, px, f.y0 + 17, xtf(v));
  }
  svgEl('line', { x1: f.x0, x2: f.x1, y1: f.y0 + 0.5, y2: f.y0 + 0.5, stroke: C.axis, 'stroke-width': 1 }, f.svg);
  text(f.svg, f.x1, f.H - 6, `${xm.label}${xm.unit ? ` (${xm.unit})` : ''}${xm.invert ? ' · schneller →' : ''}`, 'end', 'axis-title');
  text(f.svg, 4, 12, `${ym.label}${ym.unit ? ` (${ym.unit})` : ''}${ym.invert ? ' · schneller ↑' : ''}`, 'start', 'axis-title');

  const g = svgEl('g', {}, f.svg);
  for (const p of points) {
    svgEl('circle', { cx: x(p.x), cy: y(p.y), r: 4, fill: C.series[0], stroke: C.surface, 'stroke-width': 2, 'fill-opacity': 0.85 }, g);
  }
  const targets = points.map(p => ({
    x: x(p.x), y: y(p.y), dots: [{ x: x(p.x), y: y(p.y), color: C.series[0] }], html: p.html,
  }));
  hover(container, f, targets, 'xy');
}
