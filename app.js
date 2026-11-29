import { barChart, trendChart, scatterChart, C } from './charts.js';

// ================= Konstanten =================

const TYPES = [
  { id: 'locker', label: 'Locker', color: C.series[0] },
  { id: 'tempo', label: 'Tempo / Intervall', color: C.series[1] },
  { id: 'lang', label: 'Langer Lauf', color: C.series[2] },
  { id: 'wettkampf', label: 'Wettkampf', color: C.series[3] },
  { id: 'sonstiges', label: 'Sonstiges', color: C.series[4] },
];
const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
const typeOf = r => TYPE[r.type] || TYPE.sonstiges;

const WEATHER = ['Sonnig', 'Leicht bewölkt', 'Bewölkt', 'Regen', 'Wind', 'Schnee', 'Nebel', 'Heiß', 'Schwül', 'Kalt'];

const RANGES = [
  ['4w', 'Letzte 4 Wochen'], ['3m', 'Letzte 3 Monate'], ['6m', 'Letzte 6 Monate'],
  ['12m', 'Letzte 12 Monate'], ['ytd', 'Dieses Jahr'], ['ly', 'Letztes Jahr'], ['all', 'Gesamter Zeitraum'],
];

const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120, 300];

const KEY = 'laufbuch.runs.v1';
const META_KEY = 'laufbuch.meta.v1';

// ================= Hilfsfunktionen =================

