// engine.js: the paper-film engine (v4: shadow lift, colour back, holes cut out). Plain ES module, no libraries.
//   PF.loadFonts(base)                 load the page's own fonts (await before build)
//   PF.prepare(photos, opts)           -> film (BEFORE phase can draw at once)
//   await film.build(onProgress)       makes every paper piece once
//   film.draw(ctx, t)                  pure: same t -> same frame. t from -2 to 14 s
//   film.cues, film.duration, film.memoryMB(), film.dispose()
//   PF.thumb(src, size)                a tray picture: the cut-out on cream paper (or the photo)
// A photo source: { canvas, w, h, focus, label, date, cut, useCut } (cut comes from cutout.js).
// Units: the frame is 1080 x 1920 units, origin in the middle. A piece is drawn
// once into its own canvas at `scale` x its size (scale 1 = 1080p, 2 = 4K).

const INK = '#1B1A17', CREAM = '#EFE6D2', RED = '#C8372D', GREEN = '#2F6B45', MUSTARD = '#E2B23A';
const PAPER_W = '#FBF8F1', KRAFT = '#B9936A', NIGHT = '#151411';
const F = 1000; // focal length: z = 1000 is drawn at size 1 when the camera is at z = 0
const UW = 1080, UH = 1920;
export const DURATION = 14;
export const TITLE_MAX = 22;
// Instagram's caption covers the bottom and its buttons the right edge: words and faces stay above y 1500,
// words stay left of x 940 (screen units from the middle of the frame: 540 and 400)
const SAFE_Y = 1500 - UH / 2, SAFE_X = 940 - UW / 2;
const SERIF = '"PF Serif", Georgia, serif', SANS = '"PF Sans", Arial, sans-serif', SANSB = '"PF Sans Bold", Arial, sans-serif';

// ------------------------------------------------------------------ fonts
export async function loadFonts(base = 'fonts/') {
  const list = [
    ['PF Serif', 'InstrumentSerif-Regular.ttf'],
    ['PF Serif Italic', 'InstrumentSerif-Italic.ttf'],
    ['PF Sans', 'InstrumentSans-Regular.ttf'],
    ['PF Sans Bold', 'InstrumentSans-Bold.ttf'],
  ];
  await Promise.all(list.map(async ([fam, file]) => {
    const ff = new FontFace(fam, `url(${base}${file})`);
    await ff.load(); document.fonts.add(ff);
  }));
  await document.fonts.load('100px "PF Serif"');
  await document.fonts.load('100px "PF Sans Bold"');
  await document.fonts.load('100px "PF Sans"');
}

// ------------------------------------------------------------------ random + maths
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function h32(a, b, c) {
  let h = 0x9e3779b9 ^ Math.imul(a | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (b | 0), 0x85ebca6b); h ^= h >>> 13;
  h = Math.imul(h ^ (c | 0), 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h, 0x165667b1); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, p) => a + (b - a) * p;
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeIn = (p) => p * p * p;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const step12 = (t) => Math.floor(t * 12 + 1e-6) / 12;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ canvases
function newCanvas(w, h, reg) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  if (reg) reg.add(c);
  return c;
}
function freePiece(p, reg) { if (!p) return; freeCanvas(p.c, reg); if (p.sh) freeCanvas(p.sh, reg); }
function freeCanvas(c, reg) { if (!c) return; if (reg) reg.delete(c); c.width = 0; c.height = 0; }
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// crop window (aspect w:h) in the photo, keeping the focus point at (0.5, fy) of the crop
function cropFor(src, w, h, focus, zoom = 1, fy = 0.42) {
  const sa = src.w / src.h, a = w / h;
  let sw, sh;
  if (sa > a) { sh = src.h; sw = sh * a; } else { sw = src.w; sh = sw / a; }
  sw /= zoom; sh /= zoom;
  let sx = focus.x * src.w - sw / 2, sy = focus.y * src.h - sh * fy;
  sx = clamp(sx, 0, src.w - sw); sy = clamp(sy, 0, src.h - sh);
  return { sx, sy, sw, sh };
}

// torn edge polygon around the rect (x, y, w, h)
function tornRect(x, y, w, h, rnd, amp, stepU) {
  const pts = [];
  let lf = 0;
  const edge = (x0, y0, x1, y1, nx, ny) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.round(len / stepU));
    for (let i = 0; i < n; i++) {
      const p = i / n; lf = lf * 0.82 + (rnd() - 0.5) * 0.7;
      const off = amp * (lf + (rnd() - 0.5) * 0.8);
      pts.push(x0 + (x1 - x0) * p + nx * off, y0 + (y1 - y0) * p + ny * off);
    }
  };
  edge(x, y, x + w, y, 0, -1); edge(x + w, y, x + w, y + h, 1, 0);
  edge(x + w, y + h, x, y + h, 0, 1); edge(x, y + h, x, y, -1, 0);
  return pts;
}
function tornCircle(cx, cy, R, rnd, amp, stepU) {
  const pts = [], n = Math.max(24, Math.round((2 * Math.PI * R) / stepU)); let lf = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI; lf = lf * 0.82 + (rnd() - 0.5) * 0.7;
    const r = R + amp * (lf + (rnd() - 0.5) * 0.8);
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}
function polyPath(x, pts) { x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); }

// polygon [x, y, ...] clipped to a rect (Sutherland-Hodgman)
function clipPolyRect(p, r) {
  const edges = [(x, y) => x >= r.x0, (x, y) => x <= r.x1, (x, y) => y >= r.y0, (x, y) => y <= r.y1];
  const cutAt = [
    (ax, ay, bx, by) => [r.x0, ay + ((by - ay) * (r.x0 - ax)) / (bx - ax)],
    (ax, ay, bx, by) => [r.x1, ay + ((by - ay) * (r.x1 - ax)) / (bx - ax)],
    (ax, ay, bx, by) => [ax + ((bx - ax) * (r.y0 - ay)) / (by - ay), r.y0],
    (ax, ay, bx, by) => [ax + ((bx - ax) * (r.y1 - ay)) / (by - ay), r.y1],
  ];
  let out = Array.from(p);
  for (let e = 0; e < 4 && out.length >= 6; e++) {
    const inp = out; out = [];
    const n = inp.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = inp[i * 2], ay = inp[i * 2 + 1], j = (i + n - 1) % n, px = inp[j * 2], py = inp[j * 2 + 1];
      const ain = edges[e](ax, ay), pin = edges[e](px, py);
      if (ain) { if (!pin) out.push(...cutAt[e](px, py, ax, ay)); out.push(ax, ay); }
      else if (pin) out.push(...cutAt[e](px, py, ax, ay));
    }
  }
  return out;
}
function polyArea(p) { let a = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } return a / 2; }
// push every vertex out along its corner normal by d (a hand-drawn line around the shape)
function offsetPoly(p, d) {
  const n = p.length / 2, s = polyArea(p) > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let e1x = p[i * 2] - p[a * 2], e1y = p[i * 2 + 1] - p[a * 2 + 1], e2x = p[b * 2] - p[i * 2], e2y = p[b * 2 + 1] - p[i * 2 + 1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1; e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    let nx = (e1y + e2y), ny = -(e1x + e2x); const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const cosh = Math.max(0.5, nx * e1y - ny * e1x === 0 ? 1 : Math.abs(nx * e1y + ny * -e1x));
    out.push(p[i * 2] + s * nx * d / cosh, p[i * 2 + 1] + s * ny * d / cosh);
  }
  return out;
}

// ------------------------------------------------------------------ shadow lift
// Once per photo, before any look: opens the dark parts (a face under a hat against the sun), leaves bright parts alone.
//   bl = blurred brightness (sigma 3.5% of the long side), t = smoothstep(0.10, 0.50, bl), g = 0.42 + 0.58 t,
//   out = in^g, then a little colour back in the lifted parts (x 1 + 0.25 (1 - t))
export function shadowLift(c) {
  const W = c.width, H = c.height, x = c.getContext('2d', { willReadFrequently: true });
  const sw = Math.max(8, Math.round(W / 8)), sh = Math.max(8, Math.round(H / 8)), n = sw * sh;
  const small = newCanvas(sw, sh), sx = small.getContext('2d', { willReadFrequently: true });
  sx.imageSmoothingQuality = 'high'; sx.drawImage(c, 0, 0, sw, sh);
  const sd = sx.getImageData(0, 0, sw, sh).data; let a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = (0.299 * sd[i * 4] + 0.587 * sd[i * 4 + 1] + 0.114 * sd[i * 4 + 2]) / 255;
  small.width = small.height = 0;
  const sig = Math.max(sw, sh) * 0.035, br = Math.max(1, Math.round((Math.sqrt(4 * sig * sig + 1) - 1) / 2)), d1 = 2 * br + 1;
  const box = (src, dst, cnt, len, stepI, stepL) => { // one box pass along lines, edges held
    for (let l = 0; l < cnt; l++) {
      const o = l * stepL; let sum = 0; const at = (i) => src[o + (i < 0 ? 0 : i >= len ? len - 1 : i) * stepI];
      for (let i = -br; i <= br; i++) sum += at(i);
      for (let i = 0; i < len; i++) { dst[o + i * stepI] = sum / d1; sum += at(i + br + 1) - at(i - br); }
    }
  };
  for (let k = 0; k < 3; k++) { box(a, b, sh, sw, 1, sw); box(b, a, sw, sh, sw, 1); }
  const NL = 128, pow = new Float32Array(NL * 256), col = new Float32Array(NL), lev = new Float32Array(n); let any = false;
  for (let k = 0; k < NL; k++) { const t = k / (NL - 1), g = 0.42 + 0.58 * t; col[k] = 1 + 0.25 * (1 - t); for (let v = 0; v < 256; v++) pow[k * 256 + v] = 255 * Math.pow(v / 255, g); }
  for (let i = 0; i < n; i++) { const q = clamp((a[i] - 0.10) / 0.40), t = q * q * (3 - 2 * q); lev[i] = t * (NL - 1); if (t < 0.995) any = true; }
  if (!any) return c; // a bright photo: nothing to open
  const xi = new Int32Array(W), xf = new Float32Array(W);
  for (let i = 0; i < W; i++) { const u = clamp(((i + 0.5) * sw) / W - 0.5, 0, sw - 1); xi[i] = Math.min(sw - 2, u | 0); xf[i] = u - xi[i]; }
  for (let y0 = 0; y0 < H; y0 += 256) { // in bands, to keep memory low on a phone
    const bh = Math.min(256, H - y0), img = x.getImageData(0, y0, W, bh), d = img.data;
    for (let y = 0, p = 0; y < bh; y++) {
      const v = clamp(((y0 + y + 0.5) * sh) / H - 0.5, 0, sh - 1), yi = Math.min(sh - 2, v | 0), yf = v - yi, r0 = yi * sw, r1 = r0 + sw;
      for (let i = 0; i < W; i++, p += 4) {
        const k = xi[i], f = xf[i], t0 = lev[r0 + k] + (lev[r0 + k + 1] - lev[r0 + k]) * f, t1 = lev[r1 + k] + (lev[r1 + k + 1] - lev[r1 + k]) * f;
        const q = (t0 + (t1 - t0) * yf + 0.5) | 0; if (q >= NL - 1) continue;
        const o = q * 256, R = pow[o + d[p]], G = pow[o + d[p + 1]], B = pow[o + d[p + 2]], m = (R + G + B) / 3, c1 = col[q];
        d[p] = m + (R - m) * c1; d[p + 1] = m + (G - m) * c1; d[p + 2] = m + (B - m) * c1;
      }
    }
    x.putImageData(img, 0, y0);
  }
  return c;
}

