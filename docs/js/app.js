// BARA - Burning Activity Record Almanac. Team Synkrix, NASA Space Apps Challenge 2026.
// Code generated with an AI assistant (Claude), directed by the team. Data: NASA FIRMS (MODIS C6.1, VIIRS 375 m).

const $ = (s) => document.querySelector(s);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RAMPS = {
  ember: ['#fff4e6', '#fddcb5', '#fbbf85', '#f59b52', '#e6742a', '#c4500f', '#96360a', '#5f2106'],
  viridis: ['#fde725', '#a0da39', '#4ac16d', '#1fa187', '#277f8e', '#365c8d', '#46327e', '#440154'],
  blue: ['#e6f0fd', '#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'],
  grey: ['#f4f4f2', '#dcdcd8', '#bdbdb8', '#9a9a95', '#777772', '#555551', '#363633', '#1a1a19'],
};
const DIV_LOW = ['#f2f2f4', '#b7d3f6', '#5598e7', '#184f95'];   // below normal (blue arm)
const DIV_HIGH = ['#f2f2f4', '#f5b9a8', '#e0654d', '#a3221d'];  // above normal (red arm)
const C = { h: '#2a78d6', hs: '#a9cdf6', m: '#eb6834', v: '#1baf7a', ink2: '#6e6e73', muted: '#86868b', grid: '#ebebf0', axis: '#d2d2d7' };
const STATUS = {
  extreme: { label: 'Extreme', color: '#d70015' },
  above: { label: 'Above normal', color: '#f56300' },
  normal: { label: 'Near normal', color: '#248a3d' },
  below: { label: 'Below normal', color: '#0071e3' },
};
const QUICK = [
  ['all', 'All ASEAN'], ['r:IDN-riau', 'Riau, Sumatra'], ['r:IDN-central-kalimantan', 'Central Kalimantan'],
  ['r:IDN-south-sumatra', 'South Sumatra'], ['r:MYS-sarawak', 'Sarawak'], ['r:MYS-selangor', 'Selangor'],
  ['r:THA-chiang-mai', 'Chiang Mai'], ['r:MMR-shan', 'Shan, Myanmar'], ['r:LAO', 'Laos'], ['r:KHM', 'Cambodia'],
];

const D = { years: {}, daily: {} };            // data
const S = { aoi: { type: 'all' }, mask: null, view: 'h', ramp: 'ember', scale: 'sqrt', selYm: null, focusYear: null };
let G, NYM, LAST_YM, HS, map, densityLayer, outlineLayer, drawnLayer;