const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (v, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
function runTime(r) {
  const d = parseDate(r.date);
  if (r.time) { const [h, mi] = r.time.split(':').map(Number); d.setHours(h || 0, mi || 0); }
  return d.getTime();
}
function weekStart(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function isoWeek(d) {
  const t = new Date(d); t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((t - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

function parseNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function fmtDur(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
function fmtHours(sec) {
  const totalMin = Math.round(sec / 60);
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  return h ? `${h} h ${pad(m)} min` : `${m} min`;
}
const fmtPace = spk => fmtDur(spk);
const fmtKm = v => `${nf(v, v >= 1000 ? 0 : v >= 100 ? 1 : 2)} km`;
const pace = r => (r.distance > 0 && r.duration > 0 ? r.duration / r.distance : null);

const DF_LONG = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const DF_SHORT = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
const DF_DM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const DF_DMY = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const DF_MONTH = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
const DF_MON_SHORT = new Intl.DateTimeFormat('de-DE', { month: 'short' });
const fmtDateLong = s => DF_LONG.format(parseDate(s));

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
}

// ================= Speicher =================

function read(k, d) {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
}
let runs = read(KEY, []);
const meta = Object.assign({ lastExport: null, persisted: false, ui: {} }, read(META_KEY, {}));
const ui = Object.assign({
  view: 'overview', range: '3m', type: '', route: '',
  period: 'week', volMetric: 'km', trend: 'pace', sx: 'distance', sy: 'pace', month: null,
}, meta.ui);

function saveRuns() {
  runs.sort((a, b) => runTime(a) - runTime(b));
  localStorage.setItem(KEY, JSON.stringify(runs));
  requestPersist();
}
function saveMeta() {
  meta.ui = ui;
  localStorage.setItem(META_KEY, JSON.stringify(meta));
}
async function requestPersist() {
  if (meta.persisted || !navigator.storage?.persist) return;
  try { meta.persisted = await navigator.storage.persist(); saveMeta(); } catch { /* egal */ }
}
runs.sort((a, b) => runTime(a) - runTime(b));

// ================= Kennzahlen =================

const METRICS = {
  pace: { label: 'Tempo', unit: 'min/km', get: pace, fmt: v => `${fmtPace(v)} /km`, tick: v => fmtPace(v), invert: true, steps: PACE_STEPS },
  speed: { label: 'Geschwindigkeit', unit: 'km/h', get: r => (pace(r) ? 3600 / pace(r) : null), fmt: v => `${nf(v, 1)} km/h` },
  distance: { label: 'Distanz', unit: 'km', get: r => r.distance || null, fmt: v => fmtKm(v) },
  duration: { label: 'Dauer', unit: 'min', get: r => (r.duration ? r.duration / 60 : null), fmt: v => fmtDur(v * 60) },
  hrAvg: { label: 'Puls Ø', unit: 'bpm', get: r => r.hrAvg, fmt: v => `${nf(v)} bpm` },
  hrMax: { label: 'Puls max', unit: 'bpm', get: r => r.hrMax, fmt: v => `${nf(v)} bpm` },
  weight: { label: 'Körpergewicht', unit: 'kg', get: r => r.weight, fmt: v => `${nf(v, 1)} kg` },
  calories: { label: 'Kalorien', unit: 'kcal', get: r => r.calories, fmt: v => `${nf(v)} kcal` },
  elevation: { label: 'Höhenmeter', unit: 'm', get: r => r.elevation, fmt: v => `${nf(v)} m` },
  cadence: { label: 'Schrittfrequenz', unit: 'spm', get: r => r.cadence, fmt: v => `${nf(v)} spm` },
  temp: { label: 'Temperatur', unit: '°C', get: r => r.temp, fmt: v => `${nf(v, 1)} °C` },
  feeling: { label: 'Gefühl', unit: '1–5', get: r => r.feeling, fmt: v => `${nf(v, 1)} / 5` },
};
const metricVal = (m, r) => {
  const v = METRICS[m].get(r);
  return v === null || v === undefined || Number.isNaN(v) ? null : v;
};

const VOL = {
  km: { label: 'Kilometer', unit: 'km', get: r => r.distance || 0, fmt: v => `${nf(v, 1)} km` },
  time: { label: 'Laufzeit', unit: 'Stunden', get: r => (r.duration || 0) / 3600, fmt: v => fmtHours(v * 3600) },
  count: { label: 'Anzahl Läufe', unit: 'Läufe', get: () => 1, fmt: v => `${nf(v)} ${v === 1 ? 'Lauf' : 'Läufe'}` },
  elev: { label: 'Höhenmeter', unit: 'm', get: r => r.elevation || 0, fmt: v => `${nf(v)} m` },
};

// ================= Filter =================

function rangeBounds(key) {
  const t = today0();
  const s = new Date(t);
  switch (key) {
    case '4w': s.setDate(s.getDate() - 27); return [s, t];
    case '3m': s.setMonth(s.getMonth() - 3); s.setDate(s.getDate() + 1); return [s, t];
    case '6m': s.setMonth(s.getMonth() - 6); s.setDate(s.getDate() + 1); return [s, t];
    case '12m': s.setFullYear(s.getFullYear() - 1); s.setDate(s.getDate() + 1); return [s, t];
    case 'ytd': return [new Date(t.getFullYear(), 0, 1), t];
    case 'ly': return [new Date(t.getFullYear() - 1, 0, 1), new Date(t.getFullYear() - 1, 11, 31)];
    default: {
      const first = runs.length ? parseDate(runs[0].date) : t;
      const last = runs.length ? parseDate(runs[runs.length - 1].date) : t;
      return [first, last > t ? last : t];
    }
  }
}

function filtered() {
  const [s, e] = rangeBounds(ui.range);
  const sIso = isoDate(s), eIso = isoDate(e);
  return runs.filter(r =>
    r.date >= sIso && r.date <= eIso &&
    (!ui.type || r.type === ui.type) &&
    (!ui.route || (r.route || '') === ui.route));
}

const uniq = (key) => [...new Set(runs.map(r => (r[key] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));

function fillSelect(sel, options, value) {
  sel.replaceChildren(...options.map(([v, l]) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = l;
    return o;
  }));
  sel.value = value;
  if (sel.value !== value) sel.value = options[0]?.[0] ?? '';
}

function renderFilters() {
  fillSelect($('#f-range'), RANGES, ui.range);
  fillSelect($('#f-type'), [['', 'Alle Arten'], ...TYPES.map(t => [t.id, t.label])], ui.type);
  const routes = uniq('route');
  fillSelect($('#f-route'), [['', 'Alle Strecken'], ...routes.map(r => [r, r])], ui.route);
  ui.route = $('#f-route').value;
}

// ================= Übersicht =================

function renderOverview() {
  renderFilters();
  renderBackupHint();
  const empty = $('#overview-empty'), content = $('#overview-content');
  if (!runs.length) {
    empty.hidden = false; content.hidden = true;
    $('#filters').hidden = true;
    empty.innerHTML = `
      <h2>Willkommen im Laufbuch</h2>
      <p>Trage nach jedem Lauf deine Werte ein – hier siehst du dann Umfang, Tempo-Entwicklung, Bestzeiten und mehr.</p>
      <button class="btn primary" data-act="new">Ersten Lauf eintragen</button>
      <button class="btn" data-act="sample">Mit Beispieldaten ausprobieren</button>`;
    return;
  }
  empty.hidden = true; content.hidden = false;
  $('#filters').hidden = false;
  const list = filtered();
  renderTiles(list);
  renderVolume(list);
  renderTrend(list);
  renderScatter(list);
  renderBest(list);
  renderYears();
}

function renderBackupHint() {
  const box = $('#backup-hint');
  const real = runs.filter(r => !r.sample).length;
  const old = !meta.lastExport || Date.now() - meta.lastExport > 30 * 864e5;
  if (!real || !old) { box.innerHTML = ''; return; }
  const when = meta.lastExport ? `zuletzt am ${DF_DMY.format(new Date(meta.lastExport))}` : 'noch nie';
  box.innerHTML = `<div class="notice"><span>Deine Daten liegen nur auf diesem Handy. Gesichert: <b>${when}</b>.</span>
    <button class="btn small" data-act="backup">Sichern</button></div>`;
}

function tile(label, value, unit = '', delta = '') {
  return `<div class="tile"><div class="label">${label}</div>
    <div class="value">${value}${unit ? `<small>${unit}</small>` : ''}</div>
    ${delta ? `<div class="delta">${delta}</div>` : ''}</div>`;
}

function renderTiles(list) {
  const km = list.reduce((s, r) => s + (r.distance || 0), 0);
  const dur = list.reduce((s, r) => s + (r.duration || 0), 0);
  const hr = list.filter(r => r.hrAvg);
  const hrAvg = hr.length ? hr.reduce((s, r) => s + r.hrAvg, 0) / hr.length : null;
  const w = list.filter(r => r.weight);
  let weight = '–', wDelta = '';
  if (w.length) {
    const last = w[w.length - 1], first = w[0];
    weight = nf(last.weight, 1);
    if (w.length > 1) {
      const d = last.weight - first.weight;
      wDelta = `${d > 0 ? '+' : d < 0 ? '−' : '±'}${nf(Math.abs(d), 1)} kg seit ${DF_DM.format(parseDate(first.date))}`;
    }
  }
  const [s, e] = rangeBounds(ui.range);
  const weeks = Math.max(1, (e - s) / (7 * 864e5) + 1 / 7);
  $('#tiles').innerHTML = [
    tile('Läufe', nf(list.length), '', `${nf(list.length / weeks, 1)} pro Woche`),
    tile('Kilometer', nf(km, km >= 100 ? 0 : 1), 'km', `${nf(km / weeks, 1)} km pro Woche`),
    tile('Laufzeit', `${Math.floor(Math.round(dur / 60) / 60)}:${pad(Math.round(dur / 60) % 60)}`, 'h',`Ø ${list.length ? fmtDur(dur / list.length) : '–'} je Lauf`),
    tile('Ø Tempo', km > 0 ? fmtPace(dur / km) : '–', '/km', km > 0 ? `${nf(km / (dur / 3600), 1)} km/h` : ''),
    hrAvg
      ? tile('Ø Puls', nf(hrAvg), 'bpm', `aus ${hr.length} Läufen`)
      : tile('Ø Distanz', list.length ? nf(km / list.length, 2) : '–', list.length ? 'km' : '', 'je Lauf'),
    tile('Gewicht', weight, w.length ? 'kg' : '', wDelta),
  ].join('');
}

// ---------- Umfang ----------

const PERIODS = ['week', 'month', 'year'];
const PERIOD_LABEL = { week: 'Woche', month: 'Monat', year: 'Jahr' };
const MAX_BARS = 110;

function buckets(period, start, end) {
  const out = [];
  let d = period === 'week' ? weekStart(start)
    : period === 'month' ? new Date(start.getFullYear(), start.getMonth(), 1)
      : new Date(start.getFullYear(), 0, 1);
  while (d <= end && out.length < 400) {
    const next = new Date(d);
    if (period === 'week') next.setDate(next.getDate() + 7);
    else if (period === 'month') next.setMonth(next.getMonth() + 1);
    else next.setFullYear(next.getFullYear() + 1);
    let label, title;
    if (period === 'week') {
      const last = new Date(next); last.setDate(last.getDate() - 1);
      label = `${d.getDate()}.${d.getMonth() + 1}.`;
      title = `KW ${isoWeek(d)} · ${DF_DM.format(d)} – ${DF_DMY.format(last)}`;
    } else if (period === 'month') {
      label = `${DF_MON_SHORT.format(d)}${d.getMonth() === 0 || !out.length ? ` ${String(d.getFullYear()).slice(2)}` : ''}`;
      title = DF_MONTH.format(d);
    } else {
      label = String(d.getFullYear());
      title = label;
    }
    out.push({ start: isoDate(d), end: isoDate(next), label, title });
    d = next;
  }
  return out;
}

const tableHtml = (head, rows, numCols = []) => `<table><thead><tr>${head.map((h, i) =>
  `<th class="${numCols.includes(i) ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
  `<tr>${r.map((c, i) => `<td class="${numCols.includes(i) ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function chartEmpty(id, msg = 'Keine Daten im gewählten Zeitraum') {
  $(id).innerHTML = `<div class="chart-empty">${msg}</div>`;
}

function renderVolume(list) {
  document.querySelectorAll('#vol-period button').forEach(b => b.classList.toggle('active', b.dataset.v === ui.period));
  fillSelect($('#vol-metric'), Object.entries(VOL).map(([k, v]) => [k, v.label]), ui.volMetric);
  const vm = VOL[ui.volMetric];
  const [s, e] = rangeBounds(ui.range);
  const start = ui.range === 'all' && list.length ? parseDate(list[0].date) : s;
  // Zu viele Säulen sind auf dem Handy nicht mehr lesbar – dann gröber gruppieren
  let period = ui.period;
  let bs = buckets(period, start, e);
  while (bs.length > MAX_BARS && period !== 'year') {
    period = PERIODS[PERIODS.indexOf(period) + 1];
    bs = buckets(period, start, e);
  }
  $('#vol-sub').textContent = `${vm.label} pro ${PERIOD_LABEL[period]}${vm.unit !== 'Läufe' ? ` (${vm.unit})` : ''}` +
    (period !== ui.period ? ` · Zeitraum zu lang für ${PERIOD_LABEL[ui.period] === 'Woche' ? 'Wochen' : 'Monate'}` : '');
  const card = $('#card-volume');
  if (!list.length) { chartEmpty('#vol-chart'); $('#vol-legend').innerHTML = ''; card.querySelector('.table-wrap').innerHTML = ''; return; }

  const present = TYPES.filter(t => list.some(r => typeOf(r) === t));
  const series = present.map(t => ({ ...t, values: bs.map(() => 0) }));
  const counts = bs.map(() => 0);
  let bi = 0;
  for (const r of list) {
    while (bi < bs.length && r.date >= bs[bi].end) bi++;
    if (bi >= bs.length) break;
    if (r.date < bs[bi].start) continue;
    const se = series.find(x => x.id === typeOf(r).id);
    se.values[bi] += vm.get(r);
    counts[bi]++;
  }

  $('#vol-legend').innerHTML = present.length > 1
    ? present.map(t => `<span><i class="key-rect" style="background:${t.color}"></i>${esc(t.label)}</span>`).join('')
    : '';

  barChart($('#vol-chart'), {
    labels: bs.map(b => b.label),
    series,
    fmt: vm.fmt,
    tipHtml: i => {
      const total = series.reduce((a, se) => a + se.values[i], 0);
      const rows = series.filter(se => se.values[i] > 0).map(se =>
        `<div class="tt-row"><i class="key-line" style="background:${se.color}"></i><b>${esc(vm.fmt(se.values[i]))}</b><span>${esc(se.label)}</span></div>`).join('');
      return `<div class="tt-title">${esc(bs[i].title)}</div>
        <div class="tt-row"><b>${esc(vm.fmt(total))}</b><span>gesamt${ui.volMetric !== 'count' ? ` · ${counts[i]} ${counts[i] === 1 ? 'Lauf' : 'Läufe'}` : ''}</span></div>
        ${present.length > 1 ? rows : ''}`;
    },
  });

  card.querySelector('.table-wrap').innerHTML = tableHtml(
    ['Zeitraum', vm.label, 'Läufe'],
    bs.map((b, i) => [b.title, vm.fmt(series.reduce((a, se) => a + se.values[i], 0)), String(counts[i])]).reverse(),
    [1, 2]);
}

// ---------- Verlauf ----------

function metricOptions() {
  return Object.entries(METRICS).map(([k, m]) => [k, m.label]);
}

function runTipHtml(r, extra = '') {
  return `<div class="tt-title">${esc(fmtDateLong(r.date))}</div>${extra}
    <div class="tt-note">${esc(typeOf(r).label)} · ${esc(fmtKm(r.distance))} · ${esc(fmtDur(r.duration))}${r.route ? ` · ${esc(r.route)}` : ''}</div>`;
}

function renderTrend(list) {
  fillSelect($('#trend-metric'), metricOptions(), ui.trend);
  const m = METRICS[ui.trend];
  $('#trend-sub').textContent = `${m.label} je Lauf (${m.unit})${m.invert ? ' · höher = schneller' : ''}`;
  const card = $('#card-trend');
  const rs = list.filter(r => metricVal(ui.trend, r) !== null);
  if (!rs.length) {
    chartEmpty('#trend-chart', `Keine Werte für „${m.label}“ im gewählten Zeitraum`);
    $('#trend-legend').innerHTML = '';
    card.querySelector('.table-wrap').innerHTML = '';
    return;
  }
  const vals = rs.map(r => metricVal(ui.trend, r));
  // Fenster wächst mit der Zahl der Läufe, damit die Linie auch über Jahre ruhig bleibt
  const N = Math.max(5, Math.min(30, Math.round(rs.length / 25)));
  const avg = rs.length >= 3 ? vals.map((_, i) => {
    const win = vals.slice(Math.max(0, i - N + 1), i + 1);
    return { x: runTime(rs[i]), y: win.reduce((a, b) => a + b, 0) / win.length };
  }) : null;

  $('#trend-legend').innerHTML = avg
    ? `<span><i class="key-dot" style="background:${C.blue250}"></i>Einzelne Läufe</span><span><i class="key-line" style="background:${C.series[0]}"></i>Ø der letzten ${N} Läufe</span>`
    : '';

  trendChart($('#trend-chart'), {
    points: rs.map((r, i) => ({
      x: runTime(r), y: vals[i],
      html: runTipHtml(r,
        `<div class="tt-row"><i class="key-line" style="background:${C.blue250}"></i><b>${esc(m.fmt(vals[i]))}</b><span>${esc(m.label)}</span></div>` +
        (avg ? `<div class="tt-row"><i class="key-line" style="background:${C.series[0]}"></i><b>${esc(m.fmt(avg[i].y))}</b><span>Ø ${N} Läufe</span></div>` : '')),
    })),
    avg,
    fmt: m.fmt,
    tickFmt: m.tick,
    steps: m.steps,
    invert: m.invert,
  });

  card.querySelector('.table-wrap').innerHTML = tableHtml(
    ['Datum', m.label, `Ø ${N}`],
    rs.map((r, i) => [DF_SHORT.format(parseDate(r.date)), m.fmt(vals[i]), avg ? m.fmt(avg[i].y) : '–']).reverse(),
    [1, 2]);
}

// ---------- Zusammenhang ----------

function renderScatter(list) {
  fillSelect($('#sc-x'), metricOptions(), ui.sx);
  fillSelect($('#sc-y'), metricOptions(), ui.sy);
  const xm = METRICS[ui.sx], ym = METRICS[ui.sy];
  const card = $('#card-scatter');
  const rs = list.filter(r => metricVal(ui.sx, r) !== null && metricVal(ui.sy, r) !== null);
  if (rs.length < 2) {
    chartEmpty('#sc-chart', `Zu wenige Läufe mit „${xm.label}“ und „${ym.label}“`);
    card.querySelector('.table-wrap').innerHTML = '';
    return;
  }
  scatterChart($('#sc-chart'), {
    points: rs.map(r => {
      const x = metricVal(ui.sx, r), y = metricVal(ui.sy, r);
      return {
        x, y,
        html: runTipHtml(r,
          `<div class="tt-row"><b>${esc(xm.fmt(x))}</b><span>${esc(xm.label)}</span></div>` +
          `<div class="tt-row"><b>${esc(ym.fmt(y))}</b><span>${esc(ym.label)}</span></div>`),
      };
    }),
    xm, ym,
  });
  card.querySelector('.table-wrap').innerHTML = tableHtml(
    ['Datum', xm.label, ym.label],
    rs.map(r => [DF_SHORT.format(parseDate(r.date)), xm.fmt(metricVal(ui.sx, r)), ym.fmt(metricVal(ui.sy, r))]).reverse(),
    [1, 2]);
}

// ---------- Bestwerte ----------

const BEST_DIST = [[5, '5 km'], [10, '10 km'], [21.0975, 'Halbmarathon'], [42.195, 'Marathon']];

function renderBest(list) {
  const rows = [];
  const row = (name, value, metaTxt, id) => rows.push(
    `<button class="best-row${value ? '' : ' none'}" ${id ? `data-id="${esc(id)}"` : 'disabled'}>
      <div><div class="name">${esc(name)}</div>${metaTxt ? `<div class="meta">${esc(metaTxt)}</div>` : ''}</div>
      <div class="v">${esc(value || '–')}</div></button>`);

  for (const [dist, name] of BEST_DIST) {
    const cands = list.filter(r => pace(r) && r.distance >= dist * 0.99 && r.distance <= dist * 1.1);
    if (!cands.length) { row(name, '', 'noch kein Lauf über diese Distanz'); continue; }
    const best = cands.reduce((a, b) => (pace(b) < pace(a) ? b : a));
    const note = Math.abs(best.distance - dist) > 0.05 ? ` · hochgerechnet aus ${fmtKm(best.distance)}` : '';
    row(name, fmtDur(pace(best) * dist), `${DF_DMY.format(parseDate(best.date))} · ${fmtPace(pace(best))} /km${note}`, best.id);
  }

  const withPace = list.filter(r => pace(r));
  if (withPace.length) {
    const longest = withPace.reduce((a, b) => (b.distance > a.distance ? b : a));
    row('Längster Lauf', fmtKm(longest.distance), `${DF_DMY.format(parseDate(longest.date))} · ${fmtDur(longest.duration)}`, longest.id);
    const fast = withPace.filter(r => r.distance >= 3);
    if (fast.length) {
      const f = fast.reduce((a, b) => (pace(b) < pace(a) ? b : a));
      row('Schnellstes Tempo (ab 3 km)', `${fmtPace(pace(f))} /km`, `${DF_DMY.format(parseDate(f.date))} · ${fmtKm(f.distance)}`, f.id);
    }
    const elev = list.filter(r => r.elevation);
    if (elev.length) {
      const h = elev.reduce((a, b) => (b.elevation > a.elevation ? b : a));
      row('Meiste Höhenmeter', `${nf(h.elevation)} m`, `${DF_DMY.format(parseDate(h.date))} · ${fmtKm(h.distance)}`, h.id);
    }
    for (const [period, name] of [['week', 'Meiste km in einer Woche'], ['month', 'Meiste km in einem Monat']]) {
      const sums = new Map();
      for (const r of list) {
        const d = parseDate(r.date);
        const k = period === 'week' ? isoDate(weekStart(d)) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
        sums.set(k, (sums.get(k) || 0) + (r.distance || 0));
      }
      const [bk, bv] = [...sums].reduce((a, b) => (b[1] > a[1] ? b : a));
      const d = parseDate(bk);
      row(name, `${nf(bv, 1)} km`, period === 'week' ? `KW ${isoWeek(d)} · ab ${DF_DMY.format(d)}` : DF_MONTH.format(d));
    }
  }
  $('#best').innerHTML = `<div class="best-list">${rows.join('')}</div>`;
}

// ---------- Jahre ----------

function renderYears() {
  const years = new Map();
  for (const r of runs) {
    const y = years.get(r.date.slice(0, 4)) || { n: 0, km: 0, dur: 0, w: 0, wn: 0 };
    y.n++; y.km += r.distance || 0; y.dur += r.duration || 0;
    if (r.weight) { y.w += r.weight; y.wn++; }
    years.set(r.date.slice(0, 4), y);
  }
  $('#years').innerHTML = tableHtml(
    ['Jahr', 'Läufe', 'km', 'Ø km', 'Ø Tempo', 'Ø kg'],
    [...years].sort((a, b) => b[0].localeCompare(a[0])).map(([year, y]) => [
      year, nf(y.n), nf(y.km, 0), nf(y.km / y.n, 2),
      y.km > 0 ? fmtPace(y.dur / y.km) : '–', y.wn ? nf(y.w / y.wn, 1) : '–',
    ]),
    [1, 2, 3, 4, 5]);
}

// ================= Läufe-Liste =================

function runItem(r) {
  const t = typeOf(r);
  const p = pace(r);
  const stars = r.feeling ? '★'.repeat(r.feeling) : '';
  return `<button class="run-item" data-id="${esc(r.id)}">
    <div class="top"><i class="key-dot" style="background:${t.color}"></i>
      <span class="t">${esc(DF_SHORT.format(parseDate(r.date)))}${r.time ? `, ${esc(r.time)}` : ''} · ${esc(t.label)}${r.route ? ` · ${esc(r.route)}` : ''}</span></div>
    <div class="main">${esc(fmtKm(r.distance))}<small>${esc(fmtDur(r.duration))} · ${p ? esc(fmtPace(p)) + ' /km' : '–'}</small></div>
    <div class="right">${r.hrAvg ? `${esc(r.hrAvg)} bpm<br>` : ''}${stars ? `<span class="stars-sm">${stars}</span>` : ''}</div>
  </button>`;
}

function renderRuns() {
  const q = $('#search').value.trim().toLowerCase();
  const box = $('#run-list');
  if (!runs.length) {
    box.innerHTML = `<div class="empty"><p>Noch keine Läufe eingetragen.</p><button class="btn primary" data-act="new">Lauf eintragen</button></div>`;
    return;
  }
  const list = runs.filter(r => !q || [r.route, r.shoe, r.notes, typeOf(r).label, r.weather, r.date]
    .some(v => (v || '').toLowerCase().includes(q))).slice().reverse();
  if (!list.length) { box.innerHTML = `<div class="empty"><p>Keine Treffer für „${esc(q)}“.</p></div>`; return; }
  const groups = new Map();
  for (const r of list) {
    const k = r.date.slice(0, 7);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  box.innerHTML = [...groups].map(([k, rs]) => {
    const km = rs.reduce((s, r) => s + (r.distance || 0), 0);
    return `<div class="month-head"><b>${esc(DF_MONTH.format(parseDate(`${k}-01`)))}</b><span>${rs.length} ${rs.length === 1 ? 'Lauf' : 'Läufe'} · ${nf(km, 1)} km</span></div>
      <div class="run-group">${rs.map(runItem).join('')}</div>`;
  }).join('');
}

// ================= Kalender =================

const CAL_BINS = [
  { max: 5, color: '#cde2fb', ink: C.ink, label: 'bis 5' },
  { max: 10, color: '#86b6ef', ink: C.ink, label: '5–10' },
  { max: 15, color: '#3987e5', ink: '#fff', label: '10–15' },
  { max: 21.1, color: '#1c5cab', ink: '#fff', label: '15–21' },
  { max: Infinity, color: '#0d366b', ink: '#fff', label: 'über 21 km' },
];
let calSel = null;

function renderCalendar() {
  if (!ui.month) ui.month = isoDate(today0()).slice(0, 7);
  const [y, m] = ui.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const todayIso = isoDate(today0());
  const inMonth = runs.filter(r => r.date.startsWith(ui.month));
  const byDay = new Map();
  for (const r of inMonth) byDay.set(r.date, [...(byDay.get(r.date) || []), r]);

  $('#cal-title').textContent = DF_MONTH.format(first);
  const km = inMonth.reduce((s, r) => s + (r.distance || 0), 0);
  const dur = inMonth.reduce((s, r) => s + (r.duration || 0), 0);
  $('#cal-sum').textContent = inMonth.length
    ? `${inMonth.length} ${inMonth.length === 1 ? 'Lauf' : 'Läufe'} · ${nf(km, 1)} km · ${fmtHours(dur)} · ${byDay.size} Lauftage`
    : 'Keine Läufe in diesem Monat';

  const cells = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => `<div class="cal-wd">${d}</div>`);
  for (let i = 0; i < offset; i++) cells.push('<div></div>');
  for (let d = 1; d <= days; d++) {
    const iso = `${ui.month}-${pad(d)}`;
    const rs = byDay.get(iso) || [];
    const dkm = rs.reduce((s, r) => s + (r.distance || 0), 0);
    const bin = rs.length ? CAL_BINS.find(b => dkm < b.max) : null;
    const style = bin ? `background:${bin.color};color:${bin.ink}` : '';
    const cls = ['cal-day', iso === todayIso && 'today', iso === calSel && 'sel', iso > todayIso && 'future'].filter(Boolean).join(' ');
    const lbl = `${d}. ${DF_MONTH.format(first)}${rs.length ? `, ${nf(dkm, 1)} km` : ''}`;
    cells.push(`<button class="${cls}" style="${style}" data-day="${iso}" aria-label="${esc(lbl)}">${d}${rs.length ? `<span class="km">${nf(dkm, dkm >= 10 ? 0 : 1)}</span>` : ''}</button>`);
  }
  $('#cal-grid').innerHTML = cells.join('');
  $('#cal-legend').innerHTML = `<span>km pro Tag:</span>${CAL_BINS.map(b => `<span class="item"><i class="sw" style="background:${b.color}"></i>${b.label}</span>`).join('')}`;
  renderCalDay();
}

function renderCalDay() {
  const box = $('#cal-day');
  if (!calSel || !calSel.startsWith(ui.month)) { box.innerHTML = ''; return; }
  const rs = runs.filter(r => r.date === calSel);
  box.innerHTML = `<div class="month-head"><b>${esc(fmtDateLong(calSel))}</b></div>` + (rs.length
    ? `<div class="run-group">${rs.map(runItem).join('')}</div>`
    : `<div class="empty"><p>An diesem Tag kein Lauf.</p><button class="btn primary" data-act="new-on" data-date="${calSel}">Lauf für diesen Tag eintragen</button></div>`);
}

// ================= Daten-Tab =================

function renderData() {
  const real = runs.filter(r => !r.sample).length;
  const sample = runs.length - real;
  $('#export-info').textContent = meta.lastExport
    ? `Letzte Sicherung: ${DF_DMY.format(new Date(meta.lastExport))}`
    : 'Noch keine Sicherung erstellt.';
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }));
  $('#share-json').hidden = !canShare;
  $('#share-csv').hidden = !canShare;
  $('#sample-del').disabled = !sample;
  $('#storage-info').textContent = `${real} eigene Läufe${sample ? ` und ${sample} Beispiel-Läufe` : ''} gespeichert. ` +
    (meta.persisted ? 'Der Browser hält die Daten dauerhaft vor.' : 'Tipp: App auf dem Startbildschirm installieren, damit die Daten dauerhaft erhalten bleiben.');

  const shoes = new Map();
  for (const r of runs) {
    const k = (r.shoe || '').trim();
    if (!k) continue;
    const s = shoes.get(k) || { km: 0, n: 0, last: r.date };
    s.km += r.distance || 0; s.n++; if (r.date > s.last) s.last = r.date;
    shoes.set(k, s);
  }
  $('#shoes').innerHTML = shoes.size
    ? tableHtml(['Schuh', 'km', 'Läufe', 'Zuletzt'],
      [...shoes].sort((a, b) => b[1].last.localeCompare(a[1].last))
        .map(([k, s]) => [k, nf(s.km, 0), String(s.n), DF_DMY.format(parseDate(s.last))]), [1, 2])
    : '<p class="sub">Trage beim Lauf einen Schuh ein, dann siehst du hier, wie viele Kilometer er schon gelaufen ist.</p>';
}

// ---------- Export ----------

// Gleiche Spalten wie die Excel-Tabelle: Datum, km, Minuten (dezimal, 33,75 = 33:45), min/km, km/h,
// Gewicht und der Vermerk "shoes" beim ersten Lauf mit einem neuen Paar Schuhe
const CSV_HEAD = ['Datum', 'km', 'min', 'min/km', 'km/h', 'Gewicht', 'Schuhe'];

function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  if (/[;"\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildCsv() {
  const r2 = v => Math.round(v * 100) / 100;
  const list = runs.filter(r => !r.sample)
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const lines = [CSV_HEAD.join(';')];
  let shoe = '';
  for (const r of list) {
    const [y, m, d] = r.date.split('-');
    const min = r.duration / 60;
    const s = (r.shoe || '').trim();
    const newShoe = s && s !== shoe;
    if (s) shoe = s;
    lines.push([`${d}.${m}.${y}`, r.distance, r2(min), r2(min / r.distance), r2(r.distance / (min / 60)),
      r.weight, newShoe ? 'shoes' : ''].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function buildJson() {
  return JSON.stringify({ app: 'laufbuch', version: 1, exported: new Date().toISOString(), runs: runs.filter(r => !r.sample) }, null, 1);
}

async function exportFile(kind, share) {
  if (!runs.some(r => !r.sample)) { toast('Noch keine eigenen Läufe zum Exportieren.'); return; }
  const stamp = isoDate(new Date());
  const [name, mime, content] = kind === 'json'
    ? [`laufbuch-backup-${stamp}.json`, 'application/json', buildJson()]
    : [`laufbuch-${stamp}.csv`, 'text/csv', buildCsv()];
  const blob = new Blob([content], { type: mime });
  if (share) {
    try {
      await navigator.share({ files: [new File([blob], name, { type: mime })], title: name });
    } catch (e) {
      if (e.name !== 'AbortError') toast('Teilen nicht möglich – bitte „Speichern“ nutzen.');
      return;
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast(`${name} gespeichert`);
  }
  if (kind === 'json') { meta.lastExport = Date.now(); saveMeta(); }
  renderData();
}

// ---------- Import ----------

function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const sep = (text.split(/\r?\n/)[0].match(/;/g) || []).length >= (text.split(/\r?\n/)[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

function parseDurText(s) {
  if (!s) return null;
  const p = String(s).split(':').map(Number);
  if (p.some(Number.isNaN)) return null;
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 60;
}

function csvToRun(o) {
  const typeLabel = (o.Art || '').trim().toLowerCase();
  const type = TYPES.find(t => t.label.toLowerCase() === typeLabel || t.id === typeLabel)?.id || 'sonstiges';
  let date = (o.Datum || '').trim();
  const m = date.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) date = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return {
    id: o.ID || uid(), date, time: o.Uhrzeit || '',
    distance: parseNum(o.Distanz_km), duration: parseNum(o.Dauer_s) ?? parseDurText(o.Dauer),
    type, route: o.Strecke || '', shoe: o.Schuh || '',
    hrAvg: parseNum(o.Puls_avg), hrMax: parseNum(o.Puls_max), calories: parseNum(o.Kalorien),
    elevation: parseNum(o.Hoehenmeter), cadence: parseNum(o.Schrittfrequenz), weight: parseNum(o.Gewicht_kg),
    weather: o.Wetter || '', temp: parseNum(o.Temperatur_C), feeling: parseNum(o.Gefuehl), notes: o.Notizen || '',
  };
}

function validRun(r) {
  return r && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.distance > 0 && r.duration > 0;
}

async function importFile(file) {
  const text = await file.text();
  let incoming;
  try {
    if (file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
      const data = JSON.parse(text);
      incoming = Array.isArray(data) ? data : data.runs;
    } else {
      incoming = parseCsv(text).map(csvToRun);
    }
  } catch {
    toast('Datei konnte nicht gelesen werden.');
    return;
  }
  const ok = (incoming || []).filter(validRun);
  if (!ok.length) { toast('Keine gültigen Läufe in der Datei gefunden.'); return; }
  const byId = new Map(runs.map(r => [r.id, r]));
  let added = 0, updated = 0;
  for (const r of ok) {
    r.id = String(r.id || uid());
    delete r.sample;
    if (byId.has(r.id)) updated++; else added++;
    byId.set(r.id, r);
  }
  runs = [...byId.values()];
  saveRuns();
  toast(`${added} Läufe importiert${updated ? `, ${updated} aktualisiert` : ''}.`);
  refresh();
}

// ---------- Beispieldaten ----------

function addSamples() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [];
  const end = today0();
  const d = new Date(end); d.setMonth(d.getMonth() - 9);
  const routes = ['Rheinufer', 'Stadtwald', 'Sportplatz', 'Feldweg-Runde'];
  const shoes = ['Pegasus 41', 'Novablast 4'];
  let weight = 82.5, fitness = 0;
  while (d <= end) {
    const wd = (d.getDay() + 6) % 7;
    const plan = { 1: 'locker', 3: 'tempo', 6: 'lang', 4: rnd() < 0.4 ? 'locker' : null }[wd];
    if (plan && rnd() > 0.12) {
      fitness = Math.min(1, fitness + 0.006);
      const type = rnd() < 0.04 ? 'wettkampf' : plan;
      const dist = { locker: 6 + rnd() * 4, tempo: 7 + rnd() * 3, lang: 13 + rnd() * 8 * (0.5 + fitness), wettkampf: [5, 10, 21.1][Math.floor(rnd() * 3)] }[type];
      const basePace = { locker: 365, tempo: 315, lang: 380, wettkampf: 300 }[type] - fitness * 30 + (rnd() - 0.5) * 20;
      const hr = Math.round({ locker: 142, tempo: 163, lang: 148, wettkampf: 172 }[type] - fitness * 6 + (rnd() - 0.5) * 8);
      weight += (rnd() - 0.58) * 0.35;
      const month = d.getMonth();
      out.push({
        id: `sample-${isoDate(d)}`, sample: true, date: isoDate(d), time: wd === 6 ? '09:30' : '18:15',
        distance: Math.round(dist * 100) / 100, duration: Math.round(dist * basePace), type,
        route: routes[Math.floor(rnd() * routes.length)], shoe: shoes[out.length % 3 === 0 ? 1 : 0],
        hrAvg: hr, hrMax: hr + 12 + Math.round(rnd() * 10), calories: Math.round(dist * 68),
        elevation: Math.round(dist * (4 + rnd() * 10)), cadence: Math.round(166 + rnd() * 10 + fitness * 4),
        weight: rnd() < 0.7 ? Math.round(weight * 10) / 10 : null,
        weather: WEATHER[Math.floor(rnd() * 5)], temp: Math.round(([2, 4, 8, 12, 16, 20, 23, 22, 18, 12, 7, 3][month] + (rnd() - 0.5) * 8) * 10) / 10,
        feeling: 2 + Math.floor(rnd() * 4), notes: '',
      });
    }
    d.setDate(d.getDate() + 1);
  }
  const ids = new Set(runs.map(r => r.id));
  runs.push(...out.filter(r => !ids.has(r.id)));
  saveRuns();
  ui.range = '6m';
  toast(`${out.length} Beispiel-Läufe geladen`);
  refresh();
}

function removeSamples() {
  runs = runs.filter(r => !r.sample);
  saveRuns();
  toast('Beispieldaten entfernt');
  refresh();
}

// ================= Formular =================

const dlg = $('#run-dialog');
const form = $('#run-form');
let editing = null;

function setupForm() {
  fillSelect($('#form-type'), TYPES.map(t => [t.id, t.label]), 'locker');
  fillSelect($('#form-weather'), [['', '– keine Angabe –'], ...WEATHER.map(w => [w, w])], '');
  // Dauer: Ziffern reichen, der Doppelpunkt kommt von selbst (3345 -> 33:45)
  form.dur.addEventListener('input', () => { form.dur.value = fmtDurInput(form.dur.value); });
  form.dur.addEventListener('change', () => {
    if (/^\d{1,2}$/.test(form.dur.value)) form.dur.value = `${Number(form.dur.value)}:00`;
  });
  form.addEventListener('input', livePace);
  // Stern erneut antippen = Auswahl aufheben
  $('#stars').addEventListener('click', e => {
    const lab = e.target.closest('label');
    if (!lab) return;
    const inp = document.getElementById(lab.htmlFor);
    if (inp.checked) { e.preventDefault(); inp.checked = false; }
  });
  $('#form-close').addEventListener('click', () => dlg.close());
  $('#form-delete').addEventListener('click', () => {
    if (!editing || !confirm('Diesen Lauf wirklich löschen?')) return;
    runs = runs.filter(r => r.id !== editing.id);
    saveRuns();
    dlg.close();
    toast('Lauf gelöscht');
    refresh();
  });
  form.addEventListener('submit', e => { e.preventDefault(); saveForm(); });
}

// Die letzten zwei Ziffern sind Sekunden, davor stehen die Minuten (auch über 59)
function fmtDurInput(text) {
  const d = text.replace(/\D/g, '').slice(0, 5);
  return d.length < 3 ? d : `${Number(d.slice(0, -2))}:${d.slice(-2)}`;
}

// Sekunden; NaN bei unmöglichen Sekunden (z. B. 33:75), eine Zahl ohne Doppelpunkt zählt als Minuten
function durationFromForm() {
  const [m, s = '0'] = form.dur.value.trim().split(':');
  return Number(s) > 59 ? NaN : Number(m) * 60 + Number(s);
}

function livePace() {
  const dist = parseNum(form.distance.value), dur = durationFromForm();
  $('#live-pace').innerHTML = dist > 0 && dur > 0
    ? `Tempo: <b>${fmtPace(dur / dist)} /km</b> · ${nf(dist / (dur / 3600), 1)} km/h`
    : 'Tempo: –';
}

function openForm(run = null, presetDate = null) {
  editing = run;
  form.reset();
  $('#form-error').hidden = true;
  $('#form-title').textContent = run ? 'Lauf bearbeiten' : 'Lauf eintragen';
  $('#form-delete').hidden = !run;
  $('#dl-route').innerHTML = uniq('route').map(r => `<option value="${esc(r)}">`).join('');
  $('#dl-shoe').innerHTML = uniq('shoe').map(r => `<option value="${esc(r)}">`).join('');
  const now = new Date();
  const last = runs[runs.length - 1];
  const lastWeight = [...runs].reverse().find(r => r.weight)?.weight;
  form.weight.placeholder = lastWeight ? `zuletzt ${nf(lastWeight, 1)}` : '';
  if (run) {
    form.date.value = run.date;
    form.time.value = run.time || '';
    form.distance.value = run.distance != null ? nf(run.distance, 2).replace(/,?0+$/, '') : '';
    const d = run.duration || 0;
    form.dur.value = d ? `${Math.floor(d / 60)}:${pad(d % 60)}` : '';
    form.type.value = run.type || 'sonstiges';
    for (const k of ['route', 'shoe', 'weather', 'notes']) form[k].value = run[k] || '';
    for (const k of ['hrAvg', 'hrMax', 'calories', 'elevation', 'cadence', 'temp']) form[k].value = run[k] ?? '';
    form.weight.value = run.weight != null ? nf(run.weight, 1) : '';
    if (run.feeling) form.querySelector(`#fe${run.feeling}`).checked = true;
  } else {
    form.date.value = presetDate || isoDate(now);
    form.time.value = presetDate ? '' : `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    form.type.value = 'locker';
    if (last?.shoe) form.shoe.value = last.shoe;
  }
  livePace();
  dlg.showModal();
  dlg.querySelector('.sheet-body').scrollTop = 0;
}

function saveForm() {
  const errors = [];
  const dist = parseNum(form.distance.value);
  const dur = durationFromForm();
  if (!form.date.value) errors.push('Bitte ein Datum angeben.');
  if (!(dist > 0)) errors.push('Bitte die Distanz in km angeben (z. B. 8,5).');
  if (Number.isNaN(dur)) errors.push('Dauer: Die Sekunden müssen zwischen 00 und 59 liegen (z. B. 33:45).');
  else if (!(dur > 0)) errors.push('Bitte die Dauer in Minuten:Sekunden angeben (z. B. 33:45).');
  if (errors.length) {
    const el = $('#form-error');
    el.innerHTML = errors.map(esc).join('<br>');
    el.hidden = false;
    dlg.querySelector('.sheet-body').scrollTop = 0;
    return;
  }
  const num = k => parseNum(form[k].value);
  const fe = form.querySelector('input[name="feeling"]:checked');
  const r = {
    id: editing?.id || uid(),
    date: form.date.value, time: form.time.value,
    distance: Math.round(dist * 1000) / 1000, duration: dur,
    type: form.type.value,
    route: form.route.value.trim(), shoe: form.shoe.value.trim(),
    hrAvg: num('hrAvg'), hrMax: num('hrMax'), calories: num('calories'),
    elevation: num('elevation'), cadence: num('cadence'), weight: num('weight'),
    weather: form.weather.value, temp: num('temp'),
    feeling: fe ? Number(fe.value) : null,
    notes: form.notes.value.trim(),
  };
  if (editing) runs = runs.map(x => (x.id === r.id ? r : x));
  else runs.push(r);
  saveRuns();
  dlg.close();
  toast(editing ? 'Änderungen gespeichert' : `Lauf gespeichert: ${fmtKm(r.distance)} in ${fmtDur(r.duration)}`);
  refresh();
}

// ================= Navigation & Ereignisse =================

const TITLES = { overview: 'Übersicht', runs: 'Läufe', calendar: 'Kalender', data: 'Daten' };

function showView(v) {
  ui.view = v;
  saveMeta();
  for (const k of Object.keys(TITLES)) $(`#view-${k}`).hidden = k !== v;
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  $('#title').textContent = TITLES[v];
  window.scrollTo(0, 0);
  refresh();
}

function refresh() {
  saveMeta();
  ({ overview: renderOverview, runs: renderRuns, calendar: renderCalendar, data: renderData })[ui.view]();
}

function bind() {
  $('#tabbar').addEventListener('click', e => {
    const b = e.target.closest('button[data-view]');
    if (b) showView(b.dataset.view);
  });
  $('#fab').addEventListener('click', () => openForm());

  for (const [id, key] of [['#f-range', 'range'], ['#f-type', 'type'], ['#f-route', 'route'],
    ['#vol-metric', 'volMetric'], ['#trend-metric', 'trend'], ['#sc-x', 'sx'], ['#sc-y', 'sy']]) {
    $(id).addEventListener('change', e => { ui[key] = e.target.value; refresh(); });
  }
  $('#vol-period').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) { ui.period = b.dataset.v; refresh(); }
  });
  document.querySelectorAll('[data-table]').forEach(b => b.addEventListener('click', () => {
    const wrap = document.getElementById(b.dataset.table).querySelector('.table-wrap');
    wrap.hidden = !wrap.hidden;
    b.textContent = wrap.hidden ? 'Tabelle' : 'Diagramm';
    document.getElementById(b.dataset.table).querySelector('.chart').hidden = !wrap.hidden;
    document.getElementById(b.dataset.table).querySelector('.legend')?.toggleAttribute('hidden', !wrap.hidden);
    refresh();
  }));

  // Klicks auf Läufe & Aktionen (delegiert)
  document.body.addEventListener('click', e => {
    const item = e.target.closest('[data-id]');
    if (item && !item.disabled) {
      const r = runs.find(x => x.id === item.dataset.id);
      if (r) openForm(r);
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'new') openForm();
    else if (a === 'new-on') openForm(null, act.dataset.date);
    else if (a === 'sample') addSamples();
    else if (a === 'backup') exportFile('json', false);
  });

  $('#search').addEventListener('input', renderRuns);

  $('#cal-prev').addEventListener('click', () => shiftMonth(-1));
  $('#cal-next').addEventListener('click', () => shiftMonth(1));
  $('#cal-grid').addEventListener('click', e => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    calSel = calSel === b.dataset.day ? null : b.dataset.day;
    renderCalendar();
  });

  $('#exp-json').addEventListener('click', () => exportFile('json', false));
  $('#share-json').addEventListener('click', () => exportFile('json', true));
  $('#exp-csv').addEventListener('click', () => exportFile('csv', false));
  $('#share-csv').addEventListener('click', () => exportFile('csv', true));
  $('#imp-file').addEventListener('change', e => {
    const f = e.target.files[0];
    if (f) importFile(f);
    e.target.value = '';
  });
  $('#sample-add').addEventListener('click', addSamples);
  $('#sample-del').addEventListener('click', removeSamples);
  $('#wipe').addEventListener('click', () => {
    if (!runs.length) { toast('Es sind keine Daten gespeichert.'); return; }
    if (!confirm('Wirklich ALLE Läufe löschen? Das kann nicht rückgängig gemacht werden.')) return;
    if (!confirm('Letzte Rückfrage: Hast du vorher ein Backup gespeichert? Jetzt endgültig löschen?')) return;
    runs = [];
    saveRuns();
    toast('Alle Daten gelöscht');
    refresh();
  });

  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (ui.view === 'overview') renderOverview(); }, 150);
  });
}

function shiftMonth(delta) {
  const [y, m] = ui.month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  ui.month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  calSel = null;
  renderCalendar();
  saveMeta();
}

// ================= Start =================

setupForm();
bind();
showView(TITLES[ui.view] ? ui.view : 'overview');

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { /* offline-Funktion nicht verfügbar */ });
}