// ------------------------------------------------------------------ looks
function lumGrid(src, crop, gw, gh, reg, auto = false) {
  const c = newCanvas(gw, gh, reg), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src.canvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, gw, gh);
  const d = x.getImageData(0, 0, gw, gh).data, L = new Float32Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    const l = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    L[i] = Math.pow(clamp((l - 0.07) / 0.82), 1.05);
  }
  freeCanvas(c, reg);
  if (auto) { // stretch the tones (3%..97%) so a face in shadow still reads as dots
    const srt = Float32Array.from(L).sort(), lo = srt[Math.floor(srt.length * 0.03)], hi = srt[Math.floor(srt.length * 0.97)];
    if (hi - lo > 0.05) for (let i = 0; i < L.length; i++) L[i] = Math.pow(clamp((L[i] - lo) / (hi - lo)), 0.8);
  }
  return { L, gw, gh };
}
function sampleLum(g, u, v) { // u, v in 0..1
  const x = clamp(u * g.gw - 0.5, 0, g.gw - 1), y = clamp(v * g.gh - 0.5, 0, g.gh - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(g.gw - 1, x0 + 1), y1 = Math.min(g.gh - 1, y0 + 1);
  const fx = x - x0, fy = y - y0, L = g.L;
  return lerp(lerp(L[y0 * g.gw + x0], L[y0 * g.gw + x1], fx), lerp(L[y1 * g.gw + x0], L[y1 * g.gw + x1], fx), fy);
}
// halftone dots for a w x h area (units): returns Float32Array [x, y, r, ...]
function halftoneDots(g, w, h, spacing, angle = 45 * DEG, circle = false) {
  const out = [], ca = Math.cos(angle), sa = Math.sin(angle), cx = w / 2, cy = h / 2;
  const n = Math.ceil(Math.hypot(w, h) / spacing / 2) + 1, R = Math.min(w, h) / 2;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const px = cx + (i * ca - j * sa) * spacing, py = cy + (i * sa + j * ca) * spacing;
    if (px < -spacing || py < -spacing || px > w + spacing || py > h + spacing) continue;
    if (circle && Math.hypot(px - cx, py - cy) > R + spacing) continue;
    const L = sampleLum(g, px / w, py / h), r = spacing * 0.5 * Math.sqrt(1 - L) * 1.22;
    if (r < 0.35) continue;
    out.push(px, py, r);
  }
  return new Float32Array(out);
}
function fillDots(x, dots, color, ox = 0, oy = 0) {
  x.fillStyle = color; x.beginPath();
  for (let i = 0; i < dots.length; i += 3) { const px = dots[i] + ox, py = dots[i + 1] + oy, r = dots[i + 2]; x.moveTo(px + r, py); x.arc(px, py, r, 0, 2 * Math.PI); }
  x.fill();
}
const HALF = { halftone: [INK, '#F3EBD8'], 'halftone-red': [RED, '#F6EEDC'], 'halftone-green': [GREEN, '#EFE9D6'] };
// inside a sticker the lightest tone is a pale tint, clearly darker than the white rim (a white shirt stays part of it)
export const STICKER = { inset: 0.004 };
const TINT = { halftone: '#DACDB2', 'halftone-red': '#F0CBB6', 'halftone-green': '#CBDABD', 'duo-red': '#F0C6B2', 'duo-green': '#C6D9BE' };
// photo look into a new canvas of w x h units at r px/unit
function lookCanvas(src, crop, w, h, r, look, reg, spacing = 9, sticker = false) {
  const pw = Math.max(2, Math.round(w * r)), ph = Math.max(2, Math.round(h * r));
  const c = newCanvas(pw, ph, reg), x = c.getContext('2d', { willReadFrequently: true });
  if (HALF[look]) {
    const g = lumGrid(src, crop, Math.ceil((w / spacing) * 2), Math.ceil((h / spacing) * 2), reg, true);
    if (sticker) for (let i = 0; i < g.L.length; i++) g.L[i] = Math.min(g.L[i], 0.94); // small dots stay on the lightest parts
    x.scale(r, r); x.fillStyle = sticker ? TINT[look] : HALF[look][1]; x.fillRect(0, 0, w, h);
    fillDots(x, halftoneDots(g, w, h, spacing), HALF[look][0]);
    return c;
  }
  x.imageSmoothingQuality = 'high';
  x.drawImage(src.canvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, pw, ph);
  const img = x.getImageData(0, 0, pw, ph), d = img.data;
  let pal = null;
  if (look === 'duo-red') pal = [hexRGB('#2A0E0B'), hexRGB(RED), hexRGB(sticker ? TINT[look] : '#F4E9D4')];
  if (look === 'duo-green') pal = [hexRGB('#0E2216'), hexRGB(GREEN), hexRGB(sticker ? TINT[look] : '#EFE9D2')];
  const ink = [27, 26, 23], pw8 = sticker ? [240, 231, 213] : [250, 244, 230]; // a white shirt stays darker than the sticker's rim
  for (let i = 0; i < d.length; i += 4) {
    let R = d[i], G = d[i + 1], B = d[i + 2];
    const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    if (pal) {
      let v = clamp((l / 255 - 0.06) / 0.86); if (sticker) v = Math.pow(v, 0.78); v = v * v * (3 - 2 * v); // sticker: open the middle tones, where faces sit
      const a = v < 0.5 ? pal[0] : pal[1], b = v < 0.5 ? pal[1] : pal[2], p = v < 0.5 ? v * 2 : (v - 0.5) * 2;
      d[i] = a[0] + (b[0] - a[0]) * p; d[i + 1] = a[1] + (b[1] - a[1]) * p; d[i + 2] = a[2] + (b[2] - a[2]) * p;
    } else { // print look: a little less colour, more contrast, ink blacks, paper whites
      R = l + (R - l) * 0.94; G = l + (G - l) * 0.94; B = l + (B - l) * 0.88;
      R = (R - 128) * 1.08 + 132; G = (G - 128) * 1.08 + 128; B = (B - 128) * 1.08 + 122;
      d[i] = ink[0] + (pw8[0] - ink[0]) * clamp(R / 255);
      d[i + 1] = ink[1] + (pw8[1] - ink[1]) * clamp(G / 255);
      d[i + 2] = ink[2] + (pw8[2] - ink[2]) * clamp(B / 255);
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}

// ------------------------------------------------------------------ pieces
// A piece: { c, w, h, pad } drawn centred; a sticker also has { sh, spad } (its own soft shadow).
function makePiece(o, reg) {
  const { w, h, r } = o, pad = o.pad ?? 34, rnd = mulberry(o.seed || 1);
  const rim = o.rim ?? 9, shape = o.shape || 'rect';
  const c = newCanvas((w + 2 * pad) * r, (h + 2 * pad) * r, reg), x = c.getContext('2d');
  x.scale(r, r); x.translate(pad, pad);
  const sh = o.shadow === undefined ? { blur: 16, oy: 7, a: 0.34 } : o.shadow;
  let inner;
  if (shape === 'circle') {
    const R = w / 2;
    const outer = tornCircle(R, R, R + rim, rnd, 3.2, 5); inner = tornCircle(R, R, R, rnd, 1.6, 4);
    x.save(); if (sh) { x.shadowColor = `rgba(25,18,10,${sh.a})`; x.shadowBlur = sh.blur * r; x.shadowOffsetY = sh.oy * r; }
    x.fillStyle = o.rimColor || PAPER_W; polyPath(x, outer); x.fill(); x.restore();
  } else if (shape === 'stamp') {
    const m = 20, hole = 7.5, gap = 22;
    const t = newCanvas((w + 2) * r, (h + 2) * r), tx = t.getContext('2d'); tx.scale(r, r);
    tx.fillStyle = PAPER_W; tx.fillRect(1, 1, w, h);
    tx.globalCompositeOperation = 'destination-out'; tx.beginPath();
    for (let px = 1 + gap / 2; px < w; px += gap) { tx.moveTo(px + hole, 1); tx.arc(px, 1, hole, 0, 7); tx.moveTo(px + hole, h + 1); tx.arc(px, h + 1, hole, 0, 7); }
    for (let py = 1 + gap / 2; py < h; py += gap) { tx.moveTo(1 + hole, py); tx.arc(1, py, hole, 0, 7); tx.moveTo(w + 1 + hole, py); tx.arc(w + 1, py, hole, 0, 7); }
    tx.fill();
    x.save(); if (sh) { x.shadowColor = `rgba(25,18,10,${sh.a})`; x.shadowBlur = sh.blur * r; x.shadowOffsetY = sh.oy * r; }
    x.drawImage(t, -1, -1, w + 2, h + 2); x.restore(); t.width = t.height = 0;
    inner = [m, m, w - m, m, w - m, h - m, m, h - m];
  } else {
    const outer = rim > 0 ? tornRect(-rim, -rim, w + 2 * rim, h + 2 * rim, rnd, 3.4, 5) : tornRect(0, 0, w, h, rnd, o.amp ?? 2.6, 5);
    inner = rim > 0 ? tornRect(0, 0, w, h, rnd, 1.5, 4) : outer;
    x.save(); if (sh) { x.shadowColor = `rgba(25,18,10,${sh.a})`; x.shadowBlur = sh.blur * r; x.shadowOffsetY = sh.oy * r; }
    x.fillStyle = rim > 0 ? (o.rimColor || PAPER_W) : (o.fill || PAPER_W); polyPath(x, outer); x.fill(); x.restore();
    if (rim > 0) { // paper fibres on the torn rim
      x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1.1; x.beginPath();
      for (let i = 0; i < outer.length; i += 2) if (rnd() < 0.35) { const a = rnd() * 7; x.moveTo(outer[i], outer[i + 1]); x.lineTo(outer[i] + Math.cos(a) * 4, outer[i + 1] + Math.sin(a) * 4); }
      x.stroke();
    }
  }
  x.save(); polyPath(x, inner); x.clip();
  if (o.fill && rim > 0) { x.fillStyle = o.fill; x.fillRect(-5, -5, w + 10, h + 10); }
  if (o.draw) o.draw(x, w, h);
  x.restore();
  return { c, w, h, pad };
}
function photoPiece(src, o, reg) {
  const crop = o.crop || cropFor(src, o.w, o.h, src.focus, o.zoom || 1, o.fy);
  const lc = lookCanvas(src, crop, o.w, o.h, o.r, o.look || 'color', reg, o.spacing);
  const p = makePiece({ ...o, draw: (x, w, h) => { x.drawImage(lc, 0, 0, w, h); if (o.after) o.after(x, w, h); } }, reg);
  freeCanvas(lc, reg);
  p.crop = crop;
  return p;
}
function fitFont(x, text, font, size, maxW) {
  let s = size; x.font = `${s}px ${font}`;
  while (s > 20 && x.measureText(text).width > maxW) { s -= 2; x.font = `${s}px ${font}`; }
  return s;
}
function wordPiece(text, o, reg) {
  const m = newCanvas(4, 4).getContext('2d');
  const size = fitFont(m, text, o.font || SERIF, o.size, o.maxW || 940);
  const tw = m.measureText(text).width, w = Math.ceil(tw + 2 * (o.padX ?? size * 0.32)), h = Math.ceil(size * (o.hMul ?? 1.12));
  return makePiece({
    w, h, r: o.r, rim: 0, fill: o.bg, seed: o.seed, amp: 2.4, shadow: { blur: 10, oy: 5, a: 0.3 },
    draw: (x) => { x.fillStyle = o.color; x.font = `${size}px ${o.font || SERIF}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(text, w / 2, h * 0.5 + size * (o.baseline ?? 0.3)); },
  }, reg);
}
// a giant word printed straight on the wall: ink, worn, one or two lines, tight box
function bigWordPiece(text, o, reg) {
  const m = newCanvas(4, 4).getContext('2d'), font = o.font || SERIF;
  const fitLines = (lines) => { let s = o.maxSize; for (;;) { m.font = `${s}px ${font}`; if (s <= 40 || lines.every((l) => m.measureText(l).width <= o.maxW)) return s; s -= 4; } };
  let lines = [text], size = fitLines(lines);
  const sp = text.indexOf(' ');
  if (sp > 0 && size < o.maxSize * 0.62) { // two lines read bigger
    let best = sp, bd = 1e9; for (let i = 0; i < text.length; i++) if (text[i] === ' ' && Math.abs(i - text.length / 2) < bd) { bd = Math.abs(i - text.length / 2); best = i; }
    const two = [text.slice(0, best), text.slice(best + 1)], s2 = fitLines(two);
    if (s2 > size * 1.25) { lines = two; size = s2; }
  }
  m.font = `${size}px ${font}`;
  const mets = lines.map((l) => m.measureText(l));
  const asc = Math.max(...mets.map((k) => k.actualBoundingBoxAscent || size * 0.7)), desc = Math.max(...mets.map((k) => k.actualBoundingBoxDescent || 0));
  const lead = size * 0.86, w = Math.ceil(Math.max(...mets.map((k) => k.width)) + size * 0.1), h = Math.ceil(asc + desc + lead * (lines.length - 1) + size * 0.08);
  return makePiece({
    w, h, r: o.r, rim: 0, fill: 'rgba(0,0,0,0)', seed: o.seed, amp: 0.01, shadow: null, pad: 8,
    draw: (x) => {
      x.fillStyle = o.color || INK; x.font = `${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      lines.forEach((l, i) => x.fillText(l, w / 2, asc + size * 0.04 + i * lead));
      speckle(x, w, h, (o.seed || 1) + 7, Math.round((w * h) / 520), 2.0);
    },
  }, reg);
}
function tapePiece(r, seed, reg) {
  const w = 170, h = 50, pad = 10, rnd = mulberry(seed);
  const c = newCanvas((w + 2 * pad) * r, (h + 2 * pad) * r, reg), x = c.getContext('2d');
  x.scale(r, r); x.translate(pad, pad);
  const pts = [];
  for (let i = 0; i <= 6; i++) pts.push(i % 2 ? 6 : 0, (h * i) / 6);
  for (let i = 6; i >= 0; i--) pts.push(i % 2 ? w - 6 : w, (h * i) / 6);
  x.shadowColor = 'rgba(30,20,10,0.18)'; x.shadowBlur = 3 * r; x.shadowOffsetY = 1.5 * r;
  x.fillStyle = 'rgba(234,222,192,0.84)'; polyPath(x, pts); x.fill();
  x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = 1;
  for (let i = 0; i < 9; i++) { const yy = rnd() * h; x.beginPath(); x.moveTo(8, yy); x.lineTo(w - 8, yy + (rnd() - 0.5) * 4); x.stroke(); }
  return { c, w, h, pad };
}
function speckle(x, w, h, seed, n, maxR) { // knock small worn spots out of ink
  const rnd = mulberry(seed); x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath();
  for (let i = 0; i < n; i++) { const px = rnd() * w, py = rnd() * h, r = 0.4 + rnd() * maxR; x.moveTo(px + r, py); x.arc(px, py, r, 0, 7); }
  x.fill(); x.restore();
}
function calendarPiece(year, circles, r, seed, reg) {
  const w = 1150, h = 1650, rnd = mulberry(seed + 3);
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  return makePiece({
    w, h, r, rim: 0, fill: '#FBF7EE', seed, amp: 3, shadow: { blur: 24, oy: 10, a: 0.28 },
    draw: (x) => {
      x.fillStyle = INK; for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(110 + i * 71, 44, 11, 0, 7); x.fill(); } // binding holes
      x.textBaseline = 'alphabetic'; x.textAlign = 'left';
      x.fillStyle = RED; x.font = `230px ${SERIF}`; x.fillText(String(year), 60, 290);
      x.fillStyle = INK; x.fillRect(60, 320, w - 120, 3);
      const cw = (w - 120) / 3, chh = (h - 380) / 4;
      for (let m = 0; m < 12; m++) {
        const ox = 60 + (m % 3) * cw + 14, oy = 360 + Math.floor(m / 3) * chh;
        x.textAlign = 'left'; x.fillStyle = INK; x.font = `27px ${SANSB}`; x.fillText(MONTHS[m], ox, oy + 30);
        const first = new Date(Date.UTC(year, m, 1)).getUTCDay(), days = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
        const cs = (cw - 40) / 7;
        x.font = `17px ${SANSB}`; x.fillStyle = 'rgba(27,26,23,0.55)';
        'SMTWTFS'.split('').forEach((d, i) => x.fillText(d, ox + i * cs + 6, oy + 62));
        x.font = `20px ${SANS}`;
        for (let d = 1; d <= days; d++) {
          const k = first + d - 1, cx = ox + (k % 7) * cs + 6, cy = oy + 92 + Math.floor(k / 7) * 30;
          x.fillStyle = k % 7 === 0 ? RED : INK; x.fillText(String(d), cx, cy);
          if (circles.has(`${m}-${d}`)) { // red marker ring, drawn twice like a pen
            x.strokeStyle = 'rgba(200,55,45,0.85)'; x.lineWidth = 2.6;
            for (let s = 0; s < 2; s++) { x.beginPath(); x.ellipse(cx + 10, cy - 7, 19 + rnd() * 3, 15 + rnd() * 2, (rnd() - 0.5) * 0.5, 0.2 + s, 6.6 + s * 0.3); x.stroke(); }
          }
        }
      }
      speckle(x, w, h, seed + 11, 900, 1.2);
    },
  }, reg);
}
function filmStripPiece(srcs, look, r, seed, reg, fw = 330, fh = 250) {
  const gap = 34, n = srcs.length, w = n * (fw + gap) + gap, h = fh + 120;
  const frames = srcs.map((s) => { const crop = cropFor(s, fw, fh, s.focus, 1, 0.4); return lookCanvas(s, crop, fw, fh, r, look, reg); });
  const p = makePiece({
    w, h, r, rim: 0, fill: '#141311', seed, amp: 2, shadow: { blur: 18, oy: 8, a: 0.5 },
    draw: (x) => {
      x.fillStyle = '#E9E0CC';
      for (let px = 18; px < w - 20; px += 46) { x.fillRect(px, 18, 22, 26); x.fillRect(px, h - 44, 22, 26); }
      frames.forEach((fc, i) => x.drawImage(fc, gap + i * (fw + gap), 60, fw, fh));
      x.fillStyle = 'rgba(233,224,204,0.7)'; x.font = `16px ${SANSB}`;
      for (let i = 0; i < n; i++) x.fillText(`${i + 1}A`, gap + i * (fw + gap) + 4, h - 50);
    },
  }, reg);
  frames.forEach((c) => freeCanvas(c, reg));
  return p;
}
// the red rubber stamp, printed on its own small torn cream label so it reads on any picture
function stampPiece(text, r, seed, reg) {
  const fs = 27, m = newCanvas(4, 4).getContext('2d'); m.font = `${fs}px ${SANSB}`;
  const sw = Math.ceil(m.measureText(text).width + 40), sh = 62, mg = 10, w = sw + 2 * mg, h = sh + 2 * mg;
  return makePiece({
    w, h, r, rim: 0, fill: '#F7F0E0', seed, amp: 2.2, shadow: { blur: 10, oy: 5, a: 0.3 },
    draw: (x) => {
      x.translate(mg, mg);
      x.strokeStyle = RED; x.lineWidth = 3.5; x.strokeRect(3, 3, sw - 6, sh - 6); x.lineWidth = 1.5; x.strokeRect(9, 9, sw - 18, sh - 18);
      x.fillStyle = RED; x.font = `${fs}px ${SANSB}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, sw / 2, sh / 2 + 2);
      x.fillStyle = 'rgba(247,240,224,0.9)'; // worn ink: small paper-coloured specks
      { const rnd = mulberry(seed); x.beginPath(); for (let i = 0; i < 200; i++) { const px = rnd() * sw, py = rnd() * sh, rr = 0.4 + rnd() * 1.3; x.moveTo(px + rr, py); x.arc(px, py, rr, 0, 7); } x.fill(); }
    },
  }, reg);
}
// the plain photo as a print with a straight white border. hole: a sticker whose shape is cut out of it
function printPiece(src, o, reg) {
  const { w, h, r } = o, m = o.m ?? 16;
  const crop = o.crop || cropFor(src, w - 2 * m, h - 2 * m, src.focus, 1, 0.42);
  const p = makePiece({
    w, h, r, rim: 0, fill: '#FFFFFF', seed: o.seed, amp: 0.01, shadow: { blur: 14, oy: 6, a: 0.3 },
    draw: (x) => {
      if (o.look && o.look !== 'plain') { const lc = lookCanvas(src, crop, w - 2 * m, h - 2 * m, r, o.look, reg, o.spacing); x.drawImage(lc, m, m, w - 2 * m, h - 2 * m); freeCanvas(lc, reg); }
      else x.drawImage(src.canvas, crop.sx, crop.sy, crop.sw, crop.sh, m, m, w - 2 * m, h - 2 * m);
      if (o.hole) {
        const st = o.hole, u = (w - 2 * m) / crop.sw;
        const path = () => { x.beginPath(); for (const q of st.polys) { for (let i = 0; i < q.length; i += 2) { const px = (q[i] - crop.sx) * u + m, py = (q[i + 1] - crop.sy) * u + m; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); } };
        x.save(); x.globalCompositeOperation = 'destination-out'; x.lineJoin = 'round'; x.lineWidth = st.rim * 2; path(); x.fill(); x.stroke(); x.restore();
        x.save(); x.lineJoin = 'round'; x.strokeStyle = 'rgba(45,28,16,0.38)'; x.lineWidth = st.rim * 2 + 5; path(); x.stroke();
        x.globalCompositeOperation = 'destination-out'; x.lineWidth = st.rim * 2; path(); x.stroke(); x.fill(); x.restore();
      }
    },
  }, reg);
  p.crop = crop; p.m = m;
  return p;
}
function paperTexture(seed, reg) {
  const w = 540, h = 960, c = newCanvas(w, h, reg), x = c.getContext('2d'), rnd = mulberry(seed);
  const img = x.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) { const v = 128 + (rnd() - 0.5) * 34; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.5; x.strokeStyle = '#fff'; x.lineWidth = 0.6;
  for (let i = 0; i < 700; i++) { const px = rnd() * w, py = rnd() * h, a = rnd() * 7, l = 3 + rnd() * 9; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l, py + Math.sin(a) * l, px + Math.cos(a + 0.6) * l * 1.6, py + Math.sin(a + 0.6) * l * 1.6); x.stroke(); }
  x.strokeStyle = '#000'; x.globalAlpha = 0.25;
  for (let i = 0; i < 300; i++) { const px = rnd() * w, py = rnd() * h, a = rnd() * 7, l = 2 + rnd() * 6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  return c;
}
function grainTile(seed, reg) {
  const n = 256, c = newCanvas(n, n, reg), x = c.getContext('2d'), rnd = mulberry(seed);
  const img = x.createImageData(n, n), d = img.data;
  for (let i = 0; i < n * n; i++) { const v = rnd() < 0.5 ? 0 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = Math.floor(rnd() * 120); }
  x.putImageData(img, 0, 0);
  return c;
}
// a printed halftone sun: big dots in the middle, small at the edge. No rim: it is ink on the paper.
function discPiece(D, color, r, seed, reg, spacing = 15) {
  const pad = 4, c = newCanvas((D + 2 * pad) * r, (D + 2 * pad) * r, reg), x = c.getContext('2d');
  const gw = 64, L = new Float32Array(gw * gw);
  for (let j = 0; j < gw; j++) for (let i = 0; i < gw; i++) { const d = Math.hypot(i + 0.5 - gw / 2, j + 0.5 - gw / 2) / (gw / 2); L[j * gw + i] = clamp(0.02 + 0.8 * Math.pow(d, 2.2)); }
  x.scale(r, r); x.translate(pad, pad);
  x.save(); x.beginPath(); x.arc(D / 2, D / 2, D / 2, 0, 7); x.clip();
  fillDots(x, halftoneDots({ L, gw, gh: gw }, D, D, spacing, 30 * DEG, true), color);
  x.restore(); speckle(x, D, D, seed, Math.round((D * D) / 900), 1.8);
  return { c, w: D, h: D, pad };
}
function groundPiece(w, h, r, seed, reg) { // a torn strip of kraft paper the paper dolls stand on
  return makePiece({ w, h, r, rim: 0, fill: '#C7A274', seed, amp: 5, shadow: { blur: 20, oy: -6, a: 0.32 },
    draw: (x) => { const rnd = mulberry(seed + 5); x.strokeStyle = 'rgba(90,60,30,0.18)'; x.lineWidth = 1.2; for (let i = 0; i < 160; i++) { const px = rnd() * w, py = rnd() * h; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 6 + rnd() * 14, py + (rnd() - 0.5) * 3); x.stroke(); } } }, reg);
}
// ------------------------------------------------------------------ stickers
// the cut-out, with a white paper rim and its own soft shadow.
// o: { u (units per photo px) | w | h | maxW | maxH, upper (keep the top part of the person), rect (photo px), look, r, rim, spacing }
function stickerPiece(src, o, reg) {
  const cut = src.cut, W = src.w, H = src.h;
  const rect = o.rect ? { ...o.rect } : { x0: 0, y0: 0, x1: W, y1: H };
  if (o.upper && o.upper < 0.999) rect.y1 = Math.min(rect.y1, (cut.bbox.y + cut.bbox.h * o.upper) * H);
  const inRect = (ps) => ps.map((p) => { const a = []; for (let i = 0; i < p.length; i += 2) a.push(p[i] * W, p[i + 1] * H); return clipPolyRect(a, rect); }).filter((p) => p.length >= 6 && Math.abs(polyArea(p)) > 4);
  const polys = inRect(cut.polys), all = polys.concat(inRect(cut.holes || [])); // holes: you see through them
  if (!polys.length) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of polys) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const bw = x1 - x0, bh = y1 - y0;
  const u = o.u || Math.min(o.w ? o.w / bw : 1e9, o.h ? o.h / bh : 1e9, o.maxW ? o.maxW / bw : 1e9, o.maxH ? o.maxH / bh : 1e9);
  // white rim: about 1.5% of the photo's long side on each side, round joins
  const w = bw * u, h = bh * u, r = o.r, rim = o.rim ?? clamp(Math.max(W, H) * u * 0.015, 6, 24), pad = rim + 6;
  const path = (x) => { x.beginPath(); for (const p of all) { x.moveTo((p[0] - x0) * u, (p[1] - y0) * u); for (let i = 2; i < p.length; i += 2) x.lineTo((p[i] - x0) * u, (p[i + 1] - y0) * u); x.closePath(); } };
  const c = newCanvas((w + 2 * pad) * r, (h + 2 * pad) * r, reg), x = c.getContext('2d');
  x.scale(r, r); x.translate(pad, pad); x.lineJoin = 'round'; x.lineCap = 'round';
  x.save(); x.shadowColor = 'rgba(25,18,10,0.32)'; x.shadowBlur = 2.5 * r; x.shadowOffsetY = 1.2 * r;
  x.fillStyle = x.strokeStyle = PAPER_W; x.lineWidth = rim * 2; path(x); x.stroke(); x.fill('evenodd');
  x.shadowColor = 'transparent'; x.stroke(); x.fill('evenodd'); x.restore(); // again without the shadow: a clean white rim
  const lc = lookCanvas(src, { sx: x0, sy: y0, sw: bw, sh: bh }, w, h, r, o.look || 'color', reg, o.spacing, true);
  // the photo part ends a little inside the outline, so the rim hides the join (no sliver of the old background)
  const inset = Math.max(W, H) * u * STICKER.inset, lx = lc.getContext('2d');
  lx.setTransform(lc.width / w, 0, 0, lc.height / h, 0, 0); lx.lineJoin = 'round';
  lx.globalCompositeOperation = 'destination-in'; path(lx); lx.fill('evenodd');
  lx.globalCompositeOperation = 'destination-out'; lx.lineWidth = inset * 2; path(lx); lx.stroke();
  x.drawImage(lc, 0, 0, w, h); freeCanvas(lc, reg);
  // soft shadow at a quarter of the resolution (it is blurry anyway)
  const SB = o.shBlur ?? 16, spad = pad + SB * 2.2, rs = Math.max(0.15, r * 0.25);
  const sc = newCanvas((w + 2 * spad) * rs, (h + 2 * spad) * rs, reg), sx = sc.getContext('2d');
  const OFF = (w + 2 * spad) * 2;
  sx.scale(rs, rs); sx.translate(spad - OFF, spad); sx.lineJoin = 'round';
  sx.shadowColor = 'rgba(22,14,6,1)'; sx.shadowBlur = SB * rs; sx.shadowOffsetX = OFF * rs;
  sx.fillStyle = sx.strokeStyle = '#000'; sx.lineWidth = rim * 2; path(sx); sx.stroke(); sx.fill('evenodd');
  const hd = cut.head;
  return {
    c, w, h, pad, sh: sc, spad, rim, u, polys, cx: x0 + bw / 2, cy: y0 + bh / 2, cut: true,
    head: { x: (hd.x * W - x0) * u - w / 2, y: (hd.y * H - y0) * u - h / 2, s: hd.s * H * u, top: ((hd.top ?? hd.y) * H - y0) * u - h / 2, chin: ((hd.neck ?? hd.y) * H - y0) * u - h / 2 },
  };
}
// how lit the face is (0 dark .. 1 bright)
function faceLum(src, reg) {
  const f = src.focus || { x: 0.5, y: 0.5 }, s = src.cutOn ? src.cut.head.s * src.h * 0.7 : Math.min(src.w, src.h) * 0.3;
  const crop = { sx: clamp(f.x * src.w - s / 2, 0, src.w - s), sy: clamp(f.y * src.h - s / 2, 0, src.h - s), sw: s, sh: s };
  const g = lumGrid(src, crop, 8, 8, reg); let a = 0; for (const v of g.L) a += v; return a / g.L.length;
}
// keep the top of the person down to the waist (full-body photos), or all of a head-and-shoulders one
function waistUpper(src, k = 3.4) {
  const c = src.cut; if (!c || !c.head || !c.bbox) return 1;
  const top = c.head.top ?? c.head.y - c.head.s * 0.62, hh = Math.max((c.head.y - top) / 0.62, c.head.s * 0.79), waist = top + hh * k; // a head is never much shorter than it is wide
  return clamp((waist - c.bbox.y) / c.bbox.h, 0.35, 1);
}
// a sticker if the photo has a cut-out, else its torn print in the same place
function stickerOrPrint(src, o, reg) {
  if (src.cutOn) { const p = stickerPiece(src, o, reg); if (p) return p; }
  let w = o.w, h = o.h;
  if (!w && !h) { w = o.maxW || 600; }
  if (!h) h = Math.min(w * 1.22, o.maxH || 1e9);
  if (!w) w = Math.min(h * 0.8, o.maxW || 1e9);
  const p = photoPiece(src, { w, h, r: o.r, look: o.look || 'color', seed: o.seed || 7, rim: 10, fy: 0.36, spacing: o.spacing }, reg);
  p.head = { x: 0, y: -h * 0.14, s: h * 0.3, top: -h / 2, chin: h * 0.06 }; p.cut = false;
  return p;
}
// tray picture
export function thumb(src, size = 240) {
  const c = newCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = CREAM; x.fillRect(0, 0, size, size);
  if (src.cutOn) {
    const st = stickerPiece(src, { maxW: size * 0.86, maxH: size * 0.86, r: 1, rim: Math.max(3, size * 0.025), look: 'color' });
    if (st) {
      const dx = (size - st.w) / 2 - st.pad, dy = size - st.h - st.pad - Math.max(4, (size - st.h) * 0.35);
      x.globalAlpha = 0.4; x.drawImage(st.sh, dx - st.spad + st.pad + 2, dy - st.spad + st.pad + 5, st.w + 2 * st.spad, st.h + 2 * st.spad); x.globalAlpha = 1;
      x.drawImage(st.c, dx, dy); st.c.width = st.sh.width = 0;
      return c;
    }
  }
  const cr = cropFor(src, size, size, src.focus, 1, 0.45);
  x.drawImage(src.canvas, cr.sx, cr.sy, cr.sw, cr.sh, 0, 0, size, size);
  return c;
}

// ------------------------------------------------------------------ the film
export function prepare(photos, opts = {}) {
  const reg = new Set();
  const scale = opts.scale || 1, seed = (opts.seed ?? 2026) | 0;
  const title = (opts.title || 'My 2026').slice(0, TITLE_MAX);
  const ym = title.match(/\b(19|20)\d\d\b/);
  const year = ym ? +ym[0] : (opts.year || 2026);
  const P = photos.slice(0, 6);
  while (P.length < 6) P.push(P[P.length % Math.max(1, photos.length)]);
  for (const s of P) {
    if (s.raw) { s.raw.width = s.raw.height = 0; s.raw = null; }
    s.cutOn = !!(s.cut && !s.cut.off && s.cut.polys && s.useCut !== false);
    if (!s.focusSet) s.focus = s.cutOn ? { x: s.cut.head.x, y: s.cut.head.y } : (s.focus || { x: 0.5, y: 0.5 });
  }
  // two word strips side by side between x0 and x1: long words get smaller, and neither lies on the other
  const pair = (wa, wb, xa, xb, base, x0, x1, gap) => {
    const q = Math.min(base, (x1 - x0 - gap) / Math.max(1, wa + wb)), a = wa * q, b = wb * q;
    let A = clamp(xa, x0 + a / 2, Math.max(x0 + a / 2, x1 - a / 2)), B = clamp(xb, x0 + b / 2, Math.max(x0 + b / 2, x1 - b / 2));
    if (a && b && A + a / 2 + gap > B - b / 2) { B = Math.min(x1 - b / 2, A + a / 2 + gap + b / 2); A = Math.min(A, B - b / 2 - gap - a / 2); }
    return { a: A, b: B, q };
  };
  const DOLL = { h: 492, z: 918, top: 56, chin: 388, feet: 580 }; // world units at z 918
  const film = { duration: DURATION, built: false, scale, title, year, cues: [], photos: P };
  const pc = {}; // pieces
  pc.paper = paperTexture(seed, reg); pc.grain = grainTile(seed + 1, reg);
  pc.prints = P.map((s, i) => printPiece(s, { w: 470, h: 560, r: scale, seed: seed + 50 + i, look: 'plain' }, reg));
  const labels = P.map((s) => (s.label || '').toUpperCase().trim().slice(0, 12));
  film.labels = labels;
  const L = {}; // layout, filled by build()

  // cue list: every landing, cut, lift and fly-through (for the sound)
  const cue = (t, kind) => film.cues.push({ t: +t.toFixed(3), kind });
  for (let i = 0; i < 6; i++) cue(-2 + 0.2 * i, 'drop');
  cue(0.0, 'slap'); cue(0.25, 'tape'); cue(0.4, 'tape'); cue(0.5, 'marker'); cue(1.5, 'snip'); cue(1.55, 'rise'); cue(2.0, 'slap');
  cue(2.5, 'whoosh'); cue(3.1, 'rise'); cue(3.5, 'slap');
  cue(5.2, 'whoosh'); cue(5.5, 'slap'); cue(6.0, 'slap'); cue(6.05, 'tape'); if (labels[2]) { cue(6.3, 'slap'); cue(6.35, 'tape'); } cue(6.5, 'slap'); cue(6.55, 'tape'); if (labels[3]) { cue(6.8, 'slap'); cue(6.85, 'tape'); } cue(7.6, 'pass');
  cue(8.25, 'rise'); if (labels[4]) { cue(8.75, 'slap'); cue(8.8, 'tape'); } cue(9.0, 'rise'); if (labels[5]) { cue(9.1, 'slap'); cue(9.15, 'tape'); }
  cue(9.5, 'rise'); if (labels[0]) { cue(9.6, 'slap'); cue(9.65, 'tape'); }
  cue(10.6, 'whoosh');
  for (let i = 0; i < 6; i++) cue(11.0 + 0.2 * i, 'slap');
  cue(12.05, 'slap'); cue(12.1, 'marker'); cue(12.7, 'stamp');
  film.cues.sort((a, b) => a.t - b.t);

  film.build = async (onProgress = () => {}) => {
    const r = scale, y = () => new Promise((res) => setTimeout(res, 0));
    const steps = 7; let k = 0; const tick = async () => { k++; onProgress(Math.min(k, steps), steps); await y(); };
    const circles = new Set();
    P.forEach((s) => { if (s.date && s.date.getFullYear() === year) circles.add(`${s.date.getMonth()}-${s.date.getDate()}`); });
    if (circles.size < 3) { const rr = mulberry(seed + 99); while (circles.size < 4) circles.add(`${Math.floor(rr() * 12)}-${1 + Math.floor(rr() * 27)}`); }
    pc.tape = tapePiece(r * 1.2, seed + 14, reg);
    pc.labels = labels.map((l, i) => (l ? wordPiece(l, { size: 64, r: r * 1.2, bg: INK, color: '#F6EEDC', font: SANSB, seed: seed + 15 + i, hMul: 1.35, baseline: 0.36, padX: 26 }, reg) : null));

    // ---- S1: the star as a whole print on the calendar, then cut out
    const P0 = P[0], a0 = clamp(P0.w / P0.h, 0.72, 1.36);
    const W1 = a0 >= 1 ? 880 : Math.round(900 * a0), H1 = a0 >= 1 ? Math.round(880 / a0) : 900, m1 = 18;
    const crop1 = cropFor(P0, W1 - 2 * m1, H1 - 2 * m1, P0.focus, 1, 0.42);
    pc.cal = calendarPiece(year, circles, r, seed + 5, reg);
    pc.s1print = printPiece(P0, { w: W1, h: H1, r: r * 1.25, m: m1, crop: crop1, seed: seed + 10, look: 'color' }, reg);
    L.s1 = { W: W1, H: H1 };
    const u1 = (W1 - 2 * m1) / crop1.sw;
    pc.s1st = P0.cutOn ? stickerPiece(P0, { u: u1, upper: Math.min(waistUpper(P0, 4.2), 0.86), rect: { x0: crop1.sx, y0: crop1.sy, x1: crop1.sx + crop1.sw, y1: crop1.sy + crop1.sh }, r: r * 1.6, look: 'color' }, reg) : null;
    if (pc.s1st) {
      pc.s1hole = printPiece(P0, { w: W1, h: H1, r: r * 1.1, m: m1, crop: crop1, seed: seed + 10, look: 'halftone-red', spacing: 10 }, reg); // stays whole: no person-shaped hole
      L.s1.off = { x: (pc.s1st.cx - crop1.sx) * u1 + m1 - W1 / 2, y: (pc.s1st.cy - crop1.sy) * u1 + m1 - H1 / 2 };
      let main = pc.s1st.polys[0]; for (const q of pc.s1st.polys) if (Math.abs(polyArea(q)) > Math.abs(polyArea(main))) main = q;
      const loc = []; for (let i = 0; i < main.length; i += 2) loc.push((main[i] - crop1.sx) * u1 + m1 - W1 / 2, (main[i + 1] - crop1.sy) * u1 + m1 - H1 / 2);
      // start the line at the top of the head, go round
      let top = 0; for (let i = 0; i < loc.length; i += 2) if (loc[i + 1] < loc[top + 1]) top = i;
      const rot = loc.slice(top).concat(loc.slice(0, top)); rot.push(rot[0], rot[1]);
      const line = offsetPoly(rot.slice(0, -2), pc.s1st.rim * 0.7); line.push(line[0], line[1]);
      const cum = [0]; for (let i = 2; i < line.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]));
      L.s1.line = line; L.s1.cum = cum;
    } else { // no person found: the whole print lifts off and leaves a red copy behind
      pc.s1hole = printPiece(P0, { w: W1, h: H1, r: r * 1.1, m: m1, crop: crop1, seed: seed + 10, look: 'halftone-red', spacing: 10 }, reg);
      pc.s1st = pc.s1print; L.s1.off = { x: 0, y: 0 };
    }
    pc.title1 = wordPiece(title, { size: 128, r: r * 1.2, bg: RED, color: '#F6EEDC', seed: seed + 13, maxW: 860 }, reg);
    await tick();

    // ---- S2: big word, red sun, photo 2 in green, big, in front of the lower third of the word
    const P1 = P[1], word2 = labels[1] || String(year);
    pc.word2 = bigWordPiece(word2, { maxW: 1000, maxSize: 640, r: r * 1.1, seed: seed + 21 });
    pc.st2 = stickerOrPrint(P1, { w: 930, maxH: 1500, upper: waistUpper(P1), look: 'duo-green', r: r * 1.15, seed: seed + 22 }, reg);
    pc.disc2 = discPiece(900, RED, r, seed + 23, reg);
    {
      const ZW = 1180, ZS = 960, ZD = 1300, hW = (pc.word2.h * F) / ZW, hS = (pc.st2.h * F) / ZS;
      let Ywt = -830, Yst = Ywt + hW * 0.8, sc = 1; // 0.8: the camera push grows the overlap to about a third
      let bottom = Yst + hS; if (bottom < 1000) { const d = Math.min(1000 - bottom, 200); Ywt += d; Yst += d; bottom += d; }
      if (bottom < 1000) sc = Math.min(1.3, (1000 - Yst) / hS);
      const hx = -pc.st2.head.x * sc * 0.7, Xs = clamp(hx, -Math.max(0, (pc.st2.w * sc - 1080) / 2) - 60, Math.max(0, (pc.st2.w * sc - 1080) / 2) + 60);
      const headX = Xs + pc.st2.head.x * sc, headY = Yst + (pc.st2.head.y + pc.st2.h / 2) * sc;
      L.s2 = {
        word: { x: 0, y: ((Ywt + hW / 2) * ZW) / F, z: ZW },
        st: { x: (Xs * ZS) / F, y: ((Yst + (hS * sc) / 2) * ZS) / F, z: ZS, sc },
        disc: { x: (clamp(headX, -200, 200) * ZD) / F, y: ((Ywt + hW * 0.5 + 40) * ZD) / F, z: ZD },
        lab: { x: (headX > 0 ? -270 : 270), y: clamp(headY + pc.st2.head.s * sc * 0.75, -300, 640) * 0.93, z: 930, rot: headX > 0 ? -6 : 6 },
      };
    }
    await tick();

    // ---- S3: film night. photo 3 big in colour on a red sun; photo 4 smaller in red
    pc.filmA = filmStripPiece(P, 'color', r * 0.9, seed + 40, reg);
    pc.filmB = filmStripPiece(P.slice().reverse(), 'duo-red', r * 0.8, seed + 41, reg);
    const P2 = P[2], tall3 = P2.cutOn && P2.cut.bbox.h * P2.h > P2.cut.bbox.w * P2.w * 1.35;
    pc.st3 = stickerOrPrint(P2, { h: tall3 ? 1140 : 980, maxW: 760, upper: tall3 ? 1 : waistUpper(P2), look: 'color', r: r * 1.2, seed: seed + 42 }, reg);
    pc.disc3 = discPiece(840, RED, r, seed + 43, reg, 14);
    const b4 = P[3].cutOn ? (P[3].cut.bbox.w * P[3].w) / (P[3].cut.bbox.h * P[3].h * waistUpper(P[3])) : 0.82; // a wide pose (arms up) gets more width
    pc.st4 = stickerOrPrint(P[3], { w: Math.round(clamp(440 * Math.sqrt(b4 / 0.9), 440, 620) * (b4 > 1.1 ? 1.1 : 1)), maxH: 560, upper: waistUpper(P[3]), look: 'duo-red', r: r * 1.15, seed: seed + 44 }, reg);
    await tick();
    pc.filmC = filmStripPiece(P, 'color', r * 1.3, seed + 45, reg);
    {
      const s3 = pc.st3, s4 = pc.st4;
      const X3 = 70, Y3 = clamp(960 - 40 - s3.h / 2, -560 + s3.h / 2 - 400, 400) - 150;
      const head3 = { x: X3 + s3.head.x, y: Y3 + s3.head.y };
      L.s3 = {
        st3: { x: X3, y: Y3, z: 1000 },
        disc: { x: clamp(head3.x, -220, 220) * 1.08, y: (head3.y + Math.min(s3.h * 0.22, 300)) * 1.08, z: 1080 },
        st4: { x: Math.max(-300, -540 + s4.w / 2 + 34), y: Math.min(820 - s4.h / 2, SAFE_Y - 253 - s4.head.chin), z: 980 }, // chin and word above the safe line
        tape3: { x: X3 - s3.w * 0.28, y: Y3 + s3.h / 2 - 30, rot: -32 },
      };
      // each word on its own sticker, on the chest: under the chin, above the safe line, clear of the other sticker
      const lab3 = pc.labels[2], lab4 = pc.labels[3], low = SAFE_Y - 150; // the camera moves in here, so this sits higher than it looks
      const pl = pair(lab4 ? lab4.w : 0, lab3 ? lab3.w : 0, L.s3.st4.x + s4.head.x, head3.x + 60, 1, -478, SAFE_X - 40, -14);
      if (lab3) L.s3.lab3 = { x: pl.b, y: Math.min(Y3 + s3.head.chin + 170, low), z: 978, rot: -5, sc: pl.q };
      if (lab4) L.s3.lab4 = { x: pl.a, y: Math.min(L.s3.st4.y + s4.head.chin + 95, low), z: 972, rot: 5, sc: pl.q };
      L.s3.tape4 = { x: L.s3.st4.x + s4.w * 0.36, y: L.s3.st4.y + s4.h / 2 - 24, rot: 28 };
    }
    await tick();

    // ---- S4: photo 5 as a huge green halftone backdrop; its own sticker lifts off it; two paper dolls
    const P4 = P[4], BW = 1220, BH = 1460;
    pc.bd5 = photoPiece(P4, { w: BW, h: BH, r: r * 0.9, look: 'halftone-green', seed: seed + 60, rim: 12, fy: 0.36, spacing: 12 }, reg);
    const ZB = 1100, ZL = 960;
    if (P4.cutOn) {
      const cr = pc.bd5.crop, ub = BW / cr.sw, ul = (1.1 * ub * ZL) / ZB;
      pc.st5 = stickerPiece(P4, { u: ul, rect: { x0: cr.sx, y0: cr.sy, x1: cr.sx + cr.sw, y1: cr.sy + cr.sh }, look: 'color', r: r * 1.15 }, reg);
      if (pc.st5) {
        const gx = (pc.st5.cx - cr.sx) * ub - BW / 2, gy = (pc.st5.cy - cr.sy) * ub - BH / 2; // ghost centre, backdrop units
        L.s4 = { ghost: { x: gx, y: gy }, k0: ub / ul };
      }
    }
    if (!pc.st5) { pc.st5 = null; L.s4 = null; }
    pc.ground = groundPiece(1400, 198, r, seed + 61, reg); // a torn band, at most 12% of the frame high
    // dolls: feet on the band, chin above the safe line, room for the name flag over the head (a beard ends a bit under the narrowest row)
    pc.d6 = stickerOrPrint(P[5], { h: DOLL.h, maxW: 500, upper: waistUpper(P[5], 3.0), look: 'color', r: r * 1.1, seed: seed + 62 }, reg);
    pc.d1 = stickerOrPrint(P0, { h: DOLL.h, maxW: 500, upper: waistUpper(P0, 3.0), look: 'duo-red', r: r * 1.1, seed: seed + 63 }, reg);
    await tick();

    // ---- S5: the poster. giant year, all six as one paper crowd, the star big at the front
    pc.year5 = bigWordPiece(String(year), { maxW: 1000, maxSize: 640, r: r * 1.1, seed: seed + 70, color: RED });
    // the star in full colour, the others mixed: dots go to the best-lit faces
    const look5 = {}, lit = [1, 2, 3, 4, 5].map((i) => ({ i, l: faceLum(P[i], reg) })).sort((a, b) => b.l - a.l);
    lit.forEach((o, j) => { look5[o.i] = ['halftone-red', 'halftone', 'duo-green', 'duo-red', 'color'][j]; });
    const MIN5 = Math.ceil(UW * 0.18) + 4;
    const S5 = [ // head target (screen units), height, z, photo, land time
      { i: 0, X: 40, Y: -60, h: 1100, maxW: 860, z: 900, t: 11.0 },
      { i: 1, X: -330, Y: -330, h: 600, maxW: 470, z: 1080, t: 11.2 },
      { i: 2, X: 335, Y: -300, h: 620, maxW: 470, z: 1060, t: 11.4 },
      { i: 3, X: -385, Y: 20, h: 600, maxW: 430, z: 990, t: 11.6 }, // raised 23 Dec: at Y 170 the star's hat brim hid this face
      { i: 4, X: -395, Y: 400, h: 430, maxW: 380, z: 892, t: 11.8 },
      { i: 5, X: 0, Y: -470, h: 470, maxW: 420, z: 1140, t: 12.0 },
    ];
    S5.forEach((s) => { s.look = s.i === 0 ? 'color' : look5[s.i]; });
    pc.s5 = []; L.s5 = [];
    for (const s of S5) {
      const so = { h: s.h, maxW: s.maxW, upper: waistUpper(P[s.i], s.i === 0 ? 4.2 : 3.6), look: s.look, r: r * 1.1, seed: seed + 71 + s.i, spacing: s.look.startsWith('halftone') ? 7 : 9 };
      if (s.i === 0 && !P[0].cutOn) { so.h = undefined; so.maxW = undefined; so.w = 640; } // a whole star print: 59% of the width, so the crowd still shows
      let p = stickerOrPrint(P[s.i], so, reg);
      if (p.w < MIN5) { freePiece(p, reg); p = stickerOrPrint(P[s.i], { ...so, h: undefined, maxW: undefined, w: MIN5, maxH: s.h * 1.6 }, reg); } // never narrower than 18% of the frame
      pc.s5.push(p);
      const k = s.z / F; // world = screen * z / F
      const X = clamp(s.X - p.head.x, -540 + p.w / 2 + 14, 540 - p.w / 2 - 14); // keep the whole sticker in the frame
      L.s5.push({ x: (p.w > 1040 ? 0 : X) * k, y: (s.Y - p.head.y) * k, z: s.z, sc: k, t: s.t, rot: [-1.5, -5, 4, -4, 5, 2][s.i] });
    }
    // the star's bottom sits at the frame bottom
    { const p = pc.s5[0], l = L.s5[0], bottom = l.y / l.sc + p.h / 2; if (bottom < 990) l.y += Math.min(990 - bottom, 160) * l.sc; }
    // a whole print (no cut-out) never covers the year: its top edge stays below the year's last line
    { const yb = YEAR5.y + (pc.year5.h / 2) * (F / YEAR5.z) + 14;
      pc.s5.forEach((p, i) => { if (p.cut) return; const l = L.s5[i], top = l.y / l.sc - p.h / 2; if (top < yb) l.y += (yb - top) * l.sc; }); }
    pc.title5 = wordPiece(title, { size: 112, r: r * 1.2, bg: PAPER_W, color: INK, seed: seed + 80, maxW: 440 }, reg);
    // title and stamp lie on the star's shirt: right of the low left sticker, left of Instagram's buttons, above its caption
    { const q = 0.88; L.t5 = { x: (SAFE_X - 14) * q - pc.title5.w / 2, y: (SAFE_Y - 106) * q - pc.title5.h / 2 }; } // world units at z 880; the stamp sits right under it
    pc.stamp = stampPiece('MADE AT THENISPACE.COM/PAPER', r * 1.2, seed + 81, reg);
    await tick();
    await tick();
    film.built = true;
  };

  // ---------------------------------------------------------------- drawing
  const layers = [];
  const getLayer = (cv, i = 0) => {
    let l = layers[i];
    if (!l || l.width !== cv.width || l.height !== cv.height) { freeCanvas(l, reg); l = layers[i] = newCanvas(cv.width, cv.height, reg); }
    return l;
  };
  const wob = (id, t, amp = 1) => {
    const f = Math.floor(t * 12 + 1e-6);
    return [(h32(seed, id, f) - 0.5) * 4 * amp, (h32(seed + 1, id, f) - 0.5) * 4 * amp, (h32(seed + 2, id, f) - 0.5) * 1.6 * DEG * amp];
  };
  const slapScale = (t, t0) => { const k = Math.floor((t - t0) * 12 + 1e-6); return k <= 0 ? 1.25 : k === 1 ? 1.11 : 1; };
  // a piece that drops/slides in over d seconds and lands at t0, in 12 fps steps
  const arrive = (t, t0, d = 0.25) => easeOut(prog(step12(t), t0 - d, t0));

  // item: { p, x, y, z, rot, sc, a, id, wa (wobble amount), lift (shadow distance), after }
  function drawItems(ctx, items, cam, t) {
    const k = ctx.canvas.width / UW, W2 = ctx.canvas.width / 2, H2 = ctx.canvas.height / 2;
    items.sort((a, b) => b.z - a.z);
    for (const it of items) {
      if (!it.p) continue;
      const dz = it.z - cam.z; if (dz < 30) continue;
      const s = (F / dz) * (it.sc ?? 1);
      const [wx, wy, wr] = wob(it.id || 0, t, it.wa ?? 1);
      const X = (it.x + wx - cam.x) * (F / dz), Y = (it.y + wy - cam.y) * (F / dz);
      const a = it.a ?? 1; if (a <= 0.001) continue;
      ctx.setTransform(k, 0, 0, k, W2, H2);
      if (cam.roll) ctx.rotate(cam.roll);
      ctx.translate(X, Y); ctx.rotate((it.rot || 0) * DEG + wr); ctx.scale(s, s);
      const p = it.p;
      if (p.sh) { // its own shadow: further away and softer when lifted
        const lf = it.lift ?? 1, g = 1 + 0.025 * (lf - 1);
        ctx.globalAlpha = a * (it.sha ?? 0.5) / Math.sqrt(lf);
        ctx.drawImage(p.sh, (-p.w / 2 - p.spad) * g + 4 * lf, (-p.h / 2 - p.spad) * g + 9 * lf, (p.w + 2 * p.spad) * g, (p.h + 2 * p.spad) * g);
      }
      ctx.globalAlpha = a;
      ctx.drawImage(p.c, -p.w / 2 - p.pad, -p.h / 2 - p.pad, p.w + 2 * p.pad, p.h + 2 * p.pad);
      if (it.after) { ctx.globalAlpha = 1; it.after(ctx, cam); }
    }
    ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  function backdrop(ctx, color, cam, texA = 0.11) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.fillRect(0, 0, cw, ch);
    ctx.globalAlpha = texA; ctx.globalCompositeOperation = 'overlay';
    const ox = -(cam.x || 0) * 0.15 * (cw / UW), oy = -(cam.y || 0) * 0.15 * (cw / UW);
    ctx.drawImage(pc.paper, ox - cw * 0.05, oy - ch * 0.05, cw * 1.1, ch * 1.1);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }
  function post(ctx, t) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height, k = cw / UW, f = Math.floor(t * 12 + 1e-6);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createRadialGradient(cw / 2, ch * 0.48, ch * 0.32, cw / 2, ch / 2, ch * 0.72);
    g.addColorStop(0, 'rgba(20,14,8,0)'); g.addColorStop(1, 'rgba(20,14,8,0.34)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    const pat = ctx.createPattern(pc.grain, 'repeat');
    const m = new DOMMatrix([k * 1.3, 0, 0, k * 1.3, (h32(seed, 900, f) * 256) * k, (h32(seed, 901, f) * 256) * k]);
    pat.setTransform && pat.setTransform(m);
    ctx.globalAlpha = 0.16; ctx.fillStyle = pat; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1;
  }
  // a full-frame sheet of the next scene slides over this one with a torn leading edge
  function sheetOver(ctx, drawNext, e, dir, seedK) {
    const L2 = getLayer(ctx.canvas, 1), lx = L2.getContext('2d');
    lx.setTransform(1, 0, 0, 1, 0, 0); drawNext(lx);
    const k = ctx.canvas.width / UW, cw = ctx.canvas.width, ch = ctx.canvas.height, rnd = mulberry(seed + seedK);
    ctx.setTransform(k, 0, 0, k, cw / 2, ch / 2);
    if (dir === 'down') {
      const off = -(1 - e) * (UH + 120);
      const g = ctx.createLinearGradient(0, off + UH / 2, 0, off + UH / 2 + 90); g.addColorStop(0, 'rgba(20,12,6,0.45)'); g.addColorStop(1, 'rgba(20,12,6,0)');
      ctx.fillStyle = g; ctx.fillRect(-UW / 2, off + UH / 2 - 10, UW, 100);
      ctx.translate(0, off); ctx.rotate((1 - e) * -3 * DEG);
      ctx.save(); ctx.beginPath(); ctx.moveTo(-UW / 2 - 40, -UH / 2 - 40); ctx.lineTo(UW / 2 + 40, -UH / 2 - 40);
      for (let x = UW / 2 + 40; x >= -UW / 2 - 40; x -= 16) ctx.lineTo(x, UH / 2 + (rnd() - 0.5) * 10);
    } else { // from the right
      const off = (1 - e) * (UW + 120);
      const g = ctx.createLinearGradient(off - UW / 2, 0, off - UW / 2 - 90, 0); g.addColorStop(0, 'rgba(20,12,6,0.45)'); g.addColorStop(1, 'rgba(20,12,6,0)');
      ctx.fillStyle = g; ctx.fillRect(off - UW / 2 - 100, -UH / 2, 110, UH);
      ctx.translate(off, 0); ctx.rotate((1 - e) * 2 * DEG);
      ctx.save(); ctx.beginPath(); ctx.moveTo(UW / 2 + 40, -UH / 2 - 60); ctx.lineTo(UW / 2 + 40, UH / 2 + 60);
      for (let y = UH / 2 + 60; y >= -UH / 2 - 60; y -= 16) ctx.lineTo(-UW / 2 + (rnd() - 0.5) * 12, y);
    }
    ctx.closePath(); ctx.clip(); ctx.drawImage(L2, -UW / 2, -UH / 2, UW, UH); ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---- BEFORE (t -2 .. 0): the six plain prints drop onto the table in a tidy 2 x 3 grid
  const PRINT_POS = [[-262, -640], [262, -640], [-262, -80], [262, -80], [-262, 480], [262, 480]];
  function drawBefore(ctx, t) {
    const cam = { x: 0, y: 0, z: 0 };
    backdrop(ctx, CREAM, cam);
    const items = [];
    for (let i = 0; i < 6; i++) {
      const t0 = -2 + 0.2 * i; if (t < t0) continue;
      const e = easeOut(prog(step12(t), t0, t0 + 0.25));
      items.push({ p: pc.prints[i], x: PRINT_POS[i][0], y: PRINT_POS[i][1] - 260 * (1 - e), z: 1000 - i * 4, rot: [-2, 1.5, 1, -1.5, -1, 2][i], sc: 1 + 0.2 * (1 - e), id: 500 + i, wa: 0.6 });
    }
    drawItems(ctx, items, cam, t);
    const k = ctx.canvas.width / UW;
    ctx.setTransform(k, 0, 0, k, ctx.canvas.width / 2, ctx.canvas.height / 2);
    ctx.rotate(-3 * DEG);
    ctx.fillStyle = RED; ctx.fillRect(-150, -925, 300, 84);
    ctx.fillStyle = '#F6EEDC'; ctx.font = `56px ${SANSB}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('BEFORE', 0, -881);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---- S1 (0 .. 3): the star print, a dashed line goes round the person, snip, the sticker lifts
  const PR1 = { x: 0, y: 60, z: 1000 };
  const s1Cam = (t) => {
    const p = easeInOut(prog(t, 0, 1.5)), q = easeInOut(prog(t, 1.55, 2.35)), d = 0.06 * prog(t, 2.35, 2.5);
    const tx = (PR1.x + L.s1.off.x - 20) * 0.62, ty = Math.min((PR1.y + L.s1.off.y - 45) * 0.62, 80); // 80: the calendar's year stays whole in the frame
    return { x: lerp(lerp(-10, 6, p), tx, q), y: lerp(lerp(10, -6, p), ty, q), z: lerp(lerp(0, 40, p), 330, q) + 20 * d };
  };
  function s1Line(ctx, t) { // the dashed cut line drawing itself round the person, in the print's own units
    const ln = L.s1.line; if (!ln) return;
    const p = easeInOut(prog(t, 0.5, 1.3)), cum = L.s1.cum, tot = cum[cum.length - 1], want = p * tot;
    ctx.save(); ctx.strokeStyle = RED; ctx.lineWidth = 5.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([17, 12]);
    ctx.beginPath(); ctx.moveTo(ln[0], ln[1]);
    let i = 1, tipX = ln[0], tipY = ln[1], ang = 0;
    for (; i < cum.length && cum[i] <= want; i++) ctx.lineTo(ln[i * 2], ln[i * 2 + 1]);
    if (i < cum.length) { const f = (want - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); tipX = lerp(ln[i * 2 - 2], ln[i * 2], f); tipY = lerp(ln[i * 2 - 1], ln[i * 2 + 1], f); ang = Math.atan2(ln[i * 2 + 1] - ln[i * 2 - 1], ln[i * 2] - ln[i * 2 - 2]); ctx.lineTo(tipX, tipY); }
    else { tipX = ln[ln.length - 2]; tipY = ln[ln.length - 1]; ang = Math.atan2(ln[3] - ln[1], ln[2] - ln[0]); }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  function s1Title(t) { // across the bottom edge of the print, inside the safe zone, in front of the sticker (890)
    const c = s1Cam(2.35), k = (876 - c.z) / F, edge = ((PR1.y + L.s1.H / 2 - c.y) * F) / (PR1.z - c.z);
    const ty = Math.min(edge - 24, SAFE_Y - pc.title1.h / 2 - 16), tx = Math.min(150, SAFE_X - pc.title1.w / 2 - 10);
    return { p: pc.title1, x: c.x + tx * k, y: c.y + ty * k, z: 876, rot: -3, sc: slapScale(t, 2.0) * k, id: 7 };
  }
  function s1Items(t, withSticker = true) {
    const it = [{ p: pc.cal, x: 40, y: -60, z: 1250, rot: -2.5, id: 1, wa: 0.3 }];
    const W1 = L.s1.W, H1 = L.s1.H, cut = t >= 1.5;
    const pr = { p: cut ? pc.s1hole : pc.s1print, ...PR1, rot: -1.5, sc: slapScale(t, 0), id: 2, wa: 0.6 };
    if (!cut && t >= 0.5) pr.after = (ctx) => s1Line(ctx, t);
    it.push(pr);
    if (t >= 0.25) it.push({ p: pc.tape, x: PR1.x - W1 / 2 + 40, y: PR1.y - H1 / 2 + 6, z: 995, rot: -36, sc: slapScale(t, 0.25), id: 3 });
    if (t >= 0.4) it.push({ p: pc.tape, x: PR1.x + W1 / 2 - 40, y: PR1.y - H1 / 2 + 6, z: 995, rot: 34, sc: slapScale(t, 0.4), id: 4 });
    if (cut && withSticker) {
      const e = easeOut(prog(t, 1.5, 1.85));
      it.push({ p: pc.s1st, x: PR1.x + L.s1.off.x - 20 * e, y: PR1.y + L.s1.off.y - 45 * e, z: lerp(999, 890, e), rot: -1.5 - 2.5 * e, id: 2, wa: 0.6, lift: 1 + 3.6 * e, sha: 0.6 });
    }
    if (t >= 2.0 && (withSticker || !pc.s1st)) it.push(s1Title(t));
    return it;
  }
  function drawS1(ctx, t, withSticker = true) { const cam = s1Cam(t); backdrop(ctx, CREAM, cam); drawItems(ctx, s1Items(t, withSticker), cam, t); }
  function drawS1Exit(ctx, t) { // 2.5 .. 3.0: the camera flies past the sticker into the next scene
    drawS2(ctx, t);
    const p = prog(t, 2.5, 2.95), k = ctx.canvas.width / UW, cw = ctx.canvas.width, ch = ctx.canvas.height;
    const L1 = getLayer(ctx.canvas, 0), lx = L1.getContext('2d');
    lx.setTransform(1, 0, 0, 1, 0, 0); drawS1(lx, Math.min(t, 2.5), false);
    const z = 1 + 0.7 * easeIn(p);
    ctx.setTransform(z, 0, 0, z, cw / 2 * (1 - z), ch / 2 * (1 - z)); ctx.globalAlpha = clamp(1 - easeIn(prog(t, 2.55, 2.95)));
    ctx.drawImage(L1, 0, 0); ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    const cam = s1Cam(2.5), q = easeIn(prog(t, 2.5, 3.0));
    const it = { p: pc.s1st, x: PR1.x + L.s1.off.x - 20, y: PR1.y + L.s1.off.y - 45, z: 890, rot: -4, id: 2, wa: 0.6, lift: 4.6, sha: 0.6 };
    drawItems(ctx, pc.s1st ? [it, s1Title(t)] : [], { x: cam.x + 420 * q, y: cam.y - 100 * q, z: cam.z + 520 * q }, t);
  }

  // ---- S2 (3 .. 5.5): big word on cream, a red halftone sun, photo 2 big and green in front
  function s2Cam(t) { const a = easeOut(prog(t, 2.5, 3.05)), p = easeInOut(prog(t, 3.0, 5.5)); return { x: lerp(-55, 55, p), y: lerp(10, -20, p), z: lerp(-320, 0, a) + 95 * p }; }
  function drawS2(ctx, t) {
    const cam = s2Cam(t), l = L.s2; backdrop(ctx, CREAM, cam, 0.14);
    const it = [
      { p: pc.disc2, ...l.disc, rot: 0, id: 20, wa: 0.2 },
      { p: pc.word2, ...l.word, rot: -1.5, id: 21, wa: 0.3 },
    ];
    if (t >= 3.1) { const e = arrive(t, 3.5, 0.4); it.push({ p: pc.st2, x: l.st.x, y: l.st.y + 1300 * (1 - e), z: l.st.z, sc: l.st.sc, rot: 0.8, id: 22, wa: 0.7, lift: 1.6 }); }
    // no label strip here: the giant word already is the photo's word
    drawItems(ctx, it, cam, t);
  }

  // ---- S3 (5.5 .. 8): black paper, film strips, photo 3 on a red sun, photo 4 in red; a strip rushes through
  function s3Cam(t) { const p = easeInOut(prog(t, 5.3, 8.0)); return { x: lerp(-20, 20, p), y: lerp(40, -40, p), z: lerp(0, 60, p), roll: lerp(-0.8, 0.8, p) * DEG }; }
  function drawS3(ctx, t) {
    const cam = s3Cam(t), l = L.s3; backdrop(ctx, NIGHT, cam, 0.2);
    const d = (t - 5.2) / 3;
    const it = [
      { p: pc.filmA, x: lerp(380, -380, d), y: -700, z: 1320, rot: -11, id: 30, wa: 0.4 },
      { p: pc.filmB, x: lerp(-380, 380, d), y: 800, z: 1380, rot: 9, id: 31, wa: 0.4 },
      { p: pc.disc3, ...l.disc, rot: 0, id: 32, wa: 0.2 },
    ];
    // photo 3 is already falling when the sheet uncovers the scene: the red disc is never alone
    if (t >= 5.2) { const e = arrive(t, 6.0, 0.8); it.push({ p: pc.st3, x: l.st3.x, y: l.st3.y - 1700 * (1 - e), z: l.st3.z, rot: -1.5, sc: t >= 6.0 ? slapScale(t, 6.0) * 0.96 + 0.04 : 1, id: 33, lift: 1.4 }); }
    if (t >= 6.05) it.push({ p: pc.tape, ...l.tape3, z: 990, sc: slapScale(t, 6.05), id: 34 });
    if (t >= 6.2) { const e = arrive(t, 6.5, 0.3); it.push({ p: pc.st4, x: l.st4.x - 900 * (1 - e), y: l.st4.y, z: l.st4.z, rot: 4, id: 35, lift: 1.3 }); }
    if (t >= 6.55) it.push({ p: pc.tape, ...l.tape4, z: 975, sc: slapScale(t, 6.55), id: 36 });
    if (l.lab3 && t >= 6.3) tag(it, pc.labels[2], l.lab3, 6.3, t, 33, 1);
    if (l.lab4 && t >= 6.8) tag(it, pc.labels[3], l.lab4, 6.8, t, 35, -1);
    drawItems(ctx, it, cam, t);
  }
  // a black word strip, slapped on at t0 and held by a bit of tape on one end
  function tag(it, lab, o, t0, t, id, side) {
    const sc = o.sc ?? 1;
    it.push({ p: lab, x: o.x, y: o.y, z: o.z, rot: o.rot, sc: slapScale(t, t0) * sc, id });
    if (t >= t0 + 0.05) it.push({ p: pc.tape, x: o.x + side * (lab.w / 2 - 8) * sc, y: o.y - 24 * sc + side * Math.sin(o.rot * DEG) * (lab.w / 2) * sc, z: o.z - 1, rot: o.rot + side * 45, sc: slapScale(t, t0 + 0.05) * 0.62 * sc, id });
  }
  function drawRush(ctx, t) { // 7.6 .. 8.15: a film strip comes from far away and passes the lens
    const q = prog(t, 7.6, 8.15), z = lerp(2600, 20, Math.pow(q, 1.6));
    const a = clamp((z - 30) / 110);
    drawItems(ctx, [{ p: pc.filmC, x: lerp(120, -40, q), y: lerp(-80, 30, q), z, rot: -14, id: 37, wa: 0.3, a }], { x: 0, y: 0, z: 0 }, t);
  }

  // ---- S4 (8 .. 11): photo 5 whole as a green halftone world; the person lifts off it; two paper dolls
  const BD = { x: 0, y: -225, z: 1100 };
  function s4Cam(t) { const p = easeInOut(prog(t, 7.9, 11.0)); return { x: lerp(-95, 95, p), y: lerp(0, -10, p), z: lerp(0, 55, p) }; }
  const GROUND = { x: 0, y: 584, z: 930, h: 198 }; // a band from about 1485 to 1700 on screen
  function drawS4(ctx, t) {
    const cam = s4Cam(t); backdrop(ctx, '#E9DFC8', cam, 0.12);
    const it = [{ p: pc.bd5, ...BD, rot: 1.2, id: 40, wa: 0.3 }];
    if (pc.st5) { // starts exactly on its own picture, then lifts toward the camera, 10% bigger
      const e = easeOut(prog(step12(t), 8.25, 8.7)), l = L.s4, z = lerp(BD.z - 1, 960, e);
      const ca = Math.cos(1.2 * DEG), sa = Math.sin(1.2 * DEG);
      const gx = BD.x + l.ghost.x * ca - l.ghost.y * sa, gy = BD.y + l.ghost.x * sa + l.ghost.y * ca; // ghost centre, world units at BD.z
      it.push({ p: pc.st5, x: (gx * z) / BD.z, y: (gy * z) / BD.z - 24 * e, z, sc: lerp((l.k0 * z) / BD.z, 1, e), rot: lerp(1.2, -1, e), id: 40, wa: 0.3, lift: 1 + 2.4 * e, sha: 0.5 * e + 0.05 });
    }
    if (t >= 8.75 && pc.labels[4]) { // the photo's word, taped onto its own picture
      it.push({ p: pc.labels[4], x: -215, y: -855, z: 1060, rot: -5, sc: slapScale(t, 8.75), id: 42 });
      if (t >= 8.8) it.push({ p: pc.tape, x: -215 - pc.labels[4].w / 2 + 6, y: -855 - 22, z: 1058, rot: -48, sc: slapScale(t, 8.8) * 0.62, id: 42 });
    }
    it.push({ p: pc.ground, ...GROUND, rot: -1, id: 43, wa: 0.3 });
    // two paper dolls rise and stand ON the kraft band; each one's word is a name flag taped over its head
    const place = (p, side) => {
      const f = (p.head.chin + 0.04 * (p.head.chin - p.head.top) + p.h / 2) / p.h, sc = Math.min(1, (DOLL.chin - DOLL.top) / (f * p.h)), h = p.h * sc;
      const bottom = clamp(DOLL.chin + (1 - f) * h, GROUND.y - GROUND.h / 2 + 14, DOLL.feet);
      const x = side < 0 ? clamp(-225 - p.head.x * sc, -310, -150) : clamp(255 - p.head.x * sc, 150, 300); // the face stays well inside
      return { sc, h, bottom, x, hx: x + p.head.x * sc };
    };
    const A = place(pc.d6, -1), B = place(pc.d1, 1), l6 = pc.labels[5], l1 = pc.labels[0];
    const fl = pair(l6 ? l6.w : 0, l1 ? l1.w : 0, A.hx, B.hx, 0.86, -410, SAFE_X / 1.1 - 10, 24);
    const doll = (p, side, t0, id, lab, o, lx) => {
      if (t < t0 - 0.35) return;
      const { sc, h, bottom, x } = o;
      const e = arrive(t, t0, 0.35), rot = side * 3, cy = bottom - h / 2 + (h + 420) * (1 - e);
      it.push({ p, x, y: cy, z: DOLL.z, rot, sc, id, wa: 0.8, lift: 0.7 });
      if (lab && t >= t0 + 0.1) {
        tag(it, lab, { x: lx, y: cy - h / 2 - lab.h * 0.36, z: DOLL.z - 2, rot: side * -4, sc: fl.q }, t0 + 0.1, t, id, -side);
      }
    };
    doll(pc.d6, -1, 9.0, 44, l6, A, fl.a);
    doll(pc.d1, 1, 9.5, 46, l1, B, fl.b);
    drawItems(ctx, it, cam, t);
  }

  // ---- S5 (11 .. 14): the poster
  function s5Cam(t) { const p = easeInOut(prog(t, 11.0, 12.4)); return { x: lerp(-25, 0, p), y: lerp(-150, 0, p), z: lerp(170, 0, p) }; } // -150: the year stays whole while the camera pulls back
  const YEAR5 = { x: 0, y: -705, z: 1200 }, T5 = () => L.t5;
  function drawS5(ctx, t) {
    const cam = s5Cam(t); backdrop(ctx, CREAM, cam);
    const it = [{ p: pc.year5, x: YEAR5.x, y: (YEAR5.y * YEAR5.z) / F, z: YEAR5.z, rot: -1, id: 50, wa: 0.3 }];
    pc.s5.forEach((p, i) => {
      const l = L.s5[i]; if (t < l.t - 0.25) return;
      const e = arrive(t, l.t, 0.25), from = i % 2 ? 1 : -1;
      it.push({ p, x: l.x + from * 300 * (1 - e) * (i ? 1 : 0), y: l.y + (i ? 0 : 900 * (1 - e)) - 260 * (1 - e) * (i ? 1 : 0), z: l.z, sc: l.sc * (t >= l.t ? slapScale(t, l.t) * 0.92 + 0.08 : 1), rot: l.rot, id: 52 + i, lift: i ? 1.2 : 1.8 });
    });
    if (t >= 12.0) { const k = (880 - cam.z) / 880; it.push({ p: pc.title5, x: cam.x + T5().x * k, y: cam.y + T5().y * k, z: 880, rot: -2.5, sc: slapScale(t, 12.0) * k, id: 58 }); } // held still on screen while the camera pulls back
    if (t >= 12.7) { const k = (860 - cam.z) / F; it.push({ p: pc.stamp, x: cam.x + (SAFE_X - pc.stamp.w / 2 - 8) * k, y: cam.y + (SAFE_Y - pc.stamp.h / 2 - 10) * k, z: 860, rot: -1.2, sc: slapScale(t, 12.7) * k, id: 59, wa: 0.4 }); }
    drawItems(ctx, it, cam, t);
    if (t >= 12.1) { // highlighter swipe under the title, in 12 fps steps
      const p = prog(step12(t), 12.1, 12.7), k = ctx.canvas.width / UW, dz = 880 - cam.z, s = F / dz;
      const tw = pc.title5.w * 0.86, [wx, wy, wr] = wob(58, t);
      ctx.setTransform(k, 0, 0, k, ctx.canvas.width / 2, ctx.canvas.height / 2);
      const s0 = F / 880; ctx.translate((T5().x * (dz / 880) + wx) * s, (T5().y * (dz / 880) + wy) * s); ctx.rotate(-2.5 * DEG + wr); ctx.scale(s0, s0);
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = MUSTARD; ctx.globalAlpha = 0.85;
      ctx.fillRect(-tw / 2, pc.title5.h * 0.05, tw * p, pc.title5.h * 0.34);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  film.draw = (ctx, t) => {
    if (!(t < DURATION)) t = DURATION - 1e-6;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (t < 0 || !film.built) { drawBefore(ctx, film.built ? t : Math.min(t, -0.01)); post(ctx, t); return; }
    if (t < 2.5) drawS1(ctx, t);
    else if (t < 3.0) drawS1Exit(ctx, t);
    else if (t < 5.2) drawS2(ctx, t);
    else if (t < 5.5) { drawS2(ctx, t); sheetOver(ctx, (x) => drawS3(x, t), easeOut(prog(step12(t), 5.2, 5.5)), 'down', 410); }
    else if (t < 8.0) { drawS3(ctx, t); if (t >= 7.6) drawRush(ctx, t); }
    else if (t < 10.6) { drawS4(ctx, t); if (t < 8.15) drawRush(ctx, t); }
    else if (t < 11.0) { drawS4(ctx, t); sheetOver(ctx, (x) => drawS5(x, 10.99), easeOut(prog(step12(t), 10.6, 11.0)), 'right', 420); }
    else drawS5(ctx, t);
    post(ctx, t);
  };
  film.memoryMB = () => { let px = 0; for (const c of reg) px += c.width * c.height; for (const s of P) if (s.canvas) px += s.canvas.width * s.canvas.height; return Math.round((px * 4) / 1048576); };
  film.dispose = () => { for (const c of reg) { c.width = 0; c.height = 0; } reg.clear(); layers.length = 0; film.built = false; };
  return film;
}

// photo source from any drawable, shrunk to at most maxSide on the long side
export function sourceFrom(drawable, w, h, maxSide = 1280, extra = {}) {
  const k = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(drawable, 0, 0, c.width, c.height);
  let raw = null; // a small copy for cutout.js, which works on the photo as it was (freed after the cut)
  if (extra.raw !== false) { const q = Math.min(1, 1024 / Math.max(c.width, c.height)); raw = newCanvas(c.width * q, c.height * q); const rx = raw.getContext('2d'); rx.imageSmoothingQuality = 'high'; rx.drawImage(c, 0, 0, raw.width, raw.height); }
  if (extra.lift !== false) shadowLift(c);
  return { raw, canvas: c, w: c.width, h: c.height, focus: extra.focus || { x: 0.5, y: 0.5 }, focusSet: !!extra.focus, label: extra.label || '', date: extra.date || null, cut: null, useCut: true };
}

export const PF = { loadFonts, prepare, sourceFrom, shadowLift, thumb, DURATION, TITLE_MAX };
export default PF;
export const _test = { stickerPiece, waistUpper, stickerOrPrint, lookCanvas };