// ---------------------------------------------------------------- helpers
const hex2rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function rampRgb(stops, t) {
  t = Math.max(0, Math.min(1, t));
  const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = hex2rgb(stops[i]), b = hex2rgb(stops[i + 1]);
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}
const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
const lum = (rgb) => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
const scaleFn = (v) => (S.scale === 'linear' ? v : S.scale === 'log' ? Math.log1p(v) : Math.sqrt(v));
function fmt(n) {
  if (n == null || isNaN(n)) return '-';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e4) return Math.round(n).toLocaleString('en-US');
  if (n >= 10) return Math.round(n).toLocaleString('en-US');
  if (n > 0) return n.toFixed(n < 1 ? 1 : 0);
  return '0';
}
function fmtShort(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e5) return Math.round(n / 1e3) + 'k';
  if (n >= 1e4) return (n / 1e3).toFixed(0) + 'k';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  if (n >= 1) return String(Math.round(n));
  return n > 0 ? '<1' : '0';
}
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1 && n % 10) || 0] || 'th');
const quantile = (sorted, q) => {
  if (!sorted.length) return NaN;
  const p = (sorted.length - 1) * q, i = Math.floor(p), f = p - i;
  return sorted[i] + (sorted[Math.min(sorted.length - 1, i + 1)] - sorted[i]) * f;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
function download(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const tip = $('#tip');
function showTip(html, ev) {
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
  tip.style.left = Math.max(6, x) + 'px'; tip.style.top = Math.max(6, y) + 'px';
}
const hideTip = () => { tip.hidden = true; };
const row = (k, v, sw) => `<div class="row"><span>${sw ? `<i class="sw" style="background:${sw}"></i>` : ''}${k}</span><span>${v}</span></div>`;

// ---------------------------------------------------------------- data loading
async function fetchBin(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' -> ' + res.status);
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b) {           // still gzipped (the server did not decode it)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return buf;
}
function decodeTable(buf, ngroup, ncols) {
  const n = new DataView(buf).getUint32(0, true);
  const start = new Uint32Array(buf, 4, ngroup + 1);
  const delta = new Uint32Array(buf, 4 + 4 * (ngroup + 1), n);
  const cell = new Uint32Array(n);
  for (let g = 0; g < ngroup; g++) {
    let acc = 0;
    for (let i = start[g]; i < start[g + 1]; i++) { acc = i === start[g] ? delta[i] : acc + delta[i]; cell[i] = acc; }
  }
  let off = 4 + 4 * (ngroup + 1) + 4 * n;
  const cols = [];
  for (let c = 0; c < ncols; c++) { cols.push(new Uint16Array(buf, off, n)); off += 2 * n; }
  return { n, start, cell, cols };
}
async function loadAll() {
  const bar = $('#loadbar'), txt = $('#loadtxt');
  const [meta, val, regions] = await Promise.all(['meta', 'validation', 'regions'].map((n) => fetch(`data/${n}.json`).then((r) => r.json())));
  D.meta = meta; D.val = val; D.regions = regions;
  G = meta.grid; NYM = meta.months; HS = meta.h_scale;
  const [ly, lm] = meta.last_day.split('-').map(Number);
  LAST_YM = (ly - 2000) * 12 + lm - 1;
  let done = 0;
  const total = meta.years.length + 3;
  const tick = (label) => { done++; bar.style.width = (100 * done / total).toFixed(0) + '%'; txt.textContent = label; };
  const jobs = meta.years.map((y) => fetchBin(`data/m/${y.year}.bin.gz`).then((b) => { D.years[y.year] = decodeTable(b, 12, 3); tick('Year ' + y.year); }));
  jobs.push(fetchBin('data/cellregion.bin.gz').then((b) => {
    const n = G.nx * G.ny;
    D.a1 = new Uint16Array(b, 0, n); D.a0 = new Uint8Array(b, 2 * n, n); tick('Regions');
  }));
  jobs.push(fetchBin('data/alpha.bin.gz').then((b) => { D.alpha = new Uint8Array(b); tick('Factors'); }));
  jobs.push(meta.mtd ? fetchBin('data/mtd.bin.gz').then((b) => { D.mtd = decodeTable(b, meta.years.length, 1); tick('This month'); }) : Promise.resolve(tick('Ready')));
  await Promise.all(jobs);
  D.l0 = regions.features.filter((f) => f.properties.level === 0);
  D.l1 = regions.features.filter((f) => f.properties.level === 1);
  D.byId = Object.fromEntries(regions.features.map((f) => [f.properties.id, f]));
}

// ---------------------------------------------------------------- area of interest
const cellLon = (c) => G.lon0 + ((c % G.nx) + 0.5) * G.res;
const cellLat = (c) => G.lat0 + (Math.floor(c / G.nx) + 0.5) * G.res;
function pointInPoly(lat, lon, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i][0], xi = pts[i][1], yj = pts[j][0], xj = pts[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function buildMask(aoi) {
  const n = G.nx * G.ny;
  if (aoi.type === 'all') return null;
  const mask = new Uint8Array(n);
  if (aoi.type === 'preset') {
    const f = D.byId[aoi.id];
    if (!f) return null;
    if (f.properties.level === 0) { const k = D.l0.indexOf(f) + 1; for (let c = 0; c < n; c++) if (D.a0[c] === k) mask[c] = 1; }
    else { const k = D.l1.indexOf(f) + 1; for (let c = 0; c < n; c++) if (D.a1[c] === k) mask[c] = 1; }
    return mask;
  }
  let w, s, e, nn, test;
  if (aoi.type === 'rect') { [w, s, e, nn] = aoi.b; test = () => true; }
  else if (aoi.type === 'circle') {
    const dLat = aoi.km / 111.2, dLon = aoi.km / (111.2 * Math.cos(aoi.lat * Math.PI / 180));
    w = aoi.lon - dLon; e = aoi.lon + dLon; s = aoi.lat - dLat; nn = aoi.lat + dLat;
    test = (lat, lon) => {
      const a = (lat - aoi.lat) * 111.2, b = (lon - aoi.lon) * 111.2 * Math.cos(aoi.lat * Math.PI / 180);
      return a * a + b * b <= aoi.km * aoi.km;
    };
  } else {
    const lats = aoi.pts.map((p) => p[0]), lons = aoi.pts.map((p) => p[1]);
    w = Math.min(...lons); e = Math.max(...lons); s = Math.min(...lats); nn = Math.max(...lats);
    test = (lat, lon) => pointInPoly(lat, lon, aoi.pts);
  }
  const ix0 = Math.max(0, Math.floor((w - G.lon0) / G.res)), ix1 = Math.min(G.nx - 1, Math.floor((e - G.lon0) / G.res));
  const iy0 = Math.max(0, Math.floor((s - G.lat0) / G.res)), iy1 = Math.min(G.ny - 1, Math.floor((nn - G.lat0) / G.res));
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const lat = G.lat0 + (iy + 0.5) * G.res, lon = G.lon0 + (ix + 0.5) * G.res;
    if (lon >= w && lon <= e && lat >= s && lat <= nn && test(lat, lon)) mask[iy * G.nx + ix] = 1;
  }
  return mask;
}
function aoiLabel(aoi) {
  if (aoi.type === 'all') return 'All ASEAN (11 countries)';
  if (aoi.type === 'preset') { const p = D.byId[aoi.id].properties; return p.level === 0 ? p.name : `${p.name}, ${p.country}`; }
  if (aoi.type === 'rect') return `Rectangle ${aoi.b[1].toFixed(2)} to ${aoi.b[3].toFixed(2)} N, ${aoi.b[0].toFixed(2)} to ${aoi.b[2].toFixed(2)} E`;
  if (aoi.type === 'circle') return `${aoi.km} km around ${aoi.lat.toFixed(2)}, ${aoi.lon.toFixed(2)}`;
  return `Drawn polygon (${aoi.pts.length} corners)`;
}
function aoiSlug(aoi) {
  if (aoi.type === 'all') return 'asean';
  if (aoi.type === 'preset') return aoi.id.toLowerCase();
  return aoi.type;
}
const encodeAoi = (a) => a.type === 'all' ? 'all' : a.type === 'preset' ? 'r:' + a.id
  : a.type === 'rect' ? 'b:' + a.b.map((v) => v.toFixed(3)).join(',')
  : a.type === 'circle' ? `c:${a.lat.toFixed(3)},${a.lon.toFixed(3)},${a.km}`
  : 'p:' + a.pts.map((p) => p[0].toFixed(3) + ',' + p[1].toFixed(3)).join(';');
function decodeAoi(s) {
  try {
    if (!s || s === 'all') return { type: 'all' };
    const [k, rest] = [s.slice(0, 1), s.slice(2)];
    if (k === 'r' && D.byId[rest]) return { type: 'preset', id: rest };
    if (k === 'b') { const b = rest.split(',').map(Number); if (b.length === 4 && b.every(isFinite)) return { type: 'rect', b }; }
    if (k === 'c') { const [lat, lon, km] = rest.split(',').map(Number); if ([lat, lon, km].every(isFinite)) return { type: 'circle', lat, lon, km }; }
    if (k === 'p') { const pts = rest.split(';').map((q) => q.split(',').map(Number)); if (pts.length >= 3) return { type: 'poly', pts }; }
  } catch (e) { /* fall through */ }
  return { type: 'all' };
}

// ---------------------------------------------------------------- aggregation
function aggregate(mask) {
  const H = new Float64Array(NYM), M = new Float64Array(NYM), V = new Float64Array(NYM);
  for (const y of D.meta.years) {
    const t = D.years[y.year], base = (y.year - 2000) * 12, [h, m, v] = t.cols, cell = t.cell;
    for (let g = 0; g < 12; g++) {
      let sh = 0, sm = 0, sv = 0;
      for (let i = t.start[g], e = t.start[g + 1]; i < e; i++) {
        if (mask && !mask[cell[i]]) continue;
        sh += h[i]; sm += m[i]; sv += v[i];
      }
      if (base + g < NYM) { H[base + g] = sh / HS; M[base + g] = sm; V[base + g] = sv; }
    }
  }
  let mtd = null;
  if (D.mtd) {
    mtd = new Float64Array(D.meta.years.length);
    const t = D.mtd, h = t.cols[0];
    for (let g = 0; g < mtd.length; g++) {
      let s = 0;
      for (let i = t.start[g], e = t.start[g + 1]; i < e; i++) if (!mask || mask[t.cell[i]]) s += h[i];
      mtd[g] = s / HS;
    }
  }
  return { H, M, V, mtd };
}
function cellSums(ymList) {                      // harmonized hotspots per cell summed over a list of months
  const out = new Float32Array(G.nx * G.ny);
  for (const ym of ymList) {
    const t = D.years[2000 + Math.floor(ym / 12)]; if (!t) continue;
    const g = ym % 12, h = t.cols[0];
    for (let i = t.start[g], e = t.start[g + 1]; i < e; i++) out[t.cell[i]] += h[i] / HS;
  }
  return out;
}
const mm = (ym) => D.meta.month_meta[ym] || { src: 'none', nodata: 1, modis: 0 };
const isValid = (ym) => ym <= LAST_YM && ym >= 0 && mm(ym).nodata < 0.5;
const isPartial = (ym) => ym === LAST_YM && !!D.meta.mtd;
const isEst = (ym) => mm(ym).modis >= 0.5;
const ymLabel = (ym) => `${MONTHS_LONG[ym % 12]} ${2000 + Math.floor(ym / 12)}`;
const rawOf = (ym) => (ym <= 144 ? S.series.M[ym] : (mm(ym).src === 'S' || S.series.V[ym] > 0 ? S.series.V[ym] : S.series.H[ym]));
function band(ym, value) {                        // typical range for values converted from MODIS
  if (!isEst(ym) || !(value > 0)) return null;
  const list = D.val.uncertainty[mm(ym).src === 'T' ? 'T' : 'TA'] || [];
  let b = null;
  for (const x of list) if (value >= x.from) b = x;
  if (!b) b = list[0];
  return b ? [value * b.p10, value * b.p90] : null;
}
function climatology(moy) {                       // sorted values of one calendar month over the selected years
  const vals = [];
  for (let y = S.y0; y <= S.y1; y++) {
    const ym = (y - 2000) * 12 + moy;
    if (isValid(ym) && !isPartial(ym)) vals.push(S.series.H[ym]);
  }
  return vals.sort((a, b) => a - b);
}
function statusOf(value, sorted) {
  if (sorted.length < 5) return null;
  const below = sorted.filter((v) => v < value).length / sorted.length;
  return below >= 0.9 ? 'extreme' : below >= 0.75 ? 'above' : below >= 0.25 ? 'normal' : 'below';
}
function yearTotals() {
  const out = [];
  for (const y of D.meta.years) {
    let h = 0, m = 0, v = 0, lo = 0, hi = 0, n = 0, est = 0;
    for (let g = 0; g < 12; g++) {
      const ym = (y.year - 2000) * 12 + g;
      if (!isValid(ym)) continue;
      n++; h += S.series.H[ym]; m += S.series.M[ym]; v += S.series.V[ym];
      if (isEst(ym)) est++;
    }
    const complete = n === 12 && !isPartial((y.year - 2000) * 12 + 11) && (y.year - 2000) * 12 + 11 <= LAST_YM;
    const o = { year: y.year, h, m, v, months: n, complete, est: est >= 6 };
    if (o.est && h > 0) {
      const list = D.val.uncertainty[y.year <= 2001 ? 'T' : 'TA'] || [];
      let b = list[0]; for (const x of list) if (h >= x.from) b = x;
      if (b) { o.lo = h * b.p10; o.hi = h * b.p90; }
    }
    out.push(o);
  }
  return out;
}

// ---------------------------------------------------------------- map
const mercY = (lat) => { const s = Math.sin(lat * Math.PI / 180); return Math.log((1 + s) / (1 - s)) / 2; };
function initMap() {
  const latMax = G.lat0 + G.ny * G.res, lonMax = G.lon0 + G.nx * G.res;
  map = L.map('map', { minZoom: 3.5, maxZoom: 9, zoomSnap: 0.25, attributionControl: true, worldCopyJump: false, preferCanvas: true, maxBoundsViscosity: 1 })
    .fitBounds([[-11, 93], [28, 141]]);
  map.attributionControl.setPrefix(false);
  // One bundled NASA Blue Marble image: the map never depends on a live tile server.
  map.createPane('base').style.zIndex = 200;
  map.setMaxBounds([[-35, 70], [50, 165]]);
  L.imageOverlay('img/basemap_wide.jpg', [[-35, 70], [50, 165]],
    { pane: 'base', interactive: false, attribution: 'Base image: NASA Blue Marble (GIBS). Boundaries: Natural Earth' }).addTo(map);
  map.createPane('density').style.zIndex = 350;
  map.createPane('lines').style.zIndex = 360;
  map.getPane('lines').style.pointerEvents = 'none';
  densityLayer = L.imageOverlay('data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
    [[G.lat0, G.lon0], [latMax, lonMax]], { pane: 'density', opacity: 0.92, className: 'density', interactive: false }).addTo(map);
  const lines = L.canvas({ pane: 'lines' });
  const prov = L.geoJSON({ type: 'FeatureCollection', features: D.l1 }, { renderer: lines, interactive: false, style: { color: '#ffffff', weight: 0.6, opacity: 0.4, fill: false } });
  L.geoJSON({ type: 'FeatureCollection', features: D.l0 }, { renderer: lines, interactive: false, style: { color: '#ffffff', weight: 1.1, opacity: 0.75, fill: false } }).addTo(map);
  const showProv = () => { if (map.getZoom() >= 5.5) prov.addTo(map); else prov.remove(); };
  map.on('zoomend', showProv); showProv();
  const LABEL = { BRN: [4.5, 114.7], KHM: [12.6, 105], IDN: [-2.6, 118.3], LAO: [19.6, 102.4], MYS: [4.2, 102.2], MMR: [21.2, 96.4], PHL: [12.6, 122.6], SGP: [1.2, 103.9], THA: [15.6, 101], TLS: [-8.9, 125.9], VNM: [14.4, 108.4] };
  D.l0.forEach((f) => { const c = LABEL[f.properties.iso3]; if (c) L.marker(c, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'maplabel', html: esc(f.properties.name), iconSize: [130, 14] }) }).addTo(map); });
  map.on('mousemove', (e) => {
    const ix = Math.floor((e.latlng.lng - G.lon0) / G.res), iy = Math.floor((e.latlng.lat - G.lat0) / G.res);
    if (ix < 0 || iy < 0 || ix >= G.nx || iy >= G.ny || map.dragging.moving()) { hideTip(); return; }
    const c = iy * G.nx + ix, a0 = D.a0[c], a1 = D.a1[c];
    if (!a0) { hideTip(); return; }
    const name = (a1 ? D.l1[a1 - 1].properties.name + ', ' : '') + D.l0[a0 - 1].properties.name;
    showTip(`<b>${esc(name)}</b>${row('Hotspots in this cell', fmt(S.densitySums ? S.densitySums[c] : 0), C.h)}<div style="color:${C.muted};margin-top:3px">${e.latlng.lat.toFixed(2)}, ${e.latlng.lng.toFixed(2)} · ${S.densityCap || ''}</div>`, e.originalEvent);
  });
  map.on('mouseout', hideTip);
  if ('ResizeObserver' in window) new ResizeObserver(() => map.invalidateSize()).observe($('#map'));
  outlineLayer = L.layerGroup().addTo(map);
  drawnLayer = new L.FeatureGroup().addTo(map);
  const shape = { color: '#ffffff', weight: 2.5, fillOpacity: 0.04, dashArray: '6 4' };
  map.addControl(new L.Control.Draw({
    position: 'topleft',
    draw: { polyline: false, marker: false, circlemarker: false, rectangle: { shapeOptions: shape, showArea: false },
      polygon: { shapeOptions: shape, allowIntersection: false, showArea: false }, circle: { shapeOptions: shape, showRadius: true } },
    edit: { featureGroup: drawnLayer, edit: false, remove: true },
  }));
  map.on(L.Draw.Event.CREATED, (e) => {
    drawnLayer.clearLayers(); drawnLayer.addLayer(e.layer);
    let aoi;
    if (e.layerType === 'rectangle') { const b = e.layer.getBounds(); aoi = { type: 'rect', b: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] }; }
    else if (e.layerType === 'circle') { const c = e.layer.getLatLng(); aoi = { type: 'circle', lat: c.lat, lon: c.lng, km: Math.max(10, Math.round(e.layer.getRadius() / 1000)) }; }
    else aoi = { type: 'poly', pts: e.layer.getLatLngs()[0].map((p) => [p.lat, p.lng]) };
    setAoi(aoi, { keepDrawn: true });
  });
  map.on(L.Draw.Event.DELETED, () => setAoi({ type: 'all' }));
}
function drawOutline(opts = {}) {
  map.invalidateSize();
  outlineLayer.clearLayers();
  const a = S.aoi, style = { color: '#ffffff', weight: 2.5, fill: false, dashArray: '6 4' };
  if (!opts.keepDrawn) drawnLayer.clearLayers();
  let layer = null;
  if (a.type === 'preset') layer = L.geoJSON(D.byId[a.id], { style, interactive: false });
  else if (!opts.keepDrawn) {
    if (a.type === 'rect') layer = L.rectangle([[a.b[1], a.b[0]], [a.b[3], a.b[2]]], style);
    else if (a.type === 'circle') layer = L.circle([a.lat, a.lon], { ...style, radius: a.km * 1000 });
    else if (a.type === 'poly') layer = L.polygon(a.pts, style);
  }
  if (layer) { layer.addTo(outlineLayer); if (!opts.noFit) map.fitBounds(layer.getBounds().pad(0.35), { maxZoom: 8 }); }
  else if (a.type === 'all' && !opts.noFit) map.fitBounds([[-11, 93], [28, 141]]);
}
function renderDensity() {
  let list = [], cap;
  if (S.selYm != null) { list = [S.selYm]; cap = `Map shows ${ymLabel(S.selYm)}`; }
  else {
    for (let ym = (S.y0 - 2000) * 12; ym <= Math.min(LAST_YM, (S.y1 - 2000) * 12 + 11); ym++) if (isValid(ym)) list.push(ym);
    cap = `Map shows all burning, ${S.y0} to ${S.y1}`;
  }
  const sums = cellSums(list);
  const nz = [];
  for (let c = 0; c < sums.length; c++) if (sums[c] > 0) nz.push(sums[c]);
  nz.sort((a, b) => a - b);
  const vmax = nz.length ? Math.max(1, nz[Math.floor(nz.length * 0.995)]) : 1;
  const yTop = mercY(G.lat0 + G.ny * G.res), yBot = mercY(G.lat0), HM = 470;
  const cv = document.createElement('canvas'); cv.width = G.nx; cv.height = HM;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(G.nx, HM), stops = RAMPS[S.ramp];
  const fmax = scaleFn(vmax);
  for (let r = 0; r < HM; r++) {
    const y = yTop - ((r + 0.5) / HM) * (yTop - yBot);
    const lat = (Math.atan(Math.sinh(y)) * 180) / Math.PI;
    const iy = Math.floor((lat - G.lat0) / G.res);
    if (iy < 0 || iy >= G.ny) continue;
    for (let ix = 0; ix < G.nx; ix++) {
      const c = iy * G.nx + ix, v = sums[c];
      if (!(v > 0)) continue;
      const t = Math.min(1, scaleFn(v) / fmax), rgb = rampRgb(stops, 0.12 + 0.88 * t), o = (r * G.nx + ix) * 4;
      img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2];
      img.data[o + 3] = S.mask && !S.mask[c] ? 70 : 150 + Math.round(105 * t);
    }
  }
  ctx.putImageData(img, 0, 0);
  densityLayer.setUrl(cv.toDataURL());
  S.densitySums = sums; S.densityCap = S.selYm != null ? ymLabel(S.selYm) : `${S.y0} to ${S.y1}`;
  $('#mapcap').textContent = cap + (S.selYm != null ? ' (click the month again to reset)' : '');
  $('#maplegendtxt').textContent = `Hotspots per 0.1 degree cell (top of scale: ${fmt(vmax)})`;
  drawRampBar($('#maplegendbar'), stops);
}
function drawRampBar(cv, stops, stops2) {
  const ctx = cv.getContext('2d');
  for (let x = 0; x < cv.width; x++) {
    const t = x / (cv.width - 1);
    ctx.fillStyle = stops2 ? css(t < 0.5 ? rampRgb(stops, 1 - t * 2) : rampRgb(stops2, (t - 0.5) * 2)) : css(rampRgb(stops, t));
    ctx.fillRect(x, 0, 1, cv.height);
  }
}

