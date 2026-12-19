
{
const $ = (s, r = document) => r.querySelector(s);
// canvas shadows (glow, drop shadows) ignore the canvas transform, so a glow looked bigger in the small editor preview
// than in the exported video (and smaller again in 4K). Scale them with the transform so every size looks the same.
{ const CP = CanvasRenderingContext2D.prototype; for (const k of ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) { const d = Object.getOwnPropertyDescriptor(CP, k); if (!d?.set) continue; Object.defineProperty(CP, k, { configurable: true, enumerable: d.enumerable, get() { return d.get.call(this); }, set(v) { const m = this.getTransform(); d.set.call(this, v * (Math.hypot(m.a, m.b) || 1)); } }); } }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (t, a, b) => b <= a ? (t >= a ? 1 : 0) : clamp((t - a) / (b - a));
const ease = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const uid = () => 'i' + Math.random().toString(36).slice(2, 9);
const r2 = x => Math.round(x * 100) / 100;
function hexA(hex, a) { let h = String(hex || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }

const THEMES = {
  savas: { label: 'Savaş haritası', sea: '#16232b', land: '#3a372f', border: '#140e0a', borderA: .5, coast: '#0a0806', graticule: true, grain: .07, vignette: .6, font: 'Crimson Text', ink: '#f3e7cc' },
  modern: { label: 'Modern koyu', sea: '#0e2640', land: '#263648', border: '#5a738c', borderA: .55, coast: '#4d6680', graticule: true, grain: 0, vignette: .5, font: 'Inter', ink: '#ffffff' },
  atlas: { label: 'Açık atlas', sea: '#a9cfe0', land: '#f2eee3', border: '#505050', borderA: .45, coast: '#3c5a6e', graticule: true, grain: 0, vignette: .12, font: 'Inter', ink: '#1b1b1b' },
  parsomen: { label: 'Parşömen', sea: '#c9bf9f', land: '#eadcbb', border: '#5a3c1e', borderA: .5, coast: '#50371e', graticule: false, grain: .08, vignette: .45, font: 'Playfair Display', ink: '#2a1d10' },
  gece: { label: 'Gece', sea: '#05080d', land: '#151a20', border: '#3d4a58', borderA: .7, coast: '#2a3644', graticule: false, grain: .03, vignette: .55, font: 'Oswald', ink: '#ffffff' },
};
const FONTS = ['Crimson Text', 'Inter', 'Oswald', 'Playfair Display', 'Roboto Slab', 'Cinzel'];
const WEIGHT = { 'Crimson Text': [400, 600, 700], 'Inter': [400, 600, 800], 'Oswald': [500, 500, 700], 'Playfair Display': [700, 700, 900], 'Roboto Slab': [400, 700, 700], 'Cinzel': [700, 700, 700] };
const ITALIC = new Set(['Crimson Text', 'Playfair Display']);   // only these have a real italic in the file
const subFont = (size, fam) => `${ITALIC.has(fam) ? 'italic ' : ''}400 ${size}px "${fam}"`;
const font = (w, size, fam) => `${(WEIGHT[fam] || [400, 600, 700])[w]} ${size}px "${fam}"`;
const ASPECTS = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] };
const TYPES = {
  region: ['Ülke boya', '#c2483f'], area: ['Alan çiz', '#6f9160'], arrow: ['Ok çiz', '#e07a45'], line: ['Çizgi / cephe', '#d2b257'],
  label: ['Harita yazısı', '#86a6c4'], marker: ['İşaret / flaş', '#d66b5a'], text: ['Ekran yazısı', '#e0cfa8'], legend: ['Lejant', '#a99c86'],
  effect: ['Efekt', '#72b0c2'], image: ['Resim / bayrak', '#c19bc2'], portrait: ['Komutan / kişi', '#d9a441'], army: ['Ordu (bayrak)', '#b98a5a'], ship: ['Savaş gemisi', '#7f97ad'], fx: ['Savaş efekti', '#e0653a'],
};
const PATTERNS = { solid: 'Düz', hatch: 'Taralı', cross: 'Kafes', dots: 'Noktalı' };

// ---------- state ----------
let P = null, T = 0, playing = false, loopOn = true, sel = null, selCam = -1, mode = 'select', draft = [], viewOverride = null, dirty = true;
let DATA = {}, downloads = null, sampler = null, pps = 30, hist = [], hi = -1;
const hits = [];
const W = () => ASPECTS[P.aspect][0], H = () => ASPECTS[P.aspect][1];
const theme = () => { const b = THEMES[P.theme.preset] || THEMES.savas; return { ...b, ...P.theme }; };
const item = id => P.items.find(i => i.id === id);
const selItem = () => sel && item(sel);
const MAXDUR = 1200;
let msel = new Set(), clipBoard = null, magnet = true;
const collapsed = new Set();
const isAudio = c => c && c.type === 'audio';
const aud = id => (P.audio || []).find(a => a.id === id);
const anyClip = id => item(id) || aud(id);
const selAny = () => sel && anyClip(sel);
const allClips = () => P.items.concat(P.audio);

// ---------- media (audio + images live outside the project JSON, in IndexedDB) ----------
const MEDIA = new Map(); // id -> { id, name, type, blob, url, buffer, peaks }
let _db = null;
const idb = () => _db || (_db = new Promise((res, rej) => { try { const r = indexedDB.open('harita-studyo', 1); r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('kv'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
async function idbPut(store, key, val) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); return true; } catch (e) { return false; } }
async function idbGet(store, key) { try { const db = await idb(); return await new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch (e) { return undefined; } }
function dataToBlob(d) { const [h, b] = d.split(','); const type = (h.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream'; const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); }
const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
function putMedia(id, name, blob, persist = true) {
  const m = { id, name, type: blob.type, blob, url: URL.createObjectURL(blob) }; MEDIA.set(id, m);
  if (persist) idbPut('media', id, { name, blob });
  if (/^audio|^video/.test(blob.type) || /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(name)) decodeAudio(m);
  return m;
}
function addMedia(blob, name) { return putMedia('m' + Math.random().toString(36).slice(2, 10), name, blob); }
async function decodeAudio(m) {
  try {
    m.loading = true; const ab = await m.blob.arrayBuffer();
    m.buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(ab);
    m.peaks = peaksOf(m.buffer);
  } catch (e) { m.error = true; $('#tip').textContent = `Ses çözülemedi: ${m.name}`; }
  m.loading = false; m.done?.(); if (P) { buildTimeline(); buildProps(); }
}
const audioReady = m => m.buffer ? Promise.resolve() : m.error ? Promise.resolve() : new Promise(r => { const d = m.done; m.done = () => { d?.(); r(); }; });
function peaksOf(buf) {
  const ch = []; for (let i = 0; i < buf.numberOfChannels; i++) ch.push(buf.getChannelData(i));
  const step = Math.round(buf.sampleRate / 50), n = Math.ceil(buf.length / step), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let mx = 0; const e = Math.min(buf.length, (i + 1) * step); for (const c of ch) for (let j = i * step; j < e; j += 3) { const v = c[j] < 0 ? -c[j] : c[j]; if (v > mx) mx = v; } out[i] = mx; }
  return out;
}
const mediaRefs = p => { const s = new Set(); for (const a of p.audio || []) s.add(a.media); for (const i of p.items || []) for (const k of ['src', 'flag']) if (typeof i[k] === 'string' && i[k].startsWith('media:')) s.add(i[k].slice(6)); return s; };
async function ensureMedia(p) { for (const id of mediaRefs(p)) if (!MEDIA.has(id)) { const r = await idbGet('media', id); if (r?.blob) putMedia(id, r.name, r.blob, false); } }
const mediaName = id => MEDIA.get(id)?.name || 'ses';

// ---------- data ----------
async function getJSON(url, label) {
  if (window.__DATA && window.__DATA[url]) return JSON.parse(JSON.stringify(window.__DATA[url]));
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; const lt = $('#ldText'); if (lt) lt.textContent = `${label}: ${Math.round(n / 1024)} KB`; }
  const buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}
function prepBase(features) {
  const byName = new Map();
  for (const f of features) { const n = f.properties.name; if (!byName.has(n)) byName.set(n, []); byName.get(n).push(f); f.bounds = d3.geoBounds(f); }
  const names = [...byName.keys()].map(n => ({ n, tr: byName.get(n)[0].properties.tr || n })).sort((a, b) => a.tr.localeCompare(b.tr, 'tr'));
  return { features, byName, names, all: { type: 'FeatureCollection', features } };
}
let basesDirty = true;
function decodeArcs(t) {
  if (!t.transform) return t.arcs.map(a => a.map(q => [q[0], q[1]]));
  const [kx, ky] = t.transform.scale, [tx, ty] = t.transform.translate;
  return t.arcs.map(a => { let x = 0, y = 0; return a.map(q => { x += q[0]; y += q[1]; return [r4(x * kx + tx), r4(y * ky + ty)]; }); });
}
const r4 = x => Math.round(x * 1e4) / 1e4;
function mkTopo(t, obj) { return { objects: t.objects, obj, orig: decodeArcs(t), coast: new Set(t.coast || []), topo: null, base: null, stamp: null }; }
function buildBase(key) {
  const B = DATA.topos[key], ed = (P && P.borders && P.borders[key]) || {}, stamp = JSON.stringify(ed);
  if (B.base && B.stamp === stamp) return B.base;
  B.topo = { type: 'Topology', arcs: B.orig.map((a, i) => ed[i] ? ed[i].map(q => q.slice()) : a), objects: B.objects };
  const geoms = B.objects[B.obj].geometries;
  const feats = geoms.map(g => { const f = topojson.feature(B.topo, g); f.geometry = fixWinding(f.geometry); f.properties = g.properties; return f; });
  const b = prepBase(feats); b.geoms = geoms; b.key = key;
  b.arcGeoms = new Map(); const walk = (a, gi) => { if (typeof a === 'number') { const k = a < 0 ? ~a : a; if (!b.arcGeoms.has(k)) b.arcGeoms.set(k, new Set()); b.arcGeoms.get(k).add(gi); } else a.forEach(x => walk(x, gi)); };
  geoms.forEach((g, gi) => g.arcs && walk(g.arcs, gi));
  // lines to stroke as borders: edges two countries share, and one-country edges that are not a coast
  // (1914 coasts were pushed out into the sea to meet the real shore, so they are not borders; the shore itself is drawn from the land)
  b.lines2 = []; b.lines1 = [];
  for (const [a, set] of b.arcGeoms) {
    if (set.size === 1 && B.coast.has(a)) continue;
    const arc = B.topo.arcs[a]; let x0 = 180, x1 = -180, y0 = 90, y1 = -90; for (const q of arc) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    (set.size > 1 ? b.lines2 : b.lines1).push({ a, b: [[x0, y0], [x1, y1]] });
  }
  if (key.startsWith('m10')) for (const L of [b.lines2, b.lines1]) {
    const out = [];
    for (const e of L) {
      const arc = B.topo.arcs[e.a]; if (arc.length <= 200) { out.push(e); continue; }
      for (let i = 0; i < arc.length - 1; i += 199) { const c = arc.slice(i, i + 200); let x0 = 180, x1 = -180, y0 = 90, y1 = -90; for (const q of c) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } out.push({ a: e.a, c, b: [[x0, y0], [x1, y1]] }); }
    }
    L.length = 0; L.push(...out);
  }
  B.base = b; B.stamp = stamp; return b;
}
const bkey = k => k === '1914' || k === 'h1914' ? '1914' : k === '1910' || k === 'h1910' ? '1910' : 'modern';
const BASEMAPS = ['modern', '1914', '1910'], isHist = k => k === '1914' || k === '1910';
const getBase = k => buildBase(bkey(k));
const base = () => { if (basesDirty) { basesDirty = false; for (const k of BASEMAPS) if (DATA.topos[k]?.base) buildBase(k); } return getBase(P.basemap); };
const trName = n => (window.I18N && I18N.lang === 'en') ? n : ((base().byName.get(n)?.[0].properties.tr) || n);

// ---------- camera ----------
const BASE = 160;
const makeProj = (v, w, h) => d3.geoMercator().rotate([-v.lon, 0]).center([0, clamp(v.lat, -80, 80)]).scale(BASE * 2 ** v.zoom * Math.min(w, h) / 1080).translate([w / 2, h / 2]).precision(.5);
const wrapLon = d => ((d + 540) % 360 + 360) % 360 - 180;
const MAXPITCH = 55;
const normB = b => wrapLon(+b || 0);
const toM = k => [k.lon * Math.PI / 180, Math.log(Math.tan(Math.PI / 4 + clamp(k.lat, -85, 85) * Math.PI / 360)), 10 * 2 ** -k.zoom];
const fromM = q => ({ lon: q[0] * 180 / Math.PI, lat: (2 * Math.atan(Math.exp(q[1])) - Math.PI / 2) * 180 / Math.PI, zoom: -Math.log2(q[2] / 10) });
function camAt(t) {
  const k = P.camera;
  if (!k.length) return { lon: 30, lat: 40, zoom: 2.6, pitch: 0, bearing: 0 };
  if (t <= k[0].t) return { ...k[0] };
  if (t >= k[k.length - 1].t) return { ...k[k.length - 1] };
  let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m].t < t) lo = m; else hi = m; }
  const a = k[lo], b0 = k[hi], u = (t - a.t) / (b0.t - a.t || 1), b = { ...b0, lon: a.lon + wrapLon(b0.lon - a.lon) };
  const e = b.ease === 'linear' ? u : ease(u);
  const tilt = { pitch: lerp(a.pitch || 0, b.pitch || 0, e), bearing: (a.bearing || 0) + wrapLon((b.bearing || 0) - (a.bearing || 0)) * e };
  if (b.ease === 'fly') return { ...fromM(d3.interpolateZoom(toM(a), toM(b))(ease(u))), ...tilt };
  return { lon: lerp(a.lon, b.lon, e), lat: lerp(a.lat, b.lat, e), zoom: lerp(a.zoom, b.zoom, e), ...tilt };
}
const view = () => viewOverride || camAt(T);
const sortCam = () => P.camera.sort((a, b) => a.t - b.t);

// ---------- drawing helpers ----------
function vis(it, t) {
  if (t < it.start || t > it.end) return 0;
  let a = 1;
  if (it.fadeIn > 0) a = Math.min(a, (t - it.start) / it.fadeIn);
  if (it.fadeOut > 0) a = Math.min(a, (it.end - t) / it.fadeOut);
  return easeOut(a);
}
// whole-video fade from / to black (0..1 visibility)
function vfadeAt(t) { const f = P.vfade; if (!f) return 1; let a = 1; if (f.in > 0) a = Math.min(a, t / f.in); if (f.out > 0) a = Math.min(a, (P.duration - t) / f.out); return clamp(a); }
// apply fade-in/out to clips, keeping split pieces seamless (no dip where one piece continues the next)
function applyFades(list, fi, fo) {
  const all = allClips();
  const cont = (a, b) => a !== b && a.type === b.type && a.name === b.name && Math.abs(a.end - b.start) < .02;
  for (const c of list) {
    const len = c.end - c.start;
    c.fadeIn = all.some(p => cont(p, c)) ? 0 : r2(Math.min(fi, len / 2));
    c.fadeOut = all.some(n => cont(c, n)) ? 0 : r2(Math.min(fo, len / 2));
  }
}
const patCache = new Map();
function paint(ctx, color, pattern) {
  if (!pattern || pattern === 'solid') return color;
  const key = color + pattern; let c = patCache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 18; const x = c.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, 18, 18); x.strokeStyle = 'rgba(10,12,8,.5)'; x.fillStyle = 'rgba(10,12,8,.5)'; x.lineWidth = 4;
    if (pattern === 'hatch' || pattern === 'cross') for (const o of [-18, 0, 18]) { x.beginPath(); x.moveTo(o, 18); x.lineTo(o + 18, 0); x.stroke(); }
    if (pattern === 'cross') { x.lineWidth = 3; for (const o of [-18, 0, 18]) { x.beginPath(); x.moveTo(o, 0); x.lineTo(o + 18, 18); x.stroke(); } }
    if (pattern === 'dots') { x.beginPath(); x.arc(4.5, 4.5, 2.6, 0, 7); x.arc(13.5, 13.5, 2.6, 0, 7); x.fill(); }
    patCache.set(key, c);
  }
  return ctx.createPattern(c, 'repeat');
}
let grainTile = null;
function grain(ctx) {
  if (!grainTile) { grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 256; const g = grainTile.getContext('2d'); const id = g.createImageData(256, 256); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); }
  return ctx.createPattern(grainTile, 'repeat');
}
// a polygon whose edge was dragged across itself can come out "inside out" (covering the rest of the globe);
// turn such polygons the right way round so a country never fills the whole world
function fixWinding(g) {
  if (!g) return g;
  const fix = poly => d3.geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI ? poly.map(r => r.slice().reverse()) : poly;
  if (g.type === 'Polygon') return { ...g, coordinates: fix(g.coordinates) };
  if (g.type === 'MultiPolygon') return { ...g, coordinates: g.coordinates.map(fix) };
  return g;
}
function polyGeo(pts) {
  const ring = [...pts, pts[0]]; let g = { type: 'Polygon', coordinates: [ring] };
  if (d3.geoArea(g) > 2 * Math.PI) g = { type: 'Polygon', coordinates: [ring.slice().reverse()] };
  return g;
}
function catmull(P_, seg = 12) {
  if (P_.length < 3) return P_.slice();
  const out = [];
  for (let i = 0; i < P_.length - 1; i++) {
    const p0 = P_[i - 1] || P_[i], p1 = P_[i], p2 = P_[i + 1], p3 = P_[i + 2] || P_[i + 1];
    for (let j = 0; j < seg; j++) { const t = j / seg, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(d => .5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3))); }
  }
  out.push(P_[P_.length - 1]); return out;
}
function partial(pts, prog) {
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] * prog; const Q = [pts[0]]; let i = 1;
  while (i < pts.length && L[i] <= tot) Q.push(pts[i++]);
  if (i < pts.length && tot > L[i - 1]) { const u = (tot - L[i - 1]) / (L[i] - L[i - 1]); Q.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]); }
  return { Q, len: tot };
}
function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(' '); let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
    out.push(cur);
  }
  return out;
}
// shape animation (moving fronts)
function resamplePts(pts, n, closed) {
  const Q = closed ? [...pts, pts[0]] : pts, seg = []; let L = 0;
  for (let i = 1; i < Q.length; i++) { const d = Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); seg.push(d); L += d; }
  const out = [];
  for (let k = 0; k < n; k++) { let d = closed ? L * k / n : L * k / (n - 1), i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; } const u = seg[i] ? Math.min(1, d / seg[i]) : 0; out.push([lerp(Q[i][0], Q[i + 1][0], u), lerp(Q[i][1], Q[i + 1][1], u)]); }
  return out;
}
const sArea = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
// points along a polyline / ring at the given fractions (0..1) of its length. On a ring (an area) a point between two
// corners is put on the great-circle arc between them, which is how the map draws an area's edge, so it lies exactly on it.
function ptsAtFr(pts, fr, closed) {
  const gi = [];
  const Q = closed ? [...pts, pts[0]] : pts, cum = [0];
  for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const L = cum[cum.length - 1] || 1; let i = 0;
  return fr.map(f => {
    const d = f * L; while (i < Q.length - 2 && cum[i + 1] < d) i++; const s = cum[i + 1] - cum[i], u = s ? clamp((d - cum[i]) / s, 0, 1) : 0;
    if (u <= 0) return Q[i].slice(); if (u >= 1) return Q[i + 1].slice();
    if (closed) return (gi[i] || (gi[i] = d3.geoInterpolate(Q[i], Q[i + 1])))(u);
    return [lerp(Q[i][0], Q[i + 1][0], u), lerp(Q[i][1], Q[i + 1][1], u)];
  });
}
// where each corner sits along the outline (0..1)
function cornerFr(pts, closed) {
  const Q = closed ? [...pts, pts[0]] : pts, out = [0]; let L = 0;
  for (let i = 1; i < Q.length; i++) { L += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); out.push(L); }
  return out.slice(0, closed ? -1 : undefined).map(d => d / (L || 1));
}
// Two shapes with different point counts are matched by sampling both at the same places along their outlines. Every
// corner of both shapes is one of those places, so the in-between shape starts exactly as the first shape and ends exactly
// as the second (no tiny jump of the border when a key is reached).
const morphCache = new Map();   // keyed by the points themselves (they can be edited in place)
function morphPair(A, B, closed) {
  const key = (closed ? 'c' : 'o') + A.join(';') + '|' + B.join(';'); let r = morphCache.get(key); if (r) return r;
  let B2 = B;
  if (closed) {
    // turn B so its start and direction line up with A (as before: the best offset of evenly spaced points)
    const n = Math.max(A.length, B.length, 48), a = resamplePts(A, n, true); let b = resamplePts(B, n, true), rev = false;
    if (Math.sign(sArea(a)) !== Math.sign(sArea(b))) { b.reverse(); rev = true; }
    let best = 0, bd = Infinity; for (let o = 0; o < n; o++) { let d = 0; for (let i = 0; i < n; i += 3) { const q = b[(i + o) % n]; d += Math.hypot(a[i][0] - q[0], a[i][1] - q[1]); } if (d < bd) { bd = d; best = o; } }
    const R = rev ? [...B].reverse() : B, f0 = best / n, cf = cornerFr(R, true), start = ptsAtFr(R, [f0], true)[0];
    // re-walk B from that start point: the start, then its corners in order after it
    const order = cf.map((f, i) => [((f - f0) % 1 + 1) % 1, i]).sort((x, y) => x[0] - y[0]);
    B2 = [start, ...order.filter(([f]) => f > 1e-9).map(([, i]) => R[i])];
  }
  const fr = [...new Set([...cornerFr(A, closed), ...cornerFr(B2, closed)].map(f => Math.round(f * 1e6) / 1e6))];
  const n = Math.max(A.length, B.length, 48); for (let k = 0; k < n; k++) fr.push(Math.round((closed ? k / n : k / (n - 1)) * 1e6) / 1e6);
  const F = [...new Set(fr)].filter(f => f >= 0 && f <= 1 && !(closed && f >= 1)).sort((x, y) => x - y);
  r = { a: ptsAtFr(A, F, closed), b: ptsAtFr(B2, F, closed) }; if (morphCache.size > 64) morphCache.clear(); morphCache.set(key, r); return r;
}
function morph(A, B, u, closed) {
  if (A.length === B.length) return A.map((p, i) => [lerp(p[0], B[i][0], u), lerp(p[1], B[i][1], u)]);
  const { a, b } = morphPair(A, B, closed);
  return a.map((p, i) => [lerp(p[0], b[i][0], u), lerp(p[1], b[i][1], u)]);
}
function shapeAt(it, t, draw) {
  const S = it.shapes; if (!S || !S.length) return it.points;
  // for drawing, before the first / after the last key the shape keeps the exact outline the morph ended on (same points),
  // so the border doesn't twitch by a hair when the animation stops (two keys with different point counts are drawn
  // through extra points while they morph). Editing always gets the key's own points.
  const n = S.length, cl = it.type === 'area';
  if (t <= S[0].t) return draw && n > 1 && S[0].points.length !== S[1].points.length ? morphPair(S[0].points, S[1].points, cl).a : S[0].points;
  if (t >= S[n - 1].t) return draw && n > 1 && S[n - 2].points.length !== S[n - 1].points.length ? morphPair(S[n - 2].points, S[n - 1].points, cl).b : S[n - 1].points;
  let i = 0; while (t > S[i + 1].t) i++;
  const a = S[i], b = S[i + 1], u = (t - a.t) / ((b.t - a.t) || 1);
  return morph(a.points, b.points, it.shapeEase === 'linear' ? u : ease(u), it.type === 'area');
}
const shapeKfAt = (it, t) => it.shapes?.find(k => Math.abs(k.t - t) < .03);
// CapCut-style keyframes for placeable items: { t, lon/lat or x/y, ox/oy (portrait), s = scale, op = opacity }
const KEYED = new Set(['portrait', 'army', 'ship', 'label', 'marker', 'text', 'legend', 'image', 'fx']);
// effects (snow, rain, darken, flash, old film, physical map) can be keyframed too: opacity, and density where it has one
const isReliefFx = it => !!it && it.type === 'effect' && it.kind === 'relief';
const isEffect = it => !!it && it.type === 'effect';
const fxHasAm = it => isEffect(it) && it.kind !== 'relief';   // 'am' = density multiplier (100 % = the Yoğunluk slider)
const isKeyed = it => !!it && (KEYED.has(it.type) || isEffect(it));
const isMover = isKeyed;
const isMapAnch = it => !!it && (['portrait', 'army', 'ship', 'label', 'marker', 'fx'].includes(it.type) || (it.type === 'image' && it.anchor === 'map'));
const kfOf = it => (it && (isAudio(it) ? it.vk : isKeyed(it) ? it.keys : it.shapes)) || [];
const kfAtT = (it, t) => kfOf(it).find(k => Math.abs(k.t - t) < .03);
const KP = ['lon', 'lat', 'x', 'y', 'ox', 'oy', 's', 'op', 'vol', 'am', 'tlon', 'tlat', 'aim', 'rng'], POSK = KP;
const nz = (v, d) => isFinite(+v) && v !== '' && v != null ? +v : d;
const kdef = (it, k) => k === 's' || k === 'op' || k === 'vol' || k === 'am' ? nz(it[k], 1) : k === 'oy' ? nz(it[k], -250) : nz(it[k], 0);
function animAt(it, t) {
  const K = it.keys; if (!K || !K.length) return it;
  const accel = it.moveEase === 'accel' && K.length > 1;
  if (accel) { const t0 = K[0].t, t1 = K[K.length - 1].t; if (t > t0 && t < t1) t = t0 + ease((t - t0) / (t1 - t0)) * (t1 - t0); }   // whole trip: slow start, fast middle, slow stop
  let a = K[0], b = K[0];
  if (t >= K[K.length - 1].t) a = b = K[K.length - 1];
  else if (t > K[0].t) { let i = 0; while (t > K[i + 1].t) i++; a = K[i]; b = K[i + 1]; }
  const raw = a === b ? 0 : (t - a.t) / ((b.t - a.t) || 1), u = it.moveEase === 'linear' || accel ? raw : ease(raw);
  const o = Object.create(it); o.id = it.id;
  const flow = a !== b && K.length > 2 && ['smooth', 'accel'].includes(it.moveEase || 'smooth');
  if (flow) {   // keeps moving through the middle keys: slows down only at the first and last key
    const i = K.indexOf(a);
    for (const k of KP) {
      if (!K.some(q => k in q)) continue;
      const v = j => { const q = K[j]; return k in q ? q[k] : kdef(it, k); };
      const j0 = Math.max(0, i - 1), j1 = Math.min(K.length - 1, i + 2), vs = [];
      for (let j = j0; j <= j1; j++) { let x = v(j); if ((k === 'lon' || k === 'aim') && vs.length) x = vs[vs.length - 1] + wrapLon(x - vs[vs.length - 1]); vs.push(x); }
      const V = j => vs[j - j0];
      const tan = j => { if (accel && (j <= 0 || j >= K.length - 1)) { const jj = j <= 0 ? 0 : j - 1; return (V(jj + 1) - V(jj)) / ((K[jj + 1].t - K[jj].t) || 1); } if (j <= 0 || j >= K.length - 1) return 0; const h0 = K[j].t - K[j - 1].t, h1 = K[j + 1].t - K[j].t, d0 = (V(j) - V(j - 1)) / (h0 || 1), d1 = (V(j + 1) - V(j)) / (h1 || 1); return d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1); };
      const h = b.t - a.t, s = raw, s2 = s * s, s3 = s2 * s;
      o[k] = (2 * s3 - 3 * s2 + 1) * V(i) + (s3 - 2 * s2 + s) * h * tan(i) + (-2 * s3 + 3 * s2) * V(i + 1) + (s3 - s2) * h * tan(i + 1);
    }
    return o;
  }
  for (const k of KP) { if (!(k in a) && !(k in b)) continue; const va = k in a ? a[k] : kdef(it, k), vb = k in b ? b[k] : kdef(it, k); o[k] = lerp(va, vb, u); }
  if ('lon' in a && 'lon' in b) o.lon = a.lon + wrapLon(b.lon - a.lon) * u;
  if ('aim' in a && 'aim' in b) o.aim = a.aim + wrapLon(b.aim - a.aim) * u;
  return o;
}
const posAt = animAt;
function keyProps(it) { if (isEffect(it)) return fxHasAm(it) ? ['op', 'am'] : ['op']; const lk = it.type === 'fx' && it.kind === 'gunfire' && gunArmy(it), L = lk ? [] : isMapAnch(it) ? ['lon', 'lat'] : ['x', 'y']; if (it.type === 'portrait') L.push('ox', 'oy'); if (it.type === 'fx' && it.kind === 'gunfire') L.push(...(lk ? ['aim', 'rng'] : ['tlon', 'tlat'])); L.push('s', 'op'); if (it.type === 'fx') L.push('vol'); return L; }
function mkKey(it, t) {
  const p = animAt(it, t), k = { t: r2(t) };
  for (const q of keyProps(it)) { const v = kdef(p, q); k[q] = ['lon', 'lat', 'ox', 'oy', 'tlon', 'tlat'].includes(q) ? r2(v) : +v.toFixed(4); }
  return k;
}
// the object an edit should change: the key at the playhead (made if needed) when the item is animated, else the item itself
function editPos(it) {
  if (!it.keys?.length) return it;
  let k = kfAtT(it, T); if (!k) { k = mkKey(it, T); it.keys.push(k); it.keys.sort((a, b) => a.t - b.t); if (drag) tlStale = true; else buildTimeline(); updKeybar(); }
  return k;
}
function editPoints(it, create) {
  if (!it.shapes?.length) return it.points;
  let k = shapeKfAt(it, T);
  if (!k && create) { k = { t: r2(T), points: shapeAt(it, T).map(q => [r2(q[0]), r2(q[1])]) }; it.shapes.push(k); it.shapes.sort((a, b) => a.t - b.t); }
  return k ? k.points : shapeAt(it, T);
}
// physical relief (Natural Earth, equirectangular tiles 8x4)
const reliefCache = new Map();
function rTile(kind, i, j) {
  const name = `${kind}_${i}_${j}.jpg`; let im = reliefCache.get(name);
  if (!im) { im = new Image(); im.onload = () => { reliefVer++; dirty = true; }; im.src = (window.__RELIEF && window.__RELIEF[name]) || 'relief/' + name; reliefCache.set(name, im); }
  return im.complete && im.naturalWidth ? im : null;
}
let reliefVer = 0, geoVer = 0;
// ---------- 3D tilt (pitch) and rotation (bearing) ----------
// The ground is drawn flat, then laid onto a tilted plane seen by a perspective camera.
// Flat coords are the normal screen-sized map; "G" is that map turned by the bearing around the centre.
// screen ← G:  u = X·f / (f − Y·sinP),   v = Y·f·cosP / (f − Y·sinP)     (u, v, X, Y measured from the centre)
// G ← screen:  X = u·f·cosP / (v·sinP + f·cosP),   Y = f·v / (v·sinP + f·cosP)
function tiltOf(v, w, h) {
  const p = clamp(v.pitch || 0, 0, MAXPITCH) * Math.PI / 180, b = (v.bearing || 0) * Math.PI / 180;
  if (p < 1e-4 && Math.abs(b) < 1e-4) return null;
  return { s: Math.sin(p), c: Math.cos(p), sb: Math.sin(b), cb: Math.cos(b), f: 2 * h, w, h };
}
function tFwd(T, x, y) {
  const mx = x - T.w / 2, my = y - T.h / 2, gx = T.cb * mx - T.sb * my, gy = T.sb * mx + T.cb * my;
  const d = Math.max(T.f - gy * T.s, T.f * 1e-3);
  return [T.w / 2 + gx * T.f / d, T.h / 2 + gy * T.f * T.c / d];
}
function tInv(T, x, y) {
  const u = x - T.w / 2, v = y - T.h / 2, den = v * T.s + T.f * T.c; if (den <= 1e-6) return null;
  const gx = u * T.f * T.c / den, gy = T.f * v / den;
  return [T.w / 2 + T.cb * gx + T.sb * gy, T.h / 2 - T.sb * gx + T.cb * gy];
}
// a projection-like object for the tilted view: lon/lat ↔ screen, plus a stream for d3.geoPath
function tiltProj(pr, T) {
  if (!T) return pr;
  const f = ll => { const p = pr(ll); return p && tFwd(T, p[0], p[1]); };
  f.invert = xy => { const m = tInv(T, xy[0], xy[1]); return m && pr.invert(m); };
  f.scale = () => pr.scale(); f.rotate = () => pr.rotate(); f.translate = () => pr.translate(); f.tilt = T; f.flat = pr;
  f.stream = s => pr.stream({ point(x, y) { const q = tFwd(T, x, y); s.point(q[0], q[1]); }, lineStart() { s.lineStart(); }, lineEnd() { s.lineEnd(); }, polygonStart() { s.polygonStart(); }, polygonEnd() { s.polygonEnd(); }, sphere() { s.sphere && s.sphere(); } });
  return f;
}
const viewProj = (v, w, h) => tiltProj(makeProj(v, w, h), tiltOf(v, w, h));
// lays the flat ground image onto the screen in thin horizontal bands; within one band the perspective is affine
function warp(ctx, img, fw, fh, cx, cy, w, h, k, T, rows) {
  const { s, c, sb, cb, f } = T, band = 3, Hd = Math.ceil(h * k), Wd = Math.ceil(w * k);
  const p0 = rows ? Math.max(0, Math.floor(rows[0] * k / band) * band) : 0, p1 = rows ? Math.min(Hd, Math.ceil(rows[1] * k)) : Hd;
  ctx.save(); ctx.imageSmoothingQuality = 'medium';
  for (let py = p0; py < p1; py += band) {
    const v0 = py / k - h / 2, v1 = Math.min(py + band, Hd) / k - h / 2, vm = (v0 + v1) / 2;
    const den0 = v0 * s + f * c, den1 = v1 * s + f * c, denm = vm * s + f * c; if (den0 <= 0 || den1 <= 0) continue;
    const Y0 = f * v0 / den0, Y1 = f * v1 / den1, a = denm / (f * c), d = (v1 - v0) / (Y1 - Y0);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.save(); ctx.beginPath(); ctx.rect(0, py, Wd, Math.min(band, Hd - py)); ctx.clip();
    ctx.setTransform(k * a * cb, k * d * sb, -k * a * sb, k * d * cb, k * (w / 2 - a * (cb * cx - sb * cy)), k * (h / 2 + v0 - Y0 * d - d * (sb * cx + cb * cy)));
    ctx.drawImage(img, 0, 0, fw, fh); ctx.restore();
  }
  ctx.restore();
}
let tiltHit = null; // how editor hit-testing maps the pointer into the flat ground image
const flatPt = (x, y) => { if (!tiltHit) return [x, y]; const m = tInv(tiltHit.T, x, y); return m ? [m[0] + tiltHit.ox, m[1] + tiltHit.oy] : [-1e6, -1e6]; };
// visible [lonW, latS, lonE, latN] of a view. projection.invert wraps longitudes past ±180°, which at low zoom
// made the left edge look like it was east of the right edge; measure from where longitude 0 lands instead.
function viewBounds(pr, w, h, m = 0) {
  const tx = pr.translate()[0], lonC = -pr.rotate()[0], dpp = 180 / (Math.PI * pr.scale());
  const n = pr.invert([tx, -m]), s = pr.invert([tx, h + m]);
  return [lonC - (tx + m) * dpp, s ? s[1] : -90, lonC + (w - tx + m) * dpp, n ? n[1] : 90];
}
// ---------- relief detail from real elevation data ----------
// The embedded relief images have about 30 pixels per degree, so close up they get blurry and blocky. When the browser is
// online, real elevation tiles for the area on screen (AWS Terrain Tiles: SRTM, GMTED, ETOPO1; 256 px Web Mercator tiles,
// CORS-enabled, free) are turned into a crisp hillshade and laid over the relief with "overlay". Far out (where the embedded
// images are sharp enough) nothing changes and nothing is downloaded; offline or with the option off nothing changes either.
const DEM = new Map();          // 'z/x/y' -> { st: 'load' | 'ok' | 'err', c: hillshade canvas, used: last use }
const DEM_Q = [];               // waiting downloads
let demActive = 0, demErrs = 0, demOffUntil = 0, demBumpT = null, demLock = false, demMiss = 0;   // demMiss: tiles an export wanted but did not have
const DEM_MAXZ = 11, DEM_CAP = 900, DEM_PAR = 8, DEM_MAG0 = 1.3, DEM_MAG1 = 2.4;
const demOn = () => P && P.theme.reliefDetail !== false;
const demURL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const demAlpha = ppd => clamp((ppd / 30 - DEM_MAG0) / (DEM_MAG1 - DEM_MAG0));   // 30 = pixels per degree of the embedded images
const demZ = ppd => clamp(Math.floor(Math.log2(ppd * 360 / 256)), 1, DEM_MAXZ);  // tile pixel ≈ screen pixel (never finer)
const lon2x = (lon, n) => (lon + 180) / 360 * n;
const lat2y = (lat, n) => { const r = clamp(lat, -85.05, 85.05) * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
const y2lat = (y, n) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
// elevation tile (terrarium PNG) -> hillshade picture: 50 % grey where flat, lighter / darker on slopes lit from the north-west.
// The outermost pixels need the neighbouring tile's elevations; until that tile is here they use one-sided slopes, and when
// it arrives demSeam() redraws just those edge pixels, so no line shows where two tiles meet.
const DEM_L = [-.5, .5, Math.SQRT1_2];   // light from the north-west, 45° high
const demEx = z => clamp(1 + (11 - z) * .12, 1, 1.8);   // a little more relief when seen from further away
const demMpp = (z, py) => { const n = 2 ** z; return 40075016.686 * Math.cos(y2lat(py + .5, n * 256) * Math.PI / 180) / (n * 256); };
// grey value for one pixel from its own height c and its 4 neighbours (null = unknown: one-sided slope)
function demPix(c, w, e, n, s, mpp, ex) {
  const gx = (e != null && w != null) ? (e - w) / (2 * mpp) : e != null ? (e - c) / mpp : w != null ? (c - w) / mpp : 0;
  const gy = (n != null && s != null) ? (n - s) / (2 * mpp) : n != null ? (n - c) / mpp : s != null ? (c - s) / mpp : 0;
  const ax = gx * ex, ay = gy * ex, sh = (-ax * DEM_L[0] - ay * DEM_L[1] + DEM_L[2]) / Math.hypot(ax, ay, 1);
  return clamp(.5 + (sh - DEM_L[2]) * 1.15) * 255;
}
function demShade(bmp, z, ty, t) {
  const S = 256, c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const id = x.getImageData(0, 0, S, S), d = id.data, e = new Float32Array(S * S), ex = demEx(z);
  for (let i = 0, j = 0; i < e.length; i++, j += 4) { const v = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768; e[i] = v > 0 ? v : 0; }   // sea and lakes: flat
  for (let r = 0; r < S; r++) {
    const mpp = demMpp(z, ty * S + r);
    for (let q = 0; q < S; q++) {
      const i = r * S + q, v = demPix(e[i], q > 0 ? e[i - 1] : null, q < S - 1 ? e[i + 1] : null, r > 0 ? e[i - S] : null, r < S - 1 ? e[i + S] : null, mpp, ex), o = i * 4;
      d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
  }
  x.putImageData(id, 0, 0);
  // keep the two outer rows / columns of heights (8 KB) for fixing the edges later
  const row = r => e.slice(r * S, r * S + S), col = q => { const a = new Float32Array(S); for (let r = 0; r < S; r++) a[r] = e[r * S + q]; return a; };
  t.edge = { n0: row(0), n1: row(1), s0: row(S - 1), s1: row(S - 2), w0: col(0), w1: col(1), e0: col(S - 1), e1: col(S - 2) };
  t.c = c; t.ctx = x;
}
// redraw the edge pixels of tile (z,x,y) that touch loaded neighbours
function demSeam(z, x, y) {
  const n = 2 ** z, S = 256, t = DEM.get(z + '/' + x + '/' + y); if (!t || t.st !== 'ok' || !t.edge) return;
  const nb = (dx, dy) => { const yy = y + dy; if (yy < 0 || yy >= n) return null; const o = DEM.get(z + '/' + (((x + dx) % n + n) % n) + '/' + yy); return o && o.st === 'ok' && o.edge ? o.edge : null; };
  const E = t.edge, W = nb(-1, 0), Ea = nb(1, 0), N = nb(0, -1), So = nb(0, 1), ex = demEx(z), py0 = y * S;
  const strip = (len, f) => { const im = new ImageData(len === 'v' ? 1 : S, len === 'v' ? S : 1), dd = im.data; for (let i = 0; i < S; i++) { const v = f(i); dd[i * 4] = dd[i * 4 + 1] = dd[i * 4 + 2] = v; dd[i * 4 + 3] = 255; } return im; };
  if (W) t.ctx.putImageData(strip('v', r => demPix(E.w0[r], W.e0[r], E.w1[r], r > 0 ? E.w0[r - 1] : N ? N.s0[0] : null, r < S - 1 ? E.w0[r + 1] : So ? So.n0[0] : null, demMpp(z, py0 + r), ex)), 0, 0);
  if (Ea) t.ctx.putImageData(strip('v', r => demPix(E.e0[r], E.e1[r], Ea.w0[r], r > 0 ? E.e0[r - 1] : N ? N.s0[S - 1] : null, r < S - 1 ? E.e0[r + 1] : So ? So.n0[S - 1] : null, demMpp(z, py0 + r), ex)), S - 1, 0);
  const mN = demMpp(z, py0), mS = demMpp(z, py0 + S - 1);
  if (N) t.ctx.putImageData(strip('h', q => demPix(E.n0[q], q > 0 ? E.n0[q - 1] : W ? W.n0[S - 1] : null, q < S - 1 ? E.n0[q + 1] : Ea ? Ea.n0[0] : null, N.s0[q], E.n1[q], mN, ex)), 0, 0);
  if (So) t.ctx.putImageData(strip('h', q => demPix(E.s0[q], q > 0 ? E.s0[q - 1] : W ? W.s0[S - 1] : null, q < S - 1 ? E.s0[q + 1] : Ea ? Ea.s0[0] : null, E.s1[q], So.n0[q], mS, ex)), 0, S - 1);
}
// new tiles arrived: cut the relief again (but never in the middle of an export: wait until it is done)
function demBump() { if (demBumpT) return; demBumpT = setTimeout(() => { demBumpT = null; if (demLock) { demBump(); return; } reliefVer++; dirty = true; }, 250); }
function demPump() {
  while (demActive < DEM_PAR && DEM_Q.length) {
    const k = DEM_Q.shift(), t = DEM.get(k); if (!t || t.st !== 'load') continue;
    if (Date.now() < demOffUntil) { t.st = 'err'; t.at = Date.now(); continue; }   // offline: give up on it for now
    demActive++; const [z, x, y] = k.split('/').map(Number);
    t.p = fetch(demURL(z, x, y), { mode: 'cors' }).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => createImageBitmap(b))
      .then(bmp => { demShade(bmp, z, y, t); bmp.close?.(); t.st = 'ok'; demErrs = 0; const n = 2 ** z; demSeam(z, x, y); for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (y + dy >= 0 && y + dy < n) demSeam(z, ((x + dx) % n + n) % n, y + dy); demBump(); })
      .catch(() => { t.st = 'err'; t.at = Date.now(); if (++demErrs >= 4) { demOffUntil = Date.now() + 60000; demErrs = 0; } })
      .finally(() => { demActive--; demPump(); });
  }
}
function demGet(z, x, y, ask) {
  const k = z + '/' + x + '/' + y; let t = DEM.get(k);
  if (t && t.st === 'err' && ask && Date.now() - t.at > 60000) { DEM.delete(k); t = null; }   // try a failed tile again later
  if (!t) {
    if (!ask || Date.now() < demOffUntil || navigator.onLine === false) return null;
    t = { st: 'load' }; DEM.set(k, t); DEM_Q.push(k); demPump();
    if (DEM.size > DEM_CAP) { const old = [...DEM.entries()].filter(([, v]) => v.st === 'ok').sort((a, b) => (a[1].used || 0) - (b[1].used || 0)); for (let i = 0; i < old.length && DEM.size > DEM_CAP; i++) DEM.delete(old[i][0]); }
  }
  if (t.st !== 'ok') return null; t.used = performance.now(); return t.c;
}
// which tiles a cut of the relief needs: [z, x0, x1, y0, y1] (x may run past the date line; wrap with mod)
function demRange(pr, w, h) {
  const ppd = pr.scale() * Math.PI / 180; if (demAlpha(ppd) <= 0) return null;
  const z = demZ(ppd), n = 2 ** z, vb = viewBounds(pr, w, h), latN = Math.min(85.05, vb[3]), latS = Math.max(-85.05, vb[1]); if (latN <= latS) return null;
  return [z, Math.floor(lon2x(vb[0], n)), Math.floor(lon2x(vb[2], n) - 1e-9), Math.max(0, Math.floor(lat2y(latN, n))), Math.min(n - 1, Math.floor(lat2y(latS, n) - 1e-9))];
}
// lays the hillshade over a freshly cut relief picture (same canvas and transform as reliefBitmap)
function demDetail(ctx, pr, w, h, k) {
  if (!demOn()) return;
  const R = demRange(pr, w, h); if (!R) return;
  const [z, x0, x1, y0, y1] = R, n = 2 ** z, a = demAlpha(pr.scale() * Math.PI / 180); if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return;
  const lonC = -pr.rotate()[0], ppd = pr.scale() * Math.PI / 180, tx = pr.translate()[0];
  // tile edges land on whole device pixels, so neighbouring tiles meet exactly and can be blended one by one
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'overlay'; ctx.imageSmoothingQuality = 'high';
  for (let ty = y0; ty <= y1; ty++) for (let tx0 = x0; tx0 <= x1; tx0++) {
    const xx = ((tx0 % n) + n) % n;
    const lonW = tx0 / n * 360 - 180, lonE = (tx0 + 1) / n * 360 - 180, latN = y2lat(ty, n), latS = y2lat(ty + 1, n);
    const X0 = Math.round((tx + (lonW - lonC) * ppd) * k), X1 = Math.round((tx + (lonE - lonC) * ppd) * k);
    const Y0 = Math.round(pr([lonC, latN])[1] * k), Y1 = Math.round(pr([lonC, latS])[1] * k);
    if (X1 <= 0 || Y1 <= 0 || X0 >= ctx.canvas.width || Y0 >= ctx.canvas.height) continue;
    let im = demGet(z, xx, ty, !demLock), sx = 0, sy = 0, sw = 256; if (!im && demLock) demMiss++;
    // not here (yet): use a coarser tile that is, so the detail does not have holes while loading
    for (let up = 1; !im && up <= 3 && z - up >= 1; up++) { const f = 2 ** up, p = demGet(z - up, Math.floor(xx / f), Math.floor(ty / f), false); if (p) { im = p; sw = 256 / f; sx = (xx % f) * sw; sy = (ty % f) * sw; } }
    if (im) ctx.drawImage(im, sx, sy, sw, sw, X0, Y0, X1 - X0, Y1 - Y0);
  }
  ctx.restore();
}
// before an export: download exactly the tiles the export will use, so the video does not change while it is being made.
// It replays what reliefFast does frame by frame (when it cuts a new relief picture, for which area and scale), so nothing
// is fetched that the video never shows. k = export pixels per project pixel.
async function demPrefetch(times, onp, k = 1) {
  if (!demOn() || navigator.onLine === false) return;
  const th = theme(), w = W(), h = H(), need = new Set(); let R = null;
  const add = (pr, ww, hh) => { const Rg = demRange(pr, ww, hh); if (!Rg) return; const [z, xa, xb, ya, yb] = Rg, n = 2 ** z; if ((xb - xa + 1) * (yb - ya + 1) > 400) return; for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) need.add(z + '/' + (((x % n) + n) % n) + '/' + y); };
  for (const t of times) {
    if (reliefState(th, t).a <= 0) { continue; }
    const v = camAt(t), T = tiltOf(v, w, h); let fw = w, fh = h, pr = makeProj(v, w, h), kk = k;
    if (T) {   // the tilted ground is drawn on a larger flat picture (same numbers as render)
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [sx, sy] of [[0, 0], [w, 0], [0, h], [w, h]]) { const m = tInv(T, sx, sy); if (!m) continue; x0 = Math.min(x0, m[0]); y0 = Math.min(y0, m[1]); x1 = Math.max(x1, m[0]); y1 = Math.max(y1, m[1]); }
      x0 = Math.floor(x0 - 24); y0 = Math.floor(y0 - 24); x1 = Math.ceil(x1 + 24); y1 = Math.ceil(y1 + 24); fw = x1 - x0; fh = y1 - y0;
      kk = Math.min(k, Math.sqrt(2.2e7 / (fw * fh))); pr = makeProj(v, w, h).translate([w / 2 - x0, h / 2 - y0]);
    }
    // --- the same decisions as reliefFast ---
    const sc = pr.scale(), ppd = sc * Math.PI / 180, lonC = -pr.rotate()[0], [tx, ty] = pr.translate(), cen = pr.invert([tx, ty]);
    if (!cen) { add(pr, fw, fh); continue; }
    const mC = mercY(cen[1]);
    const place = R => { const f = sc / R.s0; return { f, dx: tx + wrapLon(R.lonR - lonC) * ppd - R.txR * f, dy: ty + sc * (mC - R.mR) - R.tyR * f }; };
    let q = R && R.k === kk && place(R);
    const ok = q && q.f > .8 && q.f < 1.25 && q.dx <= 0 && q.dy <= 0 && q.dx + R.wr * q.f >= fw && q.dy + R.hr * q.f >= fh;
    if (ok) continue;
    let m = .45; while (m > .08 && (fw * (1 + 2 * m)) * (fh * (1 + 2 * m)) * kk * kk > 2.6e7) m -= .05;
    if (m <= .08) { add(pr, fw, fh); R = null; continue; }
    const wr = fw * (1 + 2 * m), hr = fh * (1 + 2 * m), txR = tx + m * fw, tyR = ty + m * fh;
    const prR = d3.geoMercator().rotate([-lonC, 0]).center([0, cen[1]]).scale(sc).translate([txR, tyR]);
    R = { k: kk, s0: sc, lonR: lonC, mR: mC, txR, tyR, wr, hr }; add(prR, wr, hr);
    if (need.size > 900) break;
  }
  const keys = [...need].filter(k => DEM.get(k)?.st !== 'ok'); if (!keys.length) return 0;
  let done = 0; const total = keys.length, t0 = performance.now();
  const ps = keys.map(k => { const [z, x, y] = k.split('/').map(Number); demGet(z, x, y, true); const t = DEM.get(k); return t ? new Promise(r => { const chk = () => (t.st !== 'load' ? r() : setTimeout(chk, 50)); chk(); }).then(() => { done++; onp && onp(done, total); }) : Promise.resolve(); });
  // never wait forever: after 60 s the export goes on with what has arrived
  await Promise.race([Promise.all(ps), new Promise(r => setTimeout(r, 60000))]);
  if (!demLock) { if (demBumpT) { clearTimeout(demBumpT); demBumpT = null; } reliefVer++; }
  return performance.now() - t0;
}
// draws relief tiles for the current view into canvas c (device pixels ow x oh, scale k)
function reliefBitmap(c, pr, w, h, kind, k) {
  const vb = viewBounds(pr, w, h), lonC = -pr.rotate()[0], ppd = pr.scale() * Math.PI / 180;
  const latT = Math.min(85, vb[3]), latB = Math.max(-85, vb[1]);
  const step = clamp(48 / ppd, .02, 5);
  c = layer(c, Math.ceil(w * k), Math.ceil(h * k)); const ctx = c.getContext('2d'); ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingQuality = 'medium';
  if (latT <= latB) return c;
  for (let i = 0; i < 8; i++) for (const off of [-360, 0, 360]) {
    const tL = -180 + i * 45 + off; if (tL + 45 <= vb[0] || tL >= vb[2]) continue;
    const x0 = pr.translate()[0] + (tL - lonC) * ppd, x1 = x0 + 45 * ppd;
    const vx0 = Math.max(x0, -2), vx1 = Math.min(x1, w + 2); if (vx1 <= vx0) continue;
    for (let j = Math.max(0, Math.floor((90 - latT) / 45)); j <= Math.min(3, Math.floor((90 - latB) / 45 - 1e-9)); j++) {
      const im = rTile(kind, i, j); if (!im) continue; const S = im.naturalWidth;
      const tTop = 90 - j * 45, tBot = tTop - 45;
      const sx0 = (vx0 - x0) / (x1 - x0) * S, sx1 = (vx1 - x0) / (x1 - x0) * S;
      const a = Math.min(tTop, latT + step, 85), b = Math.max(tBot, latB - step, -85);
      for (let la = a; la > b + 1e-9; la -= step) {
        const lb = Math.max(la - step, b), y0 = pr([lonC, la])[1], y1 = pr([lonC, lb])[1];
        ctx.drawImage(im, sx0, (tTop - la) / 45 * S, sx1 - sx0, (la - lb) / 45 * S, vx0, y0, vx1 - vx0, y1 - y0 + 1.2);
      }
    }
  }
  demDetail(ctx, pr, w, h, k);
  return c;
}
const put = (ctx, c) => { const k = ctx.getTransform().a || 1; ctx.drawImage(c, 0, 0, c.width / k, c.height / k); };
// Relief for a moving camera: re-cutting the relief tiles every frame was the slowest part of a 3D move (and made it stutter).
// Instead the relief is cut once for a wider area around the view, in Mercator, and each frame only slides / scales that
// picture (Mercator turns panning into a shift and zooming into a scale). It is cut again when the view leaves that area
// or the zoom has changed too much.
const mercY = la => Math.log(Math.tan(Math.PI / 4 + clamp(la, -85, 85) * Math.PI / 360));
function reliefFast(C, pr, w, h, kind, k) {
  const s = pr.scale(), ppd = s * Math.PI / 180, lonC = -pr.rotate()[0], [tx, ty] = pr.translate(), cen = pr.invert([tx, ty]);
  if (!cen) return reliefBitmap(C.relief, pr, w, h, kind, k);
  const mC = mercY(cen[1]);
  let R = C.rc;
  const place = R => { const f = s / R.s0; return { f, dx: tx + wrapLon(R.lonR - lonC) * ppd - R.txR * f, dy: ty + s * (mC - R.mR) - R.tyR * f }; };
  let q = R && R.kind === kind && R.ver === reliefVer && R.k === k && place(R);
  const ok = q && q.f > .8 && q.f < 1.25 && q.dx <= 0 && q.dy <= 0 && q.dx + R.wr * q.f >= w && q.dy + R.hr * q.f >= h;
  if (!ok) {
    let m = .45; while (m > .08 && (w * (1 + 2 * m)) * (h * (1 + 2 * m)) * k * k > 2.6e7) m -= .05;
    if (m <= .08) return reliefBitmap(C.relief, pr, w, h, kind, k);   // too big to keep a wider copy: cut it for this frame only
    const wr = w * (1 + 2 * m), hr = h * (1 + 2 * m), txR = tx + m * w, tyR = ty + m * h;
    const prR = d3.geoMercator().rotate([-lonC, 0]).center([0, cen[1]]).scale(s).translate([txR, tyR]);
    R = C.rc = { c: reliefBitmap(C.rc?.c, prR, wr, hr, kind, k), kind, ver: reliefVer, k, s0: s, lonR: lonC, mR: mC, txR, tyR, wr, hr };
    q = place(R);
  }
  const c = layer(C.relief, Math.ceil(w * k - 1e-6), Math.ceil(h * k - 1e-6)), x = c.getContext('2d');
  x.setTransform(k, 0, 0, k, 0, 0); x.imageSmoothingQuality = 'medium';
  x.drawImage(R.c, q.dx, q.dy, R.c.width / k * q.f, R.c.height / k * q.f);
  return c;
}
function blit(ctx, c, w, h, alpha = 1, blend = 'source-over') { if (!c || alpha <= 0) return; ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = blend; put(ctx, c); ctx.restore(); }
function layer(c, ow, oh) {
  if (!c) c = document.createElement('canvas');
  if (c.width !== ow || c.height !== oh) { c.width = ow; c.height = oh; }
  const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, ow, oh); return c;
}
const reliefState = (th, t) => {
  const on = th.relief && th.relief !== 'none'; let a = on ? (th.reliefOpacity ?? .8) : 0, best = null, bestA = -1;
  for (const it of P.items) if (isReliefFx(it)) {
    const ai = vis(it, t) * (it.amount ?? .8) * clamp(nz(animAt(it, t).op, 1));   // keyframed opacity (Dönüşüm)
    a += ai; if (ai > bestA) { bestA = ai; best = it; }
  }
  if (on || !best) return { kind: on ? th.relief : 'shade', a: Math.min(1, a), top: on ? !!th.reliefTop : true, blend: on ? (th.reliefBlend || 'soft-light') : 'soft-light' };
  // project relief off: the effect brings its own look (shaded relief or coloured physical map)
  const col = best.style === 'color';
  return { kind: col ? 'color' : 'shade', a: Math.min(1, a), top: col ? !!best.top : true, blend: col ? (best.blend || 'source-over') : (best.blend || 'soft-light') };
};
const imgCache = new Map();
function img(src) {
  if (!src) return null;
  if (src.startsWith('media:')) { const m = MEDIA.get(src.slice(6)); if (!m?.url) return null; src = m.url; }
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.onload = () => { dirty = true; }; im.src = src; imgCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}

// ---------- clouds ----------
// Pictures: "Clouds with Transparency" by WickedInsignia (OpenGameArt, CC0); cropped, whitened and shrunk for Pulsar.
// Each cloud belongs to the map: it floats over a fixed spot (plus wind drift) at a height above the ground and is drawn
// with the same perspective camera as the tilted map, so it moves exactly with the map, with real depth (parallax).
// Where clouds are comes from a hash of a grid cell, never from Math.random, so every frame of the preview and the
// export agrees and nothing jumps. Clouds that grow too big, get too close to the camera or too small fade smoothly.
const CLOUD_DEF = { on: true, mode: '3d', clear: .5, density: .45, size: 1, opacity: .85, height: .6, windDir: 90, windSpeed: .25, shadow: .35, color: '#ffffff', seed: 1 };
function fixClouds(c) {
  const o = { ...CLOUD_DEF, ...(c && typeof c === 'object' ? c : {}) };
  o.on = !!o.on; o.mode = o.mode === 'always' ? 'always' : '3d';
  for (const [k, a, b] of [['clear', 0, 1], ['density', 0, 1], ['size', .3, 3], ['opacity', 0, 1], ['height', 0, 1.5], ['windSpeed', 0, 1], ['shadow', 0, 1]]) o[k] = clamp(isFinite(+o[k]) ? +o[k] : CLOUD_DEF[k], a, b);
  o.windDir = (((+o.windDir || 0) % 360) + 360) % 360; o.seed = Math.round(+o.seed) || 1;
  if (!/^#[0-9a-f]{6}$/i.test(o.color || '')) o.color = '#ffffff';
  return o;
}
const CLOUD_IMGS = Object.keys(window.__CLOUDS || {}).sort();
const cloudSrc = new Map(), cloudSets = new Map();
// one picture, tinted: a chain of ever smaller copies (so a small cloud is drawn from a copy near its own size and does not
// shimmer), and a soft dark shadow
function cloudSet(i, color) {
  const name = CLOUD_IMGS[i], key = name + color; let S = cloudSets.get(key); if (S) return S;
  for (const kk of [...cloudSets.keys()]) if (!kk.endsWith(color)) cloudSets.delete(kk);
  let im = cloudSrc.get(name);
  if (!im) { im = new Image(); im.onload = () => { dirty = true; }; im.src = window.__CLOUDS[name]; cloudSrc.set(name, im); }
  if (!(im.complete && im.naturalWidth)) return null;
  const lv = []; let w = im.naturalWidth, h = im.naturalHeight, src = im;
  for (;;) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    lv.push(c); if (c.width <= 24) break; src = c; w /= 2; h /= 2;
  }
  if (color.toLowerCase() !== '#ffffff') for (const c of lv) {
    const a = document.createElement('canvas'); a.width = c.width; a.height = c.height; a.getContext('2d').drawImage(c, 0, 0);
    const x = c.getContext('2d'); x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(a, 0, 0); x.globalCompositeOperation = 'source-over';
  }
  const sh = document.createElement('canvas'); sh.width = 128; sh.height = Math.max(1, Math.round(128 * im.naturalHeight / im.naturalWidth));
  { const x = sh.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(lv[lv.length - 1], 0, 0, sh.width, sh.height); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#000'; x.fillRect(0, 0, sh.width, sh.height); }
  S = { lv, sh, ar: im.naturalHeight / im.naturalWidth }; cloudSets.set(key, S); return S;
}
function hash3(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x632be5ab, 0x165667b1) ^ Math.imul((c | 0) + 0x9e3779b9, 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
const OCT_KM = [40, 120, 360, 1080, 3240];   // cloud families from small puffs to huge fields; each is seen at the zooms where it suits
// draws shadows and clouds for view v. T is the 3D camera of render() (null when flat).
function drawClouds(ctx, w, h, t, v, pr, T) {
  const cl = P.clouds; if (!cl || !cl.on || cl.density <= 0 || cl.opacity <= 0 || !CLOUD_IMGS.length) return;
  const m3 = cl.mode === 'always' ? 1 : ease(ramp(clamp(v.pitch || 0, 0, MAXPITCH), 3, 20)); if (m3 <= .002) return;
  const k = ctx.getTransform().a || 1, cam = T || { s: 0, c: 1, sb: 0, cb: 1, f: 2 * h };
  const { s: sp, c: cp, sb, cb, f } = cam, bear = Math.atan2(sb, cb);
  const sc = pr.scale(), cen = pr.invert([w / 2, h / 2]); if (!cen) return;
  const XC = cen[0] * Math.PI / 180, YC = mercY(cen[1]);
  // wind: blows toward windDir (0 = north, clockwise); 0..1 → 0..60 km per video second
  const wv = cl.windSpeed * 60 / 6371 * t, wd = cl.windDir * Math.PI / 180, dX = Math.sin(wd) * wv, dY = Math.cos(wd) * wv;
  const sy = .35 + .65 * cp, list = [];
  for (let o = 0; o < OCT_KM.length; o++) {
    const Lr = OCT_KM[o] * cl.size / 6371, Lp = Lr * sc;
    if (Lp < .045 * h || Lp > 8 * h) continue;   // such clouds are always fully faded at this zoom
    const Zmax = cl.height * Lp * 1.35;
    // ground area under the screen, for the ground and for the highest clouds of this family
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const Z of [0, Zmax]) for (const [u, vv] of [[-w / 2, -h / 2], [w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2]]) {
      const den = cp * f + vv * sp; if (den <= 1e-6) continue;
      const gy = (vv * (f - Z * cp) + Z * sp * f) / den, D = f - gy * sp - Z * cp; if (D <= 1e-6) continue;
      const gx = u * D / f, mx = cb * gx + sb * gy, my = -sb * gx + cb * gy;
      x0 = Math.min(x0, mx); x1 = Math.max(x1, mx); y0 = Math.min(y0, my); y1 = Math.max(y1, my);
    }
    if (!(x1 > x0)) continue;
    const pad = Lp * 1.2; x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    const N = Math.max(1, Math.round(2 * Math.PI / Lr)), LrX = 2 * Math.PI / N;   // whole number of cells around the globe
    const i0 = Math.floor((XC + x0 / sc - dX) / LrX), i1 = Math.floor((XC + x1 / sc - dX) / LrX);
    const j0 = Math.floor((YC - y1 / sc - dY) / Lr), j1 = Math.floor((YC - y0 / sc - dY) / Lr);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 40000) continue;
    const base = o * 7919 + cl.seed * 104729;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ii = ((i % N) + N) % N, R = n => hash3(ii, j, base + n * 31);
      if (R(0) >= cl.density * .55) continue;
      const X = (i + .1 + .8 * R(1)) * LrX + dX, Y = (j + .1 + .8 * R(2)) * Lr + dY;
      const mx = (X - XC) * sc, my = -(Y - YC) * sc;
      const rad = Lp * (.45 + .45 * R(3)), Z = cl.height * Lp * (.9 + .45 * R(4));
      const gx = cb * mx - sb * my, gy = sb * mx + cb * my, D = f - gy * sp - Z * cp; if (D < f * .1) continue;
      const q = f / D, u = gx * q, vv = (gy * cp - Z * sp) * q, size = rad * q;
      let a = cl.opacity * m3 * (.85 + .15 * R(5)) * ramp(size, .06 * h, .16 * h) * (1 - ramp(size, .5 * h, 1 * h)) * ramp(D, f * .1, f * .3);
      a *= 1 - cl.clear * (1 - ramp(Math.hypot(u, vv * 1.4), .22 * h, .62 * h));   // keep the middle of the picture clear
      if (a < .01) continue;
      const img = Math.floor(R(6) * CLOUD_IMGS.length) % CLOUD_IMGS.length, rot = R(7) * Math.PI * 2;
      const S = cloudSet(img, cl.color); if (!S) continue;
      const ext = size * Math.max(1, S.ar);
      if (u + ext < -w / 2 || u - ext > w / 2 || vv + ext < -h / 2 || vv - ext > h / 2) { if (!(cl.shadow > 0)) continue; }
      list.push({ D, u, v: vv, size, rad, a, S, rot, mx, my, Z });
    }
  }
  if (!list.length) return;
  ctx.save(); ctx.imageSmoothingQuality = 'medium';
  // shadows, lying on the ground: sun from the north-west, so each shadow falls south-east of its cloud
  if (cl.shadow > 0) for (const c of list) {
    const smx = c.mx + c.Z * .35, smy = c.my + c.Z * .35, gx = cb * smx - sb * smy, gy = sb * smx + cb * smy, D0 = f - gy * sp; if (D0 < f * .1) continue;
    const u = gx * f / D0, vv = gy * cp * f / D0, ext = c.rad * f / D0 * 1.5;
    if (u + ext < -w / 2 || u - ext > w / 2 || vv + ext < -h / 2 || vv - ext > h / 2) continue;
    // the ground plane's local stretch at that spot (exact perspective, linearised over the shadow)
    const j11 = f / D0, j12 = gx * f * sp / (D0 * D0), j22 = f * f * cp / (D0 * D0), th = c.rot + bear, ct = Math.cos(th), st = Math.sin(th);
    ctx.globalAlpha = cl.shadow * c.a * .55;
    ctx.setTransform(k * (j11 * ct + j12 * st), k * (j22 * st), k * (-j11 * st + j12 * ct), k * (j22 * ct), k * (w / 2 + u), k * (h / 2 + vv));
    ctx.drawImage(c.S.sh, -c.rad, -c.rad * c.S.ar, 2 * c.rad, 2 * c.rad * c.S.ar);
  }
  list.sort((a, b) => b.D - a.D);   // far clouds first
  for (const c of list) {
    const ext = c.size * Math.max(1, c.S.ar); if (c.u + ext < -w / 2 || c.u - ext > w / 2 || c.v + ext < -h / 2 || c.v - ext > h / 2) continue;
    const need = 2 * c.size * k, lv = c.S.lv; let L = lv[0]; for (let i = lv.length - 1; i >= 0; i--) if (lv[i].width >= need) { L = lv[i]; break; }
    const th = c.rot + bear, ct = Math.cos(th), st = Math.sin(th), z = c.size;
    ctx.globalAlpha = c.a;
    ctx.setTransform(k * z * ct, k * z * sy * st, -k * z * st, k * z * sy * ct, k * (w / 2 + c.u), k * (h / 2 + c.v));
    ctx.drawImage(L, -1, -c.S.ar, 2, 2 * c.S.ar);
  }
  ctx.restore();
}

// ---------- render ----------
// Speed-ups: (1) the static map (sea, land, relief, borders, coast) is cached per camera view and reused
// while the camera holds still; (2) countries and land outside the frame are skipped;
// (3) projected lines drop points closer than ~0.6 px.
const DEC = .6;
function decimator(out) {
  let lx = 0, ly = 0, n = 0, px = 0, py = 0, pend = false;
  return {
    point(x, y) { if (n && Math.abs(x - lx) < DEC && Math.abs(y - ly) < DEC) { px = x; py = y; pend = true; return; } out.point(x, y); lx = x; ly = y; n++; pend = false; },
    lineStart() { n = 0; pend = false; out.lineStart(); },
    lineEnd() { if (pend) out.point(px, py); pend = false; out.lineEnd(); },
    polygonStart() { out.polygonStart(); }, polygonEnd() { out.polygonEnd(); }, sphere() { out.sphere && out.sphere(); },
  };
}
const inView = (b, vb) => {
  if (!vb || !b || b[0][0] > b[1][0]) return true; if (b[1][1] < vb[1] || b[0][1] > vb[3]) return false;
  for (const o of [-360, 0, 360]) if (!(b[1][0] + o < vb[0] || b[0][0] + o > vb[2])) return true; return false;
};
const mkCache = () => ({ key: null, fkey: null, paths: new Map(), bottom: null, top: null, relief: null, finish: null, land: null, coast: null, vb: null, gp: null });
const LCE = mkCache(), LCX = mkCache();
function render(ctx, w, h, t, o = {}) {
  const v = o.view || camAt(t), th = theme(), ed = !!o.editor; if (ed) { hits.length = 0; tiltHit = null; }
  const C = ed ? LCE : LCX, pr = makeProj(v, w, h), T = tiltOf(v, w, h);
  const vfade = () => { const vfa = vfadeAt(t); if (vfa < 1) { ctx.save(); ctx.globalAlpha = 1 - vfa; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.restore(); } };
  if (!T) { renderGround(ctx, w, h, t, o, v, pr); drawClouds(ctx, w, h, t, v, pr, null); drawFinish(ctx, w, h, th, C); drawOverlays(ctx, w, h, t, o, th, ed, pr, null); vfade(); return pr; }
  // tilted: draw the ground flat on a larger canvas covering everything the camera sees, then lay it in perspective
  const k = ctx.getTransform().a || 1;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [sx, sy] of [[0, 0], [w, 0], [0, h], [w, h]]) { const m = tInv(T, sx, sy); if (!m) continue; x0 = Math.min(x0, m[0]); y0 = Math.min(y0, m[1]); x1 = Math.max(x1, m[0]); y1 = Math.max(y1, m[1]); }
  x0 = Math.floor(x0 - 24); y0 = Math.floor(y0 - 24); x1 = Math.ceil(x1 + 24); y1 = Math.ceil(y1 + 24);
  const fw = x1 - x0, fh = y1 - y0, ox = -x0, oy = -y0, kF = Math.min(k, Math.sqrt(2.2e7 / (fw * fh)));
  const prF = makeProj(v, w, h).translate([w / 2 + ox, h / 2 + oy]);
  C.flat = layer(C.flat, Math.ceil(fw * kF), Math.ceil(fh * kF)); const F = C.flat.getContext('2d'); F.setTransform(kF, 0, 0, kF, 0, 0);
  renderGround(F, fw, fh, t, o, v, prF);
  ctx.save(); ctx.fillStyle = th.sea; ctx.fillRect(0, 0, w, h); ctx.restore();
  warp(ctx, C.flat, C.flat.width / kF, C.flat.height / kF, w / 2 + ox, h / 2 + oy, w, h, k, T);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  if (ed) { for (const hh of hits) if (hh.path) hh.flat = true; tiltHit = { T, ox, oy }; }
  const prS = tiltProj(pr, T);
  drawClouds(ctx, w, h, t, v, pr, T); ctx.setTransform(k, 0, 0, k, 0, 0);
  drawFinish(ctx, w, h, th, C);
  drawOverlays(ctx, w, h, t, o, th, ed, prS, { T, prF, fw, fh, ox, oy, k, kF, C });
  vfade();
  return prS;
}
// the ground: sea, land, relief, borders, regions, areas, lines and arrows (everything that tilts with the map)
// edge line of a painted country / area, only on land: its land borders plus the shore inside it
// (1914 / 1910 countries and hand-drawn areas reach out into the sea; their edge out there is not drawn)
// what a fill looks like, for the composite cache key (a change here must redraw the cached map)
const fillSig = it => [it.color, it.pattern, it.glow ? 1 : 0, it.outline ? 1 : 0, it.type === 'region' ? (it.countries || []).join('|') : JSON.stringify(it.shapes?.length ? it.shapes : it.points)].join(',');
// one country / area fill. The pattern is pinned to the map (it no longer slides when the camera moves). On the 1914 / 1910
// maps a region is also stroked to close hair-line gaps; when it is see-through (opacity or fading) fill and stroke are drawn
// solid on a scratch layer and laid down once, otherwise their overlap showed as a darker rim along the borders.
function fillOne(D, C, it, a, path, anc) {
  const edge = it.type === 'region' && isHist(P.basemap), soft = edge && a < .999;
  let G = D;
  if (soft) { C.one = layer(C.one, D.canvas.width, D.canvas.height); G = C.one.getContext('2d'); G.setTransform(D.getTransform()); }
  G.save(); if (!soft) G.globalAlpha = a;
  if (it.glow) { G.shadowColor = it.color; G.shadowBlur = 34; }
  const fs = paint(G, it.color, it.pattern); if (typeof fs !== 'string' && fs?.setTransform) fs.setTransform(new DOMMatrix([1, 0, 0, 1, anc[0], anc[1]]));
  G.fillStyle = fs; G.fill(path);
  if (edge) { G.strokeStyle = fs; G.lineWidth = 6; G.stroke(path); }
  G.restore();
  if (soft) { D.save(); D.setTransform(1, 0, 0, 1, 0, 0); D.globalAlpha = a; D.drawImage(C.one, 0, 0); D.restore(); }
}
function outlineFill(D, C, it, a, path) {
  if (it.type === 'region' && isHist(P.basemap)) {
    // a 1914 / 1910 country is stored as several pieces that touch or overlap (islands, lagoons, old provinces); stroking every
    // piece drew their inner seams as lines across the country. Only the edge of the whole fill is outlined: the line is laid
    // just outside it, so whatever falls inside the fill (the seams) is cut away, then the shore inside the country is added.
    C.ol = layer(C.ol, D.canvas.width, D.canvas.height); const g = C.ol.getContext('2d'); g.setTransform(D.getTransform());
    g.strokeStyle = hexA('#ffffff', .55); g.lineJoin = 'round';
    g.save(); g.clip(C.land); g.lineWidth = 4; g.stroke(path); g.restore();
    g.globalCompositeOperation = 'destination-out'; g.fill(path); g.globalCompositeOperation = 'source-over';
    g.save(); g.clip(path); g.lineWidth = 2; g.stroke(C.coast || C.land); g.restore();
    D.save(); D.setTransform(1, 0, 0, 1, 0, 0); D.globalAlpha *= a; D.drawImage(C.ol, 0, 0); D.restore();
    return;
  }
  D.save(); D.globalAlpha = a; D.strokeStyle = hexA('#ffffff', .55); D.lineWidth = 2; D.lineJoin = 'round';
  if (it.type === 'area' || isHist(P.basemap)) { D.save(); D.clip(C.land); D.stroke(path); D.restore(); D.clip(path); D.stroke(C.coast || C.land); }
  else D.stroke(path);
  D.restore();
}
// ---------- 1:10M detail ----------
// Natural Earth 10m land (cut into 4° tiles, at two detail levels) and 10m countries (two levels) ship packed inside the file.
// Land is unpacked in the background after start into compact number arrays and drawn straight from them (fast, little memory).
// 10m countries are unpacked only when today's map is used. Far away the map keeps the light 50m data; closer in it switches
// to the 10m levels. Each level is accurate to well under a pixel where it is used, so the switch does not show.
const HI = { ok: false, land: [null, null], err: null, m10: null, t1: 20, t2: 60, tiltDec: 2, ppd: 0 }; let lodVer = 0, hiDone = null;
async function unpackB64(b64) {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const buf = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const out = []; let i = 0; while (i < buf.length) { const n = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16 | buf[i + 3] << 24; out.push(buf.subarray(i + 4, i + 4 + n)); i += 4 + n; } return out;
}
function vreader(b) {
  let i = 0;
  const u = () => { let n = 0, m = 1, x; do { x = b[i++]; n += (x & 127) * m; m *= 128; } while (x & 128); return n; };
  return { u, s: () => { const n = u(); return n % 2 ? -(n + 1) / 2 : n / 2; } };
}
const hiMercY = lat => Math.log(Math.tan(Math.PI / 4 + Math.max(-89, Math.min(89, lat)) * Math.PI / 360));
// one tile: longitudes, Mercator y, ring start offsets, and per point: bit 1 = on the tile's edge, bit 2 = the segment to the next point is a cut
function decodeLand(b, cell, Q) {
  const r = vreader(b), nT = r.u(), tiles = [], CQ = cell * Q, B0 = -85 * Q, B1 = 84 * Q;
  for (let t = 0; t < nT; t++) {
    const ix = r.s(), iy = r.s(), np = r.u(), ex0 = ix * CQ, ex1 = ex0 + CQ, ey0 = iy * CQ, ey1 = ey0 + CQ;
    const onE = (x, y) => x === ex0 || x === ex1 || y === ey0 || y === ey1 || y === B0 || y === B1;
    const cut = (ax, ay, bx, by) => (ax === bx && (ax === ex0 || ax === ex1)) || (ay === by && (ay === ey0 || ay === ey1 || ay === B0 || ay === B1));
    let lx = ex0, ly = ey0; const X = [], Y = [], F = [], R = [];
    for (let p = 0; p < np; p++) {
      const nr = r.u();
      for (let k = 0; k < nr; k++) {
        const n = r.u(), s0 = X.length; R.push(s0);
        for (let j = 0; j < n; j++) { lx += r.s(); ly += r.s(); X.push(lx); Y.push(ly); }
        for (let j = 0; j < n; j++) { const a = s0 + j, b2 = s0 + (j + 1) % n; F.push((onE(X[a], Y[a]) ? 1 : 0) | (cut(X[a], Y[a], X[b2], Y[b2]) ? 2 : 0)); }
      }
    }
    const n = X.length, lon = new Float32Array(n), my = new Float32Array(n);
    for (let i = 0; i < n; i++) { lon[i] = X[i] / Q; my[i] = hiMercY(Y[i] / Q); }
    R.push(n);
    tiles.push({ b: [[ex0 / Q, Math.max(-85, ey0 / Q)], [ex1 / Q, Math.min(84, ey1 / Q)]], cx: (ex0 + CQ / 2) / Q, lon, my, f: new Uint8Array(F), rings: Int32Array.from(R) });
  }
  return tiles;
}
// draws the tiles on screen into a fill path (land) and a stroke path (shore, without the tiles' cut edges).
// Points closer than a fraction of a pixel to the last one are skipped, but never points on a tile edge, so tiles still meet exactly.
function drawTiles(L, pr, vb, land, coast, dec = DEC) {
  const s = pr.scale(), [tx, ty] = pr.translate(), rot = pr.rotate()[0], d = Math.PI / 180, y0 = hiMercY(pr.center()[1]), sd = s * d, d2 = dec * dec;
  for (const tl of L) {
    if (!inView(tl.b, vb)) continue;
    const off = Math.round(-(tl.cx + rot) / 360) * 360, bx = tx + sd * (rot + off), { lon, my, f, rings } = tl;
    for (let ri = 0; ri + 1 < rings.length; ri++) {
      const a = rings[ri], e = rings[ri + 1], n = e - a; if (n < 3) continue;
      // fill ring
      let px = bx + sd * lon[a], py = ty - s * (my[a] - y0), cnt = 1; const xs = [px], ys = [py];
      for (let i = a + 1; i < e; i++) { const x = bx + sd * lon[i], y = ty - s * (my[i] - y0); if (!(f[i] & 1) && (x - px) * (x - px) + (y - py) * (y - py) < d2 && i < e - 1) continue; xs.push(x); ys.push(y); px = x; py = y; cnt++; }
      if (cnt < 3) continue;
      land.moveTo(xs[0], ys[0]); for (let i = 1; i < cnt; i++) land.lineTo(xs[i], ys[i]); land.closePath();
      // shore: every segment that is not a cut, joined into runs
      let pen = false; px = bx + sd * lon[a]; py = ty - s * (my[a] - y0);
      for (let c = 0; c < n; c++) {
        const i = a + c, j = a + (c + 1) % n, x = bx + sd * lon[j], y = ty - s * (my[j] - y0);
        if (f[i] & 2) { pen = false; px = x; py = y; continue; }
        if (!pen) { coast.moveTo(px, py); pen = true; }
        if ((f[j] & 1) || (f[j] & 2) || c === n - 1 || (x - px) * (x - px) + (y - py) * (y - py) >= d2) { coast.lineTo(x, y); px = x; py = y; }
      }
    }
  }
}
function decodeArcsQ(b, Q) {
  const r = vreader(b), n = r.u(), arcs = new Array(n);
  for (let a = 0; a < n; a++) { const m = r.u(), arc = new Array(m); let x = 0, y = 0; for (let j = 0; j < m; j++) { x += r.s(); y += r.s(); arc[j] = [x / Q, y / Q]; } arcs[a] = arc; }
  return arcs;
}
const hiIdle = () => new Promise(r => setTimeout(r, 0));
function loadHi() {
  if (hiDone) return hiDone;
  hiDone = (async () => {
    try {
      const H = window.__HIRES; if (!H || typeof DecompressionStream !== 'function') throw new Error('no data');
      const [l1, l2] = await unpackB64(H.land); await hiIdle();
      HI.land[0] = decodeLand(l1, H.cell, H.q); await hiIdle();
      HI.land[1] = decodeLand(l2, H.cell, H.q);
      HI.ok = true; lodVer++; dirty = true;
    } catch (e) { HI.err = e; }
  })();
  return hiDone;
}
// 10m countries for today's map: unpacked the first time they are needed
function loadM10() {
  if (HI.m10) return HI.m10;
  HI.m10 = (async () => {
    try {
      const H = window.__HIRES; if (!H || typeof DecompressionStream !== 'function') return;
      const [ob, a1, a2] = await unpackB64(H.countries), objects = JSON.parse(new TextDecoder().decode(ob));
      for (const [key, ab] of [['m10a', a1], ['m10b', a2]]) { await hiIdle(); DATA.topos[key] = { objects, obj: 'countries', orig: decodeArcsQ(ab, H.q), coast: new Set(), topo: null, base: null, stamp: null }; await hiIdle(); buildBase(key); }
      lodVer++; dirty = true;
    } catch (e) { HI.err = e; }
  })();
  return HI.m10;
}
// which detail to draw: by how many device pixels one degree takes on screen around the middle of the view
function landLevel(pr, k, vb, v) {
  if (!HI.ok) return 0;
  const lat = Math.min(75, Math.abs(v.lat || 0)), ppd = pr.scale() * Math.PI / 180 * k / Math.cos(lat * Math.PI / 180) * ((v.pitch || 0) > 1 ? 1.25 : 1);
  HI.ppd = ppd; return ppd < HI.t1 ? 0 : ppd < HI.t2 ? 1 : 2;
}
function renderGround(ctx, w, h, t, o, v, pr) {
  const th = theme(), bm = base(), ed = !!o.editor;
  const k = ctx.getTransform().a || 1, ow = Math.ceil(w * k - 1e-6), oh = Math.ceil(h * k - 1e-6);
  const rl = reliefState(th, t), C = ed ? LCE : LCX;
  // detail level for this view; today's borders switch to 10m too, unless this project has its own edits on them (or you are editing them)
  const vb0 = viewBounds(pr, w, h, 60), lv = landLevel(pr, k, vb0, v);
  const wantM10 = lv > 0 && bm.key === 'modern' && mode !== 'border' && !Object.keys(P.borders?.modern || {}).length;
  if (wantM10 && !HI.m10) loadM10();
  const useM10 = wantM10 && !!DATA.topos.m10b?.base;
  const bmR = useM10 ? buildBase(lv === 1 ? 'm10a' : 'm10b') : bm;
  const key = [v.lon, v.lat, v.zoom, w, h, k, pr.translate().join(','), JSON.stringify(P.theme), P.theme.preset, bmR.key, geoVer, DATA.topos[bmR.key].stamp, lv, lodVer, rl.kind, rl.a > 0, !rl.top && r2(rl.a), rl.top, reliefVer].join('|');
  let fresh = false;
  if (C.key !== key) {
    fresh = true; C.key = key; C.paths.clear();
    C.vb = vb0;
    const proj = { stream: s => pr.stream(decimator(s)) }, gpc = d3.geoPath(proj);
    C.gp = g => { const p = new Path2D(); gpc.context(p)(g); return p; };
    if (!lv) { C.land = new Path2D(); for (const lp of DATA.landParts) if (inView(lp.b, C.vb)) C.land.addPath(C.gp(lp.g)); C.coast = C.land; }
    else { C.land = new Path2D(); C.coast = new Path2D(); drawTiles(HI.land[lv - 1], pr, C.vb, C.land, C.coast, (v.pitch || 0) > 1 ? DEC * HI.tiltDec : DEC); }
    C.relief = rl.a > 0 ? reliefFast(C, pr, w, h, rl.kind, k) : null;
    { const topo = DATA.topos[bmR.key].topo, mk = L => { const ls = []; for (const e of L) if (inView(e.b, C.vb)) ls.push(e.c || topo.arcs[e.a]); return ls.length ? C.gp({ type: 'MultiLineString', coordinates: ls }) : new Path2D(); }; C.borders2 = mk(bmR.lines2); C.borders1 = mk(bmR.lines1); }
  }
  const moving = fresh && C.prevFresh; C.prevFresh = fresh;
  const drawBottom = D => {
    D.fillStyle = th.sea; D.fillRect(0, 0, w, h);
    if (th.graticule) { D.strokeStyle = hexA(th.ink, .13); D.lineWidth = 1; D.stroke(C.gp(DATA.grat)); }
    D.fillStyle = th.land; D.fill(C.land);
    if (C.relief && !rl.top) { if (rl.kind === 'shade') { D.save(); D.clip(C.land); blit(D, C.relief, w, h, rl.a, rl.blend); D.restore(); } else blit(D, C.relief, w, h, rl.a, rl.blend); }
  };
  const drawTop = D => {
    D.save(); D.clip(C.land); D.lineWidth = 1; D.strokeStyle = hexA(th.border, 1 - (1 - th.borderA) ** 2); D.stroke(C.borders2); D.strokeStyle = hexA(th.border, th.borderA); D.stroke(C.borders1); D.restore();
    D.strokeStyle = hexA(th.coast, .8); D.lineWidth = 1.3; D.stroke(C.coast || C.land);
  };
  if (!moving && C.layersKey !== C.key) {
    C.layersKey = C.key;
    C.bottom = layer(C.bottom, ow, oh); const bx = C.bottom.getContext('2d'); bx.setTransform(k, 0, 0, k, 0, 0); drawBottom(bx);
    C.top = layer(C.top, ow, oh); const tx = C.top.getContext('2d'); tx.setTransform(k, 0, 0, k, 0, 0); drawTop(tx);
  }


  // fills (regions / areas) are masked to land with a cached mask instead of a costly per-frame clip
  const fills = [];
  let fsig = '';
  for (const it of P.items.filter(i => ZONE(i) === 'map' && !tHidden(i)).sort(byTrack)) {
    const a = vis(it, t) * (it.opacity ?? 1);
    if (a <= 0 && (!ed || (it.id !== sel && vis(it, t) <= 0))) continue;   // the editor keeps invisible fills only for the selected one
    fills.push([it, a]);
    const S = it.shapes; fsig += it.id + ':' + Math.round(a * 1000) + ':' + fillSig(it) + (S && S.length > 1 && t > S[0].t && t < S[S.length - 1].t ? '@' + t : '') + ';';
  }
    const anc = pr([0, 0]), pAnc = anc ? [((anc[0] % 18) + 18) % 18, ((anc[1] % 18) + 18) % 18] : [0, 0];
  // while the camera moves the cache can't be reused: draw straight to the target with a clip (cheaper than masks)
  const ckey = key + '#' + fsig, X = o.compose && !moving ? null : ctx;
  const fillPaths = new Map();
  const pathOf = it => {
    let path = fillPaths.get(it.id); if (path) return path;
    if (it.type === 'region') {
      const rk = 'r:' + (it.countries || []).join('|'); path = C.paths.get(rk);
      if (!path) { path = new Path2D(); for (const n of it.countries || []) for (const f of bmR.byName.get(n) || []) if (inView(f.bounds, C.vb)) path.addPath(fpath(C, f)); C.paths.set(rk, path); }
    } else { const sp = shapeAt(it, t, true); if (!sp || sp.length < 3) return null; path = C.gp(polyGeo(sp)); }
    fillPaths.set(it.id, path); return path;
  };
  if (ed) for (const [it] of fills) { if (tLocked(it)) continue; const p = pathOf(it); if (p) hits.push({ id: it.id, path: p }); }
  if (moving) {
    drawBottom(X);
    X.save(); X.clip(C.land);
    for (const [it, a] of fills) {
      if (a <= 0) continue; const path = pathOf(it); if (!path) continue;
      fillOne(X, C, it, a, path, pAnc);
    }
    if (C.relief && rl.top) blit(X, C.relief, w, h, rl.a, rl.blend);
    X.restore();
    drawTop(X);
    for (const [it] of fills) { if (!it.outline) continue; const a = vis(it, t); const path = pathOf(it); if (a <= 0 || !path) continue; outlineFill(X, C, it, a, path); }
  } else if (!o.compose || C.ckey !== ckey) {
    let D = X;
    if (!D) { C.comp = layer(C.comp, ow, oh); D = C.comp.getContext('2d'); D.setTransform(k, 0, 0, k, 0, 0); C.ckey = ckey; }
    put(D, C.bottom);
    const vis_ = fills.filter(f => f[1] > 0);
    if (vis_.length) {
      landMask(C, ow, oh, k);
      C.fl = layer(C.fl, ow, oh); const fx = C.fl.getContext('2d'); fx.setTransform(k, 0, 0, k, 0, 0);
      for (const [it, a] of vis_) {
        const path = pathOf(it); if (!path) continue;
        fillOne(fx, C, it, a, path, pAnc);
      }
      fx.setTransform(1, 0, 0, 1, 0, 0); fx.globalCompositeOperation = 'destination-in'; fx.drawImage(C.mask, 0, 0); fx.globalCompositeOperation = 'source-over';
      put(D, C.fl);
    }
    if (C.relief && rl.top) {
      if (C.reliefMKey !== C.key) { C.reliefM = layer(C.reliefM, ow, oh); const rx = C.reliefM.getContext('2d'); rx.drawImage(C.relief, 0, 0); rx.globalCompositeOperation = 'destination-in'; rx.drawImage(landMask(C, ow, oh, k), 0, 0); C.reliefMKey = C.key; }
      blit(D, C.reliefM, w, h, rl.a, rl.blend);
    }
    put(D, C.top);
    for (const [it, a0] of fills) {
      if (!it.outline) continue; const a = vis(it, t); const path = pathOf(it); if (a <= 0 || !path) continue;
      outlineFill(D, C, it, a, path);
    }
  }
  if (!X) put(ctx, C.comp);

}
// ---------- portrait (Johnny Harris style: octagon photo, flag badge, name plate, a leader line to its spot on the map) ----------
// how a ground point is seen by the (possibly tilted) camera: q = perspective size factor, c = ground squash
function camInfo(pr, ll) {
  const T = pr.tilt; if (!T || !pr.flat) return { q: 1, c: 1 };
  const f0 = pr.flat(ll); if (!f0) return { q: 1, c: 1 };
  const mx = f0[0] - T.w / 2, my = f0[1] - T.h / 2, gy = T.sb * mx + T.cb * my, d = Math.max(T.f - gy * T.s, T.f * 1e-3);
  return { q: clamp(T.f / d, .45, 1.8), c: T.c };
}
const num_ = (v, d) => isFinite(+v) && v !== '' && v != null ? +v : d;
function octPath(ctx, cx, cy, hw) {   // flat-topped octagon, hw = half its width
  const r = hw / Math.cos(Math.PI / 8); ctx.beginPath();
  for (let i = 0; i < 8; i++) { const an = Math.PI / 8 + i * Math.PI / 4, x = cx + r * Math.cos(an), y = cy + r * Math.sin(an); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.closePath();
}
const EXITS = { auto: 'Otomatik (noktaya en yakın)', b: 'Alt', bl: 'Sol alt', l: 'Sol', tl: 'Sol üst', t: 'Üst', tr: 'Sağ üst', r: 'Sağ', br: 'Sağ alt' };
const EXIT_V = { b: [0, 1], bl: [-Math.SQRT1_2, Math.SQRT1_2], l: [-1, 0], tl: [-Math.SQRT1_2, -Math.SQRT1_2], t: [0, -1], tr: [Math.SQRT1_2, -Math.SQRT1_2], r: [1, 0], br: [Math.SQRT1_2, Math.SQRT1_2] };
// ---- flags drawn by Pulsar itself (no files needed) ----
const FLAGS = { osmanli: 'Osmanlı', turkiye: 'Türkiye', rus: 'Rusya / Rus İmparatorluğu', almanimp: 'Alman İmparatorluğu', almanya: 'Almanya', avusturya: 'Avusturya-Macaristan', ingiltere: 'Birleşik Krallık', fransa: 'Fransa', italya: 'İtalya', yunan: 'Yunanistan', bulgar: 'Bulgaristan', sirp: 'Sırbistan', iran: 'İran', ermeni: 'Ermenistan', azeri: 'Azerbaycan', gurcu: 'Gürcistan', abd: 'ABD', japon: 'Japonya' };
const flagCache = new Map();
function starPath(x, cx, cy, R, r, n, rot) { x.beginPath(); for (let i = 0; i < 2 * n; i++) { const an = rot + i * Math.PI / n, rr = i % 2 ? r : R; x.lineTo(cx + rr * Math.cos(an), cy + rr * Math.sin(an)); } x.closePath(); }
function flagCanvas(key) {
  let c = flagCache.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'), W_ = 300, H_ = 200;
  const hs = cols => cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, i * H_ / cols.length, W_, H_ / cols.length + 1); });
  const vs = cols => cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(i * W_ / cols.length, 0, W_ / cols.length + 1, H_); });
  const crescent = (red, cx, s) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, 100, 50 * s, 0, 7); x.fill(); x.fillStyle = red; x.beginPath(); x.arc(cx + 12.5 * s, 100, 40 * s, 0, 7); x.fill(); x.fillStyle = '#fff'; starPath(x, cx + 62 * s, 100, 25 * s, 10 * s, 5, Math.PI); x.fill(); };
  switch (key) {
    case 'osmanli': x.fillStyle = '#c8102e'; x.fillRect(0, 0, W_, H_); crescent('#c8102e', 118, 1); break;
    case 'turkiye': x.fillStyle = '#e30a17'; x.fillRect(0, 0, W_, H_); crescent('#e30a17', 118, 1); break;
    case 'rus': hs(['#ffffff', '#0039a6', '#d52b1e']); break;
    case 'almanimp': hs(['#000000', '#ffffff', '#dd0000']); break;
    case 'almanya': hs(['#000000', '#dd0000', '#ffce00']); break;
    case 'avusturya': hs(['#c8102e', '#ffffff', '#c8102e']); break;
    case 'fransa': vs(['#0055a4', '#ffffff', '#ef4135']); break;
    case 'italya': vs(['#009246', '#ffffff', '#ce2b37']); break;
    case 'bulgar': hs(['#ffffff', '#00966e', '#d62612']); break;
    case 'sirp': hs(['#c6363c', '#0c4076', '#ffffff']); break;
    case 'iran': hs(['#239f40', '#ffffff', '#da0000']); break;
    case 'ermeni': hs(['#d90012', '#0033a0', '#f2a800']); break;
    case 'azeri': hs(['#00b5e2', '#ef3340', '#509e2f']); x.fillStyle = '#fff'; x.beginPath(); x.arc(142, 100, 25, 0, 7); x.fill(); x.fillStyle = '#ef3340'; x.beginPath(); x.arc(148, 100, 20, 0, 7); x.fill(); x.fillStyle = '#fff'; starPath(x, 172, 100, 12, 6, 8, 0); x.fill(); break;
    case 'yunan': for (let i = 0; i < 9; i++) { x.fillStyle = i % 2 ? '#fff' : '#0d5eaf'; x.fillRect(0, i * H_ / 9, W_, H_ / 9 + 1); } x.fillStyle = '#0d5eaf'; x.fillRect(0, 0, 5 * H_ / 9, 5 * H_ / 9); x.fillStyle = '#fff'; x.fillRect(0, 2 * H_ / 9, 5 * H_ / 9, H_ / 9); x.fillRect(2 * H_ / 9, 0, H_ / 9, 5 * H_ / 9); break;
    case 'ingiltere': x.fillStyle = '#012169'; x.fillRect(0, 0, W_, H_); x.lineCap = 'butt';
      for (const [w, col] of [[40, '#fff'], [13, '#c8102e']]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(0, 0); x.lineTo(W_, H_); x.moveTo(W_, 0); x.lineTo(0, H_); x.stroke(); }
      x.fillStyle = '#fff'; x.fillRect(0, H_ / 2 - 33, W_, 66); x.fillRect(W_ / 2 - 33, 0, 66, H_); x.fillStyle = '#c8102e'; x.fillRect(0, H_ / 2 - 20, W_, 40); x.fillRect(W_ / 2 - 20, 0, 40, H_); break;
    case 'gurcu': x.fillStyle = '#fff'; x.fillRect(0, 0, W_, H_); x.fillStyle = '#ff0000'; x.fillRect(0, 80, W_, 40); x.fillRect(130, 0, 40, H_);
      for (const [cx, cy] of [[65, 40], [235, 40], [65, 160], [235, 160]]) { x.fillRect(cx - 6, cy - 20, 12, 40); x.fillRect(cx - 20, cy - 6, 40, 12); } break;
    case 'abd': for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#fff' : '#b22234'; x.fillRect(0, i * H_ / 13, W_, H_ / 13 + 1); } x.fillStyle = '#3c3b6e'; x.fillRect(0, 0, W_ * .4, H_ * 7 / 13); x.fillStyle = '#fff';
      for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) { x.beginPath(); x.arc(10 + k * 20 + (r % 2 ? 10 : 0), 8 + r * 11.5, 3, 0, 7); x.fill(); } break;
    case 'japon': x.fillStyle = '#fff'; x.fillRect(0, 0, W_, H_); x.fillStyle = '#bc002d'; x.beginPath(); x.arc(150, 100, 60, 0, 7); x.fill(); break;
    default: x.fillStyle = '#555'; x.fillRect(0, 0, W_, H_);
  }
  flagCache.set(key, c); return c;
}
const flagImg = f => !f ? null : f.startsWith('b:') ? flagCanvas(f.slice(2)) : img(f);
const coverDraw = (ctx, im, cx, cy, w, h, zoom = 1, oy = 0) => { const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, r = Math.max(w / iw, h / ih) * zoom, dw = iw * r, dh = ih * r; ctx.drawImage(im, cx - dw / 2, cy - dh / 2 + oy * (dh - h) / 2, dw, dh); };
// where everything sits for a portrait whose map point lands at p
function portLayout(p, it, cam) {
  const q = cam.q, S = num_(it.size, 250) * q, hw = S / 2;
  const cx = p[0] + num_(it.ox, 0) * q, cy = p[1] + num_(it.oy, -250) * q;
  const plH = S * (it.sub ? .27 : .2), plW = S * .86, plY = cy + hw * .6;
  const fr = hw * .34, fx = cx + hw * .8, fy = cy - hw * .8;
  let ax, ay;
  if (EXIT_V[it.exit]) { ax = cx + EXIT_V[it.exit][0] * hw; ay = cy + EXIT_V[it.exit][1] * hw; }
  else {
    // automatic: the line points at the octagon's centre and ends where it meets the edge. This slides smoothly around the
    // octagon as the point or the octagon moves (picking the nearest of 8 fixed exits made the line end jump).
    let ux = p[0] - cx, uy = p[1] - cy; const ul = Math.hypot(ux, uy);
    if (ul < 1e-6) { ux = 0; uy = 1; } else { ux /= ul; uy /= ul; }
    let m = 0; for (let k = 0; k < 8; k++) { const an = k * Math.PI / 4, d = ux * Math.cos(an) + uy * Math.sin(an); if (d > m) m = d; }   // edge normals of the flat-topped octagon
    ax = cx + ux * hw / m; ay = cy + uy * hw / m;
  }
  const hasFlag = !!it.flag, x0 = cx - Math.max(hw, plW / 2), x1 = Math.max(cx + Math.max(hw, plW / 2), hasFlag ? fx + fr : -Infinity), y0 = Math.min(cy - hw, hasFlag ? fy - fr : Infinity), y1 = Math.max(cy + hw, plY + plH / 2);
  return { q, S, hw, cx, cy, plH, plW, plY, fr, fx, fy, ax, ay, box: [x0, y0, x1 - x0, y1 - y0] };
}
// ---------- army token: a flag in a round frame lying on the ground; in 3D a short floating cylinder ----------
function armyGeo(pr, it) {
  const ll = [it.lon, it.lat], T = pr.tilt, F = T ? pr.flat(ll) : pr(ll); if (!F) return null;
  const fw = q => T ? tFwd(T, q[0], q[1]) : q;
  const s0 = fw(F), s1 = fw([F[0] + 1, F[1]]), s2 = fw([F[0], F[1] + 1]);
  const J = [s1[0] - s0[0], s1[1] - s0[1], s2[0] - s0[0], s2[1] - s0[1]];   // ground → screen, linearised at the token
  return { s0, J, sp: T ? T.s : 0, qd: Math.hypot(J[0], J[1]) || 1 };
}
function drawArmy(ctx, pr, it, t, a, th, still, sc = 1) {
  const G = armyGeo(pr, it); if (!G) return null;
  const { s0, J, sp, qd } = G, R = Math.max(4, nz(it.size, 60) * sc);
  let k = 1; if (!still && it.anim !== 'fade') { const kin = it.riseIn === false ? 1 : (t - it.start) / .7, kout = it.sinkOut === false ? 1 : (it.end - t) / .5; k = clamp(Math.min(kin, kout)); }
  const e = easeOut(k), r = R * (.4 + .6 * e);
  const lift = R * .3 * sp * qd * e, thick = R * .32 * sp * qd * e;   // screen px: hover height and wall height (0 when seen from straight above)
  const ex = r * Math.hypot(J[0], J[2]), ey = r * Math.hypot(J[1], J[3]);
  const box = [s0[0] - ex, s0[1] - lift - thick - ey, 2 * ex, 2 * ey + lift + thick];
  if (a <= 0 || k <= 0) return box;
  const kk = ctx.getTransform().a || 1, base = ctx.getTransform();
  const disc = dy => ctx.setTransform(kk * J[0], kk * J[1], kk * J[2], kk * J[3], kk * s0[0], kk * (s0[1] - dy));
  const circle = rr => { ctx.beginPath(); ctx.arc(0, 0, rr, 0, 7); };
  ctx.save();
  // shadow on the ground (sun from the north-west), stronger the higher it floats
  disc(0); ctx.fillStyle = '#000';
  for (const [sc, al] of [[1.12, .12], [1.0, .18], [.9, .16]]) { ctx.globalAlpha = a * al * e; ctx.beginPath(); ctx.arc(R * .25 * sp, R * .25 * sp, r * sc, 0, 7); ctx.fill(); }
  ctx.globalAlpha = a;
  // the wall: the rim colour, shaded, stacked from the bottom face up
  const n = thick > .5 ? Math.min(28, Math.ceil(thick / 1.2)) : 0;
  for (let i = 0; i <= n; i++) { disc(lift + thick * i / Math.max(1, n)); circle(r); ctx.fillStyle = it.color; ctx.fill(); ctx.fillStyle = `rgba(0,0,0,${.55 - .25 * i / Math.max(1, n)})`; ctx.fill(); }
  if (!n) { disc(0); ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 8; circle(r); ctx.fillStyle = '#1c1712'; ctx.fill(); ctx.restore(); }
  // top face: the flag inside the frame
  disc(lift + thick);
  const fim = flagImg(it.flag), ri = r * .86;
  ctx.save(); circle(ri); ctx.clip(); if (fim) coverDraw(ctx, fim, 0, 0, ri * 2, ri * 2); else { ctx.fillStyle = '#3a332b'; ctx.fillRect(-ri, -ri, ri * 2, ri * 2); }
  const gl = ctx.createLinearGradient(-ri, -ri, ri, ri); gl.addColorStop(0, 'rgba(255,255,255,.18)'); gl.addColorStop(.5, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,.22)'); ctx.fillStyle = gl; ctx.fillRect(-ri, -ri, ri * 2, ri * 2);
  ctx.restore();
  circle(r * .93); ctx.lineWidth = r * .14; ctx.strokeStyle = it.color; ctx.stroke();
  circle(r); ctx.lineWidth = Math.max(1, 2 / qd); ctx.strokeStyle = OUT; ctx.stroke();
  circle(ri); ctx.lineWidth = Math.max(.8, 1.2 / qd); ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.stroke();
  ctx.setTransform(base);
  // optional name, upright under the token
  if (it.text) {
    const fs = nz(it.labelSize, 26) * qd * sc; ctx.globalAlpha = a * ramp(k, .5, 1); ctx.font = font(2, fs, th.font); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    const y = s0[1] - lift + ey + 6 * qd; ctx.lineWidth = fs * .22; ctx.strokeStyle = OUT; ctx.strokeText(it.text, s0[0], y); ctx.fillStyle = it.textColor || '#f3e7cc'; ctx.fillText(it.text, s0[0], y);
    const tw = ctx.measureText(it.text).width; box[0] = Math.min(box[0], s0[0] - tw / 2); box[2] = Math.max(box[2], tw); box[3] = Math.max(box[3], y + fs * 1.1 - box[1]);
  }
  ctx.restore(); return box;
}
// ---------- warship: a small 3D model drawn by Pulsar itself, floating on the sea; a round flag badge hovers above it ----------
// The model is a few prisms (hull, deck, superstructure, funnels, turrets, masts) in ship units (length 1, bow at +x, port at +y, up z).
// Each point is laid on the flat map around the ship's spot, turned to its heading, then seen through the same 3D camera as the map,
// so the ship has real perspective and volume when the map is tilted. Faces turned away are skipped, the rest painted far to near.
const SHIPS = { zirhli: 'Zırhlı (büyük savaş gemisi)', kruvazor: 'Kruvazör', muhrip: 'Muhrip (küçük, hızlı)', denizalti: 'Denizaltı' };
const SHIPMESH = new Map();
function shipMesh(kind) {
  let M = SHIPMESH.get(kind); if (M) return M;
  const F = [];
  const prism = (B, Tp, z0, z1, r, rt = r) => { F.push({ v: Tp.map(p => [p[0], p[1], z1]), r: rt, top: true }); for (let i = 0; i < B.length; i++) { const j = (i + 1) % B.length; F.push({ v: [[B[i][0], B[i][1], z0], [B[j][0], B[j][1], z0], [Tp[j][0], Tp[j][1], z1], [Tp[i][0], Tp[i][1], z1]], r }); } };
  const box = (x0, x1, y0, y1, z0, z1, r, rt) => { const q = [[x1, y0], [x1, y1], [x0, y1], [x0, y0]]; prism(q, q, z0, z1, r, rt); };
  const ell = (cx, cy, rx, ry, n = 10) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  const hull = (bw, zd, bowL = .3, sternW = .45, deck = 'deck') => {
    const Tp = [[.5, 0], [.5 - bowL * .45, bw * .72], [.5 - bowL, bw], [-.38, bw], [-.47, bw * .8], [-.5, bw * sternW], [-.5, -bw * sternW], [-.47, -bw * .8], [-.38, -bw], [.5 - bowL, -bw], [.5 - bowL * .45, -bw * .72]];
    prism(Tp.map(p => [p[0] * .985, p[1] * .84]), Tp, 0, zd, 'hull', deck);
  };
  const funnel = (x, rx, ry, z0, z1) => { const p = ell(x, 0, rx, ry, 10); prism(p, p, z0, z1, 'fun', 'funTop'); };
  const turret = (x, z0, r, dir, n = 2, len = .075, raise = 0) => {
    if (raise > 0) { const b = ell(x, 0, r * .9, r * .9, 10); prism(b, b, z0, z0 + raise, 'sup'); z0 += raise; }
    const p = ell(x, 0, r * 1.15, r, 10); prism(p, p, z0, z0 + r * .7, 'gun');
    const zb = z0 + r * .35;
    for (let k = 0; k < n; k++) { const yy = n === 1 ? 0 : (k - (n - 1) / 2) * r * .5, xa = x + dir * r * .85, xb = x + dir * (r * .85 + len); box(Math.min(xa, xb), Math.max(xa, xb), yy - .0034, yy + .0034, zb - .0034, zb + .0034, 'barrel'); }
  };
  const mast = (x, z0, z1) => { box(x - .004, x + .004, -.004, .004, z0, z1, 'mast'); box(x - .003, x + .003, -.05, .05, z1 - .03, z1 - .024, 'mast'); };
  if (kind === 'kruvazor') {
    hull(.066, .035, .28);
    box(.13, .27, -.036, .036, .035, .065, 'sup'); box(.17, .25, -.026, .026, .065, .088, 'sup'); box(-.25, -.15, -.03, .03, .035, .058, 'sup');
    funnel(.06, .021, .014, .05, .125); funnel(-.015, .021, .014, .05, .125); funnel(-.09, .021, .014, .05, .125);
    turret(.36, .035, .024, 1); turret(-.35, .035, .024, -1);
    mast(.23, .088, .22); mast(-.2, .058, .18);
  } else if (kind === 'muhrip') {
    hull(.052, .028, .25, .5);
    box(.2, .32, -.032, .032, .028, .062, 'sup'); box(.24, .31, -.024, .024, .062, .08, 'sup'); box(-.3, -.2, -.022, .022, .028, .045, 'sup');
    funnel(.12, .016, .012, .04, .1); funnel(.04, .016, .012, .04, .1); funnel(-.04, .016, .012, .04, .1);
    turret(.4, .028, .016, 1, 1, .045); turret(-.4, .028, .016, -1, 1, .045);
    mast(.27, .08, .17);
  } else if (kind === 'denizalti') {
    hull(.046, .016, .45, .12, 'hull');
    const ct = ell(.06, 0, .055, .018, 12); prism(ct, ct, .016, .068, 'sup');
    turret(.2, .016, .012, 1, 1, .04);
    box(.07, .08, -.003, .003, .068, .12, 'mast');
  } else {   // zirhli: a dreadnought
    hull(.088, .042, .3);
    box(.1, .25, -.052, .052, .042, .078, 'sup'); box(.14, .23, -.036, .036, .078, .104, 'sup'); box(-.23, -.1, -.046, .046, .042, .07, 'sup');
    funnel(.04, .027, .019, .065, .145); funnel(-.05, .027, .019, .065, .145);
    turret(.37, .042, .032, 1); turret(.285, .042, .032, 1, 2, .075, .018);
    turret(-.3, .042, .032, -1, 2, .075, .018); turret(-.385, .042, .032, -1);
    mast(.2, .104, .25); mast(-.15, .07, .2);
  }
  // shade normal of each face (it is a flat polygon)
  for (const f of F) { const [a, b, c] = f.v, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; f.n = n.map(x => x / l); }
  const top = Math.max(...F.flatMap(f => f.v.map(p => p[2])));
  M = { F, top }; SHIPMESH.set(kind, M); return M;
}
const rgbOf = hex => { let h = String(hex || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lift_ = (c, u) => c.map(x => x + (255 - x) * u);
// the ship's heading (degrees, 0 = up/north on the flat map): along its motion, or the set heading
function shipHeading(it, t, flatOf) {
  const K = it.keys;
  if (it.autoHead !== false && K && K.length > 1) {
    const at = tt => { const q = animAt(it, tt); return flatOf([q.lon, q.lat]); };
    const p0 = at(t - .12), p1 = at(t + .12);
    if (p0 && p1 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > .15) return Math.atan2(p1[0] - p0[0], -(p1[1] - p0[1])) * 180 / Math.PI;
    // standing still: keep the direction of the leg it last sailed (or the first one it will sail)
    const legs = []; for (let i = 0; i + 1 < K.length; i++) { const a = flatOf([K[i].lon ?? it.lon, K[i].lat ?? it.lat]), b = flatOf([K[i + 1].lon ?? it.lon, K[i + 1].lat ?? it.lat]); if (a && b && Math.hypot(b[0] - a[0], b[1] - a[1]) > .5) legs.push({ t: K[i].t, h: Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI }); }
    if (legs.length) { let L = legs[0]; for (const g of legs) if (g.t <= t) L = g; return L.h; }
  }
  return nz(it.heading, 90);
}
let shipCv = null;
function drawShip(ctx, pr, v, it, t, a, th, sc = 1) {
  const T = pr.tilt, flatOf = T ? pr.flat : pr, F0 = flatOf([v.lon, v.lat]); if (!F0) return null;
  const Lp = Math.max(8, nz(it.size, 120) * sc), M = shipMesh(SHIPS[it.kind] ? it.kind : 'zirhli');
  const hd = shipHeading(it, t, flatOf) * Math.PI / 180, dir = [Math.sin(hd), -Math.cos(hd)], port = [-Math.cos(hd), -Math.sin(hd)];
  // gentle swell: a little heave and roll, different for every ship
  const ph = hash3(it.id.length, it.id.charCodeAt(1) || 0, it.id.charCodeAt(2) || 0) * 6.28, roll = it.kind === 'denizalti' ? 0 : Math.sin(t * 1.15 + ph) * .035, heave = Math.sin(t * .9 + ph * 1.7) * .004;
  const BY = 1.25, VZ = 2.3;   // a map symbol, not a scale model: a bit wider and much taller than the real ship, so it reads at map size
  const flat = (x, y) => [F0[0] + (dir[0] * x + port[0] * y * BY) * Lp, F0[1] + (dir[1] * x + port[1] * y * BY) * Lp];
  const scr = (X, Y, Z) => T ? tFwdH(T, X, Y, Z) : [X, Y];
  const depth = (X, Y, Z) => { if (!T) return -Z; const mx = X - T.w / 2, my = Y - T.h / 2, gy = T.sb * mx + T.cb * my; return T.f - gy * T.s - Z * T.c; };
  const q = camInfo(pr, [v.lon, v.lat]).q;
  const pts = []; let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, hullBot = -Infinity;
  const grow = p => { bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); };
  // faces in screen space, with light and depth
  const sun = [-.38, -.46, .8], col = {}, hull = rgbOf(it.color || '#5f676e');
  col.hull = hull; col.deck = it.kind === 'muhrip' || it.kind === 'denizalti' ? hull.map(x => x * .82) : [140, 122, 96]; col.sup = lift_(hull, .22); col.fun = hull.map(x => x * .8); col.funTop = [22, 22, 22]; col.gun = lift_(hull, .08); col.barrel = hull.map(x => x * .62); col.mast = [44, 46, 49];
  const faces = []; let refSign = 0;
  for (const f of M.F) {
    const sp = [], ws = []; let d = 0;
    for (const [x, y, z] of f.v) { const g = flat(x, y), Z = (z * VZ + heave + y * roll) * Lp, s = scr(g[0], g[1], Z); sp.push(s); d += depth(g[0], g[1], Z); if (z === 0) hullBot = Math.max(hullBot, s[1]); }
    let ar = 0; for (let i = 0; i < sp.length; i++) { const p = sp[i], r = sp[(i + 1) % sp.length]; ar += p[0] * r[1] - r[0] * p[1]; }
    if (f.r === 'deck' || (f.top && f.r === 'hull')) refSign = Math.sign(ar) || refSign;
    faces.push({ sp, ar, d: d / f.v.length, f });
    for (const p of sp) grow(p);
  }
  if (!refSign) refSign = -1;
  const drawn = faces.filter(o => Math.sign(o.ar) === refSign && Math.abs(o.ar) > 1e-4).sort((p, r) => r.d - p.d);
  // badge: above the ship's middle, upright, scaled by the camera's perspective
  const R = Math.max(5, nz(it.badge, 30) * q * Math.sqrt(sc)), zTop = (M.top * VZ + .02) * Lp;
  const anchor = scr(F0[0], F0[1], zTop), bz = scr(F0[0], F0[1], zTop + .12 * Lp + R * 1.6);
  const bc = T ? bz : [F0[0], F0[1] - zTop * .6 - .12 * Lp - R * 1.6];
  const hasBadge = it.flag !== 'none';
  const box = [Math.min(bx0, bc[0] - R), Math.min(by0, bc[1] - R), 0, 0]; box[2] = Math.max(bx1, bc[0] + R) - box[0]; box[3] = Math.max(by1, hullBot) - box[1];
  if (a <= 0) return box;
  ctx.save();
  // the sea around the hull: a soft dark ring, then the wake and the bow wave while it sails
  const ring = M.F[0].v.map(([x, y]) => { const g = flat(x * 1.08, y * 1.5); return scr(g[0], g[1], 0); });
  ctx.globalAlpha = a * .32; ctx.fillStyle = '#000'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 10 * q; ctx.beginPath(); ring.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
  if (it.wake !== false && it.keys?.length > 1) {
    const at = tt => { const o = animAt(it, tt); return flatOf([o.lon, o.lat]); }, cur = at(t), prev = at(t - .2);
    const spd = cur && prev ? Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) / .2 : 0;   // flat px per second
    if (spd > 2) {
      const k = clamp(spd / 40, .25, 1), maxL = Lp * (1.1 + 1.1 * k);
      const C = [cur]; for (let i = 1; i <= 60; i++) { const p = at(t - i * .06); if (!p) break; const last = C[C.length - 1]; if (Math.hypot(p[0] - last[0], p[1] - last[1]) < .2) { if (i > 3) break; continue; } C.push(p); }
      // stern positions along the past track; each widens with distance from the ship
      const S = []; let run = 0;
      for (let i = 0; i < C.length; i++) {
        let d = dir; if (i > 0) { const a_ = C[i - 1], b_ = C[i], l = Math.hypot(a_[0] - b_[0], a_[1] - b_[1]) || 1; d = [(a_[0] - b_[0]) / l, (a_[1] - b_[1]) / l]; }
        const p = [C[i][0] - d[0] * .5 * Lp, C[i][1] - d[1] * .5 * Lp];
        if (S.length) { run += Math.hypot(p[0] - S[S.length - 1].p[0], p[1] - S[S.length - 1].p[1]); if (run > maxL) break; }
        S.push({ p, d, u: run / maxL });
      }
      if (S.length > 2) {
        const end = scr(S[S.length - 1].p[0], S[S.length - 1].p[1], 0), st = scr(S[0].p[0], S[0].p[1], 0);
        // a soft churned band (blurred edges), a brighter core, and the two thin arms of the V-shaped wake
        for (const [wMul, al, blur] of [[1, .22, .05], [.4, .38, .02]]) {
          const Lf = [], Rt = [];
          for (const o of S) { const hw = Lp * (.045 + .22 * Math.sqrt(o.u)) * wMul * BY, nx = -o.d[1], ny = o.d[0]; Lf.push(scr(o.p[0] + nx * hw, o.p[1] + ny * hw, 0)); Rt.push(scr(o.p[0] - nx * hw, o.p[1] - ny * hw, 0)); }
          const gr = ctx.createLinearGradient(st[0], st[1], end[0], end[1]); gr.addColorStop(0, `rgba(255,255,255,${al * k})`); gr.addColorStop(.4, `rgba(255,255,255,${al * k * .45})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.save(); ctx.globalAlpha = a; ctx.filter = `blur(${Math.max(.5, Lp * blur * q).toFixed(1)}px)`; ctx.fillStyle = gr; ctx.beginPath(); Lf.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); for (let i = Rt.length - 1; i >= 0; i--) ctx.lineTo(Rt[i][0], Rt[i][1]); ctx.closePath(); ctx.fill(); ctx.restore();
        }
        for (const sgn of [1, -1]) {
          const arm = S.map(o => { const hw = Lp * (.06 + .5 * o.u) * BY * sgn; return scr(o.p[0] - o.d[1] * hw, o.p[1] + o.d[0] * hw, 0); });
          const gr = ctx.createLinearGradient(st[0], st[1], end[0], end[1]); gr.addColorStop(0, `rgba(255,255,255,${.4 * k})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = gr; ctx.lineWidth = Math.max(.7, Lp * .008 * q); ctx.lineJoin = 'round'; ctx.beginPath(); arm.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); ctx.stroke(); ctx.restore();
        }
      }
      ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round';
      // bow wave
      ctx.globalAlpha = a * .5 * k; ctx.lineWidth = Math.max(.8, Lp * .01 * q);
      for (const sgn of [1, -1]) { const p0 = flat(.5, 0), p1 = flat(.4, sgn * .1), p2 = flat(.26, sgn * .12), s0 = scr(p0[0], p0[1], 0), s1 = scr(p1[0], p1[1], 0), s2 = scr(p2[0], p2[1], 0); ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.quadraticCurveTo(s1[0], s1[1], s2[0], s2[1]); ctx.stroke(); }
    }
  }
  ctx.restore();
  // the model itself: painted into its own layer and laid on in one go, so a fading ship does not show its inside
  const k = ctx.getTransform().a || 1, x0 = Math.floor(bx0 - 3), y0 = Math.floor(by0 - 3), cw = Math.ceil((bx1 - x0 + 3) * k), ch = Math.ceil((by1 - y0 + 3) * k);
  const direct = a >= .999 || cw * ch > 6e6;
  let g = ctx;
  if (!direct) { shipCv = layer(shipCv, cw, ch); g = shipCv.getContext('2d'); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); }
  g.save(); g.lineJoin = 'round'; g.lineWidth = Math.max(.4, .6 * q); g.strokeStyle = 'rgba(8,8,8,.45)';
  for (const o of drawn) {
    const n = o.f.n, wn = [n[0] * dir[0] + n[1] * port[0], n[0] * dir[1] + n[1] * port[1], n[2]];
    const lam = Math.max(0, wn[0] * sun[0] + wn[1] * sun[1] + wn[2] * sun[2]), kk = .48 + .62 * lam, c = col[o.f.r] || hull;
    g.fillStyle = `rgb(${Math.min(255, c[0] * kk) | 0},${Math.min(255, c[1] * kk) | 0},${Math.min(255, c[2] * kk) | 0})`;
    g.beginPath(); o.sp.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); if (o.f.r !== 'barrel' && o.f.r !== 'mast') g.stroke();
  }
  g.restore();
  if (!direct) { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(shipCv, x0, y0, cw / k, ch / k); ctx.restore(); }
  // flag badge on a thin pin
  ctx.save(); ctx.globalAlpha = a;
  if (hasBadge) {
    ctx.lineCap = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = Math.max(1.5, 3 * q); ctx.beginPath(); ctx.moveTo(anchor[0], anchor[1]); ctx.lineTo(bc[0], bc[1] + R); ctx.stroke();
    ctx.strokeStyle = it.ring || '#efe6d4'; ctx.lineWidth = Math.max(.8, 1.4 * q); ctx.stroke();
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 10 * q; ctx.shadowOffsetY = 3 * q; ctx.beginPath(); ctx.arc(bc[0], bc[1], R, 0, 7); ctx.fillStyle = '#1c1712'; ctx.fill(); ctx.restore();
    const fim = flagImg(it.flag), ri = R * .84;
    ctx.save(); ctx.beginPath(); ctx.arc(bc[0], bc[1], ri, 0, 7); ctx.clip();
    if (fim) coverDraw(ctx, fim, bc[0], bc[1], ri * 2, ri * 2); else { ctx.fillStyle = '#3a332b'; ctx.fillRect(bc[0] - ri, bc[1] - ri, ri * 2, ri * 2); }
    const gl = ctx.createLinearGradient(bc[0] - ri, bc[1] - ri, bc[0] + ri, bc[1] + ri); gl.addColorStop(0, 'rgba(255,255,255,.2)'); gl.addColorStop(.5, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,.22)'); ctx.fillStyle = gl; ctx.fillRect(bc[0] - ri, bc[1] - ri, ri * 2, ri * 2);
    ctx.restore();
    ctx.beginPath(); ctx.arc(bc[0], bc[1], R * .92, 0, 7); ctx.lineWidth = R * .16; ctx.strokeStyle = it.ring || '#efe6d4'; ctx.stroke();
    ctx.beginPath(); ctx.arc(bc[0], bc[1], R, 0, 7); ctx.lineWidth = Math.max(1, 1.6 * q); ctx.strokeStyle = OUT; ctx.stroke();
  }
  // optional name under the ship
  if (it.text) {
    const fs = nz(it.labelSize, 24) * q * sc, y = Math.max(by1, hullBot) + 5 * q; ctx.font = font(2, fs, th.font); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    ctx.lineWidth = fs * .22; ctx.strokeStyle = OUT; ctx.strokeText(it.text, F0s(), y); ctx.fillStyle = it.textColor || '#f3e7cc'; ctx.fillText(it.text, F0s(), y);
    const tw = ctx.measureText(it.text).width, right = box[0] + box[2]; box[0] = Math.min(box[0], F0s() - tw / 2); box[2] = Math.max(right, F0s() + tw / 2) - box[0]; box[3] = Math.max(box[3], y + fs * 1.15 - box[1]);
  }
  ctx.restore(); return box;
  function F0s() { return scr(F0[0], F0[1], 0)[0]; }
}
// calm, cinematic entrance: the point appears, the line draws out of it, the octagon settles in, the flag and the name follow
function drawPortrait(ctx, p, it, t, a, cam, th, still) {
  const L = portLayout(p, it, cam), { q, S, hw, cx, cy } = L;
  if (a <= 0) return L;
  const rise = Math.max(.2, num_(it.rise, 1.4));
  let k = 1;
  if (!still && it.anim !== 'fade') { const kin = it.riseIn === false ? 1 : (t - it.start) / rise, kout = it.sinkOut === false ? 1 : (it.end - t) / (rise * .6); k = clamp(Math.min(kin, kout)); }
  const kDot = easeOut(ramp(k, 0, .14)), kRing = ramp(k, 0, .75), kLine = ease(ramp(k, .06, .48)), kOct = easeOut(ramp(k, .36, .8)), kFlag = easeOut(ramp(k, .62, .88)), kPlate = ease(ramp(k, .56, .92)), kText = ramp(k, .78, 1);
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // a single faint ring on the ground as the point appears
  if (it.anim !== 'fade' && kRing > 0 && kRing < 1) { const rr = (8 + 46 * easeOut(kRing)) * q; ctx.save(); ctx.globalAlpha = a * .5 * (1 - kRing); ctx.strokeStyle = it.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p[0], p[1], rr, rr * Math.max(.3, cam.c), 0, 0, 7); ctx.stroke(); ctx.restore(); }
  // leader line, drawn from the map point out to the octagon
  if (kLine > 0) {
    const ex = lerp(p[0], L.ax, kLine), ey = lerp(p[1], L.ay, kLine), lw = Math.max(1.5, 2.6 * q);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(ex, ey); ctx.strokeStyle = OUT; ctx.lineWidth = lw + 3; ctx.stroke(); ctx.strokeStyle = it.color; ctx.lineWidth = lw; ctx.stroke();
  }
  if (kDot > 0) { const r = 6 * q * kDot; ctx.beginPath(); ctx.ellipse(p[0], p[1], r, r * Math.max(.45, cam.c), 0, 0, 7); ctx.fillStyle = it.color; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.stroke(); }
  if (kOct > 0) {
    // drifts the last few pixels out from the line's direction while fading in
    const dx = cx - L.ax, dy = cy - L.ay, dl = Math.hypot(dx, dy) || 1, drift = (1 - kOct) * 14 * q;
    ctx.save(); ctx.globalAlpha = a * kOct; ctx.translate(cx - dx / dl * drift, cy - dy / dl * drift); const sc = .96 + .04 * kOct; ctx.scale(sc, sc);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 24 * q; ctx.shadowOffsetY = 8 * q; octPath(ctx, 0, 0, hw); ctx.fillStyle = '#1c1712'; ctx.fill(); ctx.restore();
    const im = img(it.src);
    ctx.save(); octPath(ctx, 0, 0, hw); ctx.clip();
    if (im) coverDraw(ctx, im, 0, 0, S, S, Math.max(1, num_(it.imgZoom, 1)), clamp(num_(it.imgY, 0), -1, 1));
    else { ctx.fillStyle = '#3a332b'; ctx.fillRect(-hw, -hw, S, S); ctx.fillStyle = '#6b5f51'; ctx.beginPath(); ctx.arc(0, -hw * .25, hw * .32, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, hw * .62, hw * .62, hw * .5, 0, Math.PI, 0); ctx.fill(); }
    ctx.restore();
    octPath(ctx, 0, 0, hw); ctx.strokeStyle = OUT; ctx.lineWidth = S * .05 + 3; ctx.stroke(); ctx.strokeStyle = it.color; ctx.lineWidth = S * .036; ctx.stroke();
    // name plate across the lower part, revealed left to right
    if (kPlate > 0) {
      const y0 = L.plY - cy - L.plH / 2, x0 = -L.plW / 2, w = L.plW * kPlate;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 10 * q; ctx.fillStyle = it.plateColor || '#efe6d4'; ctx.fillRect(x0, y0, w, L.plH); ctx.restore();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, w, L.plH);
      if (kText > 0) {
        ctx.save(); ctx.globalAlpha *= kText; ctx.beginPath(); ctx.rect(x0, y0, w, L.plH); ctx.clip();
        const fam = th.font, name = it.upper === false ? String(it.text || '') : String(it.text || '').toLocaleUpperCase('tr'), maxW = L.plW * .88;
        let fs = L.plH * (it.sub ? .42 : .56); ctx.font = font(2, fs, fam); ctx.letterSpacing = `${fs * .04}px`;
        const mw = ctx.measureText(name).width; if (mw > maxW) { fs *= maxW / mw; ctx.font = font(2, fs, fam); ctx.letterSpacing = `${fs * .04}px`; }
        ctx.fillStyle = it.textColor || '#15120f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(name, 0, y0 + L.plH * (it.sub ? .37 : .53));
        if (it.sub) { let fs2 = L.plH * .26; ctx.font = font(0, fs2, fam); ctx.letterSpacing = '0px'; const w2 = ctx.measureText(it.sub).width; if (w2 > maxW) { fs2 *= maxW / w2; ctx.font = font(0, fs2, fam); } ctx.globalAlpha *= .85; ctx.fillText(it.sub, 0, y0 + L.plH * .75); }
        ctx.restore();
      }
    }
    // flag badge on the upper right corner, partly inside the octagon
    const fim = flagImg(it.flag);
    if (fim && kFlag > 0) {
      const fx = L.fx - cx, fy = L.fy - cy, fr = L.fr * (.85 + .15 * kFlag);
      ctx.save(); ctx.globalAlpha *= kFlag;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 10 * q; ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 7); ctx.fillStyle = '#1c1712'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 7); ctx.clip(); coverDraw(ctx, fim, fx, fy, fr * 2, fr * 2); ctx.restore();
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 7); ctx.strokeStyle = OUT; ctx.lineWidth = S * .03 + 3; ctx.stroke(); ctx.strokeStyle = it.color; ctx.lineWidth = S * .022; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore(); return L;
}
// paper grain and vignette, over the map and under every layer
function drawFinish(ctx, w, h, th, C) {
  const k = ctx.getTransform().a || 1, ow = Math.ceil(w * k - 1e-6), oh = Math.ceil(h * k - 1e-6);
  const fkey = [w, h, k, th.vignette, th.grain].join('|');
  if (C.fkey !== fkey) {
    C.fkey = fkey; C.finish = layer(C.finish, ow, oh); const fx = C.finish.getContext('2d'); fx.setTransform(k, 0, 0, k, 0, 0);
    if (th.vignette > 0) { const g = fx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .4, w / 2, h / 2, Math.max(w, h) * .72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${th.vignette})`); fx.fillStyle = g; fx.fillRect(0, 0, w, h); }
    if (th.grain > 0) { fx.globalAlpha = th.grain; fx.fillStyle = grain(fx); fx.fillRect(0, 0, w, h); }
  }
  put(ctx, C.finish);
}
// every layer of the 'over' zone, bottom track first. Lines and arrows lie on the ground: in 3D a run of them is drawn
// flat and laid into perspective together, so they foreshorten like the map, yet keep their place in the layer order.
function drawOverlays(ctx, w, h, t, o, th, ed, pr, G) {
  const list = P.items.filter(it => ZONE(it) === 'over' && !tHidden(it)).sort(byTrack);
  for (let i = 0; i < list.length;) {
    if (list[i].type === 'line' || list[i].type === 'arrow') {
      const run = []; while (i < list.length && (list[i].type === 'line' || list[i].type === 'arrow')) run.push(list[i++]);
      if (!G) for (const it of run) drawPath(ctx, pr, it, t, o, ed, null);
      else { const fr = run.filter(x => !is3DArrow(x)); if (fr.length) drawPathRun(ctx, w, h, fr, t, o, ed, G); for (const x of run) if (is3DArrow(x)) drawArrow3D(ctx, pr, x, t, o, ed); }
      continue;
    }
    if (isSnow(list[i])) { i++; continue; }
    drawOne(ctx, w, h, t, o, th, ed, pr, list[i++]);
  }
  for (const it of list) if (isSnow(it)) drawOne(ctx, w, h, t, o, th, ed, pr, it);
}
function drawPath(ctx, pr, it, t, o, ed, conv) {
  const a = vis(it, t), full = o.full === it.id;
  if (a <= 0 && !full && (!ed || it.id !== sel)) return null;
  const src = it.type === 'line' ? shapeAt(it, t, true) : it.points; if (!src || src.length < 2) return null;
  const S = src.map(p => pr(p)); const pts = it.smooth === false || it.type === 'line' && !it.smooth ? S : catmull(S);
  if (ed && !tLocked(it)) hits.push({ id: it.id, poly: conv ? pts.map(conv) : pts });
  if (a <= 0 && !full) return null;
  const prog = full || !(it.drawTime > 0) ? 1 : easeOut(ramp(t, it.start, it.start + it.drawTime));
  if (it.type === 'line') drawLine(ctx, pts, prog, it, full ? Math.max(a, .55) : a); else drawArrow(ctx, pts, prog, it, full ? Math.max(a, .55) : a);
  return pts;
}

// ---------- documentary-style 3D arrows: in the tilted (3D) view an arrow can take off, fly and land, with volume and a shadow ----------
const ELEV = { flat: 'Yerde', arc: 'Yay: yerden kalkar, hedefe iner', rise: 'Yerden kalkar, havada gider', land: 'Havadan gelir, yere iner', high: 'Baştan sona havada' };
const is3DArrow = it => it.type === 'arrow' && ((it.elev && it.elev !== 'flat') || nz(it.thick, 0) > 0);
function elevAt(it, u) {
  const sm = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  switch (it.elev) { case 'arc': return Math.sin(Math.PI * clamp(u)); case 'rise': return sm(u / .4); case 'land': return 1 - sm((u - .6) / .4); case 'high': return 1; default: return 0; }
}
// like tFwd, for a point z pixels above the ground
function tFwdH(T, x, y, z) {
  const mx = x - T.w / 2, my = y - T.h / 2, gx = T.cb * mx - T.sb * my, gy = T.sb * mx + T.cb * my;
  const d = Math.max(T.f - gy * T.s - z * T.c, T.f * .05);
  return [T.w / 2 + gx * T.f / d, T.h / 2 + (gy * T.c - z * T.s) * T.f / d];
}
function resample(pts, step) {
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1]; if (!(tot > 0)) return { P: pts.slice(), S: pts.map(() => 0), tot: 0 };
  const n = Math.min(600, Math.max(2, Math.ceil(tot / step))), P = [], S = []; let j = 1;
  for (let k = 0; k <= n; k++) { const s = tot * k / n; while (j < L.length - 1 && L[j] < s) j++; const u = (s - L[j - 1]) / ((L[j] - L[j - 1]) || 1); P.push([lerp(pts[j - 1][0], pts[j][0], u), lerp(pts[j - 1][1], pts[j][1], u)]); S.push(s); }
  return { P, S, tot };
}
const darken = (hex, k) => { const c = String(hex).replace('#', ''), n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c.slice(0, 6), 16); if (!isFinite(n)) return '#333'; const f = v => Math.round(v * k).toString(16).padStart(2, '0'); return '#' + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255); };
function drawArrow3D(ctx, pr, it, t, o, ed) {
  const T = pr.tilt, fl = pr.flat; if (!T || !fl) return;
  const a0 = vis(it, t), full = o.full === it.id; if (a0 <= 0 && !full && (!ed || it.id !== sel)) return;
  const src = it.points; if (!src || src.length < 2) return;
  const S0 = src.map(p => fl(p)); if (S0.some(p => !p)) return;
  const { P: G, S, tot } = resample(it.smooth === false ? S0 : catmull(S0), 4); if (tot < 2) return;
  const w = it.width || 18, hw = w / 2, head = w * 1.9 * (it.head || 1), H = clamp(nz(it.elevH, 25), 0, 100) / 100 * tot, th = clamp(nz(it.thick, 0), 0, 3) * w;
  const zf = s => elevAt(it, s / tot) * H, P3 = (p, z) => tFwdH(T, p[0], p[1], z);
  const prog = full || !(it.drawTime > 0) ? 1 : easeOut(ramp(t, it.start, it.start + it.drawTime)), a = full ? Math.max(a0, .55) : a0;
  // the part drawn so far
  const sEnd = prog * tot; let m = 0; while (m < S.length - 1 && S[m + 1] <= sEnd) m++;
  const pts = G.slice(0, m + 1), ss = S.slice(0, m + 1);
  if (m < S.length - 1 && sEnd > S[m] + .01) { const u = (sEnd - S[m]) / (S[m + 1] - S[m]); pts.push([lerp(G[m][0], G[m + 1][0], u), lerp(G[m][1], G[m + 1][1], u)]); ss.push(sEnd); }
  if (ed && !tLocked(it)) { hits.push({ id: it.id, poly: pts.map((p, i) => P3(p, zf(ss[i]) + th)) }); hits.push({ id: it.id, poly: pts.map(p => P3(p, 0)) }); }
  if ((a <= 0 && !full) || pts.length < 2 || sEnd < 2) return;
  const n = pts.length - 1, end = pts[n]; let b = n; while (b > 0 && sEnd - ss[b] < head * .6) b--;
  let dx = end[0] - pts[b][0], dy = end[1] - pts[b][1]; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
  const bodyEnd = Math.max(0, sEnd - head * .8);
  // body edges (ground position + height), then the head
  const Lf = [], Rt = [];
  const edge = (p, q, s) => { const nx = -q[1], ny = q[0], z = zf(s); Lf.push([p[0] + nx * hw, p[1] + ny * hw, z]); Rt.push([p[0] - nx * hw, p[1] - ny * hw, z]); };
  for (let i = 0; i <= n && ss[i] <= bodyEnd; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n, i + 1)]; let tx = p1[0] - p0[0], ty = p1[1] - p0[1]; const tl = Math.hypot(tx, ty) || 1; edge(pts[i], [tx / tl, ty / tl], ss[i]); }
  const se = [end[0] - dx * head * .8, end[1] - dy * head * .8]; edge(se, [dx, dy], bodyEnd);
  const zt = zf(sEnd), zb = zf(Math.max(0, sEnd - head * 1.1)), rot = (k) => [end[0] - (dx * Math.cos(k) - dy * Math.sin(k)) * head * 1.25, end[1] - (dy * Math.cos(k) + dx * Math.sin(k)) * head * 1.25];
  const hl = rot(-.55), hr = rot(.55);
  const V = [...Lf, [hl[0], hl[1], zb], [end[0] + dx * 2, end[1] + dy * 2, zt], [hr[0], hr[1], zb], ...Rt.reverse()];
  const poly = (dz, flat) => { ctx.beginPath(); V.forEach((v, i) => { const q = P3(v, flat ? 0 : v[2] + dz); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); };
  ctx.save(); ctx.lineJoin = 'round';
  if (H > 1) {   // shadow on the ground, fainter where the arrow is high
    ctx.globalAlpha = a * .32; ctx.fillStyle = '#000'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 10; poly(0, true); ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = a;
  if (th > .5) {   // volume: stacked slices in a darker shade
    const hpx = Math.abs(P3(end, zt + th)[1] - P3(end, zt)[1]), N = clamp(Math.ceil(hpx / 1.2), 2, 16), side = darken(it.color, .55);
    poly(0); ctx.fillStyle = darken(it.color, .4); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = side; for (let k = 1; k < N; k++) { poly(th * k / N); ctx.fill(); }
  } else if (H > 1) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8; }
  poly(th); ctx.fillStyle = it.color; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = OUT; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.restore();
}
function drawPathRun(ctx, w, h, run, t, o, ed, G) {
  const { T, prF, fw, fh, ox, oy, k, kF, C } = G;
  C.run = layer(C.run, Math.ceil(fw * kF), Math.ceil(fh * kF)); const R = C.run.getContext('2d'); R.setTransform(kF, 0, 0, kF, 0, 0);
  const conv = p => tFwd(T, p[0] - ox, p[1] - oy); let y0 = Infinity, y1 = -Infinity;
  for (const it of run) {
    const pts = drawPath(R, prF, it, t, o, ed, conv); if (!pts) continue;
    const pad = (it.width || 4) * 2.5 + 30; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of pts) { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
    for (const [x, y] of [[a0 - pad, b0 - pad], [a1 + pad, b0 - pad], [a0 - pad, b1 + pad], [a1 + pad, b1 + pad]]) { const q = conv([x, y]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  }
  if (!(y1 > y0)) return;
  warp(ctx, C.run, C.run.width / kF, C.run.height / kF, w / 2 + ox, h / 2 + oy, w, h, k, T, [Math.max(0, y0), Math.min(h, y1)]);
  ctx.setTransform(k, 0, 0, k, 0, 0);
}
const scaled = (ctx, p, s, fn) => { if (s === 1 || !p) return fn(); ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(s, s); ctx.translate(-p[0], -p[1]); const r = fn(); ctx.restore(); return r; };
const sbox = (b, p, s) => !b || s === 1 || !p ? b : [p[0] + (b[0] - p[0]) * s, p[1] + (b[1] - p[1]) * s, b[2] * s, b[3] * s];
// one upright / screen layer, with its keyframed position, scale and opacity
function drawOne(ctx, w, h, t, o, th, ed, pr, it) {
  let a = vis(it, t);
  if (it.type === 'effect') { if (a > 0) drawEffect(ctx, w, h, it, t, a); return; }
  if (a <= 0 && (!ed || (it.id !== sel && o.full !== it.id))) return;
  const v = animAt(it, t), s = clamp(nz(v.s, 1), .01, 50); a *= clamp(nz(v.op, 1));
  const can = ed && !tLocked(it), hit = x => { if (can && x) hits.push({ id: it.id, ...x }); };
  const still = ed && o.full === it.id && a <= 0;
  if (it.type === 'army') { const b = drawArmy(ctx, pr, v, t, still ? .55 : a, th, still, s); hit({ box: b }); return; }
  if (it.type === 'ship') { const b = drawShip(ctx, pr, v, it, t, still ? .55 : a, th, s); hit({ box: b }); return; }
  if (it.type === 'fx') { const b = drawFx(ctx, pr, it, v, t, still ? 0 : a, s, ed && o.full === it.id); if (b) hit({ box: b }); return; }
  if (isMapAnch(it)) {
    const p = pr([v.lon, v.lat]); if (!p) return;
    if (it.type === 'marker') {
      hit({ circle: [p[0], p[1], 18 * s] });
      scaled(ctx, p, s, () => { if (o.full === it.id && it.kind === 'flash' && t > it.start + 1) drawMarker(ctx, p, v, it.start + .45, Math.max(a, .8)); else if (a > 0) drawMarker(ctx, p, v, t, a); });
    } else if (it.type === 'label') hit({ box: sbox(scaled(ctx, p, s, () => drawLabel(ctx, p, v, t, a, th)), p, s) });
    else if (it.type === 'portrait') { const L = scaled(ctx, p, s, () => drawPortrait(ctx, p, v, t, still ? .55 : a, camInfo(pr, [v.lon, v.lat]), th, still)); hit({ box: sbox(L.box, p, s) }); hit({ circle: [p[0], p[1], 14] }); }
    else hit({ box: sbox(scaled(ctx, p, s, () => drawImage(ctx, p[0], p[1], v, a)), p, s) });
    return;
  }
  const p = [v.x * w, v.y * h];
  if (it.type === 'text') hit({ box: sbox(scaled(ctx, p, s, () => drawText(ctx, w, h, v, t, a, th)), p, s), screen: true });
  else if (it.type === 'legend') hit({ box: sbox(scaled(ctx, p, s, () => drawLegend(ctx, w, h, v, a, th)), p, s), screen: true });
  else if (it.type === 'image') hit({ box: sbox(scaled(ctx, p, s, () => drawImage(ctx, p[0], p[1], v, a)), p, s), screen: true });
}
function landMask(C, ow, oh, k) { if (!C.mask || C.maskKey !== C.key) { C.mask = layer(C.mask, ow, oh); const mx = C.mask.getContext('2d'); mx.setTransform(k, 0, 0, k, 0, 0); mx.fillStyle = '#fff'; mx.fill(C.land); C.maskKey = C.key; } return C.mask; }
function fpath(C, f) { let p = C.paths.get(f); if (!p) { p = C.gp(f); C.paths.set(f, p); } return p; }
const OUT = 'rgba(15,10,8,.85)';
// ---------- tracks ----------
// Two zones, like CapCut's main track and overlay tracks: 'map' holds the country / area colours (part of the map itself,
// under the borders), 'over' holds everything else. Inside a zone a higher track is drawn in front.
const ZONE = it => it.type === 'region' || it.type === 'area' ? 'map' : 'over';
const byTrack = (a, b) => (a.track ?? 0) - (b.track ?? 0) || a.start - b.start;
const overlaps = (a, b) => a.start < b.end - 1e-3 && b.start < a.end - 1e-3;
const tMeta = (z, n) => P.tracks?.[z]?.[n] || {};
const tHidden = it => !!tMeta(ZONE(it), it.track).hide;
const tLocked = it => !!tMeta(ZONE(it), it.track).lock;
const fitsTrack = (c, z, n, ignore) => !P.items.some(o => o !== c && !ignore?.has(o.id) && ZONE(o) === z && o.track === n && overlaps(o, c));
function nTracks(z, p = P) { let m = -1; for (const i of p.items) if (ZONE(i) === z && Number.isInteger(i.track)) m = Math.max(m, i.track); return m + 1; }
function insertTrack(z, at) { for (const i of P.items) if (ZONE(i) === z && i.track >= at) i.track++; P.tracks[z].splice(at, 0, {}); }
function compactTracks() {
  for (const z of ['map', 'over']) {
    const used = [...new Set(P.items.filter(i => ZONE(i) === z).map(i => i.track))].sort((a, b) => a - b);
    const re = new Map(used.map((n, j) => [n, j])), meta = used.map(n => P.tracks[z][n] || {});
    for (const i of P.items) if (ZONE(i) === z) i.track = re.get(i.track);
    P.tracks[z] = meta;
  }
}
// a new item goes on the top track of its zone, or on a new track above it when that one is busy at that time
function placeOnTop(it) {
  const z = ZONE(it), others = P.items.filter(o => o !== it && ZONE(o) === z && Number.isInteger(o.track));
  const top = others.length ? Math.max(...others.map(o => o.track)) : -1;
  it.track = top >= 0 && !others.some(o => o.track === top && overlaps(o, it)) ? top : top + 1;
}
// moves clips to track `at` of zone z; with ins (or when they don't fit there) a new track is opened at `at`
function moveClipsToTrack(ids, z, at, ins) {
  const cs = ids.map(item).filter(c => c && ZONE(c) === z); if (!cs.length) return;
  const set = new Set(cs.map(c => c.id));
  const mutual = cs.some((a, i) => cs.some((b, j) => j > i && overlaps(a, b)));
  if (!ins && at >= 0 && at < nTracks(z) && !mutual && cs.every(c => fitsTrack(c, z, at, set))) { cs.forEach(c => c.track = at); return; }
  if (!ins && at > cs[0].track) at++;   // dropped on a busy track while moving up: open a new track just above it
  at = clamp(at, 0, nTracks(z)); insertTrack(z, at); const made = [at];
  for (const c of cs.sort((a, b) => a.start - b.start)) {
    let n = made.find(k => !cs.some(o => o !== c && o.track === k && set.has(o.id) && o._placed && overlaps(o, c)));
    if (n == null) { n = made[made.length - 1] + 1; insertTrack(z, n); made.push(n); }
    c.track = n; c._placed = true;
  }
  cs.forEach(c => delete c._placed);
}
// after moving or trimming in time: a clip that now overlaps another on its track hops onto a new track above it
function resolveOverlaps(ids) {
  for (const id of ids) { const c = item(id); if (!c) continue; const z = ZONE(c); if (!fitsTrack(c, z, c.track)) moveClipsToTrack([id], z, c.track + 1, true); }
}
// old projects: put every item on a track, keeping the old drawing order (map paths, armies, map labels, screen things)
function assignTracks(p) {
  const bad = p.items.some(i => !Number.isInteger(i.track));
  if (bad) {
    const cat = i => ({ region: 0, area: 0, line: 1, arrow: 1, army: 2, ship: 2, marker: 3, label: 3, portrait: 3, fx: 3, effect: 4, text: 4, legend: 4 }[i.type] ?? (i.anchor === 'map' ? 3 : 4));
    for (const z of ['map', 'over']) {
      const list = p.items.map((it, idx) => ({ it, idx })).filter(o => ZONE(o.it) === z).sort((a, b) => cat(a.it) - cat(b.it) || a.idx - b.idx);
      const placed = []; let base_ = 0, last = null;
      for (const { it } of list) {
        const c = cat(it); if (c !== last) { base_ = placed.length ? Math.max(...placed.map(q => q.track)) + 1 : 0; last = c; }
        let n = base_; for (const q of placed) if (overlaps(q, it)) n = Math.max(n, q.track + 1);
        it.track = n; placed.push(it);
      }
    }
  }
  const tr = p.tracks && typeof p.tracks === 'object' ? p.tracks : {};
  p.tracks = {}; for (const z of ['map', 'over']) p.tracks[z] = Array.from({ length: nTracks(z, p) }, (_, n) => { const m = (Array.isArray(tr[z]) && tr[z][n]) || {}; return { hide: !!m.hide, lock: !!m.lock }; });
}
function drawLine(ctx, pts, prog, it, a) {
  const { Q } = partial(pts, prog); if (Q.length < 2) return;
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); ctx.moveTo(Q[0][0], Q[0][1]); for (const q of Q.slice(1)) ctx.lineTo(q[0], q[1]); };
  if (it.dashed) ctx.setLineDash([it.width * 3.5, it.width * 2.5]);
  if (it.glow) { ctx.shadowColor = it.color; ctx.shadowBlur = 18; }
  if (it.outline) { path(); ctx.strokeStyle = OUT; ctx.lineWidth = it.width + 4; ctx.stroke(); }
  path(); ctx.strokeStyle = it.color; ctx.lineWidth = it.width; ctx.stroke();
  ctx.restore();
}
function drawArrow(ctx, pts, prog, it, a) {
  const { Q, len } = partial(pts, prog); if (len < 2 || Q.length < 2) return;
  const w = it.width, head = w * 1.9 * (it.head || 1);
  const end = Q[Q.length - 1], prev = Q[Math.max(0, Q.length - 4)];
  const ang = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
  const se = [end[0] - Math.cos(ang) * head * .8, end[1] - Math.sin(ang) * head * .8];
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = () => { ctx.beginPath(); ctx.moveTo(Q[0][0], Q[0][1]); for (let k = 1; k < Q.length - 1; k++) ctx.lineTo(Q[k][0], Q[k][1]); ctx.lineTo(se[0], se[1]); };
  if (it.dashed) ctx.setLineDash([w * 1.4, w * 1.1]);
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 12;
  line(); ctx.strokeStyle = OUT; ctx.lineWidth = w + 6; ctx.stroke();
  ctx.shadowBlur = 0; line(); ctx.strokeStyle = it.color; ctx.lineWidth = w; ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(end[0] + Math.cos(ang) * 2, end[1] + Math.sin(ang) * 2);
  ctx.lineTo(end[0] - Math.cos(ang - .55) * head * 1.25, end[1] - Math.sin(ang - .55) * head * 1.25);
  ctx.lineTo(end[0] - Math.cos(ang + .55) * head * 1.25, end[1] - Math.sin(ang + .55) * head * 1.25);
  ctx.closePath(); ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = it.color; ctx.fill();
  ctx.restore();
}
function drawMarker(ctx, p, it, t, a) {
  const s = it.size || 70; ctx.save(); ctx.globalAlpha = a;
  const ring = k => { ctx.beginPath(); ctx.arc(p[0], p[1], 10 + k * s, 0, 7); ctx.strokeStyle = hexA(it.color, (1 - k) * .95); ctx.lineWidth = 5 * (1 - k) + 1; ctx.stroke(); };
  if (it.kind === 'flash') { const k = ramp(t, it.start, it.start + 1.3); if (k < 1) { ring(k); if (k > .25) ring((k - .25) / .75); } }
  else if (it.kind === 'pulse') { for (const off of [0, .8]) { const k = (((t - it.start + off) % 1.6) + 1.6) % 1.6 / 1.6; ring(k); } ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, 7); ctx.fillStyle = it.color; ctx.fill(); }
  else { ctx.beginPath(); ctx.arc(p[0], p[1], s * .16, 0, 7); ctx.fillStyle = it.color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke(); }
  ctx.restore();
}
function drawLabel(ctx, p, it, t, a, th) {
  const size = it.size || 30, fam = th.font, rise = (1 - easeOut(ramp(t, it.start, it.start + (it.fadeIn || .01)))) * 10;
  const op = a * (it.opacity ?? 1);
  ctx.save(); ctx.globalAlpha = Math.max(op, 0); ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  let box;
  if (it.style === 'region') {
    ctx.font = font(2, size, fam); ctx.letterSpacing = `${size * .25}px`; ctx.textAlign = 'center';
    const tw = ctx.measureText(it.text).width; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 10; ctx.fillStyle = it.color;
    ctx.fillText(it.text, p[0], p[1] + rise); box = [p[0] - tw / 2, p[1] - size * .6, tw, size * 1.2];
  } else if (it.style === 'pill') {
    ctx.font = font(1, size, fam); ctx.textAlign = 'center'; const tw = ctx.measureText(it.text).width, ph = size * 1.55, pw = tw + size * 1.2;
    ctx.fillStyle = 'rgba(12,10,8,.9)'; ctx.beginPath(); ctx.roundRect(p[0] - pw / 2, p[1] - ph / 2 + rise, pw, ph, ph / 2); ctx.fill();
    ctx.strokeStyle = it.color; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(it.text, p[0], p[1] + rise + 1); box = [p[0] - pw / 2, p[1] - ph / 2, pw, ph];
  } else {
    ctx.font = font(1, size, fam); const tw = ctx.measureText(it.text).width;
    let x = p[0], y = p[1] + rise; ctx.textAlign = 'center';
    if (it.style === 'city') {
      ctx.beginPath(); ctx.arc(p[0], p[1], size * .23, 0, 7); ctx.fillStyle = it.color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke();
      const g = size * .45 + 4, sd = it.side || 'r';
      if (sd === 'r') { x = p[0] + g; ctx.textAlign = 'left'; } if (sd === 'l') { x = p[0] - g; ctx.textAlign = 'right'; }
      if (sd === 'b') y = p[1] + size * .85 + rise; if (sd === 't') y = p[1] - size * .85 + rise;
    }
    ctx.lineWidth = size * .2; ctx.strokeStyle = OUT; ctx.strokeText(it.text, x, y); ctx.fillStyle = it.color; ctx.fillText(it.text, x, y);
    const x0 = ctx.textAlign === 'left' ? x : ctx.textAlign === 'right' ? x - tw : x - tw / 2;
    box = [Math.min(x0, p[0] - 8), Math.min(y, p[1]) - size * .6, Math.max(tw, 16) + Math.abs(x0 - p[0]) * (it.style === 'city' ? 1 : 0), Math.abs(y - p[1]) + size * 1.2];
  }
  ctx.restore(); return box;
}
function drawImage(ctx, x, y, it, a) {
  const im = img(it.src); const w = it.width || 200; const h = im ? w * im.naturalHeight / im.naturalWidth : w * .66;
  const box = [x - w / 2, y - h / 2, w, h];
  if (!im || a <= 0) return box;
  ctx.save(); ctx.globalAlpha = a;
  ctx.beginPath(); if (it.shape === 'circle') { ctx.arc(x, y, Math.min(w, h) / 2, 0, 7); } else ctx.roundRect(box[0], box[1], w, h, it.shape === 'round' ? 14 : 2);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 16; ctx.fillStyle = '#000'; ctx.fill(); ctx.restore();
  ctx.save(); ctx.clip(); ctx.drawImage(im, box[0], box[1], w, h); ctx.restore();
  if (it.border) { ctx.lineWidth = 4; ctx.strokeStyle = '#f3e7cc'; ctx.stroke(); }
  ctx.restore(); return box;
}
function drawText(ctx, w, h, it, t, a, th) {
  const size = it.size || 40, fam = th.font, k = easeOut(ramp(t, it.start, it.start + (it.fadeIn || .01)));
  let dy = 0, text = it.text || '';
  if (it.anim === 'rise') dy = (1 - k) * 18;
  if (it.anim === 'type') { const d = Math.max(.6, text.length * .035); text = text.slice(0, Math.round(text.length * ramp(t, it.start, it.start + d))); }
  const x = it.x * w, y = it.y * h + dy; let box;
  ctx.save(); ctx.globalAlpha = it.anim === 'type' ? Math.min(1, a * 3) * (a > 0 ? 1 : 0) : a; ctx.textBaseline = 'alphabetic';
  if (it.style === 'title') {
    ctx.textAlign = 'center';
    if (it.band) { ctx.fillStyle = 'rgba(10,8,6,.6)'; ctx.fillRect(0, y - size * 1.15, w, size * (it.sub ? 2.15 : 1.6)); }
    ctx.font = font(2, size, fam); ctx.letterSpacing = `${size * .12}px`; ctx.fillStyle = it.color; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 20;
    ctx.fillText(text, x, y); const tw = ctx.measureText(it.text).width;
    if (it.sub) { ctx.font = subFont(Math.round(size * .34), fam); ctx.letterSpacing = '1px'; ctx.globalAlpha *= .88; ctx.fillText(it.sub, x, y + size * .6); }
    box = [x - tw / 2, y - size, tw, size * (it.sub ? 1.7 : 1.15)];
  } else if (it.style === 'caption') {
    ctx.font = font(1, size, fam); const lines = wrap(ctx, text, w * (w > h ? .67 : .8)); const lh = size * 1.25;
    const full = wrap(ctx, it.text, w * (w > h ? .67 : .8));
    const bw = Math.min(w - 40, Math.max(...full.map(l => ctx.measureText(l).width)) + size * 2), bh = size * .9 + full.length * lh;
    const bx = x - bw / 2, by = y - bh;
    ctx.fillStyle = 'rgba(14,10,8,.86)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
    ctx.fillStyle = it.accent || '#d63c2c'; ctx.fillRect(bx, by, 8, bh);
    ctx.fillStyle = it.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x, by + size * .45 + lh * (i + .5)));
    box = [bx, by - dy, bw, bh];
  } else if (it.style === 'date') {
    ctx.textAlign = 'right'; ctx.font = font(2, size, fam); ctx.letterSpacing = `${size * .05}px`; ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 18; ctx.fillStyle = it.color;
    ctx.fillText(text, x, y); ctx.shadowBlur = 0; const tw = ctx.measureText(it.text).width;
    ctx.fillStyle = it.accent || '#d63c2c'; ctx.fillRect(x - size * 1.9, y + size * .26, size * 1.9, Math.max(3, size * .06));
    box = [x - tw, y - size * .85 - dy, tw, size * 1.2];
  } else {
    const al = it.align || 'center'; ctx.textAlign = al; ctx.font = font(1, size, fam); ctx.fillStyle = it.color; ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 14;
    const lines = String(text).split('\n'), full = String(it.text).split('\n'); lines.forEach((l, i) => ctx.fillText(l, x, y + i * size * 1.2));
    const tw = Math.max(...full.map(l => ctx.measureText(l).width));
    box = [al === 'center' ? x - tw / 2 : al === 'right' ? x - tw : x, y - size * .9 - dy, tw, size * 1.2 * full.length];
  }
  ctx.restore(); return box;
}
function drawLegend(ctx, w, h, it, a, th) {
  const s = it.size || 28, x = it.x * w, y = it.y * h, ents = it.entries || [];
  ctx.save(); ctx.font = font(1, s, th.font);
  const tw = Math.max(60, ...ents.map(e => ctx.measureText(e.label).width));
  const bw = s * 2.9 + tw, bh = s * .9 + ents.length * s * 1.55;
  ctx.globalAlpha = a; ctx.fillStyle = 'rgba(14,10,8,.8)'; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 12); ctx.fill();
  ents.forEach((e, i) => {
    const yy = y + s * .55 + i * s * 1.55;
    ctx.fillStyle = paint(ctx, e.color, e.pattern); ctx.fillRect(x + s * .75, yy, s * 1.2, s * .95);
    ctx.strokeStyle = 'rgba(240,225,190,.5)'; ctx.lineWidth = 1; ctx.strokeRect(x + s * .75, yy, s * 1.2, s * .95);
    ctx.fillStyle = th.ink === '#1b1b1b' || th.ink === '#2a1d10' ? '#f3e7cc' : th.ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(e.label, x + s * 2.35, yy + s * .5);
  });
  ctx.restore(); return [x, y, bw, bh];
}
function drawEffect(ctx, w, h, it, t, a) {
  const kv = animAt(it, t);   // keyframes: op = opacity, am = density (both 1 = as set in the panel)
  a *= clamp(nz(kv.op, 1)); if (a <= 0) return;
  const am = (it.amount ?? .7) * clamp(nz(kv.am, 1), 0, 3);
  ctx.save();
  if (SNOWVID[it.kind]) {
    const v = fxVideo(it);
    if (v) { if (!vidSeekMode) vidLive(it, t, v);
      const vw = v.videoWidth || 640, vh = v.videoHeight || 360;
      // keep a copy of the last good frame: while the video is seeking (or loading) for a moment, that copy is shown,
      // so the snow (and its haze) never drops out for a frame and the picture does not flash darker
      let src = null;
      if (v.readyState >= 2) { if (!v._last) { v._last = document.createElement('canvas'); v._last.width = vw; v._last.height = vh; v._lx = v._last.getContext('2d'); } v._lx.drawImage(v, 0, 0, vw, vh); v._ok = true; src = v; }
      else if (v._ok) src = v._last;
      if (src) {
        const z = clamp(nz(it.zoom, 1), 1, 4), sc = Math.max(w / vw, h / vh) * z, dw = vw * sc, dh = vh * sc, op = clamp(nz(it.opacity, 1));
        ctx.globalCompositeOperation = 'screen';
        if (it.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
        ctx.globalAlpha = a * op * Math.min(1, am); ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
        if (am > 1) { ctx.translate(w, h); ctx.rotate(Math.PI); ctx.globalAlpha = a * op * Math.min(1, am - 1); const s2 = 1.35; ctx.drawImage(src, (w - dw * s2) / 2, (h - dh * s2) / 2, dw * s2, dh * s2); }
      } }
  } else if (it.kind === 'rain') {
    const n = Math.round(700 * am), rain = true;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(200,220,255,.55)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < n; i++) {
      const sx = (i * 977.31) % 1, sy = (i * 613.77) % 1, sz = 1 + ((i * 37) % 7) / 2.2, sp = rain ? 900 + sz * 200 : 60 + sz * 55;
      const x = ((sx * w + (rain ? -t * 120 : Math.sin(t * 1.3 + i) * 25 - t * 40 * (sz / 3))) % w + w) % w, y = (sy * h + t * sp) % h;
      if (rain) { ctx.globalAlpha = a * .6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 26); ctx.stroke(); }
      else { ctx.globalAlpha = a * (.35 + sz / 9); ctx.beginPath(); ctx.arc(x, y, sz * Math.min(w, h) / 1080, 0, 7); ctx.fill(); }
    }
  } else if (it.kind === 'dim') { ctx.globalAlpha = a * am; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); }
  else if (it.kind === 'flash') { ctx.globalAlpha = a * am; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  else if (it.kind === 'sepia') { ctx.globalAlpha = a * am * .55; ctx.globalCompositeOperation = 'color'; ctx.fillStyle = '#8a6a3a'; ctx.fillRect(0, 0, w, h); }
  ctx.restore();
}

// ---------- war effects: explosion, fire, gunfire ----------
// sprites and sounds are free (CC0) assets from OpenGameArt.org: explosions by StumpyStrust, fire by Mikodrak (Martin Jelinek),
// muzzle flashes by zisongbr, flash / smoke / dust puffs by Kenney, gun sounds from The Free Firearm Sound Library,
// explosion sounds by Joth and NenadSimic, fireplace loop by PagDev. Filmed snow: Videezy.com (free licence, credit "Videezy").
const FXM = {"ex1": {"fw": 100, "fh": 100, "cols": 10, "n": 94, "fps": 30}, "ex2": {"fw": 100, "fh": 100, "cols": 10, "n": 81, "fps": 30}, "ex3": {"fw": 100, "fh": 100, "cols": 10, "n": 59, "fps": 30}, "fire1": {"fw": 81, "fh": 123, "cols": 8, "n": 40, "fps": 25}, "fire2": {"fw": 81, "fh": 123, "cols": 8, "n": 40, "fps": 25}, "muzzle": {"fw": 160, "fh": 80, "cols": 4, "n": 4}, "flash": {"fw": 96, "fh": 96, "cols": 9, "n": 9}, "puff": {"fw": 72, "fh": 72, "cols": 7, "n": 7}, "smoke": {"fw": 128, "fh": 128, "cols": 7, "n": 7}};
const FXIMGS = Object.keys(FXM);
const FXA = k => img(window.__FX?.[k]);
const hash01 = (s, i) => { let h = 2166136261 ^ i; for (let j = 0; j < s.length; j++) h = Math.imul(h ^ s.charCodeAt(j), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function sprite(ctx, key, f, x, y, w, h, rot = 0) {
  const im = FXA(key), m = FXM[key]; if (!im || !m) return;
  f = ((Math.floor(f) % m.n) + m.n) % m.n; const sx = (f % m.cols) * m.fw, sy = Math.floor(f / m.cols) * m.fh;
  if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(im, sx, sy, m.fw, m.fh, -w / 2, -h / 2, w, h); ctx.restore(); }
  else ctx.drawImage(im, sx, sy, m.fw, m.fh, x - w / 2, y - h / 2, w, h);
}
const aimName = d => { d = ((Math.round(d) % 360) + 360) % 360; return d + '° ' + (window.I18N?.lang === 'en' ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] : ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'])[Math.round(d / 45) % 8]; };
const FXKINDS = { explosion: 'Patlama', fire: 'Yangın / ateş', gunfire: 'Silahla ateş (tarama)' };
const FXSIZE = { explosion: 150, fire: 90, gunfire: 90 };
// when each blast of an explosion item goes off (several blasts, optionally repeating)
function blasts(it) {
  const n = clamp(Math.round(nz(it.amount, 1)), 1, 12), rep = Math.max(0, nz(it.repeat, 0)), out = [];
  for (let c = 0; c < 400; c++) {
    const base = it.start + c * Math.max(rep, .3); if (base > it.end - .05) break;
    for (let i = 0; i < n; i++) { const t0 = base + (i ? hash01(it.id, i * 7 + c * 131) * Math.min(1.5, .3 * n) : 0); if (t0 < it.end) out.push({ t0, i, c }); }
    if (!rep) break;
  }
  return out;
}
// where the shots come from: the linked army (it follows it) or the item's own point
const gunArmy = it => { const ar = it.army && item(it.army); return ar && ar.type === 'army' ? ar : null; };
function fxFrom(it, v, t) { const ar = gunArmy(it); if (ar) { const a = animAt(ar, t); return [a.lon, a.lat]; } return [v.lon, v.lat]; }
// where they land: with an army, a direction (0 = north, 90 = east) and a range in km from the army, so it moves with it
function gunTarget(it, v, t) {
  if (!gunArmy(it)) return [v.tlon, v.tlat];
  const [lo, la] = fxFrom(it, v, t), an = nz(v.aim, 90) * Math.PI / 180, r = Math.max(1, nz(v.rng, 60));
  return [lo + r * Math.sin(an) / (111.32 * Math.max(.1, Math.cos(la * Math.PI / 180))), clamp(la + r * Math.cos(an) / 111.32, -85, 85)];
}
function aimTo(it, t, g) {   // direction and range from the army to a map point
  const [lo, la] = fxFrom(it, it, t), dx = wrapLon(g[0] - lo) * 111.32 * Math.cos(la * Math.PI / 180), dy = (g[1] - la) * 111.32;
  return [Math.round(((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360), Math.max(1, Math.round(Math.hypot(dx, dy)))];
}
// the shots, taken from the gun sound itself, so every flash and tracer comes with a bang. The machine gun loops are made of
// whole, real recorded full-auto 7.62 mm bursts (near and mid distance, CC0, The Free Firearm Sound Library); the far sound
// is its own recording, so it has its own shot table.
const GUNON = {"mg": {"d": 10.0, "on": [0.113, 0.2135, 0.305, 0.3985, 0.492, 0.5835, 0.673, 0.7625, 0.854, 0.945, 1.5645, 1.657, 1.748, 1.839, 2.6645, 2.756, 2.8465, 2.9395, 3.0295, 3.1215, 3.212, 3.3045, 3.3935, 3.483, 3.573, 4.2635, 4.355, 4.4455, 4.5355, 5.2133, 5.3164, 5.4103, 5.5062, 5.6021, 5.6959, 5.7877, 5.8795, 5.9733, 6.0667, 6.7132, 6.8029, 6.8917, 6.9799, 7.5641, 7.6534, 7.7417, 7.8324, 7.9202, 8.01, 8.0983, 8.1885, 8.2754, 8.3627, 8.4505, 9.0647, 9.1586, 9.251, 9.3434]}, "mg_far": {"d": 10.0, "on": [0.1145, 0.206, 0.3095, 0.3665, 0.4555, 0.5735, 0.664, 0.786, 1.4645, 1.541, 1.634, 1.7385, 1.817, 2.6145, 2.686, 2.7975, 2.8705, 2.9805, 3.074, 3.164, 3.2665, 4.1645, 4.256, 4.35, 5.1645, 5.231, 5.3465, 5.4375, 5.5295, 5.62, 6.6645, 6.7555, 6.855, 6.9205, 7.0265, 7.5641, 7.6534, 7.7544, 7.81, 7.8968, 8.012, 8.1002, 8.2193, 9.0645, 9.166, 9.26, 9.385]}, "rifle": {"d": 10.0, "on": [0.1368, 0.9726, 1.2526, 1.4395, 1.7424, 1.9277, 2.4882, 2.763, 3.3321, 4.4023, 4.5894, 5.1594, 6.0232, 6.9853, 7.1459, 7.9242, 8.8205, 9.7965, 9.9818]}};
// several shooters sound like several guns: up to 3 copies of the gun loop, each starting at its own moment, a little
// slower or faster (so a slightly different pitch and rhythm) and placed left / right. Layer 0 is the one a single shooter uses.
const gunLayers = it => { const n = clamp(Math.round(nz(it.amount, 1)), 1, 10), L = n <= 1 ? 1 : n <= 3 ? 2 : 3; return [{ ph: hash01(it.id, 5), r: 1, pan: 0 }, { ph: hash01(it.id, 61), r: .955, pan: -.45 }, { ph: hash01(it.id, 97), r: 1.045, pan: .45 }].slice(0, L); };
function gunShots(it, a, b) {
  const w0 = it.weapon === 'rifle' ? 'rifle' : 'mg', w = it.dist === 'far' && GUNON[w0 + '_far'] && fxSound(w0 + '_far') ? w0 + '_far' : w0;
  const on = GUNON[w].on, D0 = fxSound(w)?.duration || GUNON[w].d, out = [];
  const lo = Math.max(a, it.start), hi = Math.min(b, it.end); if (hi < lo) return out;
  gunLayers(it).forEach((Ly, li) => {
    const D = D0 / Ly.r, t0 = it.start - Ly.ph * D;   // the same timing soundSegs() gives this layer's sound
    for (let k = Math.floor((lo - t0) / D) - 1; t0 + k * D <= hi; k++) for (let j = 0; j < on.length; j++) { const ts = t0 + k * D + on[j] / Ly.r; if (ts >= lo && ts <= hi) out.push({ ts, j: li * 1e6 + k * on.length + j, li }); }
  });
  return out;
}
const scatter = (it, i, sp, c) => { if (!i) return [0, 0]; const an = hash01(it.id, i * 3 + 1) * 6.283, r = Math.sqrt(hash01(it.id, i * 3 + 2)) * sp; return [Math.cos(an) * r, Math.sin(an) * r * c]; };
function drawFx(ctx, pr, it, v, t, a, s, selOn) {
  const kind = it.kind || 'explosion';
  if (kind === 'gunfire') return drawGunfire(ctx, pr, it, v, t, a, s, selOn);
  const g = pr([v.lon, v.lat]); if (!g) return null;
  const cam = camInfo(pr, [v.lon, v.lat]), q = cam.q * s, R = Math.max(8, nz(it.size, FXSIZE[kind]) * q), sp = Math.max(0, nz(it.spread, 70)) * q, cy = Math.max(.35, cam.c);
  const box = [g[0] - sp - R * .6, g[1] - sp * cy - R * (kind === 'fire' ? 1.6 : 1), 2 * (sp + R * .6), sp * cy * 2 + R * (kind === 'fire' ? 1.7 : 1.5)];
  ctx.save();
  if (kind === 'explosion') {
    const key = 'ex' + clamp(Math.round(nz(it.variant, 1)), 1, 3), m = FXM[key]; let any = false;
    const list = a > 0 ? blasts(it) : [];
    for (const b of list) {
      const f = (t - b.t0) * m.fps; if (f < 0 || f >= m.n) continue; any = true;
      const [ox, oy] = scatter(it, b.i, sp, cy), sz = R * (b.i ? .7 + .5 * hash01(it.id, b.i * 5 + b.c) : 1) * 1.6;
      ctx.globalAlpha = a; sprite(ctx, key, f, g[0] + ox, g[1] + oy - sz * .28, sz, sz);
    }
    if (!any && selOn) { ctx.globalAlpha = .7; ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(g[0], g[1], sp + R * .3, (sp + R * .3) * cy, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  } else if (a <= 0) {
    if (selOn) { ctx.globalAlpha = .7; ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(g[0], g[1], sp + R * .3, (sp + R * .3) * cy, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  } else {   // fire: a group of flames, with rising smoke behind them
    const n = clamp(Math.round(nz(it.amount, 3)), 1, 20), grow = easeOut(clamp((t - it.start) / .9)), al = a;
    const F = []; for (let i = 0; i < n; i++) { const [ox, oy] = scatter(it, i, sp, cy); F.push({ i, x: g[0] + ox, y: g[1] + oy, h: R * 1.9 * (i ? .65 + .5 * hash01(it.id, i + 40) : 1.05) * grow }); }
    if (it.smoke !== false) {
      const M = 4 + Math.round(n * 1.5);
      for (let j = 0; j < M; j++) {
        const life = 3.4 + hash01(it.id, j + 90) * 1.5, age = (((t - it.start) / life + hash01(it.id, j + 70)) % 1 + 1) % 1, base = F[j % n];
        const sz = R * (.7 + 1.7 * age), x = base.x + (age * .9 + (hash01(it.id, j + 50) - .5) * .4) * R, y = base.y - base.h * .55 - age * R * 2.8;
        ctx.globalAlpha = al * .5 * Math.sin(Math.PI * age) * grow; sprite(ctx, 'smoke', j, x, y, sz, sz);
      }
    }
    F.sort((p, r) => p.y - r.y);
    for (const p of F) {
      const key = p.i % 2 ? 'fire2' : 'fire1', m = FXM[key], fr = t * m.fps + hash01(it.id, p.i + 10) * m.n, w = p.h * m.fw / m.fh;
      ctx.globalAlpha = al; sprite(ctx, key, fr, p.x, p.y - p.h * .42, w, p.h);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * .25; sprite(ctx, key, fr, p.x, p.y - p.h * .42, w, p.h); ctx.globalCompositeOperation = 'source-over';
    }
  }
  ctx.restore(); return box;
}
// dust from bullet strikes: the white puff sprite tinted the colour of dry earth (made once)
let DIRT = null;
function dirtSheet() {
  if (DIRT) return DIRT; const im = FXA('puff'); if (!im || !im.complete || !im.naturalWidth) return null;
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#b08a5c'; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0); return (DIRT = c);
}
function dirtSprite(ctx, f, x, y, w, h) { const im = dirtSheet(), m = FXM.puff; if (!im) return sprite(ctx, 'puff', f, x, y, w, h); f = ((Math.floor(f) % m.n) + m.n) % m.n; ctx.drawImage(im, (f % m.cols) * m.fw, Math.floor(f / m.cols) * m.fh, m.fw, m.fh, x - w / 2, y - h / 2, w, h); }
// the glowing parts of a shot are drawn once into small pictures and then only stamped (much cheaper than gradients every frame)
const GUNSPR = {};
function gunSpr(k) {
  if (GUNSPR[k]) return GUNSPR[k];
  const c = document.createElement('canvas'), x = c.getContext('2d');
  if (k === 'glow') { c.width = c.height = 128; const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,196,110,1)'); g.addColorStop(.35, 'rgba(255,150,60,.55)'); g.addColorStop(1, 'rgba(255,110,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  if (k === 'cone') { c.width = 256; c.height = 64; const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(.25, 'rgba(255,214,120,.95)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 32 - 5.6); x.quadraticCurveTo(115, 16, 256, 32); x.quadraticCurveTo(115, 48, 0, 32 + 5.6); x.closePath(); x.fill(); }
  if (k === 'star') { c.width = c.height = 128; x.translate(64, 64); x.lineCap = 'round'; x.lineWidth = 3; for (let r = 0; r < 4; r++) { const an = r * Math.PI / 2, rl = r % 2 ? 40 : 62, g = x.createLinearGradient(0, 0, Math.cos(an) * rl, Math.sin(an) * rl); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.strokeStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(an) * rl, Math.sin(an) * rl); x.stroke(); } }
  if (k === 'tracer') { c.width = 256; c.height = 48;   // tail on the left, head on the right: a wide soft glow and a thin hot core
    const g1 = x.createLinearGradient(0, 0, 256, 0); g1.addColorStop(0, 'rgba(255,90,30,0)'); g1.addColorStop(1, 'rgba(255,120,45,.7)'); x.strokeStyle = g1; x.lineCap = 'round'; x.lineWidth = 30; x.globalAlpha = .7; x.beginPath(); x.moveTo(16, 24); x.lineTo(240, 24); x.stroke();
    const g2 = x.createLinearGradient(0, 0, 256, 0); g2.addColorStop(0, 'rgba(255,140,60,0)'); g2.addColorStop(.6, 'rgba(255,190,110,.9)'); g2.addColorStop(1, 'rgba(255,250,225,1)'); x.globalAlpha = 1; x.strokeStyle = g2; x.lineWidth = 8; x.beginPath(); x.moveTo(16, 24); x.lineTo(240, 24); x.stroke(); }
  return (GUNSPR[k] = c);
}
const GUN_SCALE = 1.3;   // the whole effect, a bit bigger than the size number says (older projects grow with it)
function drawGunfire(ctx, pr, it, v, t, a, s, selOn) {
  const ll0 = fxFrom(it, v, t), O = pr(ll0), Tg = pr(gunTarget(it, v, t)); if (!O || !Tg) return null;
  const cam = camInfo(pr, ll0), q = cam.q * s, R = Math.max(7, nz(it.size, 90) * q * GUN_SCALE), sp = Math.max(0, nz(it.spread, 70)) * q;
  let dx = Tg[0] - O[0], dy = Tg[1] - O[1]; const Ln = Math.hypot(dx, dy) || 1; dx /= Ln; dy /= Ln; const px = -dy, py = dx, rot = Math.atan2(dy, dx);
  const box = [Math.min(O[0], Tg[0]) - R * .8 - sp, Math.min(O[1], Tg[1]) - R * .8 - sp, Math.abs(Tg[0] - O[0]) + R * 1.6 + 2 * sp, Math.abs(Tg[1] - O[1]) + R * 1.6 + 2 * sp];
  if (a <= 0) return box;
  const n = clamp(Math.round(nz(it.amount, 1)), 1, 10), mg = it.weapon !== 'rifle', travel = clamp(Ln / (R * 12), .08, .32), keep = travel + .7, SMOKE = 1.4;
  const FL = mg ? .045 : .075;              // a muzzle flash lasts a little less than the time to the next round
  const flat = Math.max(.45, cam.c);         // the map is tilted: ground things get flatter
  ctx.save();
  for (const { ts, j: k } of gunShots(it, t - Math.max(keep, SMOKE), t)) {
    const age = t - ts, i = n > 1 ? Math.floor(hash01(it.id, k * 7 + 3) * n) : 0;
    const off = n > 1 ? (i / (n - 1) - .5) * 2 * sp : 0, ox = O[0] + px * off, oy = O[1] + py * off, tx = Tg[0] + px * off * 1.4, ty = Tg[1] + py * off * 1.4;
    const jx = (hash01(it.id, k * 13 + i) - .5) * R * 1.1, jy = (hash01(it.id, k * 17 + i) - .5) * R * .6 * flat;
    const ex = tx + jx, ey = ty + jy, mx = ox + dx * R * .22, my = oy + dy * R * .22;
    const tracer = mg ? k % 3 === 0 : true, smokey = mg ? k % 4 === 1 : true, dusty = mg ? k % 2 === 0 : true;   // ~20 rounds a second: not every one needs its own smoke and dust
    // gun smoke: a soft grey wisp that drifts up and away and thins out
    if (age < SMOKE && smokey) {
      const u = age / SMOKE, dr = hash01(it.id, k * 29 + 5) - .5, sz = R * (.3 + .85 * u);
      ctx.globalAlpha = a * .32 * (1 - u) * (1 - u); sprite(ctx, 'smoke', u * FXM.smoke.n * .99, mx + dx * R * (.4 + .3 * u) + dr * R * .6 * u, my + dy * R * (.4 + .3 * u) - R * .65 * u * flat, sz, sz);
    }
    if (age < FL) {   // muzzle flash: light on the ground, a flame cone along the shot, a star of sparks, the flash sprite
      const f = 1 - age / FL, fl = .85 + .3 * hash01(it.id, k * 31 + 1), gr0 = R * 1.25 * fl;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * .38 * f; ctx.drawImage(gunSpr('glow'), mx - gr0, my - gr0 * flat, gr0 * 2, gr0 * 2 * flat);   // light on the ground
      const cl = R * (.75 + .35 * hash01(it.id, k * 37 + 2)) * fl, cw = R * .2;   // flame cone along the shot
      ctx.save(); ctx.translate(mx, my); ctx.rotate(rot); ctx.globalAlpha = a * f; ctx.drawImage(gunSpr('cone'), 0, -cw * 1.6, cl, cw * 3.2);
      ctx.rotate(hash01(it.id, k * 41 + 9) * Math.PI); const st = R * .45 * fl; ctx.globalAlpha = a * f * .55; ctx.drawImage(gunSpr('star'), -st / 2, -st / 2, st, st);   // a small star of sparks, new angle each shot
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a * f; sprite(ctx, 'muzzle', k + i, mx + dx * R * .32, my + dy * R * .32, R * .95, R * .48, rot);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * .8 * f; sprite(ctx, 'flash', k, mx, my, R * .42, R * .42);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (age < travel && tracer) {   // tracer (WW2 red-orange): a wide soft glow and a hot core
      const u = age / travel, hx = lerp(mx, ex, u), hy = lerp(my, ey, u), tl = Math.min(R * 1.25, Ln * .3), lw = Math.max(2, 3.4 * q * GUN_SCALE), hh = lw * 6;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.save(); ctx.translate(hx, hy); ctx.rotate(rot); ctx.drawImage(gunSpr('tracer'), -tl * 1.07, -hh / 2, tl * 1.14, hh); ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (age >= travel && age < keep) {   // where it lands: a spark, earth thrown up, then a puff of dust
      if (!dusty && age - travel >= .06) continue;
      const ia = age - travel, u = ia / (keep - travel), sz = R * (.42 + .62 * u);
      if (ia < .06) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * .85 * (1 - ia / .06); sprite(ctx, 'flash', k + 3, ex, ey, R * .38, R * .38); ctx.globalCompositeOperation = 'source-over'; }
      if (dusty && ia < .32) {   // a few clods of earth flying up and falling back
        const fu = ia / .32; ctx.fillStyle = '#6b5236'; ctx.globalAlpha = a * (1 - fu) * .9;
        for (let p = 0; p < 5; p++) { const an = -Math.PI / 2 + (hash01(it.id, k * 53 + p) - .5) * 1.9, vv = R * (.35 + .55 * hash01(it.id, k * 59 + p)), px_ = ex + Math.cos(an) * vv * fu, py_ = ey + (Math.sin(an) * vv * fu + R * .9 * fu * fu) * flat, rr = Math.max(.8, R * .03); ctx.beginPath(); ctx.arc(px_, py_, rr, 0, 7); ctx.fill(); }
      }
      if (dusty) { ctx.globalAlpha = a * .8 * (1 - u) * (1 - u * .3); dirtSprite(ctx, u * FXM.puff.n, ex, ey - sz * .28 * flat, sz, sz * (.75 + .25 * flat)); }
    }
  }
  ctx.restore(); return box;
}
// effect sounds, decoded once
const FXBUF = new Map(); let fxDecoding = null;
const fxSound = k => FXBUF.get(k) || null;
function loadFxSounds() {
  if (fxDecoding) return fxDecoding;
  fxDecoding = (async () => {
    let ctx; try { ctx = new OfflineAudioContext(1, 1, 48000); } catch (e) { return; }   // 48 kHz = the export rate, so no resampling later
    for (const k of ['exp_near', 'exp_far', 'fire_loop', 'mg', 'rifle', 'mg_far', 'rifle_far']) {
      const d = window.__FX?.['snd_' + k]; if (!d) continue;
      try { const bin = atob(d.slice(d.indexOf(',') + 1)), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); FXBUF.set(k, await ctx.decodeAudioData(u8.buffer)); } catch (e) { }
    }
  })();
  return fxDecoding;
}
// filmed snow: one <video> per effect; in the editor it plays along, in an export every frame is seeked exactly
const VIDS = new Map(), BLOBS = new Map(); let vidSeekMode = false, liveRec = false;
function blobURL(k) { let u = BLOBS.get(k); if (!u) { const d = window.__FX[k], bin = atob(d.slice(d.indexOf(',') + 1)), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); u = URL.createObjectURL(new Blob([a], { type: d.slice(5, d.indexOf(';')) })); BLOBS.set(k, u); } return u; }
function fxVideo(it) {
  const key = SNOWVID[it.kind] || 'vid_wind'; if (!window.__FX?.[key]) return null;
  let v = VIDS.get(it.id); if (v && v._key === key) return v;
  if (v) { v.pause(); v.remove(); }
  // kept in the page (invisible): some browsers do not load or decode a video that is not in the document
  let box = document.getElementById('fxvids'); if (!box) { box = document.createElement('div'); box.id = 'fxvids'; box.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1'; document.body.appendChild(box); }
  v = document.createElement('video'); v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto'; v.loop = true; v._key = key; v.width = 2; v.height = 2;
  v.addEventListener('seeked', () => { dirty = true; }); v.addEventListener('loadeddata', () => { dirty = true; });
  v.addEventListener('canplay', () => { dirty = true; }); v.src = blobURL(key); box.appendChild(v); try { v.load(); } catch (e) { } VIDS.set(it.id, v); return v;
}
const SNOWVID = { snow: 'vid_wind', snowcalm: 'vid_calm', blizzard: 'vid_storm' }, isSnow = it => it.type === 'effect' && !!SNOWVID[it.kind];
const vidTime = (it, t, v) => { const D = v.duration || 8, sp = clamp(nz(it.speed, 1), .25, 3); return (((t - it.start) * sp) % D + D) % D; };
function vidLive(it, t, v) {
  const tt = vidTime(it, t, v), D = v.duration || 8;
  if (playing || liveRec) { v.playbackRate = clamp(nz(it.speed, 1), .25, 3); if (v.paused) v.play().catch(() => { }); let d = Math.abs(v.currentTime - tt); d = Math.min(d, D - d); if (d > .3) v.currentTime = tt; }
  else { if (!v.paused) v.pause(); if (!v.seeking && Math.abs(v.currentTime - tt) > .02) v.currentTime = tt; }
}
async function seekVideos(t) {
  const ps = [];
  for (const it of P.items) {
    if (!isSnow(it) || t < it.start || t > it.end || tHidden(it)) continue;
    const v = fxVideo(it); if (!v) continue;
    if (v.readyState < 2) await new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 4000); });
    if (!v.paused) v.pause(); const tt = vidTime(it, t, v); if (Math.abs(v.currentTime - tt) < 1e-3) continue;
    ps.push(new Promise(r => { v.addEventListener('seeked', () => r(), { once: true }); setTimeout(r, 2000); v.currentTime = tt; }));
  }
  await Promise.all(ps);
}
function pauseVideos() { for (const v of VIDS.values()) if (!v.paused) v.pause(); }

// ---------- editor canvas ----------
const cv = $('#cv'), cx = cv.getContext('2d'), hitCtx = document.createElement('canvas').getContext('2d');
let kScale = 1, lastProj = null;
function fit() {
  const st = $('#stage'), aw = st.clientWidth - 24, ah = st.clientHeight - 24; if (!P || aw <= 0 || ah <= 0) return;
  const r = W() / H(); let cw = aw, ch = aw / r; if (ch > ah) { ch = ah; cw = ah * r; }
  $('#cvw').style.width = cw + 'px'; $('#cvw').style.height = ch + 'px';
  const px = Math.min(W(), Math.round(cw * devicePixelRatio)); cv.width = px; cv.height = Math.round(px / r); kScale = px / W(); dirty = true;
}
function draw() {
  if (!P || !DATA.land) return;
  cx.setTransform(kScale, 0, 0, kScale, 0, 0);
  lastProj = render(cx, W(), H(), T, { editor: true, view: view(), full: playing ? null : sel, compose: playing });
  drawEditorOverlay(lastProj); updCompass(); if (!playing && drag) updAnimFields();
  dirty = false;
}
// one screen (css) pixel in map-frame units
const cssU = () => W() / (cv.getBoundingClientRect().width || W());
// the box the selected item can be scaled by (null for country fills)
function selBox(it, pr) {
  const h = hits.find(x => x.id === it.id && x.box); if (h) return h.box;
  if (it.points) {
    const S = editPoints(it, false).map(p => pr(p)).filter(Boolean); if (S.length < 2) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of S) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const pad = (it.width || 0) * (it.type === 'arrow' ? 1.3 : .5) + 16 * cssU();   // keeps the corners clear of the point handles
    return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
  }
  return null;
}
const handlesOf = b => [[b[0] - 6, b[1] - 6], [b[0] + b[2] + 6, b[1] - 6], [b[0] - 6, b[1] + b[3] + 6], [b[0] + b[2] + 6, b[1] + b[3] + 6]];
const handleAt = (b, x, y) => handlesOf(b).find(([hx, hy]) => Math.hypot(hx - x, hy - y) < 11 * cssU());
function beginScale(d, it, sb, pr) {
  d.kind = 'scale'; let c = [sb[0] + sb[2] / 2, sb[1] + sb[3] / 2];
  if (isKeyed(it)) { const v = posAt(it, T), q = isMapAnch(it) ? pr([v.lon, v.lat]) : [v.x * W(), v.y * H()]; if (q) c = q; d.s0 = nz(v.s, 1); }   // grows around its anchor, like CapCut
  d.c = c; d.d0 = Math.max(4, Math.hypot(d.x0 - c[0], d.y0 - c[1])); d.o = { width: it.width };
  if (it.points) { d.pr0 = pr; d.op = it.points.map(p => p.slice()); d.sp = it.points.map(p => pr(p)); d.os = (it.shapes || []).map(k => k.points.map(p => p.slice())); d.ss = (it.shapes || []).map(k => k.points.map(p => pr(p))); }
}
function applyScale(d, it, x, y, e) {
  const f = clamp(Math.hypot(x - d.c[0], y - d.c[1]) / d.d0, .05, 20);
  if (it.points) {
    const tr = (S, orig) => S.map((p, i) => { if (!p) return orig[i]; const g = d.pr0.invert([d.c[0] + (p[0] - d.c[0]) * f, d.c[1] + (p[1] - d.c[1]) * f]); return g ? [r2(g[0]), r2(clamp(g[1], -85, 85))] : orig[i]; });
    it.points = tr(d.sp, d.op); (it.shapes || []).forEach((k, j) => { if (d.ss[j]) k.points = tr(d.ss[j], d.os[j]); });
    if (it.type !== 'area') it.width = r2(Math.max(.5, nz(d.o.width, 4) * f));
    tip(e, `Boyut %${Math.round(f * 100)}`);
  } else if (isKeyed(it)) { const tg = editPos(it), sv = clamp(d.s0 * f, .05, 20); tg.s = +sv.toFixed(4); tip(e, `Ölçek %${Math.round(sv * 100)}`); }
}
function drawEditorOverlay(pr) {
  const it = selItem(); const c = cx; const s = 1 / kScale;
  c.save();
  if (mode === 'shooter') for (const h of hits) { const a = item(h.id); if (a?.type !== 'army' || !h.box) continue; const b = h.box, r = Math.max(b[2], b[3]) / 2 + 10 * s; c.save(); c.setLineDash([6 * s, 4 * s]); c.strokeStyle = '#9a8eff'; c.lineWidth = 2.5 * s; c.beginPath(); c.arc(b[0] + b[2] / 2, b[1] + b[3] / 2, r, 0, 7); c.stroke(); c.restore(); }
  if (it) {
    const h = hits.find(x => x.id === it.id), sb = selBox(it, pr), u = cssU();
    c.setLineDash([8 * s, 6 * s]); c.strokeStyle = '#fff'; c.lineWidth = 2 * s;
    if (sb) { c.strokeRect(sb[0] - 6, sb[1] - 6, sb[2] + 12, sb[3] + 12); c.setLineDash([]); const hs = 5 * u; for (const [hx, hy] of handlesOf(sb)) { c.fillStyle = '#fff'; c.fillRect(hx - hs, hy - hs, hs * 2, hs * 2); c.strokeStyle = '#e0452b'; c.lineWidth = 1.5 * u; c.strokeRect(hx - hs, hy - hs, hs * 2, hs * 2); } c.setLineDash([8 * s, 6 * s]); c.strokeStyle = '#fff'; c.lineWidth = 2 * s; }
    if (h?.path && it.type === 'region') { c.globalAlpha = .9; if (h.flat) { const g = d3.geoPath(pr, c); c.beginPath(); for (const n of it.countries || []) for (const f of base().byName.get(n) || []) g(f); c.stroke(); } else c.stroke(h.path); }
    c.setLineDash([]);
    if (it.points) for (const p of editPoints(it, false)) { const q = pr(p); if (!q) continue; c.beginPath(); c.arc(q[0], q[1], 7 * s, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#e0452b'; c.lineWidth = 3 * s; c.stroke(); }
    const anc = v => isMapAnch(it) ? pr([v.lon, v.lat]) : [v.x * W(), v.y * H()];
    if (isKeyed(it) && !isEffect(it) && it.keys?.length > 1) {   // where it travels: dashed path, a diamond per key
      const K = it.keys, pts = []; for (let i = 0; i <= 80; i++) { const tt = lerp(K[0].t, K[K.length - 1].t, i / 80), q = anc(posAt(it, tt)); if (q) pts.push(q); }
      c.save(); c.setLineDash([6 * s, 5 * s]); c.strokeStyle = '#ffe08a'; c.lineWidth = 2 * s; c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke(); c.setLineDash([]);
      for (const k of K) { const q = anc(posAt(it, k.t)); if (!q) continue; c.save(); c.translate(q[0], q[1]); c.rotate(Math.PI / 4); const r = (Math.abs(k.t - T) < .03 ? 7 : 5) * s; c.fillStyle = Math.abs(k.t - T) < .03 ? '#e0452b' : '#ffe08a'; c.fillRect(-r, -r, 2 * r, 2 * r); c.strokeStyle = '#120f0d'; c.lineWidth = 1.5 * s; c.strokeRect(-r, -r, 2 * r, 2 * r); c.restore(); }
      c.restore();
    }
    if (it.type === 'fx' && it.kind === 'gunfire') { const pp = posAt(it, T), O = pr(fxFrom(it, pp, T)), Q = pr(gunTarget(it, pp, T)); if (O && Q) { c.save(); c.setLineDash([7 * s, 6 * s]); c.strokeStyle = '#ffd27a'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(O[0], O[1]); c.lineTo(Q[0], Q[1]); c.stroke(); c.setLineDash([]); c.strokeStyle = '#fff'; c.lineWidth = 2.5 * s; c.beginPath(); c.arc(Q[0], Q[1], 11 * s, 0, 7); c.moveTo(Q[0] - 16 * s, Q[1]); c.lineTo(Q[0] + 16 * s, Q[1]); c.moveTo(Q[0], Q[1] - 16 * s); c.lineTo(Q[0], Q[1] + 16 * s); c.stroke(); c.strokeStyle = '#e0452b'; c.lineWidth = 1.2 * s; c.beginPath(); c.arc(Q[0], Q[1], 11 * s, 0, 7); c.stroke(); c.restore(); } }
    if (isMapAnch(it) && !(it.type === 'fx' && it.kind === 'gunfire' && gunArmy(it))) { const pp = posAt(it, T), q = pr([pp.lon, pp.lat]) || [-99, -99]; c.beginPath(); c.arc(q[0], q[1], 7 * s, 0, 7); c.fillStyle = '#e0452b'; c.fill(); }
  }
  if (mode === 'border' && bsel) {
    const fs = base().byName.get(bsel) || [], gpc = d3.geoPath(pr, c);
    c.beginPath(); for (const f of fs) gpc(f); c.fillStyle = 'rgba(255,224,138,.16)'; c.fill(); c.strokeStyle = '#ffe08a'; c.lineWidth = 2.5 * s; c.stroke();
    const arcs = curTopo().arcs, w = W(), h = H(), ed = P.borders[bkey(P.basemap)] || {};
    for (const a of bselArcs) arcs[a].forEach((q, k) => { const p = pr(q); if (p[0] < -10 || p[1] < -10 || p[0] > w + 10 || p[1] > h + 10) return; const end = k === 0 || k === arcs[a].length - 1, r = (end ? 6 : 4.2) * s; c.fillStyle = end ? '#e0452b' : (ed[a] ? '#ffe08a' : '#fff'); c.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); c.lineWidth = 1.5 * s; c.strokeStyle = '#120f0d'; c.strokeRect(p[0] - r, p[1] - r, r * 2, r * 2); });
  }
  if (draft.length) {
    const pts = draft.map(p => pr(p)); c.strokeStyle = '#ffe08a'; c.lineWidth = 3 * s; c.setLineDash([10 * s, 6 * s]);
    c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); if (mode === 'area' && pts.length > 2) c.closePath(); c.stroke(); c.setLineDash([]);
    for (const q of pts) { c.beginPath(); c.arc(q[0], q[1], 6 * s, 0, 7); c.fillStyle = '#ffe08a'; c.fill(); }
  }
  c.restore();
}

// ---------- history ----------
let saveTimer = 0, commitTimer = 0;
function commit() {
  clearTimeout(commitTimer);
  const s = JSON.stringify(P); if (hist[hi] === s) return;
  hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1;
  clearTimeout(saveTimer); saveTimer = setTimeout(async () => { const ok = await idbPut('kv', 'project', s); try { if (ok) localStorage.removeItem('harita-studyo-proje'); else localStorage.setItem('harita-studyo-proje', s); } catch (e) { } }, 600);
  updUndo();
}
const commitSoon = () => { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 450); };
function updUndo() { $('#bUndo').disabled = hi <= 0; $('#bRedo').disabled = hi >= hist.length - 1; }
function restore() { P = JSON.parse(hist[hi]); msel = new Set([...msel].filter(anyClip)); if (sel && !anyClip(sel)) sel = null; if (selCam >= P.camera.length) selCam = -1; T = Math.min(T, P.duration); refreshAll(); updUndo(); if (playing) startAudio(); }
function undo() { if (hi > 0) { hi--; restore(); } }
function redo() { if (hi < hist.length - 1) { hi++; restore(); } }
function changed(structural) { dirty = true; if (structural) buildTimeline(); commitSoon(); }

// ---------- project ----------
function normalize(raw) {
  const p = { format: 'harita-studyo', version: 1, name: 'Yeni harita', aspect: '16:9', duration: 30, fps: 30, basemap: 'modern', theme: { preset: 'savas' }, camera: [], items: [], ...raw };
  if (!ASPECTS[p.aspect]) p.aspect = '16:9';
  if (!THEMES[p.theme?.preset]) p.theme = { ...(p.theme || {}), preset: 'savas' };
  p.basemap = isHist(p.basemap) ? p.basemap : 'modern';
  // media embedded in a saved file → into the media store
  if (p.media && typeof p.media === 'object') { for (const [id, m] of Object.entries(p.media)) if (m?.data && !MEDIA.has(id)) { try { putMedia(id, m.name || id, dataToBlob(m.data)); } catch (e) { } } }
  delete p.media;
  p.duration = clamp(+p.duration || 30, 1, MAXDUR);
  const fd = p.fade || {}; p.fade = { in: clamp(isFinite(+fd.in) ? +fd.in : .5, 0, 10), out: clamp(isFinite(+fd.out) ? +fd.out : .5, 0, 10) };
  const vf = p.vfade || {}; p.vfade = { in: clamp(+vf.in || 0, 0, 30), out: clamp(+vf.out || 0, 0, 30) };
  p.camera = (p.camera || []).filter(k => isFinite(k.t) && isFinite(k.lon) && isFinite(k.lat) && isFinite(k.zoom)).map(k => ({ t: +k.t, lon: +k.lon, lat: +k.lat, zoom: +k.zoom, pitch: clamp(+k.pitch || 0, 0, MAXPITCH), bearing: normB(k.bearing), ease: ['linear', 'fly'].includes(k.ease) ? k.ease : 'smooth' }));
  p.camera.sort((a, b) => a.t - b.t);
  p.items = (p.items || []).filter(i => TYPES[i.type]).map(i => fixItem(i, p));
  for (const i of p.items) if (i.type === 'image' && typeof i.src === 'string' && i.src.startsWith('data:')) { try { i.src = 'media:' + addMedia(dataToBlob(i.src), i.name || 'resim').id; } catch (e) { } }
  p.audio = (Array.isArray(p.audio) ? p.audio : []).filter(a => a && a.media).map(a => fixAudio(a, p));
  const bd = {}; for (const k of BASEMAPS) { bd[k] = {}; const src = p.borders && p.borders[k]; if (src && typeof src === 'object') for (const [i, arc] of Object.entries(src)) if (Array.isArray(arc) && arc.length >= 2 && arc.every(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]))) bd[k][i] = arc.map(q => [+q[0], +q[1]]); }
  p.borders = bd;
  p.clouds = fixClouds(p.clouds);
  assignTracks(p);
  return p;
}
function fixAudio(a, p = P) {
  const c = { type: 'audio', name: mediaName(a.media), vol: 1, fadeIn: 0, fadeOut: 0, offset: 0, muted: false, ...a };
  c.id = c.id || uid(); c.start = Math.max(0, +c.start || 0); c.offset = Math.max(0, +c.offset || 0);
  c.end = isFinite(+c.end) && +c.end > c.start ? +c.end : c.start + 5; c.vol = clamp(+c.vol, 0, 2); c.fadeIn = Math.max(0, +c.fadeIn || 0); c.fadeOut = Math.max(0, +c.fadeOut || 0);
  if (Array.isArray(c.vk)) { c.vk = c.vk.filter(k => k && isFinite(k.t) && isFinite(k.v)).map(k => ({ t: +k.t, v: clamp(+k.v, 0, 2) })).sort((a, b) => a.t - b.t); if (!c.vk.length) delete c.vk; } else delete c.vk;
  return c;
}
function defaults(type) {
  const ink = P ? theme().ink : '#f3e7cc';
  const d = {
    region: { name: i18nT('Ülke boyama'), countries: [], color: '#962620', pattern: 'solid', opacity: 1, glow: false, outline: false },
    area: { name: i18nT('Alan'), points: [], color: '#405c3c', pattern: 'hatch', opacity: .92, glow: false, outline: false },
    arrow: { name: i18nT('Ok'), points: [], color: '#d63c2c', width: 18, drawTime: 1.5, dashed: false, smooth: true, head: 1, elev: 'flat', elevH: 25, thick: 0 },
    line: { name: i18nT('Cephe hattı'), points: [], color: '#f5d778', width: 3, drawTime: 1, dashed: false, outline: true, glow: false, smooth: false },
    label: { name: i18nT('Harita yazısı'), text: i18nT('Şehir'), lon: 30, lat: 40, style: 'city', side: 'r', size: 30, color: ink === '#1b1b1b' || ink === '#2a1d10' ? ink : '#f3e7cc', opacity: 1 },
    marker: { name: i18nT('Flaş'), lon: 30, lat: 40, kind: 'flash', color: '#eb503c', size: 70 },
    text: { name: i18nT('Altyazı'), style: 'caption', text: i18nT('Buraya altyazını yaz.'), sub: '', x: .5, y: .88, size: 40, color: '#f3e7cc', accent: '#d63c2c', anim: 'rise', band: false, align: 'center' },
    legend: { name: i18nT('Lejant'), x: .03, y: .05, size: 28, entries: [{ color: '#962620', pattern: 'solid', label: i18nT('Taraf A') }, { color: '#405c3c', pattern: 'solid', label: i18nT('Taraf B') }, { color: '#405c3c', pattern: 'hatch', label: i18nT('İşgal') }] },
    effect: { name: i18nT('Kar'), kind: 'snow', amount: 1.3, opacity: 1, zoom: 1, speed: 1 },
    fx: { name: i18nT('Patlama'), kind: 'explosion', variant: '1', lon: 30, lat: 40, tlon: 31.2, tlat: 40, aim: 90, rng: 60, army: '', weapon: 'mg', size: 150, amount: 1, spread: 70, repeat: 0, smoke: true, rate: 1, sound: true, dist: 'near', vol: 1 },
    image: { name: i18nT('Resim'), src: '', anchor: 'screen', x: .5, y: .5, lon: 30, lat: 40, width: 220, shape: 'rect', border: true },
    army: { name: i18nT('Ordu'), text: '', flag: 'b:osmanli', lon: 30, lat: 40, size: 60, color: '#efe6d4', textColor: '#f3e7cc', labelSize: 26, anim: 'rise' },
    ship: { name: i18nT('Savaş gemisi'), kind: 'zirhli', text: '', flag: 'b:osmanli', lon: 30, lat: 40, size: 200, badge: 34, color: '#5f676e', ring: '#efe6d4', textColor: '#f3e7cc', labelSize: 24, heading: 90, autoHead: true, wake: true },
    portrait: { name: i18nT('Komutan'), text: i18nT('Komutan adı'), sub: '', upper: true, src: '', flag: '', lon: 30, lat: 40, size: 250, ox: 0, oy: -250, exit: 'auto', color: '#efe6d4', plateColor: '#efe6d4', textColor: '#15120f', anim: 'rise', rise: 1.2, imgZoom: 1, imgY: 0 },
  }[type];
  return { ...d };
}
function fixItem(i, p = P) {
  const it = { ...defaults(i.type), fadeIn: p.fade?.in ?? .5, fadeOut: p.fade?.out ?? .5, ...i };
  it.id = it.id || uid(); it.start = clamp(+it.start || 0, 0, p.duration); it.end = clamp(isFinite(+it.end) ? +it.end : p.duration, it.start, p.duration);
  if (it.end - it.start < .05) it.end = Math.min(p.duration, it.start + 1);
  for (const k of ['fadeIn', 'fadeOut', 'width', 'size', 'opacity', 'amount', 'drawTime', 'x', 'y', 'lon', 'lat', 'elevH', 'thick']) if (k in it) it[k] = +it[k] || 0;
  if (it.type === 'arrow' && !ELEV[it.elev]) it.elev = 'flat';
  const okPts = a => (Array.isArray(a) ? a : []).filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).map(q => [+q[0], +q[1]]);
  if (it.points) it.points = okPts(it.points);
  if (it.keys) { it.keys = (Array.isArray(it.keys) ? it.keys : []).filter(k => k && isFinite(k.t)).map(k => { const o = { t: +k.t }; for (const q of KP) if (k[q] != null && k[q] !== '' && isFinite(k[q])) o[q] = +k[q]; return o; }).sort((a, b) => a.t - b.t); if (!it.keys.length) delete it.keys; }
  if (!(Number.isInteger(it.track) && it.track >= 0)) delete it.track;
  if (it.shapes) { it.shapes = (Array.isArray(it.shapes) ? it.shapes : []).filter(k => k && isFinite(k.t)).map(k => ({ t: +k.t, points: okPts(k.points) })).filter(k => k.points.length >= 2).sort((a, b) => a.t - b.t); if (!it.shapes.length) delete it.shapes; else if (!it.points || it.points.length < 2) it.points = it.shapes[0].points.map(q => q.slice()); }
  return it;
}
function newItem(type, extra = {}) {
  const long = type === 'region' || type === 'legend';
  // the item starts just early enough that its fade-in has finished at the playhead, so it is fully visible right away
  const st = r2(Math.max(0, T - P.fade.in)), end = long ? P.duration : Math.min(P.duration, Math.max(st + 5.5, T + 5)), half = Math.max(0, (end - st) / 2);
  const it = fixItem({ type, start: st, fadeIn: r2(T - st), fadeOut: r2(Math.min(P.fade.out, half)), end, ...extra });
  placeOnTop(it); P.items.push(it); select(it.id); changed(true); commit(); return it;
}
function blank(basemap) { return normalize({ name: i18nT('Yeni harita'), basemap, duration: 30, theme: { preset: isHist(basemap) ? 'savas' : 'modern' }, camera: [{ t: 0, lon: isHist(basemap) ? 35 : 32, lat: 40, zoom: 3.4, ease: 'smooth' }], items: [] }); }
async function loadProject(p, reset = true) {
  if (playing) togglePlay();
  P = normalize(p); T = 0; sel = null; msel = new Set(); selCam = -1; viewOverride = null; draft = []; setMode('select');
  if (reset) { hist = []; hi = -1; } commit(); refreshAll(); fit();
  ensureMedia(P).then(() => { buildTimeline(); dirty = true; });
}
function refreshAll() { basesDirty = true; geoVer++; if (mode === 'border') bselArcs = bsel ? arcsOf(bsel) : []; $('#pname').value = P.name; buildTools(); buildProject(); buildTimeline(); buildProps(); buildKf(); dirty = true; }

// ---------- modes ----------
const HINTS = {
  select: 'Haritayı sürükleyerek gezin, tekerlekle yakınlaş. Bir öğeye tıklayınca seçilir; noktalarını ve yazıları sürükleyebilirsin.',
  pick: 'Haritada ülkelere tıkla: tıkladığın ülke bu katmana eklenir, tekrar tıklarsan çıkarılır.',
  shooter: 'Ateş edecek ordunun bayrağına haritada tıkla (ordular kesik çizgiyle işaretli). Boş bir yere tıklarsan ateş o noktadan çıkar.',
  area: 'Alanın köşelerine sırayla tıkla. Bitirmek için çift tıkla ya da Enter’a bas.',
  arrow: 'Okun başladığı yerden başla, yol boyunca tıkla, ucunda çift tıkla.',
  line: 'Çizginin noktalarına sırayla tıkla, son noktada çift tıkla.',
  label: 'Yazının duracağı yere tıkla.', marker: 'İşaretin konacağı yere tıkla.', portrait: 'Kişinin haritaya bağlanacağı noktaya tıkla; sonra resmini seç.', army: 'Ordunun duracağı yere tıkla.', ship: 'Geminin duracağı yere, denize tıkla. Sonra bir ana kare ekleyip başka bir anda gemiyi sürüklersen o yöne döner ve iz bırakarak gider.', fx: 'Patlamanın, yangının ya da ateş edenin yerine tıkla. Türünü sağ panelden seçersin.', extend: 'Seçili öğeye eklenecek noktalara tıkla.',
  border: 'Bir ülkeye tıkla, sonra sınır noktalarını sürükle. Çizgiye çift tıklayınca nokta eklenir, noktaya sağ tıklayınca silinir. Ortak sınırlar komşu ülkeyle birlikte değişir.',
};
function setMode(m) {
  mode = m; draft = [];
  cv.classList.toggle('draw', m !== 'select');
  const mb = $('#modebar'); mb.hidden = m === 'select'; $('#mbText').textContent = HINTS[m] || '';
  $('#mbDone').hidden = !['area', 'arrow', 'line', 'extend', 'pick', 'border'].includes(m); $('#mbDone').textContent = m === 'pick' || m === 'border' ? 'Tamam' : 'Bitir';
  $('#bBorder').classList.toggle('on', m === 'border'); if (m === 'border') { sel = null; selCam = -1; buildTimeline(); } buildProps();
  $('#hint').textContent = HINTS[m] || HINTS.select; buildTools(); dirty = true;
}
function finishDraw() {
  if (mode === 'extend') { setMode('select'); commit(); return; }
  if (mode === 'pick' || mode === 'border') { setMode('select'); return; }
  const need = mode === 'area' ? 3 : 2;
  if (draft.length >= need) { const pts = draft.slice(); const m = mode; draft = []; setMode('select'); newItem(m, { points: pts }); }
  else { $('#mbText').textContent = `En az ${need} nokta gerekli. ` + HINTS[mode]; }
}
function buildTools() {
  $('#tools').innerHTML = Object.entries(TYPES).map(([k, [lab, col]]) => `<button data-add="${k}" class="${mode === k || (mode === 'pick' && k === 'region') ? 'on' : ''}"><i style="background:${col}"></i>${lab}</button>`).join('') + '<button data-add="audio"><i style="background:#5b9bd0"></i>Ses / müzik</button>';
}
$('#tools').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return; const k = b.dataset.add;
  if (k === 'audio') { pickAudio(); return; }
  if (['area', 'arrow', 'line', 'label', 'marker', 'portrait', 'army', 'ship', 'fx'].includes(k)) { setMode(mode === k ? 'select' : k); return; }
  if (k === 'region') { newItem('region'); setMode('pick'); return; }
  if (k === 'image') { const it = newItem('image'); pickImage(it); return; }
  if (k === 'text') { newItem('text', { name: 'Altyazı ' + (P.items.filter(i => i.type === 'text').length + 1) }); return; }
  newItem(k);
});
$('#mbDone').onclick = finishDraw; $('#bBorder').onclick = () => setMode(mode === 'border' ? 'select' : 'border'); $('#mbCancel').onclick = () => { draft = []; setMode('select'); };
function pickImage(it, key = 'src') {
  const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
  f.onchange = () => { const file = f.files[0]; if (!file) return; const r = new FileReader(); r.onload = () => { shrinkImage(r.result).then(src => { it[key] = 'media:' + addMedia(dataToBlob(src), file.name).id; if (key === 'src' && it.type !== 'portrait') it.name = file.name.replace(/\.[^.]+$/, '').slice(0, 30); changed(true); commit(); buildProps(); }); }; r.readAsDataURL(file); };
  f.click();
}
function shrinkImage(src) { return new Promise(res => { const im = new Image(); im.onload = () => { const m = 900, s = Math.min(1, m / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL(src.startsWith('data:image/png') ? 'image/png' : 'image/jpeg', .9)); }; im.onerror = () => res(src); im.src = src; }); }

// ---------- border editing ----------
let bsel = null, bselArcs = [];
function arcsOf(name) { const b = base(), set = new Set(); const walk = a => { if (typeof a === 'number') set.add(a < 0 ? ~a : a); else a.forEach(walk); }; b.geoms.forEach(g => { if (g.properties.name === name && g.arcs) walk(g.arcs); }); return [...set]; }
const curTopo = () => DATA.topos[bkey(P.basemap)].topo;
function nearVertex(x, y, pr) {
  const arcs = curTopo().arcs; let best = null, bd = 11;
  for (const a of bselArcs) arcs[a].forEach((q, k) => { const s = pr(q); const d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = { a, k }; } });
  return best;
}
function nearSegment(x, y, pr) {
  const arcs = curTopo().arcs; let best = null, bd = 10;
  for (const a of bselArcs) { const S = arcs[a].map(q => pr(q)); for (let k = 1; k < S.length; k++) { const d = segDist(x, y, S[k - 1], S[k]); if (d < bd) { bd = d; best = { a, k }; } } }
  return best;
}
function vertexLinks(a, k) {
  const arcs = curTopo().arcs, arc = arcs[a], last = arc.length - 1;
  if (k !== 0 && k !== last) return [{ a, k }];
  const c = arc[k], out = [];
  arcs.forEach((r, i) => { const n = r.length - 1; if (r[0][0] === c[0] && r[0][1] === c[1]) out.push({ a: i, k: 0 }); if (r[n][0] === c[0] && r[n][1] === c[1]) out.push({ a: i, k: n }); });
  return out;
}
function ownArc(a) { const B = DATA.topos[bkey(P.basemap)]; if (B.topo.arcs[a] === B.orig[a]) B.topo.arcs[a] = B.orig[a].map(q => q.slice()); }
function refreshArcs(arcIds) {
  const b = base(), topo = curTopo(), gis = new Set();
  for (const a of arcIds) for (const gi of b.arcGeoms.get(a) || []) gis.add(gi);
  for (const gi of gis) { const f = b.features[gi]; f.geometry = fixWinding(topojson.feature(topo, b.geoms[gi]).geometry); f.bounds = d3.geoBounds(f); }
  geoVer++; dirty = true;
}
function storeArcs(arcIds) {
  const key = bkey(P.basemap), topo = curTopo(); P.borders[key] = P.borders[key] || {};
  for (const a of arcIds) P.borders[key][a] = topo.arcs[a].map(q => [r4(q[0]), r4(q[1])]);
  DATA.topos[key].stamp = JSON.stringify(P.borders[key]); commit(); buildProps();
}
function resetBorders(all) {
  const key = bkey(P.basemap); if (all) P.borders[key] = {}; else for (const a of bselArcs) delete P.borders[key][a];
  basesDirty = true; geoVer++; base(); bselArcs = bsel ? arcsOf(bsel) : []; dirty = true; commit(); buildProps();
}
let tiltMoved = false;
cv.addEventListener('contextmenu', e => {
  e.preventDefault(); if (tiltMoved) { tiltMoved = false; return; }
  if (mode !== 'border' || !lastProj) return;
  const [x, y] = toP(e), v = nearVertex(x, y, lastProj); if (!v) return;
  const arc = curTopo().arcs[v.a], closed = arc[0][0] === arc.at(-1)[0] && arc[0][1] === arc.at(-1)[1];
  if (v.k === 0 || v.k === arc.length - 1 || arc.length <= (closed ? 4 : 2)) return;
  ownArc(v.a); curTopo().arcs[v.a].splice(v.k, 1); refreshArcs([v.a]); storeArcs([v.a]);
});

// ---------- canvas interaction ----------
const toP = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W(), (e.clientY - r.top) / r.height * H()]; };
let drag = null; let tlStale = false;
function hitTest(x, y) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i], it = item(h.id); if (!it) continue;
    const visible = vis(it, T) > 0 || it.id === sel;
    if (!visible) continue;
    if (h.box && x >= h.box[0] - 6 && x <= h.box[0] + h.box[2] + 6 && y >= h.box[1] - 6 && y <= h.box[1] + h.box[3] + 6) return it;
    if (h.circle && Math.hypot(x - h.circle[0], y - h.circle[1]) < h.circle[2]) return it;
    if (h.poly) for (let k = 1; k < h.poly.length; k++) if (segDist(x, y, h.poly[k - 1], h.poly[k]) < Math.max(10, (it.width || 4) / 2 + 6)) return it;
  }
  for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i], it = item(h.id); if (h.path && it && vis(it, T) > 0) { const q = h.flat ? flatPt(x, y) : [x, y]; if (hitCtx.isPointInPath(h.path, q[0], q[1])) return it; } }
  return null;
}
function segDist(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l); return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy); }
function countryAt(lon, lat) {
  const bm = base();
  for (let i = bm.features.length - 1; i >= 0; i--) { const f = bm.features[i], b = f.bounds; if (b[0][0] <= b[1][0] && (lon < b[0][0] || lon > b[1][0])) continue; if (lat < b[0][1] || lat > b[1][1]) continue; if (d3.geoContains(f, [lon, lat])) return f.properties.name; }
  return null;
}
cv.addEventListener('pointerdown', e => {
  if (!lastProj) return; cv.setPointerCapture(e.pointerId);
  const [x, y] = toP(e), it = selItem(), pr = lastProj;
  if (e.button === 2) {
    tiltMoved = false; // some systems send the context-menu event on press, others on release
    // right button: drag up/down to tilt the map (3D), left/right to turn it — unless deleting a border point
    if (mode === 'border' && bsel && nearVertex(x, y, pr)) { drag = null; return; }
    drag = { x0: x, y0: y, moved: false, kind: 'tilt', v0: { pitch: 0, bearing: 0, ...view() } }; return;
  }
  if (e.button === 1) { drag = { x0: x, y0: y, moved: false, kind: 'tilt', v0: { pitch: 0, bearing: 0, ...view() } }; e.preventDefault(); return; }
  drag = { x0: x, y0: y, moved: false, kind: 'pan', v0: { ...view() }, pr0: viewProj(view(), W(), H()) };
  if (mode === 'border' && e.button === 0 && bsel) { const v = nearVertex(x, y, pr); if (v) { drag.kind = 'bv'; drag.links = vertexLinks(v.a, v.k); drag.links.forEach(l => ownArc(l.a)); return; } }
  if (mode === 'select' && e.button === 0) {
    // a corner handle of the selected item scales it, keeping its proportions
    if (it) { const sb = selBox(it, pr); if (sb && handleAt(sb, x, y)) { beginScale(drag, it, sb, pr); return; } }
    // a selected portrait's map point moves the whole portrait
    if (it?.type === 'portrait') { const pp = posAt(it, T), q = pr([pp.lon, pp.lat]); if (q && Math.hypot(q[0] - x, q[1] - y) < 14 * cssU()) { drag.kind = 'body'; drag.off = [q[0] - x, q[1] - y]; return; } }
    // the target cross of a selected gunfire
    if (it?.type === 'fx' && it.kind === 'gunfire') { const pp = posAt(it, T), q = pr(gunTarget(it, pp, T)); if (q && Math.hypot(q[0] - x, q[1] - y) < 16 * cssU()) { drag.kind = 'tgt'; drag.off = [q[0] - x, q[1] - y]; return; } }
    // a point handle of the selected line / area / arrow wins
    if (it?.points) { const i = editPoints(it, false).findIndex(p => { const q = pr(p); return q && Math.hypot(q[0] - x, q[1] - y) < 14; }); if (i >= 0) { drag.kind = 'pt'; drag.i = i; return; } }
    // otherwise grab whatever is under the cursor — selecting it if needed — and drag it straight away
    const h = hitTest(x, y), tgt = h && item(h.id); if (!tgt) return;
    if (!it || tgt.id !== it.id) { select(tgt.id); drag.selected = true; }
    if (tgt.type === 'fx' && tgt.kind === 'gunfire' && gunArmy(tgt)) { const pp = posAt(tgt, T), q = pr(gunTarget(tgt, pp, T)); drag.kind = 'tgt'; drag.off = q ? [q[0] - x, q[1] - y] : [0, 0]; }
    else if (['label', 'marker', 'text', 'legend', 'image', 'portrait', 'army', 'ship', 'fx'].includes(tgt.type)) { drag.kind = 'body';
      const pp = posAt(tgt, T); drag.orig = { x: pp.x, y: pp.y };
      if (tgt.type === 'portrait') { drag.kind = 'poff'; drag.orig = { ox: num_(pp.ox, 0), oy: num_(pp.oy, -250) }; drag.q = camInfo(pr, [pp.lon, pp.lat]).q; }
      if (tgt.type === 'army' || tgt.type === 'ship' || tgt.type === 'fx') { const q = pr([pp.lon, pp.lat]); if (q) drag.off = [q[0] - x, q[1] - y]; } }
    else if (tgt.points) { const g = pr.invert([x, y]); if (g) { drag.kind = 'shape'; drag.g0 = g; drag.orig = { points: tgt.points.map(q => q.slice()), shapes: tgt.shapes && JSON.parse(JSON.stringify(tgt.shapes)) }; } }
  }
});
cv.addEventListener('pointermove', e => {
  const [x, y] = toP(e);
  if (!drag) { hover(x, y); return; }
  const dx = x - drag.x0, dy = y - drag.y0; if (Math.hypot(dx, dy) > 4) drag.moved = true; if (!drag.moved) return;
  const it = selItem();
  if (drag.kind === 'pan') { const c = drag.pr0.invert([W() / 2 - dx, H() / 2 - dy]); if (c) { viewOverride = { ...drag.v0, lon: c[0], lat: clamp(c[1], -80, 80) }; camWarn(); } }
  else if (drag.kind === 'tilt') { viewOverride = { ...drag.v0, pitch: r2(clamp(drag.v0.pitch - dy * 100 / H(), 0, MAXPITCH)), bearing: r2(normB(drag.v0.bearing + dx * 180 / W())) }; camWarn(); }
  else if (drag.kind === 'bv') { const g = lastProj.invert([x, y]); if (g) { const arcs = curTopo().arcs; for (const l of drag.links) arcs[l.a][l.k] = [r4(g[0]), r4(g[1])]; refreshArcs([...new Set(drag.links.map(l => l.a))]); } }
  else if (drag.kind === 'pt' && it) { const g = lastProj.invert([x, y]); if (!drag.pts) { drag.pts = editPoints(it, true); buildTimeline(); updKeybar(); } if (g && drag.pts[drag.i]) drag.pts[drag.i] = [r2(g[0]), r2(g[1])]; }
  else if (drag.kind === 'shape' && it) {
    // move a whole line / arrow / area (all of its shape keys together)
    const g = lastProj.invert([x, y]); if (g) { const dl = g[0] - drag.g0[0], dp = g[1] - drag.g0[1], mv = q => [r2(q[0] + dl), r2(clamp(q[1] + dp, -85, 85))];
      it.points = drag.orig.points.map(mv); if (drag.orig.shapes) it.shapes = drag.orig.shapes.map(k => ({ ...k, points: k.points.map(mv) })); }
  }
  else if (drag.kind === 'poff' && it) { const o_ = editPos(it); o_.ox = r2(drag.orig.ox + dx / drag.q); o_.oy = r2(drag.orig.oy + dy / drag.q); }
  else if (drag.kind === 'scale' && it) applyScale(drag, it, x, y, e);
  else if (drag.kind === 'tgt' && it) { const o_ = drag.off || [0, 0], g = lastProj.invert([x + o_[0], y + o_[1]]); if (g) { const tg = editPos(it); if (gunArmy(it)) { const [an, r] = aimTo(it, T, g); tg.aim = an; tg.rng = r; updAnimFields(); } else { tg.tlon = r2(g[0]); tg.tlat = r2(clamp(g[1], -85, 85)); } } }
  else if (drag.kind === 'body' && it) {
    if (it.type === 'label' || it.type === 'marker' || isMover(it) || (it.type === 'image' && it.anchor === 'map')) { const o_ = drag.off || [0, 0], g = lastProj.invert([x + o_[0], y + o_[1]]); if (g) { const tg = isMover(it) ? editPos(it) : it; tg.lon = r2(g[0]); tg.lat = r2(g[1]); } }
    else { const tg = editPos(it); tg.x = +clamp(drag.orig.x + dx / W(), -0.2, 1.2).toFixed(4); tg.y = +clamp(drag.orig.y + dy / H(), -0.2, 1.2).toFixed(4); }
  }
  dirty = true;
});
cv.addEventListener('pointerup', e => {
  const d = drag; drag = null; if (tlStale) { tlStale = false; buildTimeline(); } if (!d) return; const [x, y] = toP(e);
  if (d.kind === 'tilt') { tiltMoved = d.moved; return; }
  if (d.kind === 'scale') tip(null);
  if (d.moved && d.kind === 'pt') { buildProps(); }
  if (d.moved) { if (d.kind === 'bv') { storeArcs([...new Set(d.links.map(l => l.a))]); return; } if (d.kind !== 'pan') { commit(); buildProps(); } return; }
  if (e.button !== 0) return;
  const g = lastProj.invert([x, y]); if (!g) return; const ll = [r2(g[0]), r2(g[1])];
  if (mode === 'select') { if (d.selected) return; const h = hitTest(x, y); select(h ? h.id : null); }
  else if (mode === 'border') { if (bsel && (nearVertex(x, y, lastProj) || nearSegment(x, y, lastProj))) return; bsel = countryAt(ll[0], ll[1]); bselArcs = bsel ? arcsOf(bsel) : []; buildProps(); dirty = true; }
  else if (mode === 'pick') {
    const it = selItem(); const n = countryAt(ll[0], ll[1]);
    if (it && it.type === 'region' && n) { const i = it.countries.indexOf(n); if (i >= 0) it.countries.splice(i, 1); else it.countries.push(n); if (it.countries.length === 1 && /^(Ülke boyama|Country fill)/.test(it.name)) it.name = trName(n); changed(true); commit(); buildProps(); }
  }
  else if (mode === 'shooter') pickShooter(x, y, ll);
  else if (mode === 'area' || mode === 'arrow' || mode === 'line') { draft.push(ll); dirty = true; }
  else if (mode === 'extend') { const it = selItem(); if (it?.points) { editPoints(it, true).push(ll); changed(); } }
  else if (mode === 'label') { setMode('select'); const n = countryAt(ll[0], ll[1]); newItem('label', { lon: ll[0], lat: ll[1], text: n ? trName(n) : i18nT('Yeni yazı'), name: n ? trName(n) : i18nT('Harita yazısı') }); setTimeout(() => $('#props [data-k="text"]')?.select(), 30); }
  else if (mode === 'fx') { setMode('select'); loadFxSounds(); newItem('fx', { lon: ll[0], lat: ll[1], tlon: r2(ll[0] + 1.2), tlat: ll[1], start: r2(T), fadeIn: 0, fadeOut: .2, end: Math.min(P.duration, r2(T + 3)) }); }
  else if (mode === 'ship') { setMode('select'); newItem('ship', { lon: ll[0], lat: ll[1], start: r2(Math.max(0, T - .5)), fadeIn: .5, fadeOut: .5, end: Math.min(P.duration, r2(T + 10)) }); try { if (DATA.landParts.some(lp => inView(lp.b, [ll[0] - .01, ll[1] - .01, ll[0] + .01, ll[1] + .01]) && d3.geoContains(lp.g, ll))) $('#tip').textContent = 'Gemi karaya kondu: sürükleyerek denize taşıyabilirsin.'; } catch (e) { } }
  else if (mode === 'army') { setMode('select'); newItem('army', { lon: ll[0], lat: ll[1], start: r2(Math.max(0, T - .7)), fadeIn: .15, fadeOut: .3, end: Math.min(P.duration, r2(T + 10)) }); }
  else if (mode === 'portrait') { setMode('select'); const it = newItem('portrait', { lon: ll[0], lat: ll[1], start: r2(Math.max(0, T - 1.4)), fadeIn: .15, fadeOut: .3, end: Math.min(P.duration, r2(T + 6)) }); pickImage(it); }
  else if (mode === 'marker') { setMode('select'); { const ms = r2(Math.max(0, T - Math.min(P.fade.in, .3))); newItem('marker', { lon: ll[0], lat: ll[1], start: ms, end: Math.min(P.duration, r2(T) + 1.6), fadeIn: r2(T - ms), fadeOut: r2(Math.min(P.fade.out, .4)) }); } }
});
cv.addEventListener('dblclick', e => {
  if (mode === 'border' && bsel && lastProj) { const [x, y] = toP(e); if (nearVertex(x, y, lastProj)) return; const s = nearSegment(x, y, lastProj); const g = lastProj.invert([x, y]); if (s && g) { ownArc(s.a); curTopo().arcs[s.a].splice(s.k, 0, [r4(g[0]), r4(g[1])]); refreshArcs([s.a]); storeArcs([s.a]); } return; } if (mode === 'extend') { const it = selItem(); const ep = it?.points && editPoints(it, true); if (ep?.length > 2) { const a = ep.at(-1), b = ep.at(-2); if (Math.abs(a[0] - b[0]) < .05 && Math.abs(a[1] - b[1]) < .05) ep.pop(); } } if (['area', 'arrow', 'line'].includes(mode)) { if (draft.length > 1) { const a = draft[draft.length - 1], b = draft[draft.length - 2]; if (Math.abs(a[0] - b[0]) < .05 && Math.abs(a[1] - b[1]) < .05) draft.pop(); } finishDraw(); } else if (mode === 'extend') finishDraw(); });
cv.addEventListener('wheel', e => {
  e.preventDefault(); const [x, y] = toP(e); const v = view(); const pr = viewProj(v, W(), H()); const g = pr.invert([x, y]); if (!g) return;
  const nz = clamp(v.zoom - Math.sign(e.deltaY) * .18, 1, 9.5), v2 = { ...v, zoom: nz }, pr2 = viewProj(v2, W(), H()), q = pr2(g);
  const c = pr2.invert([W() / 2 + q[0] - x, H() / 2 + q[1] - y]); if (!c) return; viewOverride = { ...v2, lon: c[0], lat: clamp(c[1], -80, 80) }; camWarn(); dirty = true;
}, { passive: false });
let hvT = 0;
function hover(x, y) {
  const now = performance.now(); if (now - hvT < 70 || !lastProj) return; hvT = now;
  const g = lastProj.invert([x, y]); if (!g) return; const n = countryAt(g[0], g[1]);
  $('#tip').textContent = `${n ? trName(n) + ' · ' : ''}${Math.abs(g[1]).toFixed(2)}°${g[1] >= 0 ? (I18N.lang === 'en' ? 'N' : 'K') : (I18N.lang === 'en' ? 'S' : 'G')} ${Math.abs(g[0]).toFixed(2)}°${g[0] >= 0 ? (I18N.lang === 'en' ? 'E' : 'D') : (I18N.lang === 'en' ? 'W' : 'B')}`;
}
function camWarn() { $('#camWarn').hidden = !viewOverride; updKeybar(); }
$('#camWarn').onclick = () => addKey();
function addKey() {
  const v = view(), t = r2(T); const k = P.camera.find(k => Math.abs(k.t - t) < .06);
  const nk = { t, lon: r2(v.lon), lat: r2(v.lat), zoom: r2(v.zoom), pitch: r2(v.pitch || 0), bearing: r2(normB(v.bearing)), ease: k?.ease || 'smooth' };
  if (k) Object.assign(k, nk); else P.camera.push(nk);
  sortCam(); viewOverride = null; camWarn(); selCam = P.camera.indexOf(P.camera.find(x => x.t === t)); sel = null;
  buildTimeline(); buildKf(); buildProps(); dirty = true; commit();
}
$('#bTilt').onclick = () => { const v = view(); viewOverride = { ...v, pitch: (v.pitch || 0) > 1 ? 0 : 45 }; camWarn(); dirty = true; };
$('#bNorth').onclick = () => { const v = view(); viewOverride = { ...v, pitch: 0, bearing: 0 }; camWarn(); dirty = true; };
function updCompass() { const v = view(), n = $('#compassN'); if (!n) return; n.style.transform = `rotate(${v.bearing || 0}deg)`; $('#bTilt').classList.toggle('on', (v.pitch || 0) > 1); $('#bTilt').title = `3D eğim: ${Math.round(v.pitch || 0)}° · sağ tıkla haritayı yukarı/aşağı sürükle`; }
$('#bZi').onclick = () => { const v = view(); viewOverride = { ...v, zoom: clamp(v.zoom + .4, 1, 9.5) }; camWarn(); dirty = true; };
$('#bZo').onclick = () => { const v = view(); viewOverride = { ...v, zoom: clamp(v.zoom - .4, 1, 9.5) }; camWarn(); dirty = true; };
function buildKf() { updKeybar(); }
// ---------- keyframe bar (under the video): camera keys + shape keys ----------
const camKeyAt = t => P.camera.findIndex(k => Math.abs(k.t - t) < .06);
const shapeItem = () => { const it = selItem(); return it && (it.type === 'area' || it.type === 'line' || isKeyed(it)) ? it : null; };
function updKeybar() {
  if (!P) return;
  const ci = camKeyAt(T);
  $('#kcAdd').classList.toggle('upd', ci >= 0); $('#kcAdd').title = ci >= 0 ? 'Bu andaki kamera karesini şu anki görünümle güncelle (K)' : 'Bu görünümü oynatma çizgisinin olduğu ana kaydet (K)';
  $('#kcAdd').classList.toggle('hot', !!viewOverride);
  $('#kcDel').disabled = !(ci >= 0 || selCam >= 0);
  $('#kcPrev').disabled = !P.camera.some(k => k.t < T - .01); $('#kcNext').disabled = !P.camera.some(k => k.t > T + .01);
  const it = shapeItem(), S = kfOf(it), mv = isMover(it);
  $('#kgShape').classList.toggle('off', !it); $('#kgShName').textContent = it ? it.name : i18nT('seçili değil'); $('#kgShLbl').textContent = mv ? 'Animasyon' : 'Şekil'; updAnimFields();
  $('#kgShape').title = mv ? 'Animasyon (CapCut gibi): öğeyi seç, oynatma çizgisini bir ana götür, kare ekle; sonra başka bir anda öğeyi haritada sürükle. Aradaki zamanda kayarak gider.' : 'Şekil animasyonu: bir alan ya da çizgi seç, oynatma çizgisini bir ana götür, kare ekle ve noktaları haritada sürükle.';
  const inRange = !!it && T >= it.start - 1e-6 && T <= it.end + 1e-6, here = it && S.length ? kfAtT(it, T) : null;
  $('#ksAdd').disabled = !inRange || !!here; $('#ksDel').disabled = !here;
  $('#ksPrev').disabled = !S.some(k => k.t < T - .01); $('#ksNext').disabled = !S.some(k => k.t > T + .01);
  $('#ksAdd').title = !it ? 'Önce bir alan, çizgi, komutan ya da ordu seç' : !inRange ? 'Oynatma çizgisi bu öğenin süresi içinde olmalı' : here ? 'Bu anda zaten bir kare var' : (mv ? 'Bu ana hareket karesi ekle (J)' : 'Bu ana şekil karesi ekle (J)');
}
function delCamKey() {
  let i = camKeyAt(T); if (i < 0) i = selCam; if (i < 0 || !P.camera[i]) return;
  P.camera.splice(i, 1); selCam = -1; viewOverride = null; camWarn(); buildTimeline(); buildKf(); buildProps(); dirty = true; commit();
  $('#tip').textContent = 'Kamera karesi silindi.';
}
function goCam(dir) {
  const L = P.camera.map((k, i) => [k.t, i]).filter(([t]) => dir < 0 ? t < T - .01 : t > T + .01);
  if (!L.length) return; selectCam((dir < 0 ? L[L.length - 1] : L[0])[1]);
}
function addShapeKey() {
  const it = shapeItem(); if (!it || T < it.start - 1e-6 || T > it.end + 1e-6) { $('#tip').textContent = 'Kare eklemek için önce bir alan, çizgi, komutan ya da ordu seç ve oynatma çizgisini onun süresine getir.'; return; }
  if (isMover(it)) {
    if (!it.keys?.length) it.keys = [mkKey(it, T)]; else if (kfAtT(it, T)) return; else editPos(it);
    changed(true); commit(); buildProps();
    $('#tip').textContent = it.keys.length === 1 ? `İlk kare eklendi (${fmt(T)}). Şimdi oynatma çizgisini başka bir ana götür; öğeyi sürükle, köşesinden büyüt ya da sağ panelden ölçeği / opaklığı değiştir.` : `Kare eklendi (${fmt(T)}).`;
    return;
  }
  if (!it.shapes?.length) it.shapes = [{ t: r2(T), points: it.points.map(q => q.slice()) }];
  else if (shapeKfAt(it, T)) return;
  else editPoints(it, true); changed(true); commit(); buildProps();
  $('#tip').textContent = `Şekil karesi eklendi (${fmt(T)}). Şimdi noktaları haritada sürükle.`;
}
function delShapeKey() {
  const it0 = shapeItem();
  if (isMover(it0)) { const k = kfAtT(it0, T); if (!k) return; it0.keys.splice(it0.keys.indexOf(k), 1); if (!it0.keys.length) { delete it0.keys; for (const p of POSK) if (p in k) it0[p] = k[p]; } changed(true); commit(); buildProps(); $('#tip').textContent = 'Kare silindi.'; return; }
  const it = it0; if (!it?.shapes?.length) return; const k = shapeKfAt(it, T); if (!k) return;
  it.shapes.splice(it.shapes.indexOf(k), 1); if (!it.shapes.length) { delete it.shapes; it.points = k.points; }
  changed(true); commit(); buildProps(); $('#tip').textContent = 'Şekil karesi silindi.';
}
function goShape(dir) {
  const it = shapeItem(); const L = kfOf(it).map(k => k.t).filter(t => dir < 0 ? t < T - .01 : t > T + .01);
  if (L.length) { seek(dir < 0 ? L[L.length - 1] : L[0]); buildProps(); }
}
$('#kcAdd').onclick = () => addKey(); $('#kcDel').onclick = delCamKey; $('#kcPrev').onclick = () => goCam(-1); $('#kcNext').onclick = () => goCam(1);
$('#ksAdd').onclick = addShapeKey; $('#ksDel').onclick = delShapeKey; $('#ksPrev').onclick = () => goShape(-1); $('#ksNext').onclick = () => goShape(1);

// ---------- time ----------
const fmt = t => { const d = Math.round(Math.max(0, t) * 10), m = Math.floor(d / 600), s = (d % 600) / 10; return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`; };
function seek(t) { T = clamp(t, 0, P.duration); if (viewOverride) { viewOverride = null; camWarn(); } dirty = true; updPh(); if (playing) startAudio(); }
function updPh() {
  $('#time').textContent = `${fmt(T)} / ${fmt(P.duration)}`; const x = 170 + T * pps; $('#ph').style.transform = `translateX(${x}px)`; updKeybar();
  if (playing) { const tl = $('#tl'); if (x < tl.scrollLeft + 170 || x > tl.scrollLeft + tl.clientWidth - 40) tl.scrollLeft = x - 200; }
}
function togglePlay() {
  playing = !playing;
  if (playing) { if (T >= P.duration - .01) T = 0; viewOverride = null; camWarn(); last = performance.now(); startAudio(); } else { stopAudio(); pauseVideos(); dirty = true; }
  $('#bPlay').classList.toggle('playing', playing);
}
$('#bPlay').onclick = togglePlay; $('#bStart').onclick = () => seek(0); $('#cLoop').onchange = e => loopOn = e.target.checked;
// audio playback, scheduled on the Web Audio clock; while audio plays the clock drives the playhead
let AC = null, playNodes = [], acT0 = 0, acPos0 = 0, acOn = false;
// volume of an audio clip at t: its volume keys (CapCut-style) or its plain volume
const vkAt = (a, t) => { const K = a.vk; if (!K?.length) return a.vol; if (t <= K[0].t) return K[0].v; if (t >= K[K.length - 1].t) return K[K.length - 1].v; let i = 0; while (t > K[i + 1].t) i++; return lerp(K[i].v, K[i + 1].v, (t - K[i].t) / ((K[i + 1].t - K[i].t) || 1)); };
const gainAt = (a, t) => { let g = vkAt(a, t); if (a.fadeIn > 0) g *= clamp((t - a.start) / a.fadeIn); if (a.fadeOut > 0) g *= clamp((a.end - t) / a.fadeOut); return g; };
function stopAudio() { for (const n of playNodes) { try { n.stop(); } catch (e) { } } playNodes = []; acOn = false; }
// schedules every audio clip from project time `from` onto ctx, with `from` landing at ctx time t0
// every sound of the project as segments: { buf, t0 (project time of the buffer's start), from, to, loop, g(t) = gain }
function soundSegs() {
  const S = [];
  for (const a of P.audio) { const m = MEDIA.get(a.media); if (a.muted || !m?.buffer) continue; S.push({ buf: m.buffer, t0: a.start - a.offset, from: a.start, to: Math.min(a.end, a.start - a.offset + m.buffer.duration), g: t => gainAt(a, t) }); }
  for (const it of P.items) {
    if (it.type !== 'fx' || it.sound === false || tHidden(it)) continue;
    const vol = t => .7 * clamp(nz(animAt(it, t).vol, 1), 0, 3);
    if (it.kind === 'explosion') {
      const buf = fxSound(it.dist === 'far' ? 'exp_far' : 'exp_near'); if (!buf) continue;
      const bl = blasts(it), k = 1 / Math.sqrt(Math.max(1, bl.filter(b => b.c === 0).length));
      for (const b of bl) S.push({ buf, t0: b.t0, from: b.t0, to: Math.min(P.duration, b.t0 + buf.duration), g: t => vol(t) * k * (b.i ? .75 : 1) });
    } else if (it.kind === 'gunfire') {
      const w = it.weapon === 'rifle' ? 'rifle' : 'mg', buf = (it.dist === 'far' && fxSound(w + '_far')) || fxSound(w); if (!buf) continue;
      const Ls = gunLayers(it), gk = Math.min(1.6, .75 + .25 * Math.sqrt(nz(it.amount, 1))) / Math.sqrt(Ls.length);
      for (const Ly of Ls) S.push({ buf, rate: Ly.r, pan: Ly.pan, t0: it.start - Ly.ph * buf.duration / Ly.r, from: it.start, to: it.end, loop: true, g: t => vol(t) * vis(it, t) * clamp((t - it.start) / .06) * clamp((it.end - t) / .06) * gk });
    } else {
      const buf = fxSound('fire_loop'); if (!buf) continue;
      const ph = hash01(it.id, 5) * buf.duration;
      S.push({ buf, t0: it.start - ph, from: it.start, to: it.end, loop: true, g: t => vol(t) * vis(it, t) * clamp((t - it.start) / .06) * clamp((it.end - t) / .06) * (it.kind === 'gunfire' ? Math.min(1.6, .75 + .25 * Math.sqrt(nz(it.amount, 1))) : 1) });
    }
  }
  return S.filter(s => s.to > s.from + 1e-3);
}
const gtab = (s, a, b, hz = 50) => { const n = Math.max(2, Math.ceil((b - a) * hz) + 1), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = Math.max(0, s.g(a + (b - a) * i / (n - 1)) || 0); return o; };
function scheduleAudio(ctx, dest, from, t0) {
  const nodes = [], segs = soundSegs().filter(s => s.to > from); if (!segs.length) return nodes;
  const at = x => t0 + (x - from);
  const mg = ctx.createGain(); mg.connect(dest); nodes.push({ stop: () => mg.disconnect() });
  { const f = P.vfade; mg.gain.setValueAtTime(vfadeAt(from), at(from));
    if (f.in > 0 && from < f.in) mg.gain.linearRampToValueAtTime(vfadeAt(Math.min(f.in, P.duration - f.out)), at(Math.min(f.in, Math.max(from, P.duration - f.out))));
    if (f.out > 0) { const fs = Math.max(from, P.duration - f.out); mg.gain.setValueAtTime(vfadeAt(fs), at(fs)); mg.gain.linearRampToValueAtTime(0, at(P.duration)); } }
  for (const s of segs) {
    const s0 = Math.max(s.from, from), D = s.buf.duration, rate = s.rate || 1; let off = (s0 - s.t0) * rate, len = s.to - s0; if (len <= .01) continue;
    if (s.loop) off = ((off % D) + D) % D; else { if (off >= D) continue; len = Math.min(len, (D - off) / rate); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = s.buf; src.loop = !!s.loop; src.playbackRate.value = rate; src.connect(g);
    if (s.pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = s.pan; g.connect(pn).connect(mg); } else g.connect(mg);
    try { g.gain.setValueCurveAtTime(gtab(s, s0, s0 + len), Math.max(at(s0), ctx.currentTime), len); } catch (e) { g.gain.value = s.g(s0); }
    if (s.loop) { src.start(at(s0), off); src.stop(at(s0 + len)); } else src.start(at(s0), off, len);
    nodes.push(src);
  }
  return nodes;
}
const hasSound = () => soundSegs().length > 0;
function startAudio() {
  stopAudio(); if (!soundSegs().some(s => s.to > T)) return;
  try { AC = AC || new AudioContext(); } catch (e) { return; }
  AC.resume(); acT0 = AC.currentTime + .06; acPos0 = T; acOn = true;
  playNodes = scheduleAudio(AC, AC.destination, T, acT0);
}
let last = performance.now();
function tick(now) {
  if (playing) {
    if (acOn && AC && AC.state === 'running' && AC.currentTime >= acT0) T = acPos0 + (AC.currentTime - acT0); else T += (now - last) / 1000;
    if (T >= P.duration) { if (loopOn) { T = 0; startAudio(); } else { T = P.duration; playing = false; stopAudio(); pauseVideos(); $('#bPlay').classList.remove('playing'); } }
    dirty = true; updPh();
  }
  last = now; if (dirty) draw(); requestAnimationFrame(tick);
}

// ---------- timeline (CapCut-style: grouped tracks, clips packed into lanes) ----------
const GROUPS = [
  { k: 'text', label: 'Yazılar', types: ['text', 'legend'] },
  { k: 'mark', label: 'Harita yazıları', types: ['label', 'marker', 'image', 'portrait', 'army'] },
  { k: 'move', label: 'Oklar ve cepheler', types: ['arrow', 'line'] },
  { k: 'zone', label: 'Bölgeler', types: ['region', 'area'] },
  { k: 'fx', label: 'Efektler', types: ['effect', 'fx'] },
  { k: 'audio', label: 'Ses', types: ['audio'] },
];
const NMW = 170;
const clipColor = c => isAudio(c) ? '#5b9bd0' : TYPES[c.type][1];
function packLanes(list) {
  const sorted = list.slice().sort((a, b) => a.start - b.start || (a.lane ?? 99) - (b.lane ?? 99));
  const ends = [], lane = new Map();
  for (const c of sorted) {
    const fits = l => (ends[l] ?? -1) <= c.start + 1e-3;
    let l = Number.isInteger(c.lane) && c.lane >= 0 && c.lane < 60 && fits(c.lane) ? c.lane : -1;
    if (l < 0) { l = 0; while (!fits(l)) l++; }
    ends[l] = Math.max(ends[l] ?? -1, c.end); lane.set(c, l);
  }
  const used = [...new Set(lane.values())].sort((a, b) => a - b), remap = new Map(used.map((l, i) => [l, i]));
  for (const [c, l] of lane) { c.lane = remap.get(l); }
  return Math.max(1, used.length);
}
function tlWidth() { return Math.ceil((P.duration + 20) * pps); }
// Long videos have hundreds of clips: only clips, ticks and keys near the visible part of the timeline are put in the page.
// The window is one screen wide on each side; scrolling past it redraws the timeline.
let tlWin = [0, Infinity];
function tlRange() {
  const tl = $('#tl'), vw = Math.max(400, tl.clientWidth || 1200), a = (tl.scrollLeft - NMW) / pps, span = vw / pps;
  return [Math.max(0, a - span), a + 2 * span];
}
const inWin = c => c.end >= tlWin[0] && c.start <= tlWin[1];
let tlScrollRaf = 0;
function tlCheck() {
  if (tlScrollRaf) return;
  tlScrollRaf = requestAnimationFrame(() => {
    tlScrollRaf = 0; if (!P || tdrag) return;
    const tl = $('#tl'), a = (tl.scrollLeft - NMW) / pps, b = a + tl.clientWidth / pps;
    if (a < tlWin[0] - .01 && tlWin[0] > 0 || b > tlWin[1]) buildTimeline();
  });
}
$('#tl').addEventListener('scroll', tlCheck, { passive: true });
new ResizeObserver(tlCheck).observe($('#tl'));
const EYE = '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M1 8s2.6-5 7-5 7 5 7 5-2.6 5-7 5-7-5-7-5z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
const LOCK = '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
function buildTimeline() {
  if (!P) return;
  for (const it of P.items) if (!Number.isInteger(it.track)) placeOnTop(it);
  P.tracks = P.tracks || { map: [], over: [] }; compactTracks();
  const tw = tlWidth(), tl = $('#tli'); tl.style.width = (NMW + tw) + 'px'; tlWin = tlRange();
  const step = [.5, 1, 2, 5, 10, 15, 30, 60, 120].find(s => s * pps >= 56) || 120;
  let ticks = ''; for (let s = Math.max(0, Math.floor(tlWin[0] / step) * step); s <= Math.min(P.duration + 20, tlWin[1] + step); s += step) ticks += `<div class="tick" style="left:${s * pps}px">${s >= 60 ? fmt(s).replace(/\.0$/, '') : s + 's'}</div>`;
  const endX = P.duration * pps, past = `<div class="past" style="left:${endX}px"></div>`;
  const rows = [`<div class="tr" id="ruler"><div class="nm">Zaman</div><div class="tk" id="rulerTk" style="width:${tw}px">${ticks}<div class="endm" style="left:${endX}px" title="Video sonu"></div></div></div>`];
  rows.push(`<div class="tr cam${selCam >= 0 ? ' sel' : ''}"><div class="nm" data-camrow><i style="background:#f3e7cc"></i><span>Kamera</span></div><div class="tk" id="camTk" style="width:${tw}px">${past}${P.camera.map((k, i) => k.t < tlWin[0] - 1 || k.t > tlWin[1] + 1 ? '' : `<div class="dia${i === selCam ? ' sel' : ''}" data-kf="${i}" style="left:${k.t * pps}px" title="Kamera ${fmt(k.t)}"></div>`).join('')}</div></div>`);
  // CapCut: every track is a row, the higher row is in front on the video
  for (const [z, label, tipT] of [['over', 'Katmanlar', 'Üstteki satır videoda öndedir. Bir parçayı yukarı/aşağı sürükleyerek katmanını değiştir; iki satırın arasına bırakırsan yeni katman açılır.'], ['map', 'Harita boyamaları', 'Ülke boyamaları ve alanlar haritanın kendisidir: sınırların altında, diğer katmanların arkasında kalırlar. Kendi aralarında üstteki öndedir.']]) {
    const n = nTracks(z);
    const zopen = !collapsed.has(z);
    rows.push(`<div class="tr gh" data-zhead="${z}" data-group="${z}" title="${tipT} Başlığa tıklayarak bu bölümü katlayıp açabilirsin."><div class="nm"><span class="car">${zopen ? '▾' : '▸'}</span><span>${label}</span><em title="${n} satır">${n || ''}</em></div><div class="tk" style="width:${tw}px">${past}${zopen ? '' : P.items.filter(i => ZONE(i) === z && inWin(i)).map(c => `<div class="mbar" style="left:${c.start * pps}px;width:${Math.max(2, (c.end - c.start) * pps)}px;background:${clipColor(c)}"></div>`).join('')}</div></div>`);
    if (!zopen) continue;
    if (!n) { rows.push(`<div class="tr lane"><div class="nm"></div><div class="tk empty" style="width:${tw}px"><span class="hint" style="margin:0 0 0 8px">${z === 'map' ? 'Ülke boyaması ya da alan eklediğinde burada görünür.' : 'Ok, yazı, komutan gibi bir şey eklediğinde burada görünür.'}</span></div></div>`); continue; }
    for (let k = n - 1; k >= 0; k--) {
      const m = P.tracks[z][k] || {}, list = P.items.filter(i => ZONE(i) === z && i.track === k);
      rows.push(`<div class="tr lane trk${m.hide ? ' hid' : ''}${m.lock ? ' lck' : ''}" data-zone="${z}" data-track="${k}"><div class="nm"><span class="tn">${k + 1}</span><span class="tt">${esc(list.map(c => TYPES[c.type][0]).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2).join(', '))}</span><button class="tb${m.hide ? ' on' : ''}" data-thide title="${m.hide ? 'Göster' : 'Gizle (videoda da görünmez)'}">${EYE}</button><button class="tb${m.lock ? ' on' : ''}" data-tlock title="${m.lock ? 'Kilidi aç' : 'Kilitle (seçilemez, taşınamaz)'}">${LOCK}</button></div><div class="tk" style="width:${tw}px">${past}${list.filter(c => inWin(c) || msel.has(c.id)).map(c => barHTML(c)).join('')}</div></div>`);
    }
  }
  { // audio stays in automatic lanes
    const list = P.audio, n = packLanes(list), open = !collapsed.has('audio');
    rows.push(`<div class="tr gh" data-group="audio"><div class="nm"><span class="car">${open ? '▾' : '▸'}</span><span>Ses</span><em>${list.length || ''}</em><button class="mini" data-addaudio title="Müzik ya da seslendirme ekle">+ Ses ekle</button></div><div class="tk" style="width:${tw}px">${past}${open ? '' : list.map(c => `<div class="mbar" style="left:${c.start * pps}px;width:${Math.max(2, (c.end - c.start) * pps)}px;background:${clipColor(c)}"></div>`).join('')}</div></div>`);
    if (open) {
      if (!list.length) rows.push(`<div class="tr lane"><div class="nm"></div><div class="tk empty" style="width:${tw}px"><span class="hint" style="margin:0 0 0 8px">Müzik ya da seslendirme eklemek için “+ Ses ekle”ye bas veya ses dosyasını buraya sürükle.</span></div></div>`);
      else for (let l = 0; l < n; l++) rows.push(`<div class="tr lane"><div class="nm"></div><div class="tk" style="width:${tw}px">${past}${list.filter(c => c.lane === l && (inWin(c) || msel.has(c.id))).map(c => barHTML(c)).join('')}</div></div>`);
    }
  }
  tl.innerHTML = rows.join('') + '<div id="ph"></div><div id="snap" hidden></div><div id="tdrop" hidden></div>';
  $('#ph').style.height = tl.scrollHeight + 'px'; $('#snap').style.height = tl.scrollHeight + 'px';
  for (const cv_ of tl.querySelectorAll('canvas[data-wave]')) drawWave(cv_, aud(cv_.dataset.wave));
  updPh(); updTools();
}
function barHTML(c) {
  const w = Math.max(6, (c.end - c.start) * pps), s = msel.has(c.id) ? ' sel' : '', a = isAudio(c);
  const fi = Math.min(w / 2, (c.fadeIn || 0) * pps), fo = Math.min(w / 2, (c.fadeOut || 0) * pps);
  const m = a && MEDIA.get(c.media), state = a && (!m ? ' · dosya yok' : m.loading ? ' · yükleniyor…' : m.error ? ' · okunamadı' : '');
  const label = a ? `${c.muted ? '🔇 ' : '♪ '}${esc(c.name)}${state}` : esc(c.name);
  const sz = w < 26 ? ' sm xs' : w < 60 ? ' sm' : '';
  return `<div class="bar${s}${a ? ' au' : ''}${sz}" data-bar="${c.id}" style="left:${c.start * pps}px;width:${w}px;--c:${clipColor(c)}" title="${esc(c.name)} · ${fmt(c.start)} – ${fmt(c.end)}">`
    + (a ? `<canvas data-wave="${c.id}"></canvas>` : '')
    + `<span class="fi" style="width:${fi}px"></span><span class="fo" style="width:${fo}px"></span>`
    + `<b>${label}</b><i class="h l"></i><i class="h r"></i><i class="fk l" style="left:${clamp(fi, 6, w - 6)}px" title="Açılış fade’i: sağa sürükle"></i><i class="fk r" style="left:${clamp(w - fo, 6, w - 6)}px" title="Kapanış fade’i: sola sürükle"></i></div>`
    + kfOf(c).map((k, j) => `<div class="sdia" data-sid="${c.id}" data-j="${j}" style="left:${k.t * pps}px" title="${isAudio(c) ? 'Ses' : isMover(c) ? 'Hareket' : 'Şekil'} karesi ${fmt(k.t)}"></div>`).join('');
}
function drawWave(cv_, a) {
  const m = a && MEDIA.get(a.media); if (!m?.peaks) return;
  const wpx = Math.max(6, Math.round((a.end - a.start) * pps)), W_ = Math.min(wpx, 8000), H_ = 26;
  cv_.width = W_; cv_.height = H_; const g = cv_.getContext('2d'); g.fillStyle = 'rgba(10,20,30,.55)';
  const pk = m.peaks, per = (a.end - a.start) / W_;
  for (let x = 0; x < W_; x++) {
    const i0 = Math.floor((a.offset + x * per) * 50), i1 = Math.max(i0 + 1, Math.floor((a.offset + (x + 1) * per) * 50));
    let v = 0; for (let i = i0; i < i1 && i < pk.length; i++) if (pk[i] > v) v = pk[i];
    const hh = Math.max(1, v * a.vol * (H_ - 4)); g.fillRect(x, (H_ - hh) / 2, 1, hh);
  }
}
const setPps = (v, anchorT, anchorX) => {
  const tl = $('#tl'); pps = clamp(v, 1, 300);
  $('#tlz').value = Math.round(Math.log(pps) / Math.log(300) * 1000);
  buildTimeline(); if (anchorT != null) tl.scrollLeft = anchorT * pps + NMW - anchorX;
};
$('#tlz').oninput = e => { const tl = $('#tl'); const c = (tl.scrollLeft + tl.clientWidth / 2 - NMW) / pps; setPps(300 ** (+e.target.value / 1000), c, tl.clientWidth / 2); };
$('#bFit').onclick = () => { setPps(($('#tl').clientWidth - NMW - 30) / (P.duration + 1)); $('#tl').scrollLeft = 0; };
$('#tl').addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault();
  const tl = $('#tl'), x = e.clientX - tl.getBoundingClientRect().left, t = (tl.scrollLeft + x - NMW) / pps;
  setPps(pps * (e.deltaY < 0 ? 1.18 : 1 / 1.18), t, x);
}, { passive: false });
const tlx = e => { const r = $('#tli').getBoundingClientRect(); return (e.clientX - r.left - NMW) / pps; };

// snapping: playhead, other clip edges, camera keys, start and end
function snapPoints(exclude) {
  const pts = [0, P.duration, T];
  for (const c of allClips()) if (!exclude.has(c.id)) pts.push(c.start, c.end);
  for (const k of P.camera) pts.push(k.t);
  return pts;
}
function snapTo(v, pts) {
  if (!magnet) return { v, hit: null };
  let best = null, bd = 8 / pps; for (const p of pts) { const d = Math.abs(p - v); if (d < bd) { bd = d; best = p; } }
  return best == null ? { v, hit: null } : { v: best, hit: best };
}
function showSnap(t) { const s = $('#snap'); if (!s) return; s.hidden = t == null; if (t != null) s.style.left = (NMW + t * pps) + 'px'; }
function tip(e, text) { const b = $('#tlTip'); if (!text) { b.hidden = true; return; } b.hidden = false; b.textContent = text; b.style.left = (e.clientX + 14) + 'px'; b.style.top = (e.clientY - 34) + 'px'; }
function fitDuration() { const mx = Math.max(0, ...allClips().map(c => c.end)); if (mx > P.duration + 1e-6) { P.duration = Math.min(MAXDUR, Math.ceil(mx)); buildProject(); return true; } return false; }

let tdrag = null;
$('#tl').addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  if (e.target.closest('[data-addaudio]')) { pickAudio(); return; }
  const tb = e.target.closest('[data-thide],[data-tlock]'); if (tb) { const row = tb.closest('[data-track]'), z = row.dataset.zone, n = +row.dataset.track, m = P.tracks[z][n] = P.tracks[z][n] || {}; if (tb.hasAttribute('data-thide')) m.hide = !m.hide; else { m.lock = !m.lock; if (m.lock) { msel = new Set([...msel].filter(id => { const c = item(id); return !c || !(ZONE(c) === z && c.track === n); })); if (sel && !msel.has(sel)) sel = null; } } buildTimeline(); buildProps(); dirty = true; commit(); return; }
  const gh = e.target.closest('[data-group]'); if (gh && e.target.closest('.nm')) { const k = gh.dataset.group; collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); buildTimeline(); return; }
  const sd = e.target.closest('.sdia');
  if (sd) {
    // a key point on a clip: click jumps to it, drag moves it in time (between its neighbours, inside the clip)
    const c = anyClip(sd.dataset.sid), j = +sd.dataset.j, k = kfOf(c)[j]; select(sd.dataset.sid); if (k) seek(k.t); buildProps();
    if (k && (isAudio(c) || !tLocked(c))) { tdrag = { kind: 'skf', id: c.id, j, k, t0: tlx(e), k0: k.t, moved: false, pts: snapPoints(new Set()).filter(x => Math.abs(x - k.t) > 1e-6) }; sd.classList.add('on'); $('#tl').setPointerCapture(e.pointerId); }
    return;
  }
  const bar = e.target.closest('[data-bar]'), dia = e.target.closest('.dia');
  if (e.target.closest('[data-camrow]')) { if (P.camera.length) selectCam(0); return; }
  if (dia) { selectCam(+dia.dataset.kf); tdrag = { kind: 'kf', i: +dia.dataset.kf, t0: tlx(e), k0: P.camera[+dia.dataset.kf].t }; $('#tl').setPointerCapture(e.pointerId); return; }
  if (bar) {
    const id = bar.dataset.bar, c = anyClip(id); if (!c) return; if (!isAudio(c) && tLocked(c)) return;
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (add) { if (msel.has(id) && msel.size > 1) { msel.delete(id); if (sel === id) sel = [...msel][0]; } else { msel.add(id); sel = id; } selCam = -1; refreshSel(); return; }
    const wasSel = msel.has(id) && msel.size > 1;
    if (!msel.has(id)) { msel = new Set([id]); } sel = id; selCam = -1;
    const h = e.target.closest('.h'), fk = e.target.closest('.fk'), kind = fk ? (fk.classList.contains('l') ? 'fi' : 'fo') : h ? (h.classList.contains('l') ? 'l' : 'r') : 'm';
    // edge handles of a clip inside a multi-selection trim every selected clip by the same amount; fade knobs stay per clip
    const multiTrim = (kind === 'l' || kind === 'r') && wasSel;
    if (kind !== 'm' && !multiTrim) msel = new Set([id]);
    const ids = kind === 'm' || multiTrim ? [...msel] : [id];
    const orig = new Map(ids.map(x => { const q = anyClip(x); return [x, { start: q.start, end: q.end, offset: q.offset, shapes: kfOf(q).map(k => k.t) }]; }));
    const zs = new Set(ids.map(x => { const q = anyClip(x); return !q || isAudio(q) ? 'audio' : ZONE(q); }));
    tdrag = { kind, id, ids, orig, t0: tlx(e), y0: e.clientY, moved: false, wasSel, pts: snapPoints(new Set(ids)), zone: kind === 'm' && zs.size === 1 && !zs.has('audio') ? [...zs][0] : null };
    refreshSel(); $('#tl').setPointerCapture(e.pointerId); return;
  }
  if (e.target.closest('#ruler') || e.target.closest('.tk')) {
    if (!e.target.closest('#ruler') && msel.size) { msel = new Set(); sel = null; refreshSel(); }
    tdrag = { kind: 'seek' }; seek(tlx(e)); $('#tl').setPointerCapture(e.pointerId);
  }
});
$('#tl').addEventListener('pointermove', e => {
  if (!tdrag) return; const t = tlx(e);
  if (tdrag.kind === 'seek') { seek(t); return; }
  if (tdrag.kind === 'skf') {
    if (!tdrag.moved && Math.abs((t - tdrag.t0) * pps) < 3) return;
    const c = anyClip(tdrag.id), ks = kfOf(c), j = ks.indexOf(tdrag.k); if (!c || j < 0) return;
    const lo = Math.max(c.start, j > 0 ? ks[j - 1].t + .05 : -Infinity), hi = Math.min(c.end, j < ks.length - 1 ? ks[j + 1].t - .05 : Infinity);
    const sn = snapTo(tdrag.k0 + t - tdrag.t0, tdrag.pts);
    tdrag.k.t = r2(clamp(sn.v, Math.min(lo, hi), Math.max(lo, hi))); showSnap(sn.hit && Math.abs(sn.v - tdrag.k.t) < 1e-6 ? sn.hit : null);
    const d = $(`.sdia[data-sid="${tdrag.id}"][data-j="${j}"]`); if (d) d.style.left = tdrag.k.t * pps + 'px';
    seek(tdrag.k.t); tip(e, `${isAudio(c) ? 'Ses' : isMover(c) ? 'Hareket' : 'Şekil'} karesi ${fmt(tdrag.k.t)}`); dirty = true; tdrag.moved = true; return;
  }
  if (tdrag.kind === 'kf') {
    const k = P.camera[tdrag.i], s = snapTo(tdrag.k0 + t - tdrag.t0, snapPoints(new Set()).filter(x => x !== tdrag.k0));
    k.t = clamp(r2(s.v), 0, P.duration); showSnap(s.hit); const d = $(`.dia[data-kf="${tdrag.i}"]`); if (d) d.style.left = k.t * pps + 'px';
    tip(e, 'Kamera ' + fmt(k.t)); dirty = true; tdrag.moved = true; return;
  }
  const dt = t - tdrag.t0; if (!tdrag.moved && Math.abs(dt * pps) < 3 && !(tdrag.zone && Math.abs(e.clientY - tdrag.y0) > 14)) return; tdrag.moved = true;
  const c = anyClip(tdrag.id), o = tdrag.orig.get(tdrag.id);
  if (tdrag.kind === 'm') {
    const minS = Math.min(...[...tdrag.orig.values()].map(q => q.start));
    let d = Math.max(-minS, dt);
    const a = snapTo(o.start + d, tdrag.pts), b = snapTo(o.end + d, tdrag.pts);
    let hit = null; if (a.hit != null && (b.hit == null || Math.abs(a.v - o.start - d) <= Math.abs(b.v - o.end - d))) { d = a.v - o.start; hit = a.hit; } else if (b.hit != null) { d = b.v - o.end; hit = b.hit; }
    d = Math.max(-minS, d); const dmax = MAXDUR - Math.max(...[...tdrag.orig.values()].map(q => q.end)); d = Math.min(d, dmax);
    for (const [x, q] of tdrag.orig) { const cc = anyClip(x); cc.start = r2(q.start + d); cc.end = r2(q.end + d); kfOf(cc).forEach((k, j) => { k.t = r2(q.shapes[j] + d); const sd = $(`.sdia[data-sid="${x}"][data-j="${j}"]`); if (sd) { sd.style.left = k.t * pps + 'px'; sd.classList.toggle('vdrag', !!tdrag.vert); sd.style.transform = tdrag.vert ? `translateY(${e.clientY - tdrag.y0}px) rotate(45deg)` : ''; } }); moveBar(cc); }
    showSnap(hit); tip(e, `${fmt(c.start)} → ${fmt(c.end)}`);
    if (tdrag.zone) {
      const dy = e.clientY - tdrag.y0; if (!tdrag.vert && Math.abs(dy) > 14) tdrag.vert = true;
      tdrag.vt = tdrag.vert ? dropTarget(e, tdrag.zone, c) : null; showDrop(tdrag.vt);
      for (const x of tdrag.ids) { const b = $(`[data-bar="${x}"]`); if (b) { b.classList.toggle('vdrag', !!tdrag.vert); b.style.transform = tdrag.vert ? `translateY(${dy}px)` : ''; } }
    }
  } else if ((tdrag.kind === 'l' || tdrag.kind === 'r') && tdrag.ids.length > 1) {
    // all selected clips: the grabbed edge snaps, every clip's same edge moves by that amount, within what each clip allows
    const L = tdrag.kind === 'l', qs = [...tdrag.orig].map(([x, q]) => [anyClip(x), q]).filter(([cc]) => cc);
    let lo = -Infinity, hi = Infinity;
    for (const [cc, q] of qs) {
      if (L) { lo = Math.max(lo, (isAudio(cc) ? q.start - q.offset : 0) - q.start); hi = Math.min(hi, q.end - .1 - q.start); }
      else { const m = isAudio(cc) && MEDIA.get(cc.media)?.buffer; lo = Math.max(lo, q.start + .1 - q.end); hi = Math.min(hi, (m ? q.start + (m.duration - q.offset) : MAXDUR) - q.end); }
    }
    const e0 = L ? o.start : o.end, s = snapTo(e0 + clamp(dt, lo, hi), tdrag.pts), d = clamp(s.v - e0, lo, hi);
    for (const [cc, q] of qs) {
      if (L) { cc.start = r2(q.start + d); if (isAudio(cc)) cc.offset = r2(Math.max(0, q.offset + d)); } else cc.end = r2(q.end + d);
      moveBar(cc);
    }
    showSnap(s.hit && Math.abs(s.v - e0 - d) < 1e-6 ? s.hit : null);
    tip(e, `${qs.length} katman · ${L ? 'başlangıç' : 'bitiş'} ${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} sn`);
  } else if (tdrag.kind === 'l') {
    const lo = isAudio(c) ? o.start - o.offset : 0;
    const s = snapTo(clamp(o.start + dt, lo, o.end - .1), tdrag.pts); c.start = r2(clamp(s.v, lo, o.end - .1));
    if (isAudio(c)) c.offset = r2(Math.max(0, o.offset + (c.start - o.start)));
    showSnap(s.hit); moveBar(c); tip(e, `Başlangıç ${fmt(c.start)} · süre ${(c.end - c.start).toFixed(1)} sn`);
  } else if (tdrag.kind === 'fi' || tdrag.kind === 'fo') {
    const len = c.end - c.start;
    if (tdrag.kind === 'fi') { let v = clamp(t - c.start, 0, len - (c.fadeOut || 0)); if (v < .05) v = 0; c.fadeIn = r2(v); tip(e, c.fadeIn ? `Açılış fade’i ${c.fadeIn.toFixed(2)} sn` : 'Açılış fade’i yok'); }
    else { let v = clamp(c.end - t, 0, len - (c.fadeIn || 0)); if (v < .05) v = 0; c.fadeOut = r2(v); tip(e, c.fadeOut ? `Kapanış fade’i ${c.fadeOut.toFixed(2)} sn` : 'Kapanış fade’i yok'); }
    moveBar(c);
  } else if (tdrag.kind === 'r') {
    const m = isAudio(c) && MEDIA.get(c.media)?.buffer, hiE = m ? o.start + (m.duration - o.offset) : MAXDUR;
    const s = snapTo(clamp(o.end + dt, o.start + .1, hiE), tdrag.pts); c.end = r2(clamp(s.v, o.start + .1, hiE));
    showSnap(s.hit); moveBar(c); tip(e, `Bitiş ${fmt(c.end)} · süre ${(c.end - c.start).toFixed(1)} sn`);
  }
  dirty = true;
});
function moveBar(c) {
  const b = $(`[data-bar="${c.id}"]`); if (!b) return; const w = Math.max(6, (c.end - c.start) * pps);
  b.style.left = c.start * pps + 'px'; b.style.width = w + 'px';
  const fi = Math.min(w, (c.fadeIn || 0) * pps), fo = Math.min(w, (c.fadeOut || 0) * pps);
  b.querySelector('.fi').style.width = fi + 'px'; b.querySelector('.fo').style.width = fo + 'px';
  b.querySelector('.fk.l').style.left = clamp(fi, 6, w - 6) + 'px'; b.querySelector('.fk.r').style.left = clamp(w - fo, 6, w - 6) + 'px';
}
// where a clip dragged up/down would go: onto a track (middle of a row) or into a new track (between rows / on the header)
function dropTarget(e, z, c) {
  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-track],[data-zhead]'); if (!row) return null;
  if (row.dataset.zhead != null) return row.dataset.zhead === z ? { at: nTracks(z), ins: true, row, edge: 'bot' } : null;
  if (row.dataset.zone !== z) return null;
  const r = row.getBoundingClientRect(), k = +row.dataset.track, yy = e.clientY - r.top;
  if (yy < 7) return { at: k + 1, ins: true, row, edge: 'top' };
  if (yy > r.height - 7) return { at: k, ins: true, row, edge: 'bot' };
  return k === c.track ? null : { at: k, ins: false, row };
}
function showDrop(tg) {
  for (const r of document.querySelectorAll('#tli .droprow')) r.classList.remove('droprow');
  const ln = $('#tdrop'); if (!ln) return; ln.hidden = !(tg && tg.ins);
  if (!tg) return; if (!tg.ins) { tg.row.classList.add('droprow'); return; }
  ln.style.top = (tg.row.offsetTop + (tg.edge === 'top' ? 0 : tg.row.offsetHeight) - 2) + 'px';
}
function endTlDrag() {
  if (!tdrag) return; const d = tdrag; tdrag = null; showSnap(null); tip(null); showDrop(null);
  if (d.kind === 'm' && d.moved && d.vt) moveClipsToTrack(d.ids, d.zone, d.vt.at, d.vt.ins);
  if (d.moved && ['m', 'l', 'r'].includes(d.kind)) resolveOverlaps(d.ids.filter(x => item(x)));
  if (d.kind === 'skf') { document.querySelectorAll('.sdia.on').forEach(x => x.classList.remove('on')); if (d.moved) { buildTimeline(); buildProps(); commit(); if (playing && isAudio(anyClip(d.id) || {})) startAudio(); } return; }
  if (d.kind === 'kf' && d.moved) { const k = P.camera[d.i]; sortCam(); selCam = P.camera.indexOf(k); buildTimeline(); buildKf(); buildProps(); commit(); }
  else if (['m', 'l', 'r', 'fi', 'fo'].includes(d.kind)) {
    if (d.moved) { fitDuration(); buildTimeline(); buildProps(); commit(); if (playing) startAudio(); }
    else if (d.wasSel) { msel = new Set([d.id]); refreshSel(); }
  }
}
$('#tl').addEventListener('pointerup', endTlDrag); $('#tl').addEventListener('pointercancel', endTlDrag);
// dropping an audio file onto the timeline
$('#tl').addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); } });
$('#tl').addEventListener('drop', e => { const f = [...e.dataTransfer.files].find(f => /^audio|^video/.test(f.type) || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(f.name)); if (!f) return; e.preventDefault(); addAudioFile(f, Math.max(0, r2(tlx(e)))); });
function refreshSel() { for (const b of document.querySelectorAll('#tli .bar')) b.classList.toggle('sel', msel.has(b.dataset.bar)); buildProps(); updTools(); dirty = true; }
function updTools() { const n = msel.size; for (const id of ['#bSplit', '#bDel', '#bDup']) { const b = $(id); if (b) b.disabled = !n; } const mg = $('#bMag'); if (mg) mg.classList.toggle('on', magnet); }

// ---------- editing actions ----------
function splitClip(c, t) {
  if (!(t > c.start + .05 && t < c.end - .05)) return null;
  const b = JSON.parse(JSON.stringify(c)); b.id = uid(); b.start = r2(t);
  if (isAudio(c)) { b.offset = r2(c.offset + (t - c.start)); b.fadeIn = 0; c.fadeOut = 0; }
  else { b.fadeIn = 0; c.fadeOut = 0; if (b.drawTime) b.drawTime = 0; if (b.type === 'text' && b.anim !== 'fade') b.anim = 'fade'; if (b.type === 'marker' && b.kind === 'flash') b.kind = 'dot'; if (b.type === 'portrait' || b.type === 'army') { b.riseIn = false; c.sinkOut = false; } }
  c.end = r2(t);
  const arr = isAudio(c) ? P.audio : P.items; arr.splice(arr.indexOf(c) + 1, 0, b); return b;
}
function splitSel() {
  const ids = [...msel]; if (!ids.length) { $('#tip').textContent = 'Bölmek için önce zaman çizelgesinde bir öğe seç.'; return; }
  let n = 0; const keep = new Set(msel);
  for (const id of ids) { const c = anyClip(id); if (c && splitClip(c, T)) n++; }
  if (!n) { $('#tip').textContent = 'Oynatma çizgisi seçili öğenin üstünde değil.'; return; }
  msel = keep; changed(true); commit(); buildProps();
}
function delSel() {
  if (!msel.size) return; P.items = P.items.filter(x => !msel.has(x.id)); P.audio = P.audio.filter(x => !msel.has(x.id));
  msel = new Set(); sel = null; if (mode !== 'select') setMode('select'); changed(true); commit(); buildProps();
}
function dupSel() {
  if (!msel.size) return; const ids = [];
  for (const id of [...msel]) { const c0 = anyClip(id); if (!c0) continue; const c = JSON.parse(JSON.stringify(c0)); c.id = uid(); c.name += ' (kopya)'; delete c.lane; if (!isAudio(c0)) { insertTrack(ZONE(c0), c0.track + 1); c.track = c0.track + 1; } const arr = isAudio(c0) ? P.audio : P.items; arr.splice(arr.indexOf(c0) + 1, 0, c); ids.push(c.id); }
  msel = new Set(ids); sel = ids[0]; changed(true); commit(); buildProps();
}
function copySel() { if (!msel.size) return; clipBoard = [...msel].map(anyClip).filter(Boolean).map(c => JSON.parse(JSON.stringify(c))); $('#tip').textContent = `${clipBoard.length} öğe kopyalandı. Oynatma çizgisine yapıştırmak için Ctrl+V.`; updTools(); }
function paste() {
  if (!clipBoard?.length) return; const t0 = Math.min(...clipBoard.map(c => c.start)), d = T - t0, ids = [];
  const ref = sel && item(sel);   // the layer open right now: pasted layers go on a new track just above it (not on the very top)
  for (const c0 of clipBoard) { const c = JSON.parse(JSON.stringify(c0)); c.id = uid(); c.start = r2(c.start + d); c.end = r2(c.end + d); kfOf(c).forEach(k => k.t = r2(k.t + d)); delete c.lane; if (!isAudio(c)) placeOnTop(c); (isAudio(c) ? P.audio : P.items).push(c); ids.push(c.id); }
  if (ref && Number.isInteger(ref.track)) { const z = ZONE(ref), mine = ids.filter(x => { const c = item(x); return c && ZONE(c) === z; }); if (mine.length) moveClipsToTrack(mine, z, ref.track + 1, true); }
  msel = new Set(ids); sel = ids[0]; fitDuration(); changed(true); commit(); buildProps();
}
// insert (d>0) or remove (d<0) time at the playhead, shifting everything after it
function shiftTime(d) {
  const t = T, N = Math.abs(d); if (!N) return;
  if (d < 0 && t >= P.duration - .05) { $('#tip').textContent = 'Silinecek zaman yok: oynatma çizgisi videonun sonunda.'; return; }
  const f = d > 0 ? x => (x >= t - 1e-6 ? x + d : x) : x => (x <= t ? x : x >= t + N ? x - N : t);
  for (const a of [...P.audio]) { if (d > 0) splitClip(a, t); else { splitClip(a, t + N); splitClip(a, t); } }
  if (d < 0) P.audio = P.audio.filter(a => !(a.start >= t - 1e-6 && a.end <= t + N + 1e-6));
  for (const a of P.audio) { const len = a.end - a.start; a.start = r2(f(a.start)); a.end = r2(a.start + len); }
  P.items = P.items.filter(it => {
    if (d > 0 && it.start < t && it.end > t) it.end = r2(it.end + d); else { it.start = r2(f(it.start)); it.end = r2(f(it.end)); }
    for (const nm of ['shapes', 'keys']) if (it[nm]) { const seen = new Set(), last = it[nm].at(-1); it[nm] = it[nm].filter(k => !(d < 0 && k.t > t && k.t < t + N)).map(k => ({ ...k, t: r2(f(k.t)) })).filter(k => !seen.has(k.t) && seen.add(k.t)); if (!it[nm].length) { delete it[nm]; if (nm === 'keys' && last) for (const p of POSK) if (p in last) it[p] = last[p]; } }
    return it.end - it.start >= .05;
  });
  P.camera = P.camera.filter(k => !(d < 0 && k.t > t && k.t < t + N)).map(k => ({ ...k, t: r2(f(k.t)) }));
  const seen = new Set(); P.camera = P.camera.filter(k => !seen.has(k.t) && seen.add(k.t)); sortCam();
  P.duration = clamp(r2(P.duration + d), 1, MAXDUR); for (const c of allClips()) if (c.end > P.duration) c.end = P.duration;
  msel = new Set([...msel].filter(anyClip)); if (sel && !anyClip(sel)) sel = null; selCam = -1;
  buildProject(); buildKf(); changed(true); commit(); buildProps(); updPh();
  $('#tip').textContent = d > 0 ? `${N} sn boşluk eklendi; sonrası kaydırıldı.` : `${N} sn silindi; sonrası öne çekildi.`;
}
function pickAudio() {
  const f = document.createElement('input'); f.type = 'file'; f.accept = 'audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac';
  f.onchange = () => { if (f.files[0]) addAudioFile(f.files[0], r2(T)); }; f.click();
}
async function addAudioFile(file, at) {
  const m = addMedia(file, file.name); $('#tip').textContent = `Ses yükleniyor: ${file.name}…`;
  await audioReady(m); if (!m.buffer) return;
  const c = fixAudio({ media: m.id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), start: at, end: r2(at + m.buffer.duration), fadeIn: P.fade.in, fadeOut: P.fade.out });
  P.audio.push(c); msel = new Set([c.id]); sel = c.id; selCam = -1; collapsed.delete('audio');
  const grew = fitDuration(); changed(true); commit(); buildProps();
  $('#tip').textContent = `Ses eklendi (${fmt(m.buffer.duration)})${grew ? ', video süresi sese göre uzatıldı' : ''}.`;
}
$('#bSplit').onclick = splitSel; $('#bDel').onclick = delSel; $('#bDup').onclick = dupSel;
$('#bMag').onclick = () => { magnet = !magnet; updTools(); };
$('#bIns').onclick = () => shiftTime(+$('#gapN').value); $('#bRem').onclick = () => shiftTime(-$('#gapN').value);
// resizable timeline
$('#grip').addEventListener('pointerdown', e => {
  const c = $('#center'), y0 = e.clientY, h0 = $('#tl').getBoundingClientRect().height; $('#grip').setPointerCapture(e.pointerId);
  const mv = ev => { const h = clamp(h0 - (ev.clientY - y0), 110, c.clientHeight - 200); c.style.setProperty('--tlh', h + 'px'); fit(); };
  const up = () => { $('#grip').removeEventListener('pointermove', mv); $('#grip').removeEventListener('pointerup', up); try { localStorage.setItem('hs-tlh', c.style.getPropertyValue('--tlh')); } catch (er) { } };
  $('#grip').addEventListener('pointermove', mv); $('#grip').addEventListener('pointerup', up);
});
try { const v = localStorage.getItem('hs-tlh'); if (v) $('#center').style.setProperty('--tlh', v); } catch (e) { }

// ---------- selection & properties ----------
function updSelMarks() {
  const tl = $('#tli'); if (!tl.querySelector('#ruler')) { buildTimeline(); return; }
  for (const b of tl.querySelectorAll('.bar')) b.classList.toggle('sel', msel.has(b.dataset.bar));
  for (const d of tl.querySelectorAll('.dia')) d.classList.toggle('sel', +d.dataset.kf === selCam);
  tl.querySelector('.tr.cam')?.classList.toggle('sel', selCam >= 0); updTools();
}
function select(id) { sel = id; msel = id ? new Set([id]) : new Set(); selCam = -1; if (mode === 'pick' && (!selItem() || selItem().type !== 'region')) setMode('select'); if (mode === 'shooter' && selItem()?.kind !== 'gunfire') setMode('select'); updSelMarks(); buildProps(); dirty = true; }
function selectCam(i) { selCam = i; sel = null; msel = new Set(); if (P.camera[i]) seek(P.camera[i].t); updSelMarks(); buildProps(); }
const F = (label, html) => `<label class="f"><span>${label}</span>${html}</label>`;
const inp = (k, v, t = 'text', a = '') => `<input type="${t}" data-k="${k}" value="${esc(v)}" ${a}>`;
const num = (k, v, step = .1, a = '') => inp(k, v, 'number', `step="${step}" ${a}`);
const col = (k, v) => `<div class="row"><input type="color" data-k="${k}" value="${esc(v)}"><input type="text" data-k="${k}" value="${esc(v)}" style="width:96px"></div>`;
const chk = (k, v) => `<input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}>`;
const rng = (k, v, min, max, step) => `<input type="range" data-k="${k}" value="${v}" min="${min}" max="${max}" step="${step}">`;
const opt = (k, v, o) => `<select data-k="${k}">${Object.entries(o).map(([a, b]) => `<option value="${a}"${a === String(v) ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
function buildProps() {
  updKeybar();
  const el = $('#props');
  if (mode === 'border') {
    const key = bkey(P.basemap), n = Object.keys(P.borders[key] || {}).length, mine = bselArcs.filter(a => (P.borders[key] || {})[a]).length;
    el.innerHTML = `<h3>Sınır düzenleme</h3><p class="hint" style="margin-top:0">${isHist(P.basemap) ? P.basemap : 'Günümüz'} haritasında çalışıyorsun.</p>
    <p style="font:600 17px/1.2 Inter,sans-serif;margin:10px 0">${bsel ? esc(trName(bsel)) : 'Haritada bir ülkeye tıkla'}</p>
    <p class="hint">Beyaz kareler sınır noktaları, kırmızılar birden fazla ülkenin kesiştiği köşeler. Sarı noktalar değiştirdiğin sınırlarda.</p>
    <p class="hint"><b>Sürükle:</b> noktayı taşı · <b>Çizgiye çift tıkla:</b> yeni nokta · <b>Noktaya sağ tıkla:</b> sil · Ctrl+Z geri alır.</p>
    <p class="hint">Bir sınırı kaydırdığında o sınırı paylaşan komşu ülke de birlikte değişir; böylece aralarında boşluk ya da üst üste binme olmaz. Daha ayrıntılı çalışmak için yakınlaş.</p>
    <p class="hint">Bu haritada ${n} sınır parçası değiştirildi.</p>
    <div class="row" style="margin-top:10px">${bsel ? `<button data-bact="one" ${mine ? '' : 'disabled'}>Bu ülkenin sınırlarını sıfırla</button>` : ''}<button data-bact="all" ${n ? '' : 'disabled'}>Tüm sınırları sıfırla</button></div>
    <button class="pri" data-bact="done" style="margin-top:12px">Düzenlemeyi bitir</button>`;
    return;
  }
  if (selCam >= 0 && P.camera[selCam]) {
    const k = P.camera[selCam];
    el.innerHTML = `<h3>Kamera karesi</h3>${F('Zaman (sn)', num('cam.t', k.t, .05))}${F('Boylam', num('cam.lon', k.lon, .1))}${F('Enlem', num('cam.lat', k.lat, .1))}${F('Yakınlık', num('cam.zoom', k.zoom, .1))}${F('3D eğim (°)', num('cam.pitch', k.pitch || 0, 1, `min="0" max="${MAXPITCH}"`))}${F('Yön (°)', num('cam.bearing', k.bearing || 0, 1))}${F('Geçiş', opt('cam.ease', k.ease, { smooth: 'Yumuşak', linear: 'Doğrusal', fly: 'Uçuş (uzaklaş-yaklaş)' }))}
    <div class="row" style="margin-top:12px"><button data-act="camset">Şu anki görünümü ata</button><button data-act="camdel">Sil</button></div><p class="hint">Bu kareye gelirken kamera bir önceki kareden buraya kayar. “Uçuş” uzak yerler arasında önce uzaklaşıp sonra yaklaşır.</p>`;
    return;
  }
  if (msel.size > 1) {
    const L = [...msel].map(anyClip).filter(Boolean);
    el.innerHTML = `<h3>${L.length} öğe seçili</h3><div class="chips">${L.slice(0, 30).map(c => `<span class="chip" style="padding-right:10px"><i style="width:8px;height:8px;border-radius:2px;background:${clipColor(c)};display:inline-block"></i>${esc(c.name)}</span>`).join('')}${L.length > 30 ? `<span class="hint">+${L.length - 30}</span>` : ''}</div>
    <div class="row" style="margin-top:10px"><button data-mact="split">Böl (S)</button><button data-mact="dup">Çoğalt</button><button data-mact="copy">Kopyala</button><button data-mact="del">Sil</button></div>
    <div class="row" style="margin-top:8px"><button data-mact="here">Oynatma çizgisine taşı</button></div>
    <h3 style="margin-top:16px">Fade</h3>${F('Açılış (sn)', `<input type="number" id="mfIn" value="${P.fade.in}" min="0" step=".1">`)}${F('Kapanış (sn)', `<input type="number" id="mfOut" value="${P.fade.out}" min="0" step=".1">`)}
    <div class="row" style="margin-top:6px"><button data-mact="fade" class="pri">Seçililere uygula</button><button data-mact="nofade">Fade’i kaldır</button></div>
    <p class="hint">Birlikte sürükleyerek zamanda kaydırabilirsin. Shift ya da Ctrl ile tıklayarak seçime ekle/çıkar.</p>`;
    return;
  }
  const it = selAny();
  if (it && isAudio(it)) {
    const m = MEDIA.get(it.media), full = m?.buffer?.duration;
    el.innerHTML = `<h3>Ses</h3>${F('Ad', inp('name', it.name))}
    <p class="hint" style="margin-top:0">${esc(m?.name || 'Dosya bulunamadı: projeyi kaydettiğin .json dosyasından yeniden aç.')}${full ? ` · dosya ${fmt(full)}` : ''}</p>
    ${F('Ses seviyesi', `<div class="row" style="flex-wrap:nowrap">${rng('vol', vkAt(it, T), 0, 2, .05)}<span style="min-width:44px;text-align:right">%${Math.round(vkAt(it, T) * 100)}</span></div>`)}${F('Sessiz', chk('muted', it.muted))}
    <h3 style="margin-top:14px;display:flex;align-items:center;gap:6px">Ses kareleri<span style="flex:1"></span><button data-act="vkprev" title="Önceki kare" style="min-height:28px;padding:2px 8px">‹</button><button data-act="vk" class="${vkHere(it) ? 'on' : ''}" style="min-height:28px;padding:2px 9px">${vkHere(it) ? '◆ Kareyi sil' : '◇ Kare ekle'}</button><button data-act="vknext" title="Sonraki kare" style="min-height:28px;padding:2px 8px">›</button></h3>
    <p class="hint" style="margin-top:0">${it.vk?.length ? `${it.vk.length} kare. Başka bir ana git ve ses seviyesini değiştir: yeni kare kendiliğinden eklenir, ses aradaki zamanda yavaşça değişir.` : 'Sesin zamanla artıp azalması için: oynatma çizgisini bir ana getir, ◇ Kare ekle’ye bas; sonra başka bir anda ses seviyesini değiştir.'}</p>
    ${F('Açılış fade (sn)', num('fadeIn', it.fadeIn, .1, 'min="0"'))}${F('Kapanış fade (sn)', num('fadeOut', it.fadeOut, .1, 'min="0"'))}
    <h3 style="margin-top:16px">Zamanlama</h3>${F('Başlangıç', num('astart', it.start, .05, 'min="0"'))}<p class="hint" style="margin-top:0">Süre ${fmt(it.end - it.start)} · dosyanın ${fmt(it.offset)} anından başlıyor. Kenarlarını zaman çizelgesinde sürükleyerek kırp.</p>
    <div class="row" style="margin-top:8px"><button data-act="here">Oynatma çizgisinden başlat</button><button data-act="split">Böl (S)</button></div>
    <div class="row" style="margin-top:8px"><button data-act="dur">Videoyu bu sesle bitir</button><button data-act="dup">Çoğalt</button><button data-act="copy">Kopyala</button><button data-act="del">Sil</button></div>`;
    return;
  }
  if (!it) {
    el.innerHTML = `<h3>Özellikler</h3><p class="hint" style="margin-top:0">Haritada ya da zaman çizelgesinde bir katman seç.</p>
    <p class="hint"><b>Katmanlar (CapCut gibi):</b> zaman çizelgesinde her satır bir katmandır; üstteki satır videoda öndedir. Bir parçayı yukarı/aşağı sürükleyerek başka katmana taşı; iki satırın arasına bırakırsan yeni katman açılır. Satırdaki göz gizler, kilit kilitler. Ülke boyamaları ve alanlar haritanın kendisi olduğu için ayrı bir bölümde, diğer katmanların arkasındadır.</p>
    <p class="hint"><b>Animasyon:</b> bir öğe seç, oynatma çizgisini bir ana getir, ◇ Kare ekle (J). Başka bir anda konumunu, ölçeğini ya da opaklığını değiştir; aradaki zamanda kendiliğinden geçer.</p>
    ${clipBoard?.length ? `<button data-mact="paste" style="margin-top:8px">Oynatma çizgisine yapıştır (${clipBoard.length})</button>` : ''}
    <p class="hint"><b>Boyut:</b> seçili öğenin köşelerindeki beyaz kareleri çekerek orantılı büyüt/küçült. <b>Harita:</b> sürükle kaydır · tekerlek yakınlaştır · <b>sağ tıkla sürükle: yukarı/aşağı 3D eğim, sağa/sola döndür</b> · sağ üstteki pusula sıfırlar.</p>
    <p class="hint"><b>Zaman çizelgesi:</b> öğeleri sürükleyerek taşı, kenarlarından tutup uzat ya da kısalt. Shift ya da Ctrl ile tıklayarak birden çok öğe seç; seçililerden birinin kenarını çekince hepsi birlikte uzar ya da kısalır. Ctrl + tekerlek yakınlaştırır.</p>
    <p class="hint"><b>Kısayollar:</b> Boşluk oynat/durdur · S böl · Delete sil · Ctrl+C / Ctrl+V kopyala/yapıştır · Ctrl+D çoğalt · Ctrl+A hepsini seç · Ctrl+Z geri al · K kamera karesi · J şekil karesi · ← → bir kare · Shift+← → 1 sn · Home/End başa/sona</p>`;
    return;
  }
  let h = `<h3>${TYPES[it.type][0]}</h3>${F('Ad', inp('name', it.name))}`;
  const ty = it.type;
  if (ty === 'region') {
    h += `<div class="f" style="align-items:start"><span>Ülkeler</span><div><div class="chips">${it.countries.map(n => `<span class="chip">${esc(trName(n))}<button data-act="rmc" data-n="${esc(n)}" aria-label="Çıkar">×</button></span>`).join('') || '<span class="hint" style="margin:0">Henüz ülke yok</span>'}</div>
      <input type="text" list="clist" id="cAdd" placeholder="Ülke ara ve ekle…"><div class="row" style="margin-top:6px"><button data-act="pick" class="${mode === 'pick' ? 'on' : ''}">${mode === 'pick' ? 'Seçim açık: haritaya tıkla' : 'Haritadan seç'}</button></div></div></div>`;
    h += F('Renk', col('color', it.color)) + F('Desen', opt('pattern', it.pattern, PATTERNS)) + F('Opaklık', rng('opacity', it.opacity, 0, 1, .05)) + F('Parlama', chk('glow', it.glow)) + F('Kenar çizgisi', chk('outline', it.outline));
    h += `<div class="row" style="margin:8px 0"><button data-act="autolabel">Adını haritaya yaz</button></div>`;
  }
  if (ty === 'area') h += F('Renk', col('color', it.color)) + F('Desen', opt('pattern', it.pattern, PATTERNS)) + F('Opaklık', rng('opacity', it.opacity, 0, 1, .05)) + F('Parlama', chk('glow', it.glow)) + F('Kenar çizgisi', chk('outline', it.outline));
  if (ty === 'arrow') h += F('Renk', col('color', it.color)) + F('Kalınlık', num('width', it.width, 1)) + F('Uç boyutu', rng('head', it.head ?? 1, .5, 2, .05)) + F('Çizilme (sn)', num('drawTime', it.drawTime)) + F('Kesikli', chk('dashed', it.dashed)) + F('Yumuşak eğri', chk('smooth', it.smooth !== false));
  if (ty === 'arrow') h += `<h3 style="margin-top:16px">3B ok</h3>` + F('Yükseklik', opt('elev', it.elev || 'flat', ELEV)) + ((it.elev || 'flat') !== 'flat' ? F('Ne kadar yüksek', rng('elevH', it.elevH ?? 25, 2, 80, 1)) : '') + F('Hacim', rng('thick', it.thick ?? 0, 0, 1.5, .05))
    + `<p class="hint">Kamera eğikken (3D) görünür. Yükseklik seçince ok yerden kalkar, havada yay çizer ve yere gölgesi düşer; çizilirken de bu yay boyunca uzar. <b>Hacim</b> oka kalınlık verir (0 = kâğıt gibi ince). Düz, yukarıdan bakan görünümde ok yine yerde çizilir. Kamerayı eğmek için kamera karesinde “3D eğim”i artır.</p>`;
  if (ty === 'line') h += F('Renk', col('color', it.color)) + F('Kalınlık', num('width', it.width, .5)) + F('Çizilme (sn)', num('drawTime', it.drawTime)) + F('Kesikli', chk('dashed', it.dashed)) + F('Koyu kenar', chk('outline', it.outline)) + F('Parlama', chk('glow', it.glow)) + F('Yumuşak eğri', chk('smooth', it.smooth));
  if (ty === 'area' || ty === 'arrow' || ty === 'line') h += `<p class="hint">${editPoints(it, false).length} nokta. Noktaları haritada sürükleyerek taşıyabilirsin.</p><div class="row" style="margin:6px 0"><button data-act="extend" class="${mode === 'extend' ? 'on' : ''}">Nokta ekle</button><button data-act="poplast">Son noktayı sil</button>${ty === 'arrow' ? '<button data-act="reverse">Yönü çevir</button>' : ''}</div>`;
  if (ty === 'area' || ty === 'line') {
    const S = it.shapes || [], here = shapeKfAt(it, T);
    h += `<h3 style="margin-top:16px">Şekil animasyonu</h3><p class="hint" style="margin-top:0">${ty === 'area' ? 'Alan' : 'Çizgi'} zamanla akarak değişir; cephenin ilerlemesi gibi. Videonun altındaki çubukta <b>Şekil</b> bölümünden kare ekle/sil, sonra noktaları haritada sürükle. ${S.length ? `${S.length} şekil karesi var${here ? ' · şu an bir karedesin' : ''}.` : 'Henüz şekil karesi yok.'}</p>`;
    if (S.length > 1) h += F('Geçiş', opt('shapeEase', it.shapeEase || 'smooth', { smooth: 'Yumuşak', linear: 'Doğrusal' }));
  }
  if (ty === 'label') h += F('Metin', inp('text', it.text)) + F('Stil', opt('style', it.style, { city: 'Şehir (nokta + ad)', region: 'Bölge adı (geniş harf)', pill: 'Etiket kutusu', plain: 'Düz yazı' })) + (it.style === 'city' ? F('Yazı yönü', opt('side', it.side, { r: 'Sağda', l: 'Solda', t: 'Üstte', b: 'Altta' })) : '') + F('Boyut', num('size', it.size, 1)) + F('Renk', col('color', it.color)) + F('Opaklık', rng('opacity', it.opacity ?? 1, 0, 1, .05));
  if (ty === 'marker') h += F('Tür', opt('kind', it.kind, { flash: 'Flaş (bir kez)', pulse: 'Nabız (sürekli)', dot: 'Nokta' })) + F('Renk', col('color', it.color)) + F('Boyut', num('size', it.size, 1));
  if (ty === 'text') {
    h += F('Stil', opt('style', it.style, { caption: 'Altyazı kutusu', date: 'Tarih (sağ üst)', title: 'Başlık', plain: 'Serbest yazı' })) + `<label class="f" style="align-items:start"><span>Metin</span><textarea data-k="text" rows="3">${esc(it.text)}</textarea></label>`;
    if (it.style === 'title') h += F('Alt başlık', inp('sub', it.sub || '')) + F('Arka bant', chk('band', it.band));
    if (it.style === 'plain') h += F('Hizalama', opt('align', it.align || 'center', { left: 'Sola', center: 'Ortaya', right: 'Sağa' }));
    h += F('Animasyon', opt('anim', it.anim, { fade: 'Belirme', rise: 'Yukarı kayma', type: 'Daktilo' })) + F('Boyut', num('size', it.size, 1)) + F('Renk', col('color', it.color));
    if (it.style === 'caption' || it.style === 'date') h += F('Vurgu rengi', col('accent', it.accent || '#d63c2c'));

  }
  if (ty === 'legend') {
    h += F('Boyut', num('size', it.size, 1));
    h += it.entries.map((e, i) => `<div class="row" style="margin:6px 0"><input type="color" data-k="entries.${i}.color" value="${esc(e.color)}"><select data-k="entries.${i}.pattern" style="width:96px">${Object.entries(PATTERNS).map(([a, b]) => `<option value="${a}"${a === e.pattern ? ' selected' : ''}>${b}</option>`).join('')}</select><input type="text" data-k="entries.${i}.label" value="${esc(e.label)}" style="flex:1;width:auto"><button data-act="rment" data-i="${i}" aria-label="Satırı sil">×</button></div>`).join('');
    h += `<button data-act="addent">Satır ekle</button>`;
  }
  if (ty === 'portrait') {
    h += `<div class="row" style="margin:6px 0"><button data-act="img" class="${it.src ? '' : 'pri'}">${it.src ? 'Resmi değiştir' : 'Kişinin resmini seç'}</button></div>`;
    h += F('İsim', inp('text', it.text)) + F('Alt yazı', inp('sub', it.sub || '', 'text', 'placeholder="Rütbe, ordu…"')) + F('Büyük harf', chk('upper', it.upper !== false));
    const fl = { '': 'Yok', ...Object.fromEntries(Object.entries(FLAGS).map(([k, v]) => ['b:' + k, v])) }; if (it.flag?.startsWith('media:')) fl[it.flag] = 'Kendi resmim';
    h += F('Bayrak', opt('flag', it.flag || '', fl)) + `<div class="row" style="margin:-2px 0 6px 104px"><button data-act="flagimg">Bayrak resmi yükle…</button></div>`;
    h += F('Çizgi nereden', opt('exit', it.exit || 'auto', EXITS));
    h += F('Boyut', num('size', it.size, 1)) + F('Çerçeve', col('color', it.color)) + F('Kutu rengi', col('plateColor', it.plateColor || '#efe6d4')) + F('Yazı rengi', col('textColor', it.textColor || '#15120f'));
    h += F('Resim yakınlığı', rng('imgZoom', it.imgZoom ?? 1, 1, 3, .05)) + F('Resmi kaydır', rng('imgY', it.imgY ?? 0, -1, 1, .05));
    h += F('Giriş', opt('anim', it.anim || 'rise', { rise: 'Çizgiyle açıl', fade: 'Sadece belir' })) + (it.anim === 'fade' ? '' : F('Açılış süresi (sn)', num('rise', it.rise ?? 1.4, .1, 'min=".2"')));
    h += `<p class="hint"><b>Sekizgeni sürükle:</b> yerini değiştirir, çizgi uzar. <b>Haritadaki noktayı sürükle:</b> bağlandığı yeri taşır. <b>Köşelerden çek:</b> orantılı büyütür/küçültür. Yüz oturmazsa “Resim yakınlığı” ve “Resmi kaydır” ile ayarla.</p>`;
  }
  if (ty === 'ship') {
    const fl = { none: 'Rozet yok', ...Object.fromEntries(Object.entries(FLAGS).map(([k, v]) => ['b:' + k, v])) }; if (it.flag?.startsWith('media:')) fl[it.flag] = 'Kendi resmim';
    h += F('Gemi', opt('kind', SHIPS[it.kind] ? it.kind : 'zirhli', SHIPS));
    h += F('Bayrak', opt('flag', it.flag || 'none', fl)) + `<div class="row" style="margin:-2px 0 6px 104px"><button data-act="flagimg">Bayrak resmi yükle…</button></div>`;
    h += F('Rozet boyutu', num('badge', it.badge ?? 30, 1, 'min="5"')) + F('Rozet çerçevesi', col('ring', it.ring || '#efe6d4'));
    h += F('Gemi adı', inp('text', it.text || '', 'text', 'placeholder="Örn. Yavuz (boş bırakılabilir)"')) + F('Yazı boyutu', num('labelSize', it.labelSize ?? 24, 1)) + F('Yazı rengi', col('textColor', it.textColor || '#f3e7cc'));
    h += F('Uzunluk', num('size', it.size, 1, 'min="8"')) + F('Gövde rengi', col('color', it.color || '#5f676e'));
    h += F('Gittiği yöne dön', chk('autoHead', it.autoHead !== false)) + F('Yön (derece)', rng('heading', nz(it.heading, 90), 0, 359, 1)) + F('Arkasında iz', chk('wake', it.wake !== false));
    h += `<p class="hint">Gemi denizde 3D bir model olarak durur; haritayı eğince (3D) gövdesi, bacaları ve topları görünür. Hareket için: bir ana <b>◇ Kare ekle</b>, oynatma çizgisini ileri al, gemiyi sürükle. Gemi gittiği yöne kendiliğinden döner ve köpük izi bırakır. “Yön” durduğu sırada nereye baktığını belirler (0 kuzey, 90 doğu).</p>`;
  }
  if (ty === 'army') {
    const fl = { '': 'Yok', ...Object.fromEntries(Object.entries(FLAGS).map(([k, v]) => ['b:' + k, v])) }; if (it.flag?.startsWith('media:')) fl[it.flag] = 'Kendi resmim';
    h += F('Bayrak', opt('flag', it.flag || '', fl)) + `<div class="row" style="margin:-2px 0 6px 104px"><button data-act="flagimg">Bayrak resmi yükle…</button></div>`;
    h += F('Yazı', inp('text', it.text || '', 'text', 'placeholder="Örn. 3. Ordu (boş bırakılabilir)"')) + F('Yazı boyutu', num('labelSize', it.labelSize ?? 26, 1)) + F('Yazı rengi', col('textColor', it.textColor || '#f3e7cc'));
    h += F('Boyut', num('size', it.size, 1)) + F('Çerçeve', col('color', it.color)) + F('Giriş', opt('anim', it.anim || 'rise', { rise: 'Yerden çık', fade: 'Sadece belir' }));
    h += `<div class="row" style="margin:8px 0 4px"><button data-act="armyfire">Bu ordudan ateş et (tarama)</button></div>`;
    h += `<p class="hint">Ordu haritaya yatık durur; 3D eğimde yerden biraz yukarıda, kısa bir silindir gibi görünür. Sürükleyerek taşı, köşelerden çekerek büyüt.</p>`;
  }
  if (ty === 'effect') {
    const snowy = !!SNOWVID[it.kind];
    h += F('Efekt', opt('kind', it.kind, { snow: 'Kar (rüzgârlı)', snowcalm: 'Kar (sakin)', blizzard: 'Kar fırtınası', rain: 'Yağmur', dim: 'Karartma', flash: 'Beyaz flaş', sepia: 'Eski film (sepya)', relief: 'Fiziki harita (zamanla)' }));
    if (snowy) h += F('Yoğunluk', rng('amount', it.amount ?? 1, 0, 2, .05)) + F('Opaklık', rng('opacity', it.opacity ?? 1, 0, 1, .05)) + F('Tane büyüklüğü', rng('zoom', it.zoom ?? 1, 1, 3, .05)) + F('Hız', rng('speed', it.speed ?? 1, .25, 2, .05)) + F('Ters yönden', chk('mirror', it.mirror))
      + `<p class="hint">Gerçek kar görüntüsü (Videezy.com). Kar her zaman doğrudan ekranda, bütün katmanların ve yazıların önünde görünür. Yoğunluk 1’in üstünde ikinci bir kar katmanı eklenir. Ücretsiz lisansı gereği videonun açıklamasına “Kar görüntüsü: Videezy.com” yazman gerekir.</p><p class="hint">Kar yavaşça başlasın, yoğunlaşsın ya da dinsin diye aşağıdaki Dönüşüm’de opaklığa ve yoğunluğa kare ekleyebilirsin.</p>`;
    else if (it.kind === 'relief') {
      const thOn = theme().relief && theme().relief !== 'none';
      h += (thOn ? '' : F('Görünüm', opt('style', it.style === 'color' ? 'color' : 'shade', { shade: 'Gölgeli kabartma', color: 'Renkli fiziki harita' }))) + F('Yoğunluk', rng('amount', it.amount ?? .8, 0, 1, .05))
        + `<p class="hint">${thOn ? 'Proje ayarlarında fiziki harita açık: bu efekt onun üstüne eklenir ve görünümünü oradan alır. ' : ''}Opaklığı zamanla artırıp azaltmak için aşağıdaki Dönüşüm’de kare ekle.</p>`;
    }
    else h += F('Yoğunluk', rng('amount', it.amount, 0, 1, .05));
  }
  if (ty === 'fx') {
    const k = it.kind || 'explosion';
    h += F('Tür', opt('kind', k, FXKINDS));
    if (k === 'explosion') h += F('Görünüm', opt('variant', String(it.variant || 1), { 1: 'Büyük, dumanlı', 2: 'Orta', 3: 'Kısa ve sert' })) + F('Patlama sayısı', num('amount', it.amount ?? 1, 1, 'min="1" max="12"')) + F('Yayılma', num('spread', it.spread ?? 70, 1, 'min="0"')) + F('Tekrar (sn)', num('repeat', it.repeat ?? 0, .1, 'min="0"'))
      + `<p class="hint">Birden çok patlama yayılma alanına dağılır ve art arda patlar. Tekrar 0 ise bir kez patlar; örneğin 1.5 yazarsan parça bitene kadar her 1.5 saniyede bir patlar.</p>`;
    if (k === 'fire') h += F('Alev sayısı', num('amount', it.amount ?? 3, 1, 'min="1" max="20"')) + F('Yayılma', num('spread', it.spread ?? 70, 1, 'min="0"')) + F('Duman', chk('smoke', it.smoke !== false));
    if (k === 'gunfire') {
      const ar = P.items.filter(i => i.type === 'army');
      const ar0 = gunArmy(it);
      const pickOn = mode === 'shooter';
      // who fires: picked straight on the map (click an army's flag); a big button so it is easy to find
      h += F('Ateş eden', `<div class="row" style="flex-wrap:nowrap;min-width:0"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${ar0 ? esc(ar0.text || ar0.name) : ''}">${ar0 ? '⚑ ' + esc(ar0.text || ar0.name) : 'Haritada bir nokta'}</span>${ar0 ? `<button data-act="unshoot" title="Ordudan ayır: ateş haritadaki sabit bir noktadan çıksın" style="flex:none">Ayır</button>` : ''}</div>`)
        + `<button data-act="shooter" class="${pickOn ? 'on' : ar0 ? '' : 'pri'}" style="width:100%;margin:2px 0 6px;white-space:normal">${pickOn ? 'Haritada ateş edecek ordunun bayrağına tıkla… (Esc: vazgeç)' : ar0 ? '◎ Başka bir orduyu haritada seç' : '◎ Ateş edecek orduyu haritada seç'}</button>`
        + (ar.length ? '' : `<p class="hint" style="margin-top:0">Haritada henüz ordu yok: önce Ekle › Ordu (bayrak) ile bir ordu koy, sonra buradan seç.</p>`)
        + F('Silah', opt('weapon', it.weapon || 'mg', { mg: 'Makineli tüfek (tarama)', rifle: 'Tüfekler' }))
        + (gunArmy(it) ? F('Ateş yönü', `<div class="row" style="flex-wrap:nowrap">${rng('anim.aim', Math.round(nz(animAt(it, T).aim, 90)), 0, 359, 1)}<span id="aimLbl" style="min-width:64px;text-align:right">${aimName(nz(animAt(it, T).aim, 90))}</span></div>`) + F('Menzil (km)', num('anim.rng', Math.round(nz(animAt(it, T).rng, 60)), 1, 'min="1"')) : '')
        + F('Atıcı sayısı', num('amount', it.amount ?? 1, 1, 'min="1" max="10"')) + F('Yayılma', num('spread', it.spread ?? 70, 1, 'min="0"'))
        + (gunArmy(it) ? `<p class="hint">Ateş bu ordunun bayrağından çıkar; ordu yürüdükçe ateş de yönüyle birlikte onunla gider. Yönü kaydırıcıyla ya da haritadaki artı işaretini sürükleyerek seç. Yöne zaman karesi koyup başka bir anda değiştirirsen ateş o yönler arasında <b>tarar</b>.</p>`
          : `<p class="hint"><b>Hedef:</b> haritadaki artı işaretini sürükle. Hedefe zaman karesi koyup başka bir anda başka yere sürüklersen ateş oradan oraya <b>tarar</b>. Yukarıdaki tuşla bir ordu seçersen ateş o ordudan çıkar ve onunla hareket eder.</p>`)
        + `<p class="hint" style="opacity:.8">Her namlu alevi ve mermi izi, sesteki atışla aynı anda çıkar.</p>`;
    }
    h += F('Boyut', num('size', it.size ?? FXSIZE[k], 1));
    h += `<h3 style="margin-top:16px">Ses</h3>` + F('Ses', chk('sound', it.sound !== false)) + (k === 'explosion' || k === 'gunfire' ? F('Ses türü', opt('dist', it.dist || 'near', { near: 'Yakın, güçlü', far: 'Uzaktan, boğuk' })) : '')
      + `<p class="hint">Sesin düzeyi aşağıda Dönüşüm’deki <b>Ses (%)</b>. Kare ekleyip başka bir anda değiştirirsen ses zamanla artar ya da azalır.</p>`
      + `<p class="hint" style="opacity:.8">Görüntüler ve sesler OpenGameArt.org’dan, CC0 (serbest, ücretsiz, kaynak göstermek gerekmez).</p>`;
  }
  if (ty === 'image') {
    h += `<div class="row" style="margin:6px 0"><button data-act="img">${it.src ? 'Resmi değiştir' : 'Resim seç'}</button></div>` + F('Bağlantı', opt('anchor', it.anchor, { screen: 'Ekrana sabit', map: 'Haritaya sabit' })) + F('Genişlik', num('width', it.width, 1)) + F('Biçim', opt('shape', it.shape, { rect: 'Dikdörtgen', round: 'Yuvarlak köşe', circle: 'Daire' })) + F('Çerçeve', chk('border', it.border));
  }
  if (isKeyed(it)) h += animUI(it);
  h += `<h3 style="margin-top:16px">Zamanlama</h3>${F('Başlangıç', num('start', it.start, .05))}${F('Bitiş', num('end', it.end, .05))}${F('Açılış fade (sn)', num('fadeIn', it.fadeIn, .1, 'min="0"'))}${F('Kapanış fade (sn)', num('fadeOut', it.fadeOut, .1, 'min="0"'))}
  <div class="row" style="margin-top:8px"><button data-act="here">Oynatma çizgisinden başlat</button><button data-act="tillend">Sona kadar uzat</button><button data-act="split">Böl (S)</button></div>
  <h3 style="margin-top:16px">Katman</h3><p class="hint" style="margin-top:0">${ZONE(it) === 'map' ? 'Harita boyamaları' : 'Katmanlar'} · ${it.track + 1}. sıra. Zaman çizelgesinde parçayı yukarı/aşağı sürükleyerek de değiştirebilirsin.</p><div class="row"><button data-act="up">Bir katman öne</button><button data-act="down">Bir katman arkaya</button><button data-act="dup">Çoğalt</button><button data-act="copy">Kopyala</button><button data-act="del">Sil</button></div>`;
  el.innerHTML = h + `<datalist id="clist">${base().names.map(c => `<option value="${esc(I18N.lang === 'en' ? c.n : c.tr)}"></option>`).join('')}</datalist>`;
}
const vkHere = a => (a.vk || []).find(k => Math.abs(k.t - T) < .03);
const kfHintText = it => { const K = it.keys || [], here = kfAtT(it, T); if (isEffect(it) && !isReliefFx(it)) return K.length ? `${K.length} kare${here ? ' · şu an bir karedesin' : ''}. Başka bir ana git ve opaklığı ya da yoğunluğu değiştir: yeni kare kendiliğinden eklenir, efekt aradaki zamanda yavaşça değişir.` : 'Oynatma çizgisini bir ana getir, <b>◇ Kare ekle</b>’ye bas. Sonra başka bir ana git ve opaklığı ya da yoğunluğu değiştir; efekt aradaki zamanda yavaşça değişir (100 % = yukarıdaki ayar).'; if (isReliefFx(it)) return K.length ? `${K.length} kare${here ? ' · şu an bir karedesin' : ''}. Başka bir ana git ve opaklığı değiştir: yeni kare kendiliğinden eklenir, fiziki harita aradaki zamanda yavaşça belirir ya da kaybolur.` : 'Oynatma çizgisini bir ana getir, <b>◇ Kare ekle</b>’ye bas. Sonra başka bir ana git ve opaklığı değiştir; fiziki harita aradaki zamanda yavaşça belirir ya da kaybolur.'; return K.length ? `${K.length} kare${here ? ' · şu an bir karedesin' : ''}. Başka bir anda konumu, ölçeği ya da opaklığı değiştir (haritada sürükle, köşeden büyüt ya da aşağıya yaz): yeni kare kendiliğinden eklenir.` : 'CapCut gibi: oynatma çizgisini bir ana getir, <b>◇ Kare ekle</b>’ye bas. Sonra başka bir ana git ve konumu, ölçeği ya da opaklığı değiştir; aradaki zamanda kendiliğinden geçer.'; };
function animUI(it) {
  const v = posAt(it, T), K = it.keys || [], here = kfAtT(it, T);
  let h = `<h3 style="margin-top:16px;display:flex;align-items:center;gap:6px">Dönüşüm<span style="flex:1"></span><button data-act="kfprev" title="Önceki kare" style="min-height:28px;padding:2px 8px">‹</button><button data-act="kf" class="${here ? 'on' : ''}" style="min-height:28px;padding:2px 9px" title="Bu ana kare ekle / buradaki kareyi sil (J)">${here ? '◆ Kareyi sil' : '◇ Kare ekle'}</button><button data-act="kfnext" title="Sonraki kare" style="min-height:28px;padding:2px 8px">›</button></h3>`;
  h += `<p class="hint" style="margin-top:0" id="kfHint">${kfHintText(it)}</p>`;
  if (isEffect(it)) {
    h += F('Opaklık (%)', num('anim.op', Math.round(nz(v.op, 1) * 100), 1, 'min="0" max="100"'));
    if (fxHasAm(it)) h += F('Yoğunluk (%)', num('anim.am', Math.round(nz(v.am, 1) * 100), 1, 'min="0" max="300"'));
    if (K.length > 1) h += F('Geçiş', opt('moveEase', it.moveEase || 'smooth', { smooth: 'Akıcı (karelerde durmaz)', accel: 'Yavaş başla, hızlan, yavaşlayarak dur', stop: 'Her karede yavaşla', linear: 'Doğrusal' }));
    return h;
  }
  h += it.type === 'fx' && it.kind === 'gunfire' && gunArmy(it) ? '' : isMapAnch(it) ? F('Boylam', num('anim.lon', r2(v.lon), .01)) + F('Enlem', num('anim.lat', r2(v.lat), .01)) : F('Yatay konum', rng('anim.x', v.x, -.2, 1.2, .002)) + F('Dikey konum', rng('anim.y', v.y, -.2, 1.2, .002));
  if (it.type === 'fx' && it.kind === 'gunfire' && !gunArmy(it)) h += F('Hedef boylam', num('anim.tlon', r2(nz(v.tlon, 0)), .01)) + F('Hedef enlem', num('anim.tlat', r2(nz(v.tlat, 0)), .01));
  h += F('Ölçek (%)', num('anim.s', Math.round(nz(v.s, 1) * 100), 1, 'min="5" max="2000"')) + F('Opaklık (%)', num('anim.op', Math.round(nz(v.op, 1) * 100), 1, 'min="0" max="100"'));
  if (it.type === 'fx') h += F('Ses (%)', num('anim.vol', Math.round(nz(v.vol, 1) * 100), 1, 'min="0" max="300"'));
  if (K.length > 1) h += F('Geçiş', opt('moveEase', it.moveEase || 'smooth', { smooth: 'Akıcı (karelerde durmaz)', accel: 'Yavaş başla, hızlan, yavaşlayarak dur', stop: 'Her karede yavaşla', linear: 'Doğrusal' }));
  return h;
}
// keeps the Dönüşüm numbers in step with the playhead and with drags on the map
function updAnimFields() {
  const it = selItem(); if (!it || !isKeyed(it)) return; const v = posAt(it, T), here = kfAtT(it, T);
  for (const el of document.querySelectorAll('#props [data-k^="anim."]')) { if (el === document.activeElement) continue; const p = el.dataset.k.slice(5); el.value = p === 's' || p === 'op' || p === 'vol' || p === 'am' ? Math.round(kdef(v, p) * 100) : p === 'aim' || p === 'rng' ? Math.round(nz(v[p], p === 'aim' ? 90 : 60)) : ['lon', 'lat', 'tlon', 'tlat'].includes(p) ? r2(v[p]) : +kdef(v, p).toFixed(4); }
  const hn = $('#kfHint'); if (hn) hn.innerHTML = kfHintText(it);
  const b = $('#props [data-act="kf"]'); if (b) { b.textContent = here ? '◆ Kareyi sil' : '◇ Kare ekle'; b.classList.toggle('on', !!here); }
}
function setPath(o, k, v) { const ks = k.split('.'); let x = o; while (ks.length > 1) x = x[ks.shift()]; x[ks[0]] = v; }
$('#props').addEventListener('input', e => {
  const el = e.target; if (el.id === 'cAdd') { if (e.inputType === 'insertReplacementText' || e.inputType === undefined) addCountryFrom(el, true); return; } const k = el.dataset.k; if (!k) return;
  let v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? +el.value : el.value;
  if (el.type === 'number' && !isFinite(v)) return;
  if (k.startsWith('cam.')) { const c = P.camera[selCam]; c[k.slice(4)] = v; if (k === 'cam.t') { c.t = clamp(v, 0, P.duration); } if (k === 'cam.pitch') c.pitch = clamp(+v || 0, 0, MAXPITCH); if (k === 'cam.bearing') c.bearing = normB(v); viewOverride = null; dirty = true; buildTimeline(); commitSoon(); return; }
  const it = selAny(); if (!it) return;
  if (k.startsWith('anim.')) { const p = k.slice(5); let val = +v; if (p === 's') val = clamp(val / 100, .05, 20); if (p === 'op') val = clamp(val / 100, 0, 1); if (p === 'vol') val = clamp(val / 100, 0, 3); if (p === 'am') val = clamp(val / 100, 0, 3); if (p === 'aim') { val = ((val % 360) + 360) % 360; const l_ = $('#aimLbl'); if (l_) l_.textContent = aimName(val); } if (p === 'rng') val = Math.max(1, val); const tg = editPos(it); tg[p] = ['lon', 'lat', 'tlon', 'tlat'].includes(p) ? r2(val) : +val.toFixed(4); dirty = true; commitSoon(); if (p === 'vol' && playing) startAudio(); return; }
  if (isAudio(it)) {
    if (k === 'astart') { const len = it.end - it.start; it.start = Math.max(0, r2(v)); it.end = r2(it.start + len); fitDuration(); changed(true); return; }
    if (['fadeIn', 'fadeOut'].includes(k)) v = Math.max(0, v);
    if (k === 'vol' && it.vk?.length) { let kk = vkHere(it); if (!kk) { kk = { t: r2(clamp(T, it.start, it.end)), v }; it.vk.push(kk); it.vk.sort((a, b) => a.t - b.t); buildTimeline(); } kk.v = v; const s_ = el.parentElement.querySelector('span'); if (s_) s_.textContent = '%' + Math.round(v * 100); commitSoon(); if (playing) startAudio(); return; }
    setPath(it, k, v); if (k === 'vol') { const s_ = el.parentElement.querySelector('span'); if (s_) s_.textContent = '%' + Math.round(v * 100); }
    changed(['name', 'vol', 'muted', 'fadeIn', 'fadeOut'].includes(k)); if (playing) startAudio(); return;
  }
  if (el.type === 'color' || (el.type === 'text' && /^#[0-9a-f]{6}$/i.test(v) && /color|accent/.test(k))) { const twin = [...$('#props').querySelectorAll(`[data-k="${k}"]`)].find(x => x !== el); if (twin) twin.value = v; }
  if (el.type === 'text' && /color|accent/.test(k) && !/^#[0-9a-f]{6}$/i.test(v)) return;
  if (it.type === 'fx' && k === 'army') { setShooter(it, v); changed(true); buildProps(); return; }
  if (it.type === 'fx' && k === 'kind') { if (Object.values(FXKINDS).some(n => n === it.name || i18nT(n) === it.name) || it.name === 'Patlama' || it.name === i18nT('Patlama')) it.name = i18nT(FXKINDS[v]);
    if (v === 'gunfire' && Math.hypot(nz(it.tlon, 0) - it.lon, nz(it.tlat, 0) - it.lat) > 3) { it.tlon = r2(it.lon + .6); it.tlat = it.lat; if (it.keys) for (const q of it.keys) { q.tlon = r2(nz(q.lon, it.lon) + .6); q.tlat = nz(q.lat, it.lat); } }   /* aim a little to the east, not at a far-away default */
    it.size = FXSIZE[v]; if (v === 'fire' && (it.amount ?? 1) < 2) it.amount = 3; if (v !== 'fire' && it.amount > 12) it.amount = 1; if (it.end - it.start < 4 && v !== 'explosion') it.end = Math.min(P.duration, r2(it.start + 8)); }
  if (k === 'start') v = clamp(v, 0, it.end - .05); if (k === 'end') v = clamp(v, it.start + .05, P.duration);
  setPath(it, k, v); changed(['name', 'start', 'end'].includes(k) || (it.type === 'fx' && k === 'kind'));
  if (it.type === 'fx' && k === 'kind' && v === 'gunfire' && !gunArmy(it) && P.items.some(i => i.type === 'army')) { setMode('shooter'); $('#tip').textContent = 'Ateş edecek ordunun bayrağına haritada tıkla (ya da Esc ile bu adımı atla).'; }
  if (['style', 'anchor', 'kind', 'anim', 'flag', 'elev'].includes(k)) buildProps();
  if (it.type === 'fx' && playing && ['kind', 'sound', 'dist', 'weapon', 'amount', 'repeat', 'start', 'end'].includes(k)) startAudio();
});
// who fires: an army (the fire leaves from its flag and moves with it, keeping the same target) or a point on the map
function setShooter(it, id, ll) {
  const pp = animAt(it, T), tg = gunTarget(it, pp, T), from = fxFrom(it, pp, T);
  if (id && item(id)?.type === 'army') { it.army = id; let [an, r] = aimTo(it, T, tg); if (r > 250) { an = 90; r = 50; } it.aim = an; it.rng = r; if (it.keys) for (const q of it.keys) { q.aim = an; q.rng = r; } }
  else { const p = ll || from; it.army = ''; it.lon = r2(p[0]); it.lat = r2(p[1]); it.tlon = r2(tg[0]); it.tlat = r2(tg[1]); if (it.keys) for (const q of it.keys) { q.lon = it.lon; q.lat = it.lat; q.tlon = it.tlon; q.tlat = it.tlat; } }
}
// map click while choosing the shooter
function pickShooter(x, y, ll) {
  const it = selItem(); if (!it || it.type !== 'fx' || it.kind !== 'gunfire') { setMode('select'); return; }
  let ar = null;
  for (let i = hits.length - 1; i >= 0 && !ar; i--) { const h = hits[i], a = item(h.id); if (!a || a.type !== 'army' || !h.box) continue; const b = h.box; if (x >= b[0] - 10 && x <= b[0] + b[2] + 10 && y >= b[1] - 10 && y <= b[1] + b[3] + 10) ar = a; }
  setShooter(it, ar ? ar.id : '', ll); setMode('select'); changed(true); commit(); buildProps();
  $('#tip').textContent = ar ? `Ateş artık “${ar.text || ar.name}” ordusundan çıkıyor.` : 'Ateş artık haritada tıkladığın noktadan çıkıyor.';
}
// country search box: a pick from the list adds at once; typed names are added with Enter (or when leaving the box)
function addCountryFrom(el, quiet) {
  const it = selItem(); if (!it || it.type !== 'region') return;
  const raw = el.value.trim(); if (!raw) return;
  const q = raw.toLocaleLowerCase('tr'), L = base().names;
  const m = L.find(c => c.tr.toLocaleLowerCase('tr') === q || c.n.toLowerCase() === q) || (!quiet && L.filter(c => c.tr.toLocaleLowerCase('tr').startsWith(q) || c.n.toLowerCase().startsWith(q)).length === 1 && L.find(c => c.tr.toLocaleLowerCase('tr').startsWith(q) || c.n.toLowerCase().startsWith(q)));
  if (!m) { if (!quiet) $('#tip').textContent = `“${raw}” adında bir ülke bulunamadı. Listeden seç ya da haritada tıkla.`; return; }
  if (it.countries.includes(m.n)) { $('#tip').textContent = `${trName(m.n)} zaten bu katmanda.`; el.value = ''; return; }
  it.countries.push(m.n); if (it.countries.length === 1 && /^(Ülke boyama|Country fill)/.test(it.name)) it.name = trName(m.n);
  changed(true); commit(); buildProps(); $('#tip').textContent = `${trName(m.n)} eklendi.`;
  const ni = $('#cAdd'); if (ni) ni.focus();
}
$('#props').addEventListener('keydown', e => { if (e.target.id === 'cAdd' && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addCountryFrom(e.target); } });
$('#props').addEventListener('change', e => {
  if (e.target.id === 'cAdd') { addCountryFrom(e.target); return; }
  if (e.target.dataset.k?.startsWith('cam.')) { sortCam(); buildKf(); commit(); }
  if (e.target.dataset.k) commit();
});
$('#props').addEventListener('click', e => {
  const bb = e.target.closest('[data-bact]'); if (bb) { const a = bb.dataset.bact; if (a === 'done') setMode('select'); else resetBorders(a === 'all'); return; }
  const mb = e.target.closest('[data-mact]'); if (mb) { const a = mb.dataset.mact; if (a === 'split') splitSel(); if (a === 'dup') dupSel(); if (a === 'copy') copySel(); if (a === 'del') delSel(); if (a === 'paste') paste(); if (a === 'fade' || a === 'nofade') { const L = [...msel].map(anyClip).filter(Boolean); applyFades(L, a === 'fade' ? Math.max(0, +$('#mfIn').value || 0) : 0, a === 'fade' ? Math.max(0, +$('#mfOut').value || 0) : 0); changed(true); commit(); $('#tip').textContent = a === 'fade' ? `${L.length} öğeye fade uygulandı.` : 'Fade kaldırıldı.'; return; } if (a === 'here') { const t0 = Math.min(...[...msel].map(x => anyClip(x).start)), d = T - t0; for (const x of msel) { const c = anyClip(x); c.start = r2(c.start + d); c.end = r2(c.end + d); kfOf(c).forEach(q => q.t = r2(q.t + d)); } fitDuration(); changed(true); commit(); } return; }
  const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act, it = selAny();
  if (a === 'camset') { const v = viewOverride || camAt(T); Object.assign(P.camera[selCam], { lon: r2(v.lon), lat: r2(v.lat), zoom: r2(v.zoom), pitch: r2(clamp(v.pitch || 0, 0, MAXPITCH)), bearing: r2(normB(v.bearing)) }); viewOverride = null; camWarn(); commit(); buildProps(); dirty = true; return; }
  if (a === 'camdel') { P.camera.splice(selCam, 1); selCam = -1; buildTimeline(); buildKf(); buildProps(); commit(); dirty = true; return; }
  if (!it) return; const i = P.items.indexOf(it);
  const acts = {
    armyfire: () => { if (it.type !== 'army') return; loadFxSounds(); const a = animAt(it, T); newItem('fx', { kind: 'gunfire', name: 'Ateş: ' + (it.text || it.name), army: it.id, lon: a.lon, lat: a.lat, tlon: r2(a.lon + .6), tlat: a.lat, aim: 90, rng: 50, size: 90, amount: 2, start: r2(T), fadeIn: 0, fadeOut: .2, end: Math.min(P.duration, r2(T + 5)) }); },
    rmc: () => { it.countries = it.countries.filter(n => n !== b.dataset.n); },
    pick: () => setMode(mode === 'pick' ? 'select' : 'pick'),
    shooter: () => setMode(mode === 'shooter' ? 'select' : 'shooter'),
    unshoot: () => { if (it.type !== 'fx' || it.kind !== 'gunfire' || !gunArmy(it)) return; setShooter(it, '', fxFrom(it, animAt(it, T), T)); changed(true); commit(); $('#tip').textContent = 'Ateş artık haritadaki sabit bir noktadan çıkıyor.'; },
    autolabel: () => { const fs = it.countries.flatMap(n => base().byName.get(n) || []); if (!fs.length) return; let best = fs[0], ba = 0; for (const f of fs) { const ar = d3.geoArea(f); if (ar > ba) { ba = ar; best = f; } } const c = d3.geoCentroid(best); newItem('label', { text: trName(it.countries[0]).toLocaleUpperCase('tr'), lon: r2(c[0]), lat: r2(c[1]), style: 'region', size: 44, opacity: .6, name: trName(it.countries[0]) + ' yazısı', start: it.start, end: it.end }); },
    extend: () => setMode(mode === 'extend' ? 'select' : 'extend'),
    poplast: () => { const ep = editPoints(it, true); if (ep.length > (it.type === 'area' ? 3 : 2)) ep.pop(); },
    reverse: () => { it.points.reverse(); for (const k of it.shapes || []) k.points.reverse(); },
    shadd: () => { if (!it.shapes?.length) it.shapes = [{ t: r2(it.start), points: it.points.map(q => q.slice()) }]; editPoints(it, true); },
    shgo: () => seek(it.shapes[+b.dataset.i].t),
    shdel: () => { const k = it.shapes.splice(+b.dataset.i, 1)[0]; if (!it.shapes.length) { delete it.shapes; it.points = k.points; } },
    rment: () => it.entries.splice(+b.dataset.i, 1),
    addent: () => it.entries.push({ color: '#c9a64a', pattern: 'solid', label: i18nT('Yeni satır') }),
    img: () => pickImage(it),
    flagimg: () => pickImage(it, 'flag'),
    here: () => { const len = it.end - it.start, d = r2(T) - it.start; it.start = r2(T); it.end = r2(T + len); for (const k of kfOf(it)) k.t = r2(k.t + d); },
    tillend: () => { it.end = P.duration; },
    up: () => moveClipsToTrack([it.id], ZONE(it), it.track + 1, it.track + 1 >= nTracks(ZONE(it))),
    down: () => { if (it.track > 0) moveClipsToTrack([it.id], ZONE(it), it.track - 1, false); else moveClipsToTrack([it.id], ZONE(it), 0, true); },
    kf: () => { if (kfAtT(it, T)) delShapeKey(); else addShapeKey(); },
    kfprev: () => goShape(-1), kfnext: () => goShape(1),
    vk: () => { if (T < it.start - 1e-6 || T > it.end + 1e-6) { $('#tip').textContent = 'Ses karesi için oynatma çizgisini bu sesin üstüne getir.'; return; } const k = vkHere(it); if (k) { it.vk.splice(it.vk.indexOf(k), 1); if (!it.vk.length) { it.vol = k.v; delete it.vk; } } else { (it.vk = it.vk || []).push({ t: r2(T), v: vkAt(it, T) }); it.vk.sort((a, b) => a.t - b.t); } buildTimeline(); },
    vkprev: () => { const L = (it.vk || []).map(k => k.t).filter(x => x < T - .01); if (L.length) seek(L[L.length - 1]); },
    vknext: () => { const L = (it.vk || []).map(k => k.t).filter(x => x > T + .01); if (L.length) seek(L[0]); },
    dup: () => dupSel(),
    del: () => delSel(),
    split: () => splitSel(),
    copy: () => copySel(),
    dur: () => { P.duration = clamp(Math.ceil(it.end), 1, MAXDUR); for (const c of allClips()) if (c.end > P.duration) c.end = P.duration; buildProject(); },
  };
  if (isAudio(it) && !['here', 'split', 'dup', 'del', 'dur', 'copy', 'vk', 'vkprev', 'vknext'].includes(a)) return;
  if (['vk', 'vkprev', 'vknext'].includes(a)) { acts[a]?.(); if (a === 'vk') { changed(true); commit(); if (playing) startAudio(); } buildProps(); return; }
  acts[a]?.(); if (['pick', 'shooter', 'unshoot', 'extend', 'img', 'flagimg', 'kf', 'kfprev', 'kfnext', 'dup', 'del', 'autolabel', 'split', 'copy'].includes(a)) { buildProps(); return; }
  if (a === 'here' || a === 'dur') fitDuration();
  changed(true); commit(); buildProps();
});

// ---------- project panel ----------
function buildProject() {
  const th = theme();
  $('#projPane').innerHTML = `<h3>Proje</h3>
  ${F('Oran', `<select data-p="aspect">${Object.keys(ASPECTS).map(a => `<option${a === P.aspect ? ' selected' : ''}>${a}</option>`).join('')}</select>`)}
  ${F('Süre (sn)', `<input type="number" data-p="duration" value="${P.duration}" min="1" max="${MAXDUR}" step="1">`)}
  ${F('Harita', `<select data-p="basemap"><option value="modern"${P.basemap === 'modern' ? ' selected' : ''}>Günümüz sınırları</option><option value="1914"${P.basemap === '1914' ? ' selected' : ''}>1914 sınırları</option><option value="1910"${P.basemap === '1910' ? ' selected' : ''}>1910 sınırları</option></select>`)}
  ${F('Stil', `<select data-p="preset">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}"${k === P.theme.preset ? ' selected' : ''}>${v.label}</option>`).join('')}</select>`)}
  ${F('Yazı tipi', `<select data-p="font">${FONTS.map(f => `<option${f === th.font ? ' selected' : ''}>${f}</option>`).join('')}</select>`)}
  ${['sea:Deniz', 'land:Kara', 'border:Sınır', 'coast:Kıyı'].map(s => { const [k, l] = s.split(':'); return F(l, `<input type="color" data-p="${k}" value="${th[k]}">`); }).join('')}
  ${F('Kâğıt dokusu', `<input type="range" data-p="grain" min="0" max=".2" step=".01" value="${th.grain}">`)}
  ${F('Kenar gölgesi', `<input type="range" data-p="vignette" min="0" max=".9" step=".05" value="${th.vignette}">`)}
  ${F('Ağ çizgileri', `<input type="checkbox" data-p="graticule" ${th.graticule ? 'checked' : ''}>`)}
  <h3 style="margin-top:16px">Fiziki harita</h3>
  ${F('Görünüm', `<select data-p="relief">${Object.entries({ none: 'Kapalı', shade: 'Gölgeli kabartma', color: 'Renkli fiziki harita' }).map(([a, b]) => `<option value="${a}"${a === (th.relief || 'none') ? ' selected' : ''}>${b}</option>`).join('')}</select>`)}
  ${th.relief && th.relief !== 'none' ? `${F('Opaklık', `<input type="range" data-p="reliefOpacity" min="0" max="1" step=".05" value="${th.reliefOpacity ?? .8}">`)}
  ${F('Karışım', `<select data-p="reliefBlend">${Object.entries({ 'soft-light': 'Yumuşak ışık', multiply: 'Koyulaştır', overlay: 'Bindirme', screen: 'Aydınlat', luminosity: 'Parlaklık', 'source-over': 'Normal' }).map(([a, b]) => `<option value="${a}"${a === (th.reliefBlend || 'soft-light') ? ' selected' : ''}>${b}</option>`).join('')}</select>`)}
  ${F('Konum', `<select data-p="reliefTop"><option value="1"${th.reliefTop ? ' selected' : ''}>Ülke renklerinin üstünde</option><option value=""${th.reliefTop ? '' : ' selected'}>Ülke renklerinin altında</option></select>`)}` : ''}
  <p class="hint">Dağlar ve ovalar görünür. Zamanla açılıp kapanması için Efekt › “Fiziki harita (zamanla)” ekleyebilirsin.</p>
  ${th.relief && th.relief !== 'none' ? `<button data-p-act="reliefToFx" title="Fiziki haritayı zaman çizelgesine taşır; opaklığına kare ekleyip zamanla artırıp azaltabilirsin">◇ Opaklığı karelerle değiştir</button>` : ''}
  ${F('Yakın plan', `<label class="row" style="flex-wrap:nowrap"><input type="checkbox" data-p="reliefDetail" ${th.reliefDetail !== false ? 'checked' : ''}> Ayrıntılı arazi (internet)</label>`)}
  <p class="hint">Yakınlaşınca dağlar gerçek yükseklik verisiyle (AWS Terrain Tiles) keskinleşir. İnternet yoksa harita eskisi gibi görünür.</p>
  <h3 style="margin-top:16px">Bulutlar</h3>
  ${F('Bulutlar', `<input type="checkbox" data-p="cl.on" ${P.clouds.on ? 'checked' : ''}>`)}
  ${P.clouds.on ? `${F('Ne zaman', `<select data-p="cl.mode"><option value="3d"${P.clouds.mode === '3d' ? ' selected' : ''}>Kamera eğilince (3D)</option><option value="always"${P.clouds.mode === 'always' ? ' selected' : ''}>Her zaman</option></select>`)}
  ${F('Yoğunluk', `<input type="range" data-p="cl.density" min="0" max="1" step=".05" value="${P.clouds.density}">`)}
  ${F('Boyut', `<input type="range" data-p="cl.size" min=".3" max="3" step=".1" value="${P.clouds.size}">`)}
  ${F('Ortayı açık tut', `<input type="range" data-p="cl.clear" min="0" max="1" step=".05" value="${P.clouds.clear}">`)}
  ${F('Opaklık', `<input type="range" data-p="cl.opacity" min="0" max="1" step=".05" value="${P.clouds.opacity}">`)}
  ${F('Yükseklik', `<input type="range" data-p="cl.height" min="0" max="1.5" step=".05" value="${P.clouds.height}">`)}
  ${F('Rüzgâr yönü', `<select data-p="cl.windDir">${[[0, 'Kuzeye ↑'], [45, 'Kuzeydoğuya ↗'], [90, 'Doğuya →'], [135, 'Güneydoğuya ↘'], [180, 'Güneye ↓'], [225, 'Güneybatıya ↙'], [270, 'Batıya ←'], [315, 'Kuzeybatıya ↖']].map(([a, b]) => `<option value="${a}"${Math.round(P.clouds.windDir / 45) * 45 % 360 === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`)}
  ${F('Rüzgâr hızı', `<input type="range" data-p="cl.windSpeed" min="0" max="1" step=".05" value="${P.clouds.windSpeed}">`)}
  ${F('Gölge', `<input type="range" data-p="cl.shadow" min="0" max="1" step=".05" value="${P.clouds.shadow}">`)}
  ${F('Renk', `<input type="color" data-p="cl.color" value="${P.clouds.color}">`)}
  <button data-p-act="clSeed">Bulutları karıştır</button>` : ''}
  <p class="hint">Bulutlar haritaya bağlıdır: kamera eğildikçe yavaşça belirir, haritayla birlikte kayar ve rüzgârla süzülür. Yakınlaştırınca içlerinden geçersin. Yükseklik derinlik hissini artırır.</p>
  <h3 style="margin-top:16px">Fade geçişleri</h3>
  ${F('Açılış (sn)', `<input type="number" data-p="fadeDefIn" value="${P.fade.in}" min="0" max="10" step=".1">`)}
  ${F('Kapanış (sn)', `<input type="number" data-p="fadeDefOut" value="${P.fade.out}" min="0" max="10" step=".1">`)}
  <p class="hint" style="margin-top:0">Yeni eklenen her bileşen bu fade’lerle gelir. Zaman çizelgesinde bir parçanın üst köşelerindeki yuvarlak tutamakları sürükleyerek tek tek de ayarlayabilirsin.</p>
  <button data-p-act="fadeAll">Tüm bileşenlere uygula</button>
  ${F('Video başı (sn)', `<input type="number" data-p="vfIn" value="${P.vfade.in}" min="0" max="30" step=".5">`)}
  ${F('Video sonu (sn)', `<input type="number" data-p="vfOut" value="${P.vfade.out}" min="0" max="30" step=".5">`)}
  <p class="hint" style="margin-top:0">Videonun tamamı siyahtan açılır ve siyaha kapanır; ses de birlikte kısılır. 0 = kapalı.</p>
  <button data-p-act="reset" style="margin-top:6px">Stil ayarlarını sıfırla</button>`;
}
$('#projPane').addEventListener('input', e => {
  const k = e.target.dataset.p; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.value;
  if (k.startsWith('cl.')) { const n = k.slice(3); P.clouds = fixClouds({ ...P.clouds, [n]: n === 'windDir' ? +v : v }); if (n === 'on') buildProject(); dirty = true; commitSoon(); return; }
  if (k === 'aspect') { P.aspect = v; fit(); }
  else if (k === 'duration') return;   // applied on change (Enter or leaving the box), so typing "45" never passes through 4 s
  else if (k === 'basemap') { P.basemap = v; bsel = null; bselArcs = []; buildProps(); }
  else if (k === 'preset') { P.theme = { ...keepRelief(), preset: v }; buildProject(); }
  else if (k === 'relief') { P.theme.relief = v; if (v === 'color') Object.assign(P.theme, { reliefBlend: 'source-over', reliefTop: false, reliefOpacity: .9 }); if (v === 'shade') Object.assign(P.theme, { reliefBlend: 'soft-light', reliefTop: true, reliefOpacity: .8 }); buildProject(); }
  else if (k === 'reliefTop') { P.theme.reliefTop = !!v; }
  else if (k === 'reliefDetail') { P.theme.reliefDetail = !!v; reliefVer++; }
  else if (k === 'fadeDefIn' || k === 'fadeDefOut') { P.fade[k === 'fadeDefIn' ? 'in' : 'out'] = clamp(+v || 0, 0, 10); commitSoon(); return; }
  else if (k === 'vfIn' || k === 'vfOut') { P.vfade[k === 'vfIn' ? 'in' : 'out'] = clamp(+v || 0, 0, 30); dirty = true; commitSoon(); if (playing) startAudio(); return; }
  else { P.theme[k] = v; }
  patCache.clear(); dirty = true; commitSoon();
});
const keepRelief = () => { const o = {}; for (const k of ['relief', 'reliefOpacity', 'reliefBlend', 'reliefTop', 'reliefDetail']) if (k in P.theme) o[k] = P.theme[k]; return o; };
$('#projPane').addEventListener('change', e => {
  if (e.target.dataset.p !== 'duration') return;
  const v = Math.round(+e.target.value);
  if (!(v >= 1)) { e.target.value = P.duration; return; }
  const nd = clamp(v, 1, MAXDUR); e.target.value = nd; if (nd === P.duration) return;
  P.duration = nd; for (const it of allClips()) { it.end = Math.min(it.end, P.duration); it.start = Math.min(it.start, Math.max(0, it.end - .1)); }
  T = Math.min(T, P.duration); buildTimeline(); dirty = true; commit();
});
$('#projPane').addEventListener('keydown', e => { if (e.target.dataset.p === 'duration' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('#projPane').addEventListener('click', e => {
  if (e.target.dataset.pAct === 'fadeAll') { const L = allClips(); applyFades(L, P.fade.in, P.fade.out); changed(true); commit(); buildProps(); $('#tip').textContent = `${L.length} bileşene ${P.fade.in} sn açılış, ${P.fade.out} sn kapanış fade’i uygulandı.`; return; }
  if (e.target.dataset.pAct === 'reliefToFx') {   // the project's physical map becomes a clip over the whole video, same look
    const th = P.theme, it = fixItem({ type: 'effect', kind: 'relief', name: i18nT('Fiziki harita'), style: th.relief === 'color' ? 'color' : 'shade', amount: th.reliefOpacity ?? .8, top: !!th.reliefTop, blend: th.reliefBlend || (th.relief === 'color' ? 'source-over' : 'soft-light'), start: 0, end: P.duration, fadeIn: 0, fadeOut: 0 });
    placeOnTop(it); P.items.push(it); P.theme.relief = 'none'; select(it.id); changed(true); commit(); buildProject(); buildProps();
    $('#tip').textContent = 'Fiziki harita zaman çizelgesinde. Sağ paneldeki Dönüşüm’den opaklığına kare ekle.'; return;
  }
  if (e.target.dataset.pAct === 'clSeed') { P.clouds = fixClouds({ ...P.clouds, seed: P.clouds.seed % 997 + 1 }); dirty = true; commit(); return; }
  if (e.target.dataset.pAct === 'reset') { P.theme = { ...keepRelief(), preset: P.theme.preset }; buildProject(); dirty = true; commit(); } });
$('#pname').addEventListener('input', e => { P.name = e.target.value; commitSoon(); });

// ---------- keys ----------
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (mod && key === 'z') { if (typing) return; e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && key === 'y') { if (typing) return; e.preventDefault(); redo(); return; }
  if (typing || !P) return;
  if (askDone) { if (e.key === 'Escape') askDone(false); return; }
  if (!$('#mExport').hidden || !$('#mAI').hidden || !$('#mSave').hidden) {
    if (e.key === 'Escape') { if (!$('#mExport').hidden) $('#exClose').click(); else if (!$('#mSave').hidden) $('#mSave').hidden = true; else if (!$('#mAI').hidden && !$('#aiGo')?.disabled) $('#mAI').hidden = true; }
    return;
  }
  if (mod && key === 'd') { e.preventDefault(); dupSel(); return; }
  if (mod && key === 'c') { e.preventDefault(); copySel(); return; }
  if (mod && key === 'x') { e.preventDefault(); copySel(); delSel(); return; }
  if (mod && key === 'v') { e.preventDefault(); paste(); return; }
  if (mod && key === 'a') { e.preventDefault(); msel = new Set(allClips().map(c => c.id)); sel = [...msel][0] || null; selCam = -1; refreshSel(); return; }
  if (mod && key === 's') { e.preventDefault(); $('#bSave').click(); return; }
  if (mod) return;
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (selCam >= 0) { P.camera.splice(selCam, 1); selCam = -1; buildTimeline(); buildKf(); buildProps(); commit(); dirty = true; } else delSel(); }
  else if (e.key === 'Enter') finishDraw();
  else if (e.key === 'Escape') { if (mode !== 'select' || draft.length) { draft = []; setMode('select'); } else { msel = new Set(); sel = null; selCam = -1; refreshSel(); buildTimeline(); } }
  else if (key === 's') splitSel();
  else if (key === 'k') addKey();
  else if (key === 'j') addShapeKey();
  else if (key === 'm') { magnet = !magnet; updTools(); }
  else if (e.key === 'Home') seek(0);
  else if (e.key === 'End') seek(P.duration);
  else if (e.key === 'ArrowRight') seek(T + (e.shiftKey ? 1 : 1 / 30));
  else if (e.key === 'ArrowLeft') seek(T - (e.shiftKey ? 1 : 1 / 30));
  else if (e.key === '+' || e.key === '=') setPps(pps * 1.25);
  else if (e.key === '-') setPps(pps / 1.25);
});
$('#bUndo').onclick = undo; $('#bRedo').onclick = redo;
document.addEventListener('change', e => { if (e.target.tagName === 'SELECT' && !e.target.closest('.modal')) e.target.blur(); });
for (const bar of ['#keybar', '#transport']) $(bar).addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.blur(); });

// ---------- open / save / templates ----------
function askUser(text) {
  return new Promise(res => {
    const m = $('#mAsk'); $('#askMsg').textContent = text; m.hidden = false; $('#askYes').focus();
    const done = v => { m.hidden = true; $('#askYes').onclick = $('#askNo').onclick = null; m.onclick = null; askDone = null; res(v); };
    askDone = done; $('#askYes').onclick = () => done(true); $('#askNo').onclick = () => done(false); m.onclick = e => { if (e.target === m) done(false); };
  });
}
let askDone = null;
// before another project replaces the open one: ask, and keep the open one as a backup
async function confirmReplace() {
  const has = P && (P.items.length || P.audio.length || P.camera.length > 1);
  if (has && !(await askUser(`Açık proje (“${P.name}”) kapanacak. Devam edilsin mi?`))) return false;
  if (P) await idbPut('kv', 'project-backup', JSON.stringify(P));
  return true;
}
$('#selEx').onchange = async e => {
  const v = e.target.value; e.target.value = ''; if (!v) return;
  if (v === 'backup') {
    let bk = null; try { bk = JSON.parse((await idbGet('kv', 'project-backup')) || 'null'); } catch (er) { }
    if (!bk?.items) { $('#tip').textContent = 'Yedekte proje yok.'; return; }
    if (!(await confirmReplace())) return; await ensureMedia(bk); loadProject(bk); $('#tip').textContent = `“${bk.name}” geri yüklendi.`; return;
  }
  if (!(await confirmReplace())) return;
  if (v === 'demo') loadProject(await getJSON('ornek-kafkas.json', 'Örnek')); else loadProject(blank(v === 'blank1914' ? '1914' : v === 'blank1910' ? '1910' : 'modern'));
};
$('#bOpen').onclick = () => $('#fOpen').click();
$('#fOpen').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(async s => { let p; try { p = JSON.parse(s); } catch (err) { $('#tip').textContent = 'Dosya okunamadı: geçerli bir proje dosyası değil.'; return; } if (await confirmReplace()) loadProject(p); }); e.target.value = ''; };
const safeName = s => (String(s || 'harita').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'harita').slice(0, 80);
$('#bSave').onclick = async () => {
  const media = {}; for (const id of mediaRefs(P)) { const m = MEDIA.get(id); if (m?.blob) media[id] = { name: m.name, data: await blobToData(m.blob) }; }
  const json = Object.keys(media).length ? JSON.stringify({ ...P, media }) : JSON.stringify(P, null, 1);
  if (downloads) { try { await downloads.save({ filename: safeName(P.name) + '.json', data: json }); $('#tip').textContent = 'Proje kaydedildi.'; return; } catch (err) { if (err?.code === 'declined') return; } }
  $('#svText').value = json; $('#svMsg').textContent = 'Bu görünümde dosya indirilemiyor. Proje metnini kopyalayıp bir .json dosyasına yapıştırabilirsin; sonra “Aç” ile geri yüklersin. Tarayıcın ayrıca projeyi otomatik olarak hatırlar.'; $('#mSave').hidden = false;
};
$('#svCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#svText').value); $('#svCopy').textContent = 'Kopyalandı'; } catch (e) { $('#svText').select(); } };
$('#svClose').onclick = () => $('#mSave').hidden = true;

// ---------- export ----------
const RES = { '16:9': [[1920, 1080], [1280, 720], [2560, 1440], [3840, 2160]], '9:16': [[1080, 1920], [720, 1280]], '1:1': [[1080, 1080], [720, 720]], '4:5': [[1080, 1350], [864, 1080]] };
let exBlob = null, exAbort = null, exWarn = '';
const NOAUDIO = ' Uyarı: tarayıcın sesi kodlayamadığı için video SESSİZ çıktı. Sesli video için Chrome ya da Edge kullan.';
$('#bExport').onclick = () => {
  if (playing) togglePlay();
  $('#exRes').innerHTML = RES[P.aspect].map(([w, h]) => `<option value="${w}x${h}">${w} × ${h}${w >= 3840 ? ' (4K, yavaş)' : w >= 2560 ? ' (2K)' : ''}</option>`).join('');
  const nA = P.audio.filter(a => !a.muted).length + P.items.filter(i => i.type === 'fx' && i.sound !== false).length;
  $('#exInfo').textContent = `${fmt(P.duration)} · ${P.aspect} · ${'VideoEncoder' in window ? 'MP4 (H.264)' : 'Tarayıcın MP4 kodlamayı desteklemiyor; video WebM olarak gerçek zamanlı kaydedilecek.'}${nA ? ` · ${nA} ses` : ' · sessiz'}`;
  $('#exBar').style.width = '0'; $('#exDl').hidden = true; $('#exPrev').innerHTML = ''; $('#exGo').disabled = false; $('#exStop').hidden = true; $('#mExport').hidden = false;
  $('#exMsg').textContent = 'Video kare kare, çoğu zaman gerçek süresinden hızlı oluşturulur. Bu sırada sekmeyi açık tut; başka sekmeye geçebilirsin.';
  $('#exDiskRow').hidden = !canDisk(); exEst();
  { const ts = []; for (let i = 0, N = Math.max(1, Math.round(P.duration * 30)); i < N; i++) ts.push(i / 30); demPrefetch(ts).catch(() => { }); }   // terrain detail: start fetching while you pick the settings
  if (nA && 'VideoEncoder' in window) pickAudioCodec().then(ac => { if (!ac) $('#exInfo').textContent += ' · ⚠ Bu tarayıcı sesi kodlayamıyor: video sessiz çıkar (Chrome ya da Edge kullan).'; });
};
$('#exClose').onclick = () => { exAbort?.abort(); $('#mExport').hidden = true; };
// writing straight to a file: the video goes to disk piece by piece while it is made, so memory stays small however long it is.
// Only Chrome / Edge can do this, and only when the page is opened as a file or a site (not inside another page).
const canDisk = () => 'VideoEncoder' in window && typeof window.showSaveFilePicker === 'function' && window.self === window.top;
const exRate = () => { const [w, h] = $('#exRes').value.split('x').map(Number); return +$('#exQ').value * 1e6 * (w * h) / (1920 * 1080); };
const mb = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';
function exEst() {
  const el = $('#exEst'); if (!el) return; const bytes = exRate() * P.duration / 8 * .75, disk = canDisk() && $('#exDisk').checked;
  el.textContent = `Tahmini dosya boyutu: ~${mb(bytes)}.` + (!disk && bytes > 1.2e9 ? ' ⚠ Bu kadar büyük bir video bellekte birikir ve sekmeyi çökertebilir: daha düşük çözünürlük/kalite seç' + (canDisk() ? ' ya da “Doğrudan diske yaz”ı aç.' : ' ya da Chrome / Edge’de dosyayı doğrudan aç.') : '');
}
for (const id of ['#exRes', '#exQ', '#exDisk']) $(id).addEventListener('change', exEst);
$('#exStop').onclick = () => exAbort?.abort();
async function ready() {
  await loadHi(); if (bkey(P.basemap) === 'modern') await loadM10();
  const kinds = new Set(); if (theme().relief && theme().relief !== 'none') kinds.add(theme().relief); for (const i of P.items) if (isReliefFx(i)) kinds.add(theme().relief && theme().relief !== 'none' ? theme().relief : i.style === 'color' ? 'color' : 'shade');
  if (kinds.size) { const ims = []; for (const kd of kinds) for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { rTile(kd, i, j); ims.push(reliefCache.get(`${kd}_${i}_${j}.jpg`)); } await Promise.all(ims.map(im => im.decode().catch(() => { }))); }
  await document.fonts.ready; const th = theme(); await Promise.all([0, 1, 2].map(w => document.fonts.load(font(w, 40, th.font), 'ŞĞİçöü')).concat(document.fonts.load(subFont(40, th.font))));
  for (const it of P.items) if ((it.type === 'image' || it.type === 'portrait') && it.src) { const src = it.src.startsWith('media:') ? MEDIA.get(it.src.slice(6))?.url : it.src; if (!src) continue; const im = new Image(); im.src = src; try { await im.decode(); } catch (e) { } img(it.src); }
  for (const it of P.items) if ((it.type === 'portrait' || it.type === 'army' || it.type === 'ship') && it.flag?.startsWith('media:')) { const u = MEDIA.get(it.flag.slice(6))?.url; if (!u) continue; const im = new Image(); im.src = u; try { await im.decode(); } catch (e) { } img(it.flag); }
  for (const a of P.audio) { const m = MEDIA.get(a.media); if (m) await audioReady(m); }
  await loadFxSounds(); for (const k of FXIMGS) { img(window.__FX?.[k]); const im = imgCache.get(window.__FX?.[k]); if (im) try { await im.decode(); } catch (e) { } }
}
const yieldNow = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
// wait until an encoder has finished some work; its "dequeue" event is not slowed down in a hidden tab like timers are
const waitQ = e => new Promise(r => { if (!('ondequeue' in e)) { yieldNow().then(r); return; } let ok = false; const f = () => { if (!ok) { ok = true; r(); } }; e.addEventListener('dequeue', f, { once: true }); setTimeout(f, 1000); });
// while exporting: progress in the tab title (so it shows when you are elsewhere), and a lock that tells Chrome not to freeze the tab
let exLockRelease = null; const TITLE0 = document.title;
function exHold(on) {
  if (on && !exLockRelease && navigator.locks) navigator.locks.request('pulsar-export', () => new Promise(r => { exLockRelease = r; })).catch(() => { });
  if (!on) { exLockRelease?.(); exLockRelease = null; }
}
const dur_ = s => s < 60 ? `${Math.max(1, Math.round(s))} sn` : `${Math.floor(s / 60)} dk ${String(Math.round(s % 60)).padStart(2, '0')} sn`;
$('#exGo').onclick = async () => {
  const [w, h] = $('#exRes').value.split('x').map(Number), fps = +$('#exFps').value, q = +$('#exQ').value;
  // ask where to save first (the browser only allows this right after the click)
  let fh = null;
  if (canDisk() && $('#exDisk').checked) {
    try { fh = await window.showSaveFilePicker({ suggestedName: safeName(P.name) + '.mp4', types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); }
    catch (err) { if (err?.name === 'AbortError') return; fh = null; }
  }
  exWarn = ''; $('#exGo').disabled = true; $('#exDl').hidden = true; $('#exPrev').innerHTML = ''; $('#exStop').hidden = false; exAbort = new AbortController();
  const msg = s => $('#exMsg').textContent = s;
  const t0 = performance.now();
  const onp = (p, label) => { document.title = `%${Math.round(p * 100)} · Dışa aktarılıyor – PulsarStudio`; $('#exBar').style.width = (p * 100).toFixed(1) + '%'; const el = (performance.now() - t0) / 1000, left = p > .01 ? el / p - el : null; msg(`${label}… %${Math.round(p * 100)}${left != null ? ` · kalan ~${dur_(left)}` : ''}`); };
  try {
    exHold(true); msg('Hazırlanıyor…'); await ready();
    { const ts = []; for (let i = 0, N = Math.max(1, Math.round(P.duration * fps)); i < N; i++) ts.push(i / fps);
      await demPrefetch(ts, (d, n) => msg(`Arazi ayrıntısı indiriliyor… ${d}/${n}`), w / W()); demLock = true; }
    exBlob = 'VideoEncoder' in window ? await encodeMP4(w, h, fps, q * 1e6 * (w * h) / (1920 * 1080), exAbort.signal, p => onp(p, fh ? 'Diske yazılıyor' : 'Oluşturuluyor'), fh) : await recordWebM(w, h, fps, exAbort.signal, p => onp(p, 'Kaydediliyor (gerçek zamanlı)'));
    if (!exBlob) { demLock = false; exHold(false); document.title = TITLE0; msg('Durduruldu.'); $('#exGo').disabled = false; $('#exStop').hidden = true; return; }
    const secs = (performance.now() - t0) / 1000;
    msg(`Hazır: ${(exBlob.size / 1048576).toFixed(1)} MB, ${dur_(secs)} içinde oluşturuldu (videonun ${(P.duration / secs).toFixed(1)} katı hızla).${exWarn}`);
    $('#exPrev').innerHTML = `<video controls src="${URL.createObjectURL(exBlob)}"></video>`;
    if (fh) msg($('#exMsg').textContent + ` Video seçtiğin yere kaydedildi: ${fh.name}`);
    else if (downloads) $('#exDl').hidden = false; else msg($('#exMsg').textContent + ' Bu görünümde indirme kapalı; videoyu oynatıcıdan kaydetmeyi dene ya da sayfayı claude.ai’de aç.');
  } catch (err) { msg('Video oluşturulamadı: ' + (err?.message || err)); }
  demLock = false; exHold(false); $('#exGo').disabled = false; $('#exStop').hidden = true;
  // finished while you were in another tab: say so in the title until you come back
  if (document.hidden) { document.title = '✓ Video hazır – PulsarStudio'; document.addEventListener('visibilitychange', () => { document.title = TITLE0; }, { once: true }); } else document.title = TITLE0;
};
$('#exDl').onclick = async () => {
  if (!exBlob || !downloads) return; const ext = exBlob.type.includes('webm') ? 'webm' : 'mp4';
  try { await downloads.save({ filename: `${safeName(P.name)}.${ext}`, data: exBlob }); $('#exMsg').textContent = 'Video indirildi.'; }
  catch (err) { $('#exMsg').textContent = err?.code === 'declined' ? 'İndirme iptal edildi.' : err?.code === 'host_unavailable' ? 'Bu uygulama dosya kaydedemiyor; sayfayı bir tarayıcıda aç.' : 'İndirilemedi: ' + (err?.message || err?.code || err); }
};
$('#exPng').onclick = async () => {
  await ready(); await demPrefetch([T]); vidSeekMode = true; await seekVideos(T); const c = document.createElement('canvas'); c.width = W(); c.height = H(); render(c.getContext('2d'), W(), H(), T, { view: view() }); vidSeekMode = false;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (downloads) { try { await downloads.save({ filename: `${safeName(P.name)} ${fmt(T).replace(':', '-')}.png`, data: blob }); } catch (err) { } }
  else $('#exPrev').innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Kare" style="width:100%;margin-top:10px;border-radius:8px">`;
};
// mixes all audio clips into one stereo planar buffer for [t0, t0 + n/sr) (raw: may go above 1, see makeLimiter)
// Each source sample position is computed exactly and read with linear interpolation, so nothing is skipped or
// doubled by floating-point rounding (that used to crackle) and sounds at another sample rate are resampled smoothly.
function mixAudio(t0, n, sr) {
  const out = new Float32Array(n * 2), t1 = t0 + n / sr, EDGE = .004;
  for (const s of soundSegs()) {
    if (s.to <= t0 || s.from >= t1) continue;
    const buf = s.buf, c0 = buf.getChannelData(0), c1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : c0, bsr = buf.sampleRate, L = buf.length;
    const a = Math.max(s.from, t0), b = Math.min(s.to, t1), tab = gtab(s, a, b, 100), tn = tab.length - 1, span = (b - a) || 1;
    const i0 = Math.max(0, Math.ceil((a - t0) * sr - 1e-7)), i1 = Math.min(n, Math.ceil((b - t0) * sr - 1e-7));
    // a few milliseconds of fade where a sound is cut in the middle, so the cut does not click
    const fin = s.loop || (s.from - s.t0) > 1e-3, fout = s.loop || s.to < s.t0 + L / bsr - 1e-3;
    const rate = s.rate || 1, p0 = (t0 - s.t0) * bsr * rate, step = bsr * rate / sr, same = bsr === sr && rate === 1;
    const pan = s.pan || 0, gl = Math.cos((pan + 1) * Math.PI / 4) * Math.SQRT2, gr = Math.sin((pan + 1) * Math.PI / 4) * Math.SQRT2;   // equal-power pan, centre = 1 / 1
    for (let i = i0; i < i1; i++) {
      // same rate (the usual case): copy samples 1:1, no interpolation, so nothing is softened; otherwise interpolate
      let pos = p0 + i * step; if (same || Math.abs(pos - Math.round(pos)) < 1e-6) pos = Math.round(pos);
      let k = Math.floor(pos); const f = pos - k;
      let k2 = k + 1;
      if (s.loop) { k = ((k % L) + L) % L; k2 = (k + 1) % L; } else { if (k < 0 || k >= L) continue; if (k2 >= L) k2 = k; }
      const t = t0 + i / sr;
      const u = clamp((t - a) / span) * tn, j = Math.min(tn - 1, Math.floor(u));
      let g = tab[j] + (tab[j + 1] - tab[j]) * (u - j);
      if (fin && t - s.from < EDGE) g *= clamp((t - s.from) / EDGE);
      if (fout && s.to - t < EDGE) g *= clamp((s.to - t) / EDGE);
      out[i] += (c0[k] + (c0[k2] - c0[k]) * f) * g * gl; out[n + i] += (c1[k] + (c1[k2] - c1[k]) * f) * g * gr;
    }
  }
  if (P.vfade.in > 0 || P.vfade.out > 0) for (let i = 0; i < n; i++) { const g = vfadeAt(t0 + i / sr); out[i] *= g; out[n + i] *= g; }
  return out;
}
// Look-ahead peak limiter for the export: when sounds pile up (explosions + gunfire + music) it turns the whole mix
// down smoothly just before a peak instead of hard-clipping it, which sounded like crackling. Quiet parts are untouched.
// Call it chunk after chunk in time order; it keeps its state between calls.
function makeLimiter(sr, thr = .93, look = .003, release = .15) {
  const LA = Math.max(1, Math.round(look * sr)), rel = 1 - Math.exp(-1 / (release * sr));
  let gPrev = 1;
  return (t0, n) => {
    const m = mixAudio(t0 - 2 * LA / sr, n + 4 * LA, sr), M = n + 4 * LA;   // 2·LA of context on each side
    const req = new Float32Array(M);
    for (let i = 0; i < M; i++) { const pk = Math.max(Math.abs(m[i]), Math.abs(m[M + i])); req[i] = pk > thr ? thr / pk : 1; }
    // smin[i] = min(req[i .. i+LA]); then a moving average over LA: never above what any sample needs
    const smin = new Float32Array(M);
    for (let i = 0; i < M; i++) { let v = 1; for (let j = i, e = Math.min(M, i + LA + 1); j < e; j++) if (req[j] < v) v = req[j]; smin[i] = v; }
    const out = new Float32Array(n * 2);
    let acc = 0; for (let j = 2 * LA - LA; j <= 2 * LA; j++) acc += smin[j];
    for (let i = 0; i < n; i++) {
      const c = 2 * LA + i;   // index of this output sample inside the context buffer
      if (i > 0) acc += smin[c] - smin[c - LA - 1];
      const g0 = acc / (LA + 1);
      const g = g0 < gPrev ? g0 : Math.min(g0, gPrev + (1 - gPrev) * rel);
      gPrev = g;
      let l = m[c] * g, r = m[M + c] * g;
      out[i] = l > 1 ? 1 : l < -1 ? -1 : l; out[n + i] = r > 1 ? 1 : r < -1 ? -1 : r;
    }
    return out;
  };
}
async function pickAudioCodec() {
  if (!('AudioEncoder' in window)) return null;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { const c = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) return { cfg: c, mux }; } catch (e) { } }
  return null;
}
async function encodeMP4(w, h, fps, bitrate, signal, onp, fh = null) {
  const cands = ['avc1.640028', 'avc1.64002a', 'avc1.640033', 'avc1.640034', 'avc1.4d0028', 'avc1.42002a'];
  let cfg = null;
  outer: for (const hw of ['prefer-hardware', 'no-preference']) for (const codec of cands) {
    const c = { codec, width: w, height: h, bitrate: Math.round(bitrate), framerate: fps, hardwareAcceleration: hw, avc: { format: 'avc' } };
    try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) { cfg = c; break outer; } } catch (e) { }
  }
  if (!cfg) throw new Error('Bu tarayıcı bu çözünürlükte H.264 kodlayamıyor. Daha düşük çözünürlük dene.');
  const hasAudio = soundSegs().length > 0;
  const ac = hasAudio ? await pickAudioCodec() : null; if (hasAudio && !ac) exWarn = NOAUDIO;
  // the file is written out in 16 MB pieces as it is made, so even 10+ minute videos don't fill memory
  let head = null, size = 0; const parts = [];
  // with a file handle the pieces go straight to disk instead
  const ws = fh ? await fh.createWritable() : null;
  const drop = async () => { if (ws) { try { await ws.abort(); } catch (e) { } } };
  const target = ws ? new Mp4Muxer.FileSystemWritableFileStreamTarget(ws, { chunkSize: 2 ** 24 }) : new Mp4Muxer.StreamTarget({ chunked: true, chunkSize: 2 ** 24, onData: (data, pos) => {
    if (pos < size) { if (head && pos + data.byteLength <= head.byteLength) head.set(data, pos); return; }
    if (pos === 0) head = data.slice(); else parts.push(new Blob([data])); size = pos + data.byteLength;
  } });
  const muxer = new Mp4Muxer.Muxer({ target, video: { codec: 'avc', width: w, height: h, frameRate: fps }, audio: ac ? { codec: ac.mux, numberOfChannels: 2, sampleRate: 48000 } : undefined, fastStart: false, firstTimestampBehavior: 'offset' });
  let err = null;
  const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: e => { err = e; } });
  enc.configure(cfg);
  const aenc = ac ? new AudioEncoder({ output: (ch, meta) => muxer.addAudioChunk(ch, meta), error: e => { err = e; } }) : null;
  if (aenc) aenc.configure(ac.cfg);
  const SR = 48000, ACH = SR / 2; let aPos = 0; const totalA = Math.round(P.duration * SR); const lim = makeLimiter(SR);
  const pushAudio = upTo => { if (!aenc) return; while (aPos < Math.min(totalA, upTo)) { const n = Math.min(ACH, totalA - aPos); const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(aPos / SR * 1e6), data: lim(aPos / SR, n) }); aenc.encode(ad); ad.close(); aPos += n; } };
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { alpha: false });
  const N = Math.max(1, Math.round(P.duration * fps)), s = w / W();
  LCX.key = null; LCX.fkey = null;
  for (let i = 0; i < N; i++) {
    if (signal.aborted) { vidSeekMode = false; try { enc.close(); aenc?.close(); } catch (e) { } await drop(); return null; } if (err) { vidSeekMode = false; await drop(); throw err; }
    vidSeekMode = true; await seekVideos(i / fps);
    g.setTransform(s, 0, 0, s, 0, 0); render(g, W(), H(), i / fps, { compose: true });
    const fr = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(fr, { keyFrame: i % (fps * 2) === 0 }); fr.close();
    pushAudio(Math.round((i + 1) / fps * SR) + SR);
    while (enc.encodeQueueSize > 8) await waitQ(enc); while (aenc && aenc.encodeQueueSize > 8) await waitQ(aenc);
    if (i % 4 === 0) { onp(i / N); await yieldNow(); }
  }
  vidSeekMode = false;
  pushAudio(totalA);
  await enc.flush(); if (aenc) await aenc.flush(); if (err) { await drop(); throw err; } muxer.finalize(); enc.close(); aenc?.close();
  if (ws) { await ws.close(); onp(1); return await fh.getFile(); }   // the saved file itself, read from disk for the preview
  onp(1);
  return new Blob([head || new Uint8Array(0), ...parts], { type: 'video/mp4' });
}
async function recordWebM(w, h, fps, signal, onp) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const s = w / W();
  const stream = c.captureStream(fps);
  let ac = null, nodes = [];
  if (hasSound()) {
    try { ac = new AudioContext(); await ac.resume(); if (ac.state !== 'running') throw 0; const dest = ac.createMediaStreamDestination(); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t)); ac._dest = dest; }
    catch (e) { try { ac?.close(); } catch (er) { } ac = null; exWarn = NOAUDIO; }
  }
  const mime = (ac ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['video/webm;codecs=vp9', 'video/webm', 'video/mp4']).find(m => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 12e6 }); const chunks = []; rec.ondataavailable = e => chunks.push(e.data);
  const done = new Promise(r => rec.onstop = r); rec.start(250);
  const a0 = ac ? ac.currentTime + .15 : 0, p0 = performance.now() + 150;
  if (ac) nodes = scheduleAudio(ac, ac._dest, 0, a0);
  const clock = () => ac ? ac.currentTime - a0 : (performance.now() - p0) / 1000; liveRec = true;
  await new Promise(res => { const step = () => { const t = Math.max(0, clock()); if (signal.aborted || t > P.duration) { res(); return; } g.setTransform(s, 0, 0, s, 0, 0); render(g, W(), H(), t, { compose: true }); onp(t / P.duration); requestAnimationFrame(step); }; step(); });
  liveRec = false; rec.stop(); await done; for (const n of nodes) { try { n.stop(); } catch (e) { } } try { ac?.close(); } catch (e) { }
  if (signal.aborted) return null; return new Blob(chunks, { type: (rec.mimeType || mime || 'video/webm').split(';')[0] });
}

// ---------- AI ----------
$('#bAI').onclick = () => { $('#aiMsg').textContent = ''; $('#mAI').hidden = false; $('#aiText').focus(); };
$('#aiClose').onclick = () => $('#mAI').hidden = true;
let aiBusy = null;
$('#aiGo').onclick = async () => {
  const req = $('#aiText').value.trim(); if (!req || !sampler) return; const add = document.querySelector('input[name=aiMode]:checked').value === 'add';
  if (aiBusy) { aiBusy.abort(); }
  aiBusy = new AbortController(); $('#aiGo').disabled = true; $('#aiMsg').textContent = 'Claude animasyonu kurguluyor… (bu 20-60 saniye sürebilir)';
  const list = b => getBase(b).names.map(c => c.n).join('; ');
  const prompt = `Sen "Pulsar" adlı bir harita animasyon editörü için proje JSON'u üreten bir uzmansın. Kullanıcının isteğini tarihsel ve coğrafi olarak doğru, sinematik bir harita animasyonuna dönüştür. Yalnızca geçerli JSON döndür, açıklama yazma.

ŞEMA
{"name":str,"duration":saniye,"basemap":"modern"|"1914"|"1910","aspect":"16:9","theme":{"preset":"savas"|"modern"|"atlas"|"parsomen"|"gece"},
 "camera":[{"t":sn,"lon":boylam,"lat":enlem,"zoom":sayı}],
 "items":[...]}
zoom ölçeği (16:9 için): 2 = kıtalar, 3.5 = Avrupa/Orta Doğu, 4.5 = Türkiye, 5.5 = bir bölge (ör. Doğu Anadolu), 6.5 = bir il çevresi.
Her item: {"type":..,"name":str,"start":sn,"end":sn,"fadeIn":sn,"fadeOut":sn, ...türe özel alanlar}
- region: "countries":[ülke adları, aşağıdaki listeden AYNEN],"color":"#rrggbb","pattern":"solid|hatch|cross|dots","opacity":0-1,"glow":bool
- area (serbest bölge, işgal alanı, cephe gerisi vb.): "points":[[lon,lat],... en az 3],"color","pattern","opacity"
- arrow (ordu hareketi): "points":[[lon,lat] başlangıç, ..., uç],"color","width":12-24,"drawTime":sn
- line (cephe hattı, sınır, rota): "points":[[lon,lat],...],"color","width":2-5,"dashed":bool,"drawTime":sn,"outline":bool
- label: "text","lon","lat","style":"city|region|pill|plain","side":"r|l|t|b","size":24-60,"color"
- marker: "lon","lat","kind":"flash|pulse|dot","color","size":50-90  (flash ≈1.5 sn sürsün)
- text: "style":"title|caption|date|plain","text","sub"(yalnız title),"x":0-1,"y":0-1,"size","color","accent","anim":"fade|rise|type". Konumlar: title x .5 y .22 size 110; caption x .5 y .88 size 40; date x .963 y .13 size 84.
- legend: "x":.03,"y":.05,"size":28,"entries":[{"color","pattern","label"}]
- portrait (komutan / önemli kişi, sekizgen fotoğraf haritadaki noktasından yükselir; resmi kullanıcı ekler): "text":isim,"sub":rütbe/görev,"lon","lat","size":200-280,"ox":-300..300,"oy":-350..-150 (sekizgenin noktaya göre yeri),"flag":"b:osmanli|b:turkiye|b:rus|b:almanimp|b:avusturya|b:ingiltere|b:fransa|b:italya|b:yunan|b:bulgar|b:sirp|b:iran|b:ermeni|b:abd" 
- ship (savaş gemisi, denizde 3D model, üstünde bayrak rozeti): "lon","lat" (denizde),"kind":"zirhli|kruvazor|muhrip|denizalti","flag":"b:osmanli|b:rus|b:ingiltere|…","text":gemi adı,"size":90-180,"heading":derece (0 kuzey, 90 doğu). Hareket için "keys":[{"t":sn,"lon","lat"},...]; gemi gittiği yöne kendiliğinden döner ve iz bırakır.
- army (ordu jetonu, haritaya yatık bayrak): "lon","lat","flag":"b:osmanli|b:rus|…","text":ordu adı,"size":40-90. Hareket için "keys":[{"t":sn,"lon","lat"},...]. portrait için de "keys" kullanılabilir.
- fx: "kind":"explosion|fire|gunfire","lon","lat" (gunfire: ateş edenin yeri; "tlon","tlat" hedef; "weapon":"mg|rifle"),"size":60-250,"amount":adet,"repeat":sn
- effect: "kind":"snow|snowcalm|blizzard|rain|dim|flash|sepia|relief","amount":0-1  (relief = fiziki harita kabartmasını o süre boyunca gösterir)
- area ve line için hareketli cephe: "shapes":[{"t":sn,"points":[[lon,lat],...]}, ...] — her karede AYNI sayıda nokta kullan; şekil kareler arasında akarak değişir (ör. işgal alanının genişlemesi, cephe hattının ilerlemesi). Fade yerine bunu tercih et.
- theme'e fiziki harita için "relief":"shade"|"color","reliefOpacity":0-1,"reliefTop":true eklenebilir.
KURALLAR: Katmanlar listedeki sırayla çizilir (istersen her öğeye "track":0,1,2… verebilirsin; büyük olan öndedir); önce region/area, sonra line/arrow/marker/label, en son text/legend/effect. Her sahne için bir tarih ("date") ve bir altyazı ("caption") koy, ardışık olsunlar. Başta başlık, sonda kapanış olsun. Kamera kareleri sahnelere göre yakınlaşıp uzaklaşsın. Okları gerçek güzergâhlara göre çiz. Renkler: taraf başına bir ana renk; Osmanlı/Türk tarafı için #962620 civarı kırmızı iyi durur. Metinler Türkçe. Ülke listede yoksa area kullan. 1912 öncesi konular (Balkan Savaşları ve Trablusgarp Savaşı öncesi, 1908-1912 arası) için basemap "1910", 1912 sonrası ve Birinci Dünya Savaşı için "1914", güncel konular için "modern" seç.
${add ? `MEVCUT PROJE: basemap ${P.basemap}, süre ${P.duration} sn. Sadece eklenecek "items" ve gerekirse "camera" döndür; zamanları 0-${P.duration} aralığında tut.` : ''}
ÜLKE ADLARI (basemap "1914"): ${list('h1914')}
ÜLKE ADLARI (basemap "1910"): ${list('h1910')}
ÜLKE ADLARI (basemap "modern"): ${list('modern')}

KULLANICININ İSTEĞİ: ${req}`;
  try {
    const out = await sampler.json(prompt, { signal: aiBusy.signal, modelTier: 'complex', cache: false });
    const res = typeof out === 'string' ? JSON.parse(out) : out;
    let miss = [];
    const clean = (items, bmKey) => (items || []).filter(i => TYPES[i?.type]).map(i => { if (i.type === 'region') { const bb = getBase(bmKey); const ok = (i.countries || []).filter(n => bb.byName.has(n)); miss.push(...(i.countries || []).filter(n => !bb.byName.has(n))); i.countries = ok; } delete i.id; return i; });
    if (add) {
      for (const raw of clean(res.items, isHist(P.basemap) ? 'h' + P.basemap : 'modern')) P.items.push(fixItem(raw));
      for (const k of res.camera || []) if (isFinite(k.t)) P.camera.push({ t: clamp(+k.t, 0, P.duration), lon: +k.lon, lat: +k.lat, zoom: +k.zoom, ease: 'smooth' });
      sortCam(); refreshAll(); commit();
    } else {
      const bm = isHist(res.basemap) ? 'h' + res.basemap : 'modern'; res.items = clean(res.items, bm); await loadProject(res, false);
    }
    $('#aiMsg').textContent = 'Hazır. Oynatıp kontrol et; her katmanı istediğin gibi düzenleyebilirsin.' + (miss.length ? ` Haritada bulunamayan adlar atlandı: ${[...new Set(miss)].slice(0, 6).join(', ')}.` : '');
    setTimeout(() => { $('#mAI').hidden = true; }, 1800);
  } catch (err) {
    $('#aiMsg').textContent = err?.name === 'AbortError' ? 'İptal edildi.' : err?.code === 'rate_limited' ? 'Şu an çok fazla istek var, biraz sonra tekrar dene.' : 'Oluşturulamadı: ' + (err?.message || err?.code || err);
  }
  $('#aiGo').disabled = false; aiBusy = null;
};

// files in the browser's media store that neither the open project nor the backup uses are deleted
async function gcMedia() {
  try {
    const keep = mediaRefs(P), bk = await idbGet('kv', 'project-backup');
    if (bk) { try { for (const id of mediaRefs(JSON.parse(bk))) keep.add(id); } catch (e) { } }
    const db = await idb(), keys = await new Promise((res, rej) => { const r = db.transaction('media').objectStore('media').getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const drop = keys.filter(k => !keep.has(k)); if (!drop.length) return;
    await new Promise((res, rej) => { const tx = db.transaction('media', 'readwrite'), st = tx.objectStore('media'); for (const k of drop) st.delete(k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  } catch (e) { }
}
// ---------- boot ----------
new ResizeObserver(fit).observe($('#stage'));
(async () => {
  try {
    const [c, l, h, ex] = [await getJSON('countries-50m.json', 'Günümüz haritası'), await getJSON('land-50m.json', 'Kıyı çizgileri'), await getJSON('world-1914.json', '1914 haritası'), await getJSON('world-1910.json', '1910 haritası')];
    DATA.topos = { modern: mkTopo(c, 'countries') };
    const lf = topojson.feature(l, l.objects.land); DATA.land = lf.type === 'FeatureCollection' ? { type: 'GeometryCollection', geometries: lf.features.map(f => f.geometry) } : lf.geometry;
    DATA.topos['1914'] = mkTopo(h, 'c'); DATA.topos['1910'] = mkTopo(ex, 'c');
    DATA.grat = d3.geoGraticule().step([10, 10])();
    const lg = DATA.land.type === 'GeometryCollection' ? DATA.land.geometries : [DATA.land];
    DATA.landParts = lg.flatMap(g => g.type === 'MultiPolygon' ? g.coordinates.map(c => ({ type: 'Polygon', coordinates: c })) : [g]).map(g => ({ g, b: d3.geoBounds(g) }));
    let saved = null; try { saved = JSON.parse((await idbGet('kv', 'project')) || localStorage.getItem('harita-studyo-proje') || 'null'); } catch (e) { }
    await loadProject(saved && saved.items ? saved : await getJSON('ornek-kafkas.json', 'Örnek proje'));
    $('#loader').remove(); $('#tip').textContent = 'Hazır. Oynat’a bas ya da bir araç seç.'; gcMedia(); setTimeout(loadHi, 300);
    fit(); requestAnimationFrame(tick);
    document.fonts.ready.then(() => { dirty = true; });
    Promise.all(FONTS.map(f => document.fonts.load(`700 20px "${f}"`).catch(() => { }))).then(() => { dirty = true; });
  } catch (err) { $('#ldText').textContent = 'Harita verisi yüklenemedi: ' + err.message; }
  if (window.__OFFLINE) downloads = { save: async ({ filename, data }) => { const blob = data instanceof Blob ? data : new Blob([data]); const u = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = u; el.download = filename; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' }; } };
  else try { downloads = await window.claude?.use?.('downloads') || null; } catch (e) { downloads = null; }
loadFxSounds();
})();
(async () => { if (window.__OFFLINE) return; try { sampler = await window.claude?.use?.('sample') || null; } catch (e) { sampler = null; } if (sampler) $('#bAI').hidden = false; })();
// dil değişince paneller, zaman çizelgesi ve harita yeniden çizilsin
window.addEventListener('pulsar:lang', () => { try { if (P) { buildProps(); buildTimeline(); updKeybar(); } } catch (e) { } dirty = true; });
}
