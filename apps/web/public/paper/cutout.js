// cutout.js: cut the person out of a photo, in the browser, offline.
//   loadCutter(base)  -> Promise<cutter | null>  (lazy; null if the library can't load)
//   cutOut(src, cutter) -> src.cut = { polys, holes, bbox, cover, head } or null (no person / too small / too big)
// Model: MediaPipe selfie segmenter (Apache-2.0, see vendor/NOTICE.md). Runs on the CPU.
// Recipe (v4, L = long side of the mask): confidence mask -> blur sigma 0.6% of L -> threshold 0.5
// -> open, then close, with a disc 2.2% of L wide -> biggest blob (+ blobs >= 15% of it)
// -> holes of 0.4% of the photo or more that are clearly background stay open (an arm on the hip), others are filled
// -> outlines of the shape and of its holes -> Douglas-Peucker (0.22% of the outline) so it looks cut with scissors.
// All coordinates in src.cut are 0..1 of the photo.

export const CUT = { open: 0.022, close: 0.022, hole: 0.004, margins: [0.2, 0.06], size: 1.3, thr: 0.5, union: false }; // union: tried 23 Dec, no gain on his photos, kept off
let cutterPromise = null;
export function loadCutter(base = 'vendor/') {
  if (cutterPromise) return cutterPromise;
  cutterPromise = (async () => {
    try {
      const root = new URL(base, import.meta.url).href; // the same folder whatever page loads this file
      const mp = await import(`${root}mediapipe/vision_bundle.mjs`);
      const files = await mp.FilesetResolver.forVisionTasks(`${root}mediapipe/wasm`);
      const seg = await mp.ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${root}selfie_segmenter.tflite`, delegate: 'CPU' },
        runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
      });
      return seg;
    } catch (e) {
      console.warn('cut-outs off:', e && e.message);
      return null;
    }
  })();
  return cutterPromise;
}

const MIN_COVER = 0.06, MAX_COVER = 0.75, MIN_SURE = 0.8; // measured: people 0.82-0.99, a scarf 0.74, food 0.55

// Two looks with the same model. The first sees the whole photo and decides if there is a person (the gate).
// The model works at 256 px, so a person who is small in the photo gets a rough edge: the second look sees only
// the part around the person, so hat crowns, fingers and the gap between arm and body come out right.
export async function cutOut(src, seg) {
  src.cut = null; src.cutOn = false;
  if (!seg) return null;
  const pic = src.raw || src.canvas, PW = pic.width, PH = pic.height; // raw: the photo before the shadow lift
  const k = Math.min(1, 1024 / Math.max(PW, PH)), W = Math.max(8, Math.round(PW * k)), H = Math.max(8, Math.round(PH * k));
  let cut = null;
  try {
    const m1 = look(seg, pic, 0, 0, PW, PH);
    cut = m1 && maskToCut(m1.conf, m1.w, m1.h);
    if (cut && !cut.off) {
      let bb = cut.bbox;
      // The close looks find fine parts (a hat crown, fingers) but can lose what needs the whole picture (a hat brim, the tip
      // of a nose in profile). So the shape is what ANY look calls the person: the first look's mask is kept under the close ones.
      const base = CUT.union ? placeMask(m1, 0, 0, 1, 1, W, H) : null;
      for (const mg of CUT.margins) { // first with room around the first guess, then close up
        const mx = bb.w * mg, my = bb.h * mg;
        const x0 = Math.max(0, Math.floor((bb.x - mx) * PW)), y0 = Math.max(0, Math.floor((bb.y - my) * PH));
        const x1 = Math.min(PW, Math.ceil((bb.x + bb.w + mx) * PW)), y1 = Math.min(PH, Math.ceil((bb.y + bb.h + my) * PH));
        const m2 = look(seg, pic, x0, y0, x1 - x0, y1 - y0); if (!m2) break;
        const part = placeMask(m2, x0 / PW, y0 / PH, (x1 - x0) / PW, (y1 - y0) / PH, W, H);
        if (base) for (let i = 0; i < part.length; i++) if (base[i] > part[i]) part[i] = base[i];
        const c2 = maskToCut(part, W, H, Math.max(bb.w * W, bb.h * H) * CUT.size);
        if (!c2 || !c2.polys || c2.cover < cut.cover * 0.6 || c2.sure < 0.75) break; // a worse look: keep the one before
        c2.off = false; cut = c2;
        bb = c2.bbox;
      }
    }
  } catch (e) { console.warn('cut-out failed:', e && e.message); }
  if (src.raw) { src.raw.width = src.raw.height = 0; src.raw = null; }
  src.cut = cut;
  src.cutOn = !!(cut && !cut.off && src.useCut !== false);
  return cut;
}
function look(seg, pic, x, y, w, h) { // one run of the model on a part of the photo -> { conf, w, h }
  const k = Math.min(1, 1024 / Math.max(w, h)), cv = document.createElement('canvas');
  cv.width = Math.max(8, Math.round(w * k)); cv.height = Math.max(8, Math.round(h * k));
  const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(pic, x, y, w, h, 0, 0, cv.width, cv.height);
  let out = null;
  seg.segment(cv, (res) => { const ms = res.confidenceMasks || [], m = ms[ms.length - 1]; if (m) out = { conf: m.getAsFloat32Array().slice(), w: m.width, h: m.height }; });
  cv.width = cv.height = 0;
  return out;
}
function placeMask(m, fx, fy, fw, fh, W, H) { // the part's mask put back in its place in the whole photo
  const out = new Float32Array(W * H), y0 = Math.max(0, Math.floor(fy * H)), y1 = Math.min(H, Math.ceil((fy + fh) * H)), x0 = Math.max(0, Math.floor(fx * W)), x1 = Math.min(W, Math.ceil((fx + fw) * W));
  for (let y = y0; y < y1; y++) {
    const v = clamp((((y + 0.5) / H - fy) / fh) * m.h - 0.5, 0, m.h - 1), vi = Math.min(m.h - 2, v | 0), vf = v - vi;
    for (let x = x0; x < x1; x++) {
      const u = clamp((((x + 0.5) / W - fx) / fw) * m.w - 0.5, 0, m.w - 1), ui = Math.min(m.w - 2, u | 0), uf = u - ui, o = vi * m.w + ui, c = m.conf;
      out[y * W + x] = (c[o] * (1 - uf) + c[o + 1] * uf) * (1 - vf) + (c[o + m.w] * (1 - uf) + c[o + m.w + 1] * uf) * vf;
    }
  }
  return out;
}

// --- mask -> cut (pure, also used by tests)
export function maskToCut(conf, W, H, person = 1e9) {
  // the kernels go by the photo's long side, but never wider than fits the person (a small person keeps the fingers)
  const N = W * H, Lside = Math.min(Math.max(W, H), person);
  // 1. blur with sigma 0.6% of the long side: three box passes (close to a Gaussian)
  const sig = Lside * 0.006, br = Math.max(1, Math.round((Math.sqrt((12 * sig * sig) / 3 + 1) - 1) / 2));
  let a = Float32Array.from(conf), b = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) { boxH(a, b, W, H, br); boxV(b, a, W, H, br); }
  let bin = new Uint8Array(N);
  for (let i = 0; i < N; i++) bin[i] = a[i] > CUT.thr ? 1 : 0;
  // 2. open (no thin spikes or chair arms), then close (no notches) with round kernels
  const rad = (f) => ((((Lside * f) | 0) | 1) - 1) / 2, ko = rad(CUT.open), kc = rad(CUT.close);
  if (ko >= 1) bin = openDisc(bin, W, H, ko);
  if (kc >= 1) bin = closeDisc(bin, W, H, kc);
  // connected parts (8-connected)
  const lab = new Int32Array(N), areas = [0], stack = new Int32Array(N);
  let nl = 0;
  for (let i = 0; i < N; i++) {
    if (!bin[i] || lab[i]) continue;
    nl++; let sp = 0, area = 0; stack[sp++] = i; lab[i] = nl;
    while (sp) {
      const p = stack[--sp]; area++;
      const x = p % W, y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx; if (bin[q] && !lab[q]) { lab[q] = nl; stack[sp++] = q; }
      }
    }
    areas.push(area);
  }
  if (!nl) return null;
  let big = 1; for (let l = 2; l <= nl; l++) if (areas[l] > areas[big]) big = l;
  const keep = []; for (let l = 1; l <= nl; l++) if (areas[l] >= areas[big] * 0.15) keep.push(l);
  let kept = 0; for (const l of keep) kept += areas[l];
  const cover = kept / N;
  // how sure the model is inside the shape: people score high, a scarf or a sofa scores lower
  const keepSet = new Uint8Array(nl + 1); for (const l of keep) keepSet[l] = 1;
  let cs = 0, cn = 0; for (let i = 0; i < N; i++) if (keepSet[lab[i]]) { cs += conf[i]; cn++; }
  const sure = cn ? cs / cn : 0;
  if (cover < MIN_COVER || cover > MAX_COVER) return { off: true, cover, sure };
  // outlines
  const polys = [], holes = [];
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  const outline = (map, l) => {
    const c = trace(map, W, H, l); if (c.length < 6) return null;
    let per = 0; for (let i = 0; i < c.length; i += 2) { const j = (i + 2) % c.length; per += Math.hypot(c[j] - c[i], c[j + 1] - c[i + 1]); }
    return simplifyClosed(c, Math.max(1.0, per * 0.0022));
  };
  const norm = (s) => { const n = new Float32Array(s.length); for (let i = 0; i < s.length; i += 2) { n[i] = s[i] / W; n[i + 1] = s[i + 1] / H; } return n; };
  for (const l of keep) {
    const s = outline(lab, l); if (!s) continue;
    for (let i = 0; i < s.length; i += 2) { bx0 = Math.min(bx0, s[i]); bx1 = Math.max(bx1, s[i]); by0 = Math.min(by0, s[i + 1]); by1 = Math.max(by1, s[i + 1]); }
    polys.push(norm(s));
  }
  // holes: background parts (4-connected) that never touch the photo's edge. Big ones are cut out, small ones stay filled
  {
    const hl = new Int32Array(N); let nh = 0;
    for (let i = 0; i < N; i++) {
      if (keepSet[lab[i]] || hl[i]) continue;
      nh++; let sp = 0, area = 0, open = false, pc = 0; stack[sp++] = i; hl[i] = nh;
      while (sp) {
        const p = stack[--sp], x = p % W, y = (p / W) | 0; area++; pc += conf[p];
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) open = true;
        if (x > 0 && !hl[p - 1] && !keepSet[lab[p - 1]]) { hl[p - 1] = nh; stack[sp++] = p - 1; }
        if (x < W - 1 && !hl[p + 1] && !keepSet[lab[p + 1]]) { hl[p + 1] = nh; stack[sp++] = p + 1; }
        if (y > 0 && !hl[p - W] && !keepSet[lab[p - W]]) { hl[p - W] = nh; stack[sp++] = p - W; }
        if (y < H - 1 && !hl[p + W] && !keepSet[lab[p + W]]) { hl[p + W] = nh; stack[sp++] = p + W; }
      }
      if (!open && area >= N * CUT.hole && pc / area < 0.25) { // clearly background (measured: real gaps 0.03 to 0.11, doubtful spots on a shirt 0.32 to 0.47)
        const s = outline(hl, nh); if (s) holes.push(norm(s)); }
    }
  }
  if (!polys.length) return null;
  // head: the top of the main shape. Width of the shape a little below its top = head size.
  let top = -1;
  for (let y = 0; y < H && top < 0; y++) for (let x = 0; x < W; x++) if (lab[y * W + x] === big) { top = y; break; }
  let bot = top; for (let y = H - 1; y > top; y--) { let f = false; for (let x = 0; x < W; x++) if (lab[y * W + x] === big) { f = true; break; } if (f) { bot = y; break; } }
  const span = (y) => { let x0 = -1, x1 = -1; for (let x = 0; x < W; x++) if (lab[y * W + x] === big) { if (x0 < 0) x0 = x; x1 = x; } return x0 < 0 ? null : [x0, x1]; };
  const bh = bot - top + 1;
  // width of the shape per row (pixels of the main part), smoothed
  const y1 = Math.min(bot, top + Math.round(bh * 0.55)), n = y1 - top + 1, wr = new Float32Array(n);
  // follow the head's own run of pixels down from the top, so raised hands beside it do not count
  const runs = []; let cx = -1;
  for (let y = top; y <= y1; y++) {
    let best = null, bd = 1e9;
    for (let x = 0; x < W; x++) if (lab[y * W + x] === big) { const a = x; while (x + 1 < W && lab[y * W + x + 1] === big) x++; const d = cx < 0 ? -(x - a) : cx < a ? a - cx : cx > x ? cx - x : 0; if (d < bd) { bd = d; best = [a, x]; } }
    if (!best) best = runs[runs.length - 1] || [0, W - 1];
    const w = best[1] - best[0] + 1, prev = runs.length ? runs[runs.length - 1][1] - runs[runs.length - 1][0] + 1 : w;
    if (cx < 0 || w < prev * 1.25) cx = (best[0] + best[1]) / 2; // a sudden jump in width is an arm joining: keep the old middle
    runs.push(best); wr[y - top] = w;
  }
  const ws = wr.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { s += wr[j]; k++; } return s / k; });
  // the widest row near the top is the head (or a hat brim); the neck is the narrowest row below it, before the shoulders
  let A = 0; const aEnd = Math.min(n - 1, Math.round(bh * 0.22)); for (let i = 1; i <= aEnd; i++) if (ws[i] > ws[A]) A = i;
  let neck = -1, nm = 1e9;
  for (let i = A + 1; i < n; i++) { if (ws[i] > ws[A] * 1.5 && neck >= 0) break; if (ws[i] < nm) { nm = ws[i]; neck = i; } }
  let hh = neck > 0 ? neck : Math.round(bh * 0.16);
  if (hh < bh * 0.06) hh = Math.round(bh * 0.16);
  const hy = top + hh * 0.62;
  const sp2 = runs[Math.min(runs.length - 1, Math.round(hy) - top)] || span(Math.round(hy)) || [0, W - 1];
  const hs = Math.max(hh, (sp2[1] - sp2[0] + 1) * 0.9);
  const head = { x: (sp2[0] + sp2[1] + 1) / 2 / W, y: hy / H, s: hs / H, sw: hs / W, top: top / H };
  // the chin: the last row that is still about as narrow as the neck, just before the shoulders widen
  let cr = hh; if (neck > 0) for (let i = neck; i < n && ws[i] <= ws[A] * 1.5; i++) if (ws[i] <= nm * 1.1) cr = i;
  const neck01 = (top + cr) / H;
  return { polys, holes, bbox: { x: bx0 / W, y: by0 / H, w: (bx1 - bx0) / W, h: (by1 - by0) / H }, cover, sure, head: { ...head, neck: neck01 }, mw: W, mh: H, off: sure < MIN_SURE };
}
// binary morphology with a disc of radius r, through exact squared distance transforms (Felzenszwalb).
// Outside the picture counts as "person" when eroding (as OpenCV does), so a person cut by the photo edge stays cut there.
function distSq(seed, W, H) { // squared distance of every pixel to the nearest seed pixel
  const INF = 1e12, d = new Float64Array(W * H), n = Math.max(W, H);
  const f = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n), o = new Float64Array(n);
  const pass = (len, get, set) => {
    for (let q = 0; q < len; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s;
      for (;;) { const p = v[k]; s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; o[q] = (q - p) * (q - p) + f[p]; }
    for (let q = 0; q < len; q++) set(q, o[q]);
  };
  for (let x = 0; x < W; x++) pass(H, (y) => (seed[y * W + x] ? 0 : INF), (y, val) => { d[y * W + x] = val; });
  for (let y = 0; y < H; y++) { const r = y * W; pass(W, (x) => d[r + x], (x, val) => { d[r + x] = val; }); }
  return d;
}
function erodeDisc(bin, W, H, r) {
  const bg = new Uint8Array(W * H); let any = false;
  for (let i = 0; i < bin.length; i++) if (!bin[i]) { bg[i] = 1; any = true; }
  if (!any) return Uint8Array.from(bin);
  const d = distSq(bg, W, H), out = new Uint8Array(W * H), r2 = r * r;
  for (let i = 0; i < out.length; i++) out[i] = d[i] > r2 ? 1 : 0;
  return out;
}
function dilateDisc(bin, W, H, r) {
  let any = false; for (let i = 0; i < bin.length; i++) if (bin[i]) { any = true; break; }
  if (!any) return Uint8Array.from(bin);
  const d = distSq(bin, W, H), out = new Uint8Array(W * H), r2 = r * r;
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= r2 ? 1 : 0;
  return out;
}
const openDisc = (b, W, H, r) => dilateDisc(erodeDisc(b, W, H, r), W, H, r);
const closeDisc = (b, W, H, r) => erodeDisc(dilateDisc(b, W, H, r), W, H, r);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function boxH(src, dst, W, H, r) {
  const d = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const o = y * W; let s = 0;
    for (let x = -r; x <= r; x++) s += src[o + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) { dst[o + x] = s / d; s += src[o + clamp(x + r + 1, 0, W - 1)] - src[o + clamp(x - r, 0, W - 1)]; }
  }
}
function boxV(src, dst, W, H, r) {
  const d = 2 * r + 1;
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += src[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) { dst[y * W + x] = s / d; s += src[clamp(y + r + 1, 0, H - 1) * W + x] - src[clamp(y - r, 0, H - 1) * W + x]; }
  }
}
// Moore-neighbour outline of label l. Returns [x, y, ...] at pixel corners-ish (centres + 0.5).
const DX = [-1, -1, 0, 1, 1, 1, 0, -1], DY = [0, -1, -1, -1, 0, 1, 1, 1];
function trace(lab, W, H, l) {
  let s = -1; for (let i = 0; i < W * H; i++) if (lab[i] === l) { s = i; break; }
  if (s < 0) return [];
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && lab[y * W + x] === l;
  const sx = s % W, sy = (s / W) | 0, out = [sx + 0.5, sy + 0.5];
  let cx = sx, cy = sy, back = 0; // the raster scan came from the west, which is background
  let atStart = 0;
  for (let guard = 0; guard < W * H * 2; guard++) {
    let found = -1;
    for (let i = 1; i <= 8; i++) { const d = (back + i) % 8; if (at(cx + DX[d], cy + DY[d])) { found = d; break; } }
    if (found < 0) break; // a single pixel
    const pd = (found + 7) % 8, px = cx + DX[pd], py = cy + DY[pd];
    const nx = cx + DX[found], ny = cy + DY[found];
    let nb = 0; for (let j = 0; j < 8; j++) if (nx + DX[j] === px && ny + DY[j] === py) { nb = j; break; }
    if (nx === sx && ny === sy) { atStart++; if (nb === 0 || atStart > 2) break; } // Jacob's stop, with a guard
    cx = nx; cy = ny; back = nb;
    out.push(cx + 0.5, cy + 0.5);
  }
  if (out.length >= 4 && out[out.length - 2] === out[0] && out[out.length - 1] === out[1]) out.length -= 2;
  return out;
}
function dp(pts, i0, i1, eps, keep) {
  const st = [[i0, i1]];
  while (st.length) {
    const [a, b] = st.pop(); if (b <= a + 1) continue;
    const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i * 2] - ax) * dy - (pts[i * 2 + 1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
}
function simplifyClosed(c, eps) {
  const n = c.length / 2; if (n < 8) return c;
  let far = 0, fd = -1; for (let i = 1; i < n; i++) { const d = Math.hypot(c[i * 2] - c[0], c[i * 2 + 1] - c[1]); if (d > fd) { fd = d; far = i; } }
  const pts = new Float64Array((n + 1) * 2); pts.set(c); pts[n * 2] = c[0]; pts[n * 2 + 1] = c[1];
  const keep = new Uint8Array(n + 1); keep[0] = keep[far] = keep[n] = 1;
  dp(pts, 0, far, eps, keep); dp(pts, far, n, eps, keep);
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}