// ---------------------------------------------------------------- tiles
function chip(key) {
  if (!key) return '';
  const s = STATUS[key];
  return `<span class="status"><i style="background:${s.color}"></i>${s.label}</span>`;
}
function vsNormal(value, sorted) {
  const med = quantile(sorted, 0.5);
  if (!(med > 0)) return value > 0 ? 'no burning is normal here' : 'same as normal';
  const pct = Math.round(100 * (value - med) / med);
  return pct === 0 ? 'equal to the median' : `${Math.abs(pct) >= 1000 ? fmt(value / med) + 'x' : Math.abs(pct) + '%'} ${pct > 0 ? 'above' : 'below'} the median (${fmt(med)})`;
}
function rankText(value, sorted, what) {
  const higher = sorted.filter((v) => v > value).length;
  return `${ord(higher + 1)} highest ${what} of ${sorted.length + (sorted.includes(value) ? 0 : 1)}`;
}
function renderTiles() {
  const tiles = [];
  const lastFull = isPartial(LAST_YM) ? LAST_YM - 1 : LAST_YM;
  {
    const v = S.series.H[lastFull], cl = climatology(lastFull % 12);
    tiles.push(`<div class="tile"><div class="k">Latest full month: ${ymLabel(lastFull)}</div><div class="v">${fmt(v)}</div>
      <div class="d">${chip(statusOf(v, cl))}</div><div class="d">${vsNormal(v, cl)}. ${rankText(v, cl, MONTHS_LONG[lastFull % 12])}.</div></div>`);
  }
  if (S.series.mtd) {
    const mt = D.meta.mtd, idx = D.meta.years.length - 1, v = S.series.mtd[idx], hist = [];
    for (let i = 0; i < idx; i++) {
      const y = D.meta.years[i].year;
      if (y >= S.y0 && y <= S.y1 && isValid((y - 2000) * 12 + mt.month - 1)) hist.push(S.series.mtd[i]);
    }
    hist.sort((a, b) => a - b);
    tiles.push(`<div class="tile"><div class="k">This month so far: 1 to ${mt.through_day} ${MONTHS_LONG[mt.month - 1]} ${D.meta.years[idx].year}</div><div class="v">${fmt(v)}</div>
      <div class="d">${chip(statusOf(v, hist))}</div><div class="d">${vsNormal(v, hist)} for the same days in past years.</div></div>`);
  }
  const yt = yearTotals().filter((y) => y.complete && y.year >= S.y0 && y.year <= S.y1);
  if (yt.length) {
    const rec = yt.reduce((a, b) => (b.h > a.h ? b : a)), last = yt[yt.length - 1];
    const sorted = yt.map((y) => y.h).sort((a, b) => a - b);
    tiles.push(`<div class="tile"><div class="k">Record year</div><div class="v">${rec.year}</div>
      <div class="d">${fmt(rec.h)} hotspots${rec.est ? ' (converted from MODIS)' : ''}.</div><div class="d">${(() => {
        const cur = yearTotals().find((y) => !y.complete && y.year === D.meta.years[D.meta.years.length - 1].year);
        if (!cur || !(cur.h > 0)) return `${last.year} was the ${rankText(last.h, sorted.filter((v) => v !== last.h), 'year')}.`;
        const beaten = sorted.filter((v) => v < cur.h).length;
        return `${cur.year} so far: ${fmt(cur.h)}, already more than ${beaten} of ${sorted.length} full years.`;
      })()}</div></div>`);
  }
  {
    const mean = [];
    for (let m = 0; m < 12; m++) { const cl = climatology(m); mean.push(cl.reduce((a, b) => a + b, 0) / Math.max(1, cl.length)); }
    const tot = mean.reduce((a, b) => a + b, 0);
    let best = 0, bi = 0;
    for (let m = 0; m < 12; m++) { const s3 = mean[m] + mean[(m + 1) % 12] + mean[(m + 2) % 12]; if (s3 > best) { best = s3; bi = m; } }
    const peak = mean.indexOf(Math.max(...mean));
    tiles.push(tot > 0 ? `<div class="tile"><div class="k">Critical period</div><div class="v">${MONTHS[bi]} to ${MONTHS[(bi + 2) % 12]}</div>
      <div class="d">These three months hold ${Math.round(100 * best / tot)}% of a normal year's burning. Peak month: ${MONTHS_LONG[peak]}.</div></div>`
      : `<div class="tile"><div class="k">Critical period</div><div class="v">-</div><div class="d">No hotspots recorded in this area.</div></div>`);
  }
  $('#tiles').innerHTML = tiles.join('');
  let cells = 0, km2 = 0;
  const n = G.nx * G.ny;
  if (S.mask) for (let c = 0; c < n; c++) if (S.mask[c]) { cells++; km2 += 123.6 * Math.cos(cellLat(c) * Math.PI / 180); }
  const a = S.aoi, pr = a.type === 'preset' ? D.byId[a.id].properties : null;
  $('#aoititle').textContent = a.type === 'all' ? 'All of ASEAN' : pr ? pr.name : a.type === 'circle' ? 'Custom circle' : a.type === 'rect' ? 'Custom rectangle' : 'Custom polygon';
  const bits = [];
  if (a.type === 'all') bits.push('11 countries');
  else if (pr && pr.level === 1) bits.push(pr.country);
  else if (!pr) bits.push(aoiLabel(a));
  if (S.mask) bits.push(`${cells.toLocaleString('en-US')} grid cells`, `about ${fmt(km2)} km²`);
  $('#aoiname').textContent = bits.join(' · ');
}

// ---------------------------------------------------------------- svg helpers
function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function yAxis(W, H, pad, ymax) {
  const lead = ymax / Math.pow(10, Math.floor(Math.log10(ymax))), n = Math.abs(lead - 2.5) < 1e-9 || Math.abs(lead - 5) < 1e-9 ? 5 : 4;
  let s = '';
  for (let i = 0; i <= n; i++) {
    const v = (ymax * i) / n, y = H - pad.b - ((H - pad.t - pad.b) * i) / n;
    s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="${i ? C.grid : C.axis}" stroke-width="1"/>`;
    s += `<text x="${pad.l - 6}" y="${y + 4}" text-anchor="end">${fmtShort(v)}</text>`;
  }
  return s;
}
function bindTips(root, fn) {
  root.querySelectorAll('[data-i]').forEach((el) => {
    el.addEventListener('mousemove', (ev) => showTip(fn(+el.dataset.i, el), ev));
    el.addEventListener('mouseleave', hideTip);
  });
}

// ---------------------------------------------------------------- annual chart
function renderAnnual() {
  const all = yearTotals().filter((y) => y.year >= Math.max(2001, S.y0) && y.year <= S.y1 && y.months > 0);
  const W = 640, H = 250, pad = { l: 46, r: 10, t: 12, b: 26 };
  const ymax = niceMax(Math.max(1, ...all.map((y) => Math.max(y.h, y.hi || 0))));
  const bw = (W - pad.l - pad.r) / Math.max(1, all.length), X = (i) => pad.l + i * bw, Y = (v) => H - pad.b - (H - pad.t - pad.b) * (v / ymax);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hotspots per year: harmonized record against raw sensor counts">`;
  s += yAxis(W, H, pad, ymax);
  all.forEach((y, i) => {
    const x = X(i) + 1, w = Math.max(2, bw - 2), top = Y(y.h), hh = H - pad.b - top;
    s += `<path d="M${x},${H - pad.b} V${top + Math.min(4, hh)} Q${x},${top} ${x + Math.min(4, w / 2)},${top} H${x + w - Math.min(4, w / 2)} Q${x + w},${top} ${x + w},${top + Math.min(4, hh)} V${H - pad.b} Z" fill="${y.est ? C.hs : C.h}" opacity="${y.complete ? 1 : 0.55}"/>`;
    if (y.lo != null) s += `<line x1="${x + w / 2}" x2="${x + w / 2}" y1="${Y(y.lo)}" y2="${Y(y.hi)}" stroke="#1d1d1f" stroke-width="1.2" opacity="0.65"/>`;
    if (i % (all.length > 16 ? 3 : 1) === 0 || i === all.length - 1) s += `<text x="${x + w / 2}" y="${H - 9}" text-anchor="middle">${String(y.year).slice(2).padStart(2, '0') === '' ? y.year : "'" + String(y.year).slice(2)}</text>`;
  });
  const line = (key, color, from) => {
    const pts = all.map((y, i) => [X(i) + bw / 2, Y(y[key]), y]).filter((p) => p[2].year >= from && p[2][key] > 0);
    if (!pts.length) return '';
    return `<polyline points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>`
      + pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="${color}" stroke="#ffffff" stroke-width="1.5"/>`).join('');
  };
  s += line('m', C.m, 2001) + line('v', C.v, 2012);
  all.forEach((y, i) => { s += `<rect data-i="${i}" x="${X(i)}" y="${pad.t}" width="${bw}" height="${H - pad.t - pad.b}" fill="transparent"/>`; });
  s += '</svg>';
  $('#annual').innerHTML = s;
  $('#annualLegend').innerHTML = `<span><i style="background:${C.h}"></i>Measured by VIIRS</span><span><i style="background:${C.hs}"></i>Converted from MODIS</span><span><i class="dot" style="background:${C.m}"></i>Raw MODIS</span><span><i class="dot" style="background:${C.v}"></i>Raw VIIRS</span>`;
  bindTips($('#annual'), (i) => {
    const y = all[i];
    return `<b>${y.year}${y.complete ? '' : ' (incomplete year)'}</b>${row('BARA harmonized', fmt(y.h), C.h)}${y.lo != null ? row('Typical range', `${fmt(y.lo)} to ${fmt(y.hi)}`) : ''}${row('Raw MODIS', fmt(y.m), C.m)}${y.year >= 2012 ? row('Raw VIIRS (S-NPP)', fmt(y.v), C.v) : ''}${row('Source', y.est ? 'converted from MODIS' : 'measured by VIIRS')}`;
  });
  const pre = all.filter((y) => y.year <= 2011 && y.complete), post = all.filter((y) => y.year >= 2013 && y.complete);
  if (pre.length && post.length) {
    const rm = pre.reduce((a, y) => a + y.m, 0) / pre.length, rv = post.reduce((a, y) => a + y.v, 0) / post.length;
    const hp = pre.reduce((a, y) => a + y.h, 0) / pre.length, hq = post.reduce((a, y) => a + y.h, 0) / post.length;
    $('#annualNote').textContent = rm > 0 && hp > 0
      ? `Raw counts would say burning rose ${(rv / rm).toFixed(1)}x after 2012, from the orange dots to the green. On one scale the change is ${(hq / hp).toFixed(2)}x. Thin lines show the typical range of each converted year.`
      : 'Thin lines show the typical range of each converted year.';
  } else $('#annualNote').textContent = '';
}

// ---------------------------------------------------------------- calendar
function calValues() {
  const vals = new Float64Array(NYM).fill(NaN);
  for (let ym = 0; ym < NYM; ym++) if (isValid(ym)) vals[ym] = S.view === 'raw' ? rawOf(ym) : S.series.H[ym];
  return vals;
}
function calColor(ym, value, ctxInfo) {
  if (S.view === 'anom') {
    const med = ctxInfo.med[ym % 12];
    if (!(med > 0)) return value > 0 ? rampRgb(DIV_HIGH, 0.5) : hex2rgb(DIV_LOW[0]);
    const r = Math.max(-2, Math.min(2, Math.log2(Math.max(value, med / 16) / med)));
    return r < 0 ? rampRgb(DIV_LOW, -r / 2) : rampRgb(DIV_HIGH, r / 2);
  }
  return rampRgb(RAMPS[S.ramp], ctxInfo.fmax > 0 ? scaleFn(value) / ctxInfo.fmax : 0);
}
function calContext(vals) {
  let vmax = 0;
  for (let y = S.y0; y <= S.y1; y++) for (let g = 0; g < 12; g++) { const v = vals[(y - 2000) * 12 + g]; if (v > vmax) vmax = v; }
  const med = [], sorted = [];
  for (let m = 0; m < 12; m++) { const cl = climatology(m); sorted.push(cl); med.push(quantile(cl, 0.5)); }
  return { vmax, fmax: scaleFn(vmax), med, sorted };
}
function renderCalendar() {
  const vals = calValues(), info = calContext(vals), totals = yearTotals();
  const tmax = Math.max(1, ...totals.filter((y) => y.year >= S.y0 && y.year <= S.y1).map((y) => (S.view === 'raw' ? 0 : y.h)));
  let h = '<div class="hd"></div>' + MONTHS.map((m) => `<div class="hd">${m}</div>`).join('') + '<div class="hd">Year total</div>';
  for (let y = S.y0; y <= S.y1; y++) {
    h += `<div class="yr${y === S.focusYear ? ' on' : ''}" data-y="${y}" tabindex="0" role="button" aria-label="Open day view for ${y}">${y}</div>`;
    for (let g = 0; g < 12; g++) {
      const ym = (y - 2000) * 12 + g, v = vals[ym];
      if (isNaN(v)) { h += '<div class="c na" aria-label="no data"></div>'; continue; }
      const rgb = calColor(ym, v, info), dark = lum(rgb) < 0.5;
      let label = fmtShort(v);
      if (S.view === 'anom') { const med = info.med[g]; label = med > 0 ? (v / med >= 10 ? Math.round(v / med) + 'x' : (v >= med ? '+' : '') + Math.round(100 * (v - med) / med) + '%') : (v > 0 ? 'new' : '0'); }
      h += `<div class="c${isEst(ym) && S.view !== 'raw' ? ' est' : ''}${isPartial(ym) ? ' part' : ''}${ym === S.selYm ? ' sel' : ''}" data-i="${ym}" tabindex="0" style="background:${css(rgb)};color:${dark ? '#fff' : '#0b0b0b'}">${label}</div>`;
    }
    const t = totals.find((q) => q.year === y), tv = t ? (S.view === 'raw' ? null : t.h) : null;
    h += tv == null ? '<div class="tot"></div>' : `<div class="tot"><i class="${t.est ? 'est' : ''}" style="width:${Math.round(40 * tv / tmax)}px"></i>${fmtShort(tv)}${t.complete ? '' : '*'}</div>`;
  }
  h += '<div class="yr norm normrow" style="cursor:default">Normal</div>';
  for (let g = 0; g < 12; g++) {
    const med = info.med[g];
    h += `<div class="c norm normrow" data-n="${g}">${isNaN(med) ? '-' : fmtShort(med)}</div>`;
  }
  h += '<div class="tot normrow">median month</div>';
  const cal = $('#cal');
  cal.innerHTML = h;
  bindTips(cal, (ym) => {
    const hv = S.series.H[ym], b = band(ym, hv), cl = info.sorted[ym % 12];
    const src = { S: 'VIIRS on Suomi NPP (measured)', J: 'VIIRS on NOAA-20 (measured)', TA: 'converted from Terra + Aqua MODIS', T: 'converted from Terra MODIS only', A: 'converted from Aqua MODIS only' }[mm(ym).src] || '';
    return `<b>${ymLabel(ym)}${isPartial(ym) ? ' (in progress)' : ''}</b>${row('BARA harmonized', fmt(hv), C.h)}${b ? row('Typical range', `${fmt(b[0])} to ${fmt(b[1])}`) : ''}${row('Raw MODIS', fmt(S.series.M[ym]), C.m)}${ym >= 144 ? row('Raw VIIRS (S-NPP)', fmt(S.series.V[ym]), C.v) : ''}${row('Normal ' + MONTHS[ym % 12], fmt(info.med[ym % 12]))}${isPartial(ym) ? '' : row('Rank', rankText(hv, cl.filter((v) => v !== hv), MONTHS[ym % 12]))}<div style="color:${C.muted};margin-top:3px">${src}</div>`;
  });
  cal.querySelectorAll('.c[data-i]').forEach((el) => {
    const pick = () => { const ym = +el.dataset.i; S.selYm = S.selYm === ym ? null : ym; renderCalendar(); renderDensity(); saveHash(); };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  cal.querySelectorAll('.yr[data-y]').forEach((el) => {
    const pick = () => { setFocusYear(+el.dataset.y); document.getElementById('daily').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
  });
  const lg = $('#callegendbar');
  if (S.view === 'anom') { drawRampBar(lg, DIV_LOW, DIV_HIGH); $('#callegendtxt').textContent = 'a quarter of normal  ·  normal  ·  four times normal'; }
  else { drawRampBar(lg, RAMPS[S.ramp]); $('#callegendtxt').textContent = `0 to ${fmt(info.vmax)} hotspots in a month (${S.scale === 'sqrt' ? 'square-root' : S.scale} scale)`; }
  const warn = $('#rawwarn');
  warn.hidden = S.view !== 'raw';
  if (S.view === 'raw') warn.innerHTML = '<strong>This is the uncorrected record.</strong> MODIS counts until January 2012, VIIRS counts after. The step at 2012 is the change of instrument, not a change in burning. Switch back to Harmonized to remove it.';
  $('#calcap').textContent = `${S.view === 'raw' ? 'Raw detections' : 'VIIRS-equivalent hotspots'} per month. ${aoiLabel(S.aoi)}.`;
}

// ---------------------------------------------------------------- season profile
function renderSeason() {
  const W = 640, H = 300, pad = { l: 46, r: 14, t: 12, b: 26 };
  const cl = []; for (let m = 0; m < 12; m++) cl.push(climatology(m));
  const q = (p) => cl.map((c) => (c.length ? quantile(c, p) : 0));
  const p25 = q(0.25), p50 = q(0.5), p75 = q(0.75), p90 = q(0.9);
  const yr = S.focusYear, cur = [];
  for (let m = 0; m < 12; m++) { const ym = (yr - 2000) * 12 + m; cur.push(isValid(ym) ? S.series.H[ym] : null); }
  const ymax = niceMax(Math.max(1, ...p90, ...cur.filter((v) => v != null)));
  const X = (m) => pad.l + ((W - pad.l - pad.r) * (m + 0.5)) / 12, Y = (v) => H - pad.b - (H - pad.t - pad.b) * (v / ymax);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Seasonal profile of burning">` + yAxis(W, H, pad, ymax);
  const area = (lo, hi, fill) => `<path d="M${lo.map((v, m) => `${X(m)},${Y(hi[m])}`).join(' L')} L${lo.map((v, m) => `${X(11 - m)},${Y(lo[11 - m])}`).join(' L')} Z" fill="${fill}"/>`;
  s += area(p25, p90, '#e6f0fd') + area(p25, p75, '#b7d3f6');
  s += `<polyline points="${p50.map((v, m) => `${X(m)},${Y(v)}`).join(' ')}" fill="none" stroke="${C.ink2}" stroke-width="2" stroke-dasharray="5 4"/>`;
  const pts = cur.map((v, m) => (v == null ? null : [X(m), Y(v), m])).filter(Boolean);
  s += `<polyline points="${pts.map((p) => p[0] + ',' + p[1]).join(' ')}" fill="none" stroke="${C.h}" stroke-width="2.5"/>`;
  s += pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${C.h}" stroke="#ffffff" stroke-width="2"/>`).join('');
  MONTHS.forEach((mn, m) => { s += `<text x="${X(m)}" y="${H - 9}" text-anchor="middle">${mn}</text><rect data-i="${m}" x="${X(m) - (W - pad.l - pad.r) / 24}" y="${pad.t}" width="${(W - pad.l - pad.r) / 12}" height="${H - pad.t - pad.b}" fill="transparent"/>`; });
  s += '</svg>';
  $('#season').innerHTML = s;
  $('#seasonLegend').innerHTML = `<span><i class="line" style="background:${C.h}"></i>${yr}</span><span><i class="line" style="background:${C.ink2}"></i>Median, ${S.y0}-${S.y1}</span><span><i style="background:#b7d3f6"></i>Middle half of years</span><span><i style="background:#e6f0fd"></i>Up to 9 in 10 years</span>`;
  bindTips($('#season'), (m) => `<b>${MONTHS_LONG[m]}</b>${cur[m] != null ? row(String(yr), fmt(cur[m]), C.h) : ''}${row('Median', fmt(p50[m]))}${row('Middle half of years', `${fmt(p25[m])} to ${fmt(p75[m])}`)}${row('9 in 10 years stay below', fmt(p90[m]))}`);
  const hot = cur.map((v, m) => ({ v, m })).filter((o) => o.v != null && o.v > p90[o.m] && o.v > 0).map((o) => MONTHS[o.m]);
  $('#seasonNote').textContent = hot.length ? `In ${yr}, ${hot.join(', ')} ran above the level that 9 in 10 years stay below.` : `In ${yr}, no month ran above the level that 9 in 10 years stay below.`;
}

// ---------------------------------------------------------------- daily view
async function setFocusYear(y) {
  S.focusYear = y; $('#selDaily').value = String(y); $('#dailyYear').textContent = y;
  document.querySelectorAll('.cal .yr').forEach((el) => el.classList.toggle('on', +el.dataset.y === y));
  renderSeason(); saveHash();
  if (!D.daily[y]) {
    $('#dailyNote').textContent = 'Loading daily data';
    try { D.daily[y] = decodeTable(await fetchBin(`data/d/${y}.bin.gz`), 366, 3); }
    catch (e) { $('#daily').innerHTML = ''; $('#dailyNote').textContent = 'Daily data for this year could not be loaded.'; return; }
  }
  if (S.focusYear === y) renderDaily();
}
function dailySeries(y) {
  const t = D.daily[y], H = new Float64Array(366), M = new Float64Array(366), V = new Float64Array(366), [h, m, v] = t.cols;
  for (let g = 0; g < 366; g++) for (let i = t.start[g], e = t.start[g + 1]; i < e; i++) {
    if (S.mask && !S.mask[t.cell[i]]) continue;
    H[g] += h[i] / HS; M[g] += m[i]; V[g] += v[i];
  }
  return { H, M, V };
}
function renderDaily() {
  const y = S.focusYear, t = D.daily[y]; if (!t) return;
  const d = dailySeries(y), leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const mdays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const lastDate = new Date(D.meta.last_day + 'T00:00:00Z'), firstDate = new Date('2000-11-01T00:00:00Z');
  let vmax = 0; for (let g = 0; g < 366; g++) if (d.H[g] > vmax) vmax = d.H[g];
  const fmax = scaleFn(vmax), stops = RAMPS[S.ramp];
  let h = '<div class="dh"></div>'; for (let k = 1; k <= 31; k++) h += `<div class="dh">${k % 5 === 0 || k === 1 ? k : ''}</div>`;
  let doy = 0, total = 0, peak = -1;
  const idx = [];
  for (let m = 0; m < 12; m++) {
    h += `<div class="m">${MONTHS[m]}</div>`;
    for (let k = 1; k <= 31; k++) {
      if (k > mdays[m]) { h += '<div class="d x"></div>'; continue; }
      const date = new Date(Date.UTC(y, m, k)), v = d.H[doy];
      if (date > lastDate || date < firstDate) h += '<div class="d nd" title="no data"></div>';
      else {
        const rgb = v > 0 ? rampRgb(stops, 0.1 + 0.9 * (fmax > 0 ? scaleFn(v) / fmax : 0)) : null;
        h += `<div class="d" data-i="${doy}" data-d="${k} ${MONTHS[m]} ${y}" ${rgb ? `style="background:${css(rgb)}"` : ''}></div>`;
        total += v; if (peak < 0 || v > d.H[peak]) peak = doy;
      }
      idx[doy] = `${k} ${MONTHS[m]}`; doy++;
    }
  }
  $('#daily').innerHTML = h;
  bindTips($('#daily'), (i, el) => `<b>${el.dataset.d}</b>${row('BARA harmonized', fmt(d.H[i]), C.h)}${row('Raw MODIS', fmt(d.M[i]), C.m)}${y >= 2012 ? row('Raw VIIRS (S-NPP)', fmt(d.V[i]), C.v) : ''}`);
  if (total > 0) {
    let acc = 0, a = null, b = null;
    for (let g = 0; g < doy; g++) { acc += d.H[g]; if (a == null && acc >= 0.1 * total) a = g; if (b == null && acc >= 0.9 * total) b = g; }
    $('#dailyNote').textContent = `${aoiLabel(S.aoi)}, ${y}: ${fmt(total)} hotspots. Busiest day ${idx[peak]} (${fmt(d.H[peak])}). The middle 80% of the year's burning fell between ${idx[a]} and ${idx[b]}.`;
  } else $('#dailyNote').textContent = `${aoiLabel(S.aoi)}, ${y}: no hotspots recorded.`;
  S.dailyData = d;
}

// ---------------------------------------------------------------- evidence
function renderEvidence() {
  const v = D.val, m = D.meta, ta = v.configs.TA, f = v.forward;
  const t = [];
  t.push(`<div class="tile"><div class="k">The gap a raw splice hides</div><div class="v">${m.factors.TA.region.toFixed(1)}x</div><div class="d">VIIRS reports this many hotspots for each MODIS hotspot across ASEAN.</div></div>`);
  if (f) t.push(`<div class="tile"><div class="k">Error on unseen years (${f.years[0]}-${f.years[f.years.length - 1]})</div><div class="v">${f.local.region.wape_pct.toFixed(1)}%</div><div class="d">Average monthly miss for the whole region, with bias ${f.local.region.bias_pct.toFixed(1)}%. Raw MODIS misses by ${Math.abs(f.raw.region.bias_pct).toFixed(0)}%.</div></div>`);
  t.push(`<div class="tile"><div class="k">Agreement with VIIRS</div><div class="v">r = ${(f ? f.local['2.5deg'].r : ta.local['2.5deg'].r).toFixed(2)}</div><div class="d">Month-by-month correlation for 2.5 degree areas${f ? ' on unseen years' : ''}. Leave-one-year-out: ${ta.local['2.5deg'].r.toFixed(2)}.</div></div>`);
  t.push(`<div class="tile"><div class="k">Why "local" matters</div><div class="v">${m.factors.TA.cell_p10_p50_p90[0].toFixed(1)}x to ${m.factors.TA.cell_p10_p50_p90[2].toFixed(1)}x</div><div class="d">The conversion factor across places (10th to 90th percentile). One number cannot fit both.</div></div>`);
  t.push(`<div class="tile"><div class="k">The successor sensor</div><div class="v">${v.noaa20.gamma.toFixed(3)}</div><div class="d">NOAA-20 to Suomi NPP ratio over ${fmt(v.noaa20.days)} shared days, so the record carries on after November 2026.</div></div>`);
  $('#evtiles').innerHTML = t.join('');

  // observed vs estimated per year
  const rows = ta.local.yearly.map((y) => ({ ...y, raw: ta.raw.yearly.find((q) => q.year === y.year).pred, fwd: false }));
  if (f) for (const y of f.yearly) rows.push({ ...y, raw: null, fwd: true });
  const W = 420, H = 320, pad = { l: 46, r: 10, t: 12, b: 26 };
  const ymax = niceMax(Math.max(...rows.map((r) => Math.max(r.obs, r.pred))));
  const X = (i) => pad.l + ((W - pad.l - pad.r) * (i + 0.5)) / rows.length, Y = (val) => H - pad.b - (H - pad.t - pad.b) * (val / ymax);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Observed VIIRS hotspots against BARA estimates from MODIS, by year">`;
  const f0 = rows.findIndex((r) => r.fwd);
  if (f0 > 0) s += `<rect x="${X(f0) - (X(1) - X(0)) / 2}" y="${pad.t}" width="${W - pad.r - X(f0) + (X(1) - X(0)) / 2}" height="${H - pad.t - pad.b}" fill="rgba(0,0,0,0.05)" rx="6"/><text x="${W - pad.r - 4}" y="${pad.t + 12}" text-anchor="end" class="lbl">forward test</text>`;
  s += yAxis(W, H, pad, ymax);
  const ln = (key, color, dash) => {
    const p = rows.map((r, i) => (r[key] == null ? null : [X(i), Y(r[key])])).filter(Boolean);
    return `<polyline points="${p.map((q) => q.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="2" ${dash ? 'stroke-dasharray="5 4"' : ''}/>` + p.map((q) => `<circle cx="${q[0]}" cy="${q[1]}" r="3.4" fill="${color}" stroke="#f5f5f7" stroke-width="1.5"/>`).join('');
  };
  s += ln('raw', C.m) + ln('obs', C.v) + ln('pred', C.h, true);
  rows.forEach((r, i) => { if (i % 2 === 0) s += `<text x="${X(i)}" y="${H - 9}" text-anchor="middle">'${String(r.year).slice(2)}</text>`; s += `<rect data-i="${i}" x="${X(i) - (X(1) - X(0)) / 2}" y="${pad.t}" width="${X(1) - X(0)}" height="${H - pad.t - pad.b}" fill="transparent"/>`; });
  s += '</svg>';
  $('#evYearly').innerHTML = s;
  bindTips($('#evYearly'), (i) => { const r = rows[i]; return `<b>${r.year}${r.fwd ? ' (forward test)' : ' (held out)'}</b>${row('VIIRS observed', fmt(r.obs), C.v)}${row('BARA from MODIS', fmt(r.pred), C.h)}${r.raw != null ? row('Raw MODIS', fmt(r.raw), C.m) : ''}${row('Difference', ((100 * (r.pred - r.obs)) / r.obs).toFixed(1) + '%')}`; });
  $('#evYearlyNote').innerHTML = `<span class="legend"><span><i class="dot" style="background:${C.v}"></i>VIIRS observed</span><span><i class="dot" style="background:${C.h}"></i>BARA estimate from MODIS alone</span><span><i class="dot" style="background:${C.m}"></i>Raw MODIS</span></span>`;

  // scatter, log-log
  const sc = v.scatter, lo = 1, hi = Math.max(...sc.obs, ...sc.pred) * 1.3;
  const P = { l: 46, r: 10, t: 12, b: 34 }, lx = (val) => P.l + (W - P.l - P.r) * (Math.log10(Math.max(lo, val)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo));
  const ly = (val) => H - P.b - (H - P.t - P.b) * (Math.log10(Math.max(lo, val)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo));
  let q = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter of BARA estimates against VIIRS observations">`;
  for (let p = 0; Math.pow(10, p) <= hi; p++) {
    const val = Math.pow(10, p);
    q += `<line x1="${P.l}" x2="${W - P.r}" y1="${ly(val)}" y2="${ly(val)}" stroke="${C.grid}"/><text x="${P.l - 6}" y="${ly(val) + 4}" text-anchor="end">${fmtShort(val)}</text><text x="${lx(val)}" y="${H - P.b + 14}" text-anchor="middle">${fmtShort(val)}</text>`;
  }
  q += `<line x1="${lx(lo)}" y1="${ly(lo)}" x2="${lx(hi)}" y2="${ly(hi)}" stroke="${C.ink2}" stroke-dasharray="4 4"/>`;
  for (let i = 0; i < sc.obs.length; i++) if (sc.obs[i] >= 1 && sc.pred[i] >= 1) q += `<circle cx="${lx(sc.pred[i]).toFixed(1)}" cy="${ly(sc.obs[i]).toFixed(1)}" r="2.2" fill="${C.h}" opacity="0.35"/>`;
  q += `<text x="${(W + P.l) / 2}" y="${H - 4}" text-anchor="middle" class="lbl">BARA estimate from MODIS</text><text transform="translate(11 ${(H - P.b + P.t) / 2}) rotate(-90)" text-anchor="middle" class="lbl">VIIRS observed</text></svg>`;
  $('#evScatter').innerHTML = q;

  // local factor map
  const cv = $('#alphamap'), ctx = cv.getContext('2d'), img = ctx.createImageData(G.nx, G.ny);
  for (let c = 0; c < D.alpha.length; c++) {
    const a = D.alpha[c] / 10; if (!a) continue;
    const ix = c % G.nx, iy = G.ny - 1 - Math.floor(c / G.nx), o = (iy * G.nx + ix) * 4;
    const rgb = rampRgb(RAMPS.ember, (Math.min(12, Math.max(2, a)) - 2) / 10);
    img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  drawRampBar($('#alphalegend'), RAMPS.ember);

  // model table
  const order = ['raw', 'global', 'local', 'local_bg'];
  let tb = '<thead><tr><th>Model</th><th>Regional bias</th><th>Error, whole region</th><th>Error, 2.5 degree areas</th><th>Error, 0.5 degree areas</th><th>Correlation, 2.5 degree</th></tr></thead><tbody>';
  for (const k of order) {
    const e = ta[k]; if (!e) continue;
    tb += `<tr class="${k === v.chosen ? 'used' : ''}"><td>${esc(e.label)}</td><td>${e.region.bias_pct.toFixed(1)}%</td><td>${e.region.wape_pct.toFixed(1)}%</td><td>${e['2.5deg'].wape_pct.toFixed(1)}%</td><td>${e['0.5deg'].wape_pct.toFixed(1)}%</td><td>${e['2.5deg'].r.toFixed(3)}</td></tr>`;
  }
  if (f) tb += `<tr class="used"><td>Local factor, forward test ${f.years[0]}-${f.years[f.years.length - 1]}</td><td>${f.local.region.bias_pct.toFixed(1)}%</td><td>${f.local.region.wape_pct.toFixed(1)}%</td><td>${f.local['2.5deg'].wape_pct.toFixed(1)}%</td><td>${f.local['0.5deg'].wape_pct.toFixed(1)}%</td><td>${f.local['2.5deg'].r.toFixed(3)}</td></tr>`;
  $('#evTable').innerHTML = tb + '</tbody>';
  const ratios = v.ratio_by_year.filter((r) => r.year >= 2013);
  $('#evTableNote').textContent = `Error is the summed absolute monthly miss divided by the VIIRS total. Leave-one-year-out over ${v.train_years[0]}-${v.train_years[1]}, Terra + Aqua. The background-term model was tested and dropped because it was not better. Terra-only era (2000-2002): ${v.configs.T.local.region.wape_pct.toFixed(1)}% regional error. The regional VIIRS-to-MODIS ratio stayed between ${Math.min(...ratios.map((r) => r.viirs_per_modis)).toFixed(2)} and ${Math.max(...ratios.map((r) => r.viirs_per_modis)).toFixed(2)} from 2013 to ${ratios[ratios.length - 1].year}.`;
}

// ---------------------------------------------------------------- downloads
function monthlyCsv() {
  const lines = ['area,year,month,harmonized_hotspots,range_low,range_high,raw_modis,raw_viirs_snpp,source,median_same_month,percent_of_median,status,month_complete'];
  for (let y = S.y0; y <= S.y1; y++) for (let g = 0; g < 12; g++) {
    const ym = (y - 2000) * 12 + g; if (!isValid(ym)) continue;
    const h = S.series.H[ym], b = band(ym, h), cl = climatology(g), med = quantile(cl, 0.5), st = isPartial(ym) ? '' : (statusOf(h, cl) || '');
    lines.push([`"${aoiLabel(S.aoi)}"`, y, g + 1, h.toFixed(1), b ? b[0].toFixed(1) : '', b ? b[1].toFixed(1) : '', S.series.M[ym], S.series.V[ym], mm(ym).src,
      isNaN(med) ? '' : med.toFixed(1), med > 0 ? (100 * h / med).toFixed(0) : '', st ? STATUS[st].label : '', isPartial(ym) ? 'no' : 'yes'].join(','));
  }
  return lines.join('\n') + '\n';
}
function cellsCsv() {
  const lines = ['year,month,cell_lat,cell_lon,harmonized_hotspots,raw_modis,raw_viirs_snpp,source'];
  let n = 0;
  const CAP = 400000;
  outer: for (let y = S.y0; y <= S.y1; y++) {
    const t = D.years[y]; if (!t) continue;
    const [h, m, v] = t.cols;
    for (let g = 0; g < 12; g++) {
      const ym = (y - 2000) * 12 + g; if (!isValid(ym)) continue;
      if (S.selYm != null && ym !== S.selYm) continue;
      for (let i = t.start[g], e = t.start[g + 1]; i < e; i++) {
        const c = t.cell[i]; if (S.mask && !S.mask[c]) continue;
        lines.push(`${y},${g + 1},${cellLat(c).toFixed(2)},${cellLon(c).toFixed(2)},${(h[i] / HS).toFixed(1)},${m[i]},${v[i]},${mm(ym).src}`);
        if (++n >= CAP) break outer;
      }
    }
  }
  return { text: lines.join('\n') + '\n', n, capped: n >= CAP };
}
function dailyCsv() {
  const y = S.focusYear, d = S.dailyData; if (!d) return null;
  const lines = ['area,date,harmonized_hotspots,raw_modis,raw_viirs_snpp'], last = new Date(D.meta.last_day + 'T00:00:00Z');
  for (let g = 0; g < 366; g++) {
    const date = new Date(Date.UTC(y, 0, 1 + g));
    if (date.getUTCFullYear() !== y || date > last) break;
    lines.push(`"${aoiLabel(S.aoi)}",${date.toISOString().slice(0, 10)},${d.H[g].toFixed(1)},${d.M[g]},${d.V[g]}`);
  }
  return lines.join('\n') + '\n';
}
function calendarPng() {
  const vals = calValues(), info = calContext(vals), rows = S.y1 - S.y0 + 1;
  const cw = 62, ch = 26, L = 70, T = 78, W = L + 12 * cw + 30, H = T + rows * ch + 64;
  const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
  const x = cv.getContext('2d'); x.scale(2, 2);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#0b0b0b'; x.font = '600 17px system-ui, sans-serif'; x.fillText('BARA burning activity calendar: ' + aoiLabel(S.aoi), 16, 28);
  x.fillStyle = '#52514e'; x.font = '12.5px system-ui, sans-serif';
  x.fillText(`${S.view === 'raw' ? 'Raw sensor detections (not harmonized)' : S.view === 'anom' ? 'Harmonized hotspots compared with the median month' : 'Harmonized VIIRS-equivalent hotspots per month'} · data NASA FIRMS (MODIS, VIIRS) to ${D.meta.last_day}`, 16, 48);
  x.textAlign = 'center'; x.font = '600 12px system-ui, sans-serif';
  MONTHS.forEach((m, g) => x.fillText(m, L + g * cw + cw / 2, T - 8));
  for (let y = S.y0; y <= S.y1; y++) {
    const ry = T + (y - S.y0) * ch;
    x.fillStyle = '#52514e'; x.textAlign = 'right'; x.font = '12px system-ui, sans-serif'; x.fillText(String(y), L - 10, ry + 17);
    for (let g = 0; g < 12; g++) {
      const ym = (y - 2000) * 12 + g, v = vals[ym];
      if (isNaN(v)) { x.fillStyle = '#eceae4'; x.fillRect(L + g * cw + 1, ry + 1, cw - 2, ch - 2); continue; }
      const rgb = calColor(ym, v, info);
      x.fillStyle = css(rgb); x.fillRect(L + g * cw + 1, ry + 1, cw - 2, ch - 2);
      x.fillStyle = lum(rgb) < 0.5 ? '#fff' : '#0b0b0b'; x.textAlign = 'center';
      x.fillText(fmtShort(v) + (isPartial(ym) ? '*' : ''), L + g * cw + cw / 2, ry + 17);
    }
  }
  x.fillStyle = '#898781'; x.textAlign = 'left'; x.font = '11.5px system-ui, sans-serif';
  x.fillText('2000-2011 converted from MODIS, 2012 on measured by VIIRS. * month in progress. Generated by BARA (team Synkrix), produced with AI assistance.', 16, H - 36);
  x.fillText('harithnabilf.github.io/bara', 16, H - 18);
  cv.toBlob((b) => { const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = `bara-calendar-${aoiSlug(S.aoi)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); });
}

// ---------------------------------------------------------------- state
function saveHash() {
  const p = new URLSearchParams();
  p.set('aoi', encodeAoi(S.aoi)); p.set('view', S.view); p.set('y0', S.y0); p.set('y1', S.y1); p.set('yr', S.focusYear);
  if (S.ramp !== 'ember') p.set('ramp', S.ramp);
  if (S.scale !== 'sqrt') p.set('scale', S.scale);
  if (S.selYm != null) p.set('m', S.selYm);
  history.replaceState(null, '', '#' + p.toString());
}
function setAoi(aoi, opts = {}) {
  S.aoi = aoi; S.mask = buildMask(aoi); S.series = aggregate(S.mask);
  drawOutline(opts); syncSelectors(); renderAll(); saveHash();
  if (D.daily[S.focusYear]) renderDaily();
}
function renderAll() { renderTiles(); renderAnnual(); renderCalendar(); renderSeason(); renderDensity(); }
function syncSelectors() {
  const a = S.aoi, sc = $('#selCountry'), sp = $('#selProv');
  const p = a.type === 'preset' ? D.byId[a.id].properties : null;
  sc.value = p ? p.iso3 : (a.type === 'all' ? '' : '_');
  fillProvinces(p ? p.iso3 : '');
  sp.value = p && p.level === 1 ? p.id : '';
  document.querySelectorAll('#quick button').forEach((b) => b.classList.toggle('on', b.dataset.a === encodeAoi(a)));
}
function fillProvinces(iso) {
  const sp = $('#selProv');
  sp.innerHTML = '<option value="">Whole country</option>' + D.l1.filter((f) => f.properties.iso3 === iso).map((f) => `<option value="${f.properties.id}">${esc(f.properties.name)}</option>`).join('');
  sp.disabled = !iso;
}
function initControls() {
  const sc = $('#selCountry');
  sc.innerHTML = '<option value="">All ASEAN (11 countries)</option><option value="_" hidden>Custom area</option>' + D.l0.map((f) => `<option value="${f.properties.iso3}">${esc(f.properties.name)}</option>`).join('');
  sc.addEventListener('change', () => setAoi(sc.value ? { type: 'preset', id: sc.value } : { type: 'all' }));
  $('#selProv').addEventListener('change', (e) => setAoi({ type: 'preset', id: e.target.value || sc.value }));
  $('#quick').innerHTML = QUICK.filter(([a]) => a === 'all' || D.byId[a.slice(2)]).map(([a, n]) => `<button type="button" data-a="${a}">${n}</button>`).join('');
  $('#quick').addEventListener('click', (e) => { if (e.target.dataset.a) setAoi(decodeAoi(e.target.dataset.a)); });
  $('#btnCircle').addEventListener('click', () => {
    const lat = +$('#inLat').value, lon = +$('#inLon').value, km = +$('#inRad').value;
    if (!(lat >= G.lat0 && lat <= G.lat0 + G.ny * G.res && lon >= G.lon0 && lon <= G.lon0 + G.nx * G.res && km >= 5)) { toast('Enter a point inside the ASEAN region and a radius of at least 5 km'); return; }
    setAoi({ type: 'circle', lat, lon, km });
  });
  const years = D.meta.years.map((y) => y.year), opt = (arr) => arr.map((y) => `<option>${y}</option>`).join('');
  $('#selY0').innerHTML = opt(years); $('#selY1').innerHTML = opt(years); $('#selDaily').innerHTML = opt(years.slice().reverse());
  $('#selY0').value = S.y0; $('#selY1').value = S.y1;
  const yr = () => { S.y0 = Math.min(+$('#selY0').value, +$('#selY1').value); S.y1 = Math.max(+$('#selY0').value, +$('#selY1').value); if (S.selYm != null && (S.selYm < (S.y0 - 2000) * 12 || S.selYm > (S.y1 - 2000) * 12 + 11)) S.selYm = null; renderAll(); saveHash(); };
  $('#selY0').addEventListener('change', yr); $('#selY1').addEventListener('change', yr);
  $('#selRamp').value = S.ramp; $('#selScale').value = S.scale;
  $('#selRamp').addEventListener('change', (e) => { S.ramp = e.target.value; renderCalendar(); renderDensity(); if (D.daily[S.focusYear]) renderDaily(); saveHash(); });
  $('#selScale').addEventListener('change', (e) => { S.scale = e.target.value; renderCalendar(); renderDensity(); if (D.daily[S.focusYear]) renderDaily(); saveHash(); });
  const segBtns = Array.from(document.querySelectorAll('.seg button'));
  const syncSeg = () => {
    segBtns.forEach((q) => q.classList.toggle('on', q.dataset.view === S.view));
    $('.seg').style.setProperty('--i', segBtns.findIndex((q) => q.dataset.view === S.view));
  };
  segBtns.forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; syncSeg(); renderCalendar(); saveHash(); }));
  syncSeg();
  $('#selDaily').addEventListener('change', (e) => setFocusYear(+e.target.value));
  $('#dlMonthly').addEventListener('click', () => download(`bara-monthly-${aoiSlug(S.aoi)}-${S.y0}-${S.y1}.csv`, monthlyCsv()));
  $('#dlCells').addEventListener('click', () => { const r = cellsCsv(); download(`bara-grid-records-${aoiSlug(S.aoi)}.csv`, r.text); toast(r.capped ? `First ${r.n.toLocaleString('en-US')} records exported. Choose a smaller area, period or a single month for the rest.` : `${r.n.toLocaleString('en-US')} records exported`); });
  $('#dlDaily').addEventListener('click', () => { const t = dailyCsv(); if (t) download(`bara-daily-${aoiSlug(S.aoi)}-${S.focusYear}.csv`, t); });
  $('#dlPng').addEventListener('click', calendarPng);
  $('#dlLink').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch (e) { toast('Copy the address bar to share this view'); } });
}
function renderStatic() {
  const m = D.meta, det = Object.values(m.ingest.by_sensor).reduce((a, s) => a + s.detections, 0);
  const lastTxt = new Date(m.last_day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const fw = D.val.forward;
  $('#herostats').innerHTML = [
    [`${(det / 1e6).toFixed(1)}M`, 'NASA FIRMS fire detections'],
    [String(m.years.length), `years, November 2000 to ${lastTxt}`],
    [`${m.factors.TA.region.toFixed(1)}x`, 'the jump a raw splice shows in 2012'],
    [fw ? `${fw.local.region.wape_pct.toFixed(1)}%` : '-', 'error on years it never saw'],
  ].map(([v, k]) => `<div><dt>${v}</dt><dd>${k}</dd></div>`).join('');
  const b = m.ingest.by_sensor;
  $('#methodData').innerHTML = `Source: <a href="https://www.earthdata.nasa.gov/data/tools/firms" target="_blank" rel="noopener">NASA FIRMS</a> active fire detections. Terra MODIS ${fmt(b.T.detections)}, Aqua MODIS ${fmt(b.A.detections)}, Suomi NPP VIIRS ${fmt(b.S.detections)}, NOAA-20 VIIRS ${fmt(b.J.detections)}. Kept: presumed vegetation fires, MODIS confidence 30 or more, VIIRS nominal or high. Grid: 0.1 degree. Record ends ${lastTxt}.`;
  $('#footdata').textContent = `Data: NASA FIRMS. Record built ${m.generated_utc}.`;
}

// ---------------------------------------------------------------- boot
async function main() {
  try { await loadAll(); }
  catch (e) { $('#loadtxt').textContent = 'Could not load the data: ' + e.message; return; }
  const years = D.meta.years.map((y) => y.year), p = new URLSearchParams(location.hash.slice(1));
  const num = (k, d, lo, hi) => { const v = parseInt(p.get(k), 10); return isFinite(v) && v >= lo && v <= hi ? v : d; };
  S.y0 = num('y0', years[0], years[0], years[years.length - 1]); S.y1 = num('y1', years[years.length - 1], S.y0, years[years.length - 1]);
  S.focusYear = num('yr', years[years.length - 1], years[0], years[years.length - 1]);
  S.view = ['h', 'raw', 'anom'].includes(p.get('view')) ? p.get('view') : 'h';
  S.ramp = RAMPS[p.get('ramp')] ? p.get('ramp') : 'ember';
  S.scale = ['sqrt', 'linear', 'log'].includes(p.get('scale')) ? p.get('scale') : 'sqrt';
  const selM = parseInt(p.get('m'), 10); S.selYm = isFinite(selM) && selM >= 0 && selM < NYM ? selM : null;
  $('#loading').remove(); $('#app').hidden = false;
  const nav = $('#nav'), onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const reveals = document.querySelectorAll('.reveal');
  if (navigator.webdriver || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) reveals.forEach((el) => el.classList.add('in'));
  else {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach((el) => io.observe(el));
  }
  initMap(); initControls(); renderStatic(); renderEvidence();
  setAoi(decodeAoi(p.get('aoi')));
  setFocusYear(S.focusYear);
  window.__bara = { map, S, D };
}
main();
