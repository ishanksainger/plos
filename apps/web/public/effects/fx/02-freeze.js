// 02-freeze.js: Freeze card? Real ice.
// You turn on the switch, and frost grows over the bank card from its edges: thick clear ice with crystals,
// a cold shine and a little mist. Turn it off and the ice cracks and the pieces fall away. Plain 2D canvas, no library.
// How to call it:  import { mount } from './02-freeze.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   The stage is any box (position: relative; overflow: hidden). Picture: lounge.webp (the blurred room behind).
//   For your own card: new Ice(canvasOverYourCard, cardRectInsideIt).freeze() and .crack().
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => (t = clamp(t), t * t * (3 - 2 * t));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hs = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hs(i, j) * (1 - u) + hs(i + 1, j) * u) * (1 - v) + (hs(i, j + 1) * (1 - u) + hs(i + 1, j + 1) * u) * v; };
const fbm = (x, y) => vn(x, y) * 0.55 + vn(x * 2.1 + 5, y * 2.1 + 3) * 0.3 + vn(x * 4.3 + 1, y * 4.3 + 7) * 0.15;
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Ice on a canvas that covers the card (card = {x, y, w, h, r} in CSS px of the canvas)
export class Ice {
  constructor(canvas, card) {
    this.c = canvas; this.k = card; const W = (this.W = canvas.clientWidth), H = (this.H = canvas.clientHeight);
    const d = (this.d = Math.min(devicePixelRatio || 1, 2)); canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    this.x = canvas.getContext('2d'); this.x.setTransform(d, 0, 0, d, 0, 0);
    const m = 22, S = 3, gw = (this.gw = Math.ceil((card.w + 2 * m) / S)), gh = (this.gh = Math.ceil((card.h + 2 * m) / S)); this.m = m; this.S = S;
    this.arr = new Float32Array(gw * gh); this.out = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const px = i * S - m, py = j * S - m, de = Math.min(px, card.w - px, py, card.h - py), n = fbm(px * 0.035, py * 0.035);
      const streak = vn(px * 0.012 + py * 0.05, py * 0.012 - px * 0.05);   // feathery streaks
      this.arr[j * gw + i] = de >= 0 ? 0.04 + (de / (card.h * 0.5)) * 0.78 + (n - 0.5) * 0.42 - streak * 0.12 : 0.05 + (-de / m) * 0.9 + (n - 0.5) * 0.5;
      this.out[j * gw + i] = de >= 0 ? 1 : clamp(1 + de / m) * (n > 0.45 ? 1 : 0.35);
    }
    this.mk = document.createElement('canvas'); this.mk.width = gw; this.mk.height = gh; this.mx = this.mk.getContext('2d'); this.img = this.mx.createImageData(gw, gh);
    this.tex = this.texture();
  }
  texture() {   // the ice itself, drawn once
    const { w, h: ch, r } = this.k, m = this.m, d = this.d, t = document.createElement('canvas'); t.width = Math.round((w + 2 * m) * d); t.height = Math.round((ch + 2 * m) * d);
    const x = t.getContext('2d'); x.scale(d, d); x.translate(m, m);
    // thickness: whiter and thicker near the edges
    const g = document.createElement('canvas'), gw = this.gw, gh = this.gh; g.width = gw; g.height = gh; const gx = g.getContext('2d'), id = gx.createImageData(gw, gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const px = i * this.S - m, py = j * this.S - m, de = Math.min(px, w - px, py, ch - py), thick = clamp(1 - de / (ch * 0.42)), n = fbm(px * 0.06 + 9, py * 0.06);
      const a = (0.1 + 0.42 * thick + 0.16 * n) * (de < 0 ? 0.8 : 1), o = (j * gw + i) * 4;
      id.data[o] = 226 + 29 * n; id.data[o + 1] = 240 + 15 * n; id.data[o + 2] = 255; id.data[o + 3] = 255 * clamp(a);
    }
    gx.putImageData(id, 0, 0); x.drawImage(g, -m, -m, w + 2 * m, ch + 2 * m);
    // crystals: branching feathers from the edges inwards
    const R = rng(7), fern = (px, py, a, len, depth) => {
      let cx = px, cy = py; const steps = Math.max(2, len / 5);
      x.beginPath(); x.moveTo(cx, cy);
      for (let s = 0; s < steps; s++) { a += (R() - 0.5) * 0.35; cx += Math.cos(a) * 5; cy += Math.sin(a) * 5; x.lineTo(cx, cy);
        if (depth > 0 && R() < 0.33) { const side = R() < 0.5 ? 1 : -1; const keep = [cx, cy]; x.stroke(); fern(keep[0], keep[1], a + side * 1.05, len * 0.45, depth - 1); x.beginPath(); x.moveTo(cx, cy); } }
      x.stroke();
    };
    x.lineCap = 'round';
    for (const [wid, col] of [[3, 'rgba(255,255,255,.08)'], [1, 'rgba(255,255,255,.5)']]) {
      x.lineWidth = wid; x.strokeStyle = col; const R0 = rng(3);
      for (let k = 0; k < 26; k++) {
        const side = k % 4, u = R0(); let px, py, a;
        if (side === 0) { px = u * w; py = -4; a = Math.PI / 2; } else if (side === 1) { px = w + 4; py = u * ch; a = Math.PI; } else if (side === 2) { px = u * w; py = ch + 4; a = -Math.PI / 2; } else { px = -4; py = u * ch; a = 0; }
        a += (R0() - 0.5) * 0.9; fern(px, py, a, 30 + R0() * ch * 0.45, 2);
        if (side === 2 && R0() < 0.7) fern(px, ch + 2, Math.PI / 2 + (R0() - 0.5) * 0.8, 8 + R0() * 16, 1);   // icicle feathers under the card
      }
    }
    for (let k = 0; k < 160; k++) { const a = R(); x.fillStyle = `rgba(255,255,255,${0.35 + 0.6 * a})`; x.fillRect(R() * w, R() * ch, a > 0.9 ? 2 : 1, a > 0.9 ? 2 : 1); }
    // a clear thick rim and a glossy top
    x.beginPath(); x.roundRect(2, 2, w - 4, ch - 4, r); x.lineWidth = 2.5; x.strokeStyle = 'rgba(255,255,255,.55)'; x.stroke();
    const gl = x.createLinearGradient(0, 0, w * 0.5, ch); gl.addColorStop(0, 'rgba(255,255,255,.34)'); gl.addColorStop(0.35, 'rgba(255,255,255,0)'); x.fillStyle = gl; x.beginPath(); x.roundRect(0, 0, w, ch, r); x.fill();
    return t;
  }
  draw(u, shine = -1, mist = 0, t = 0) {   // u: 0 none .. 1.25 all frozen
    const { x, k, m, gw, gh } = this, D = this.img.data;
    for (let i = 0; i < gw * gh; i++) D[i * 4 + 3] = 255 * smooth((u - this.arr[i]) / 0.12) * this.out[i];
    this.mx.putImageData(this.img, 0, 0);
    x.clearRect(0, 0, this.W, this.H); x.globalCompositeOperation = 'source-over';
    x.drawImage(this.tex, k.x - m, k.y - m, k.w + 2 * m, k.h + 2 * m);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(this.mk, k.x - m, k.y - m, k.w + 2 * m, k.h + 2 * m);
    x.globalCompositeOperation = 'source-atop';
    if (shine >= 0 && shine <= 1) { const sx = k.x - k.w * 0.6 + shine * k.w * 2.2, g = x.createLinearGradient(sx - 60, k.y, sx + 60, k.y + k.h * 0.6);
      g.addColorStop(0, 'rgba(200,235,255,0)'); g.addColorStop(0.5, 'rgba(235,248,255,.75)'); g.addColorStop(1, 'rgba(200,235,255,0)'); x.fillStyle = g; x.fillRect(k.x - m, k.y - m, k.w + 2 * m, k.h + 2 * m); }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6 && mist > 0; i++) {   // a little cold mist that drifts off the ice
      const px = k.x + k.w * (0.08 + 0.17 * i) + Math.sin(t * 0.7 + i) * 10, py = k.y + k.h + 6 - ((t * 9 + i * 13) % 36), rr = 34 + 10 * Math.sin(i * 2.1);
      const g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, `rgba(225,242,255,${0.2 * mist})`); g.addColorStop(1, 'rgba(225,242,255,0)'); x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
  }
  crack(o) {   // o = point of the crack; returns pieces of the current picture that can fall
    const k = this.k, n = 9, R = rng(11), A = [...Array(n)].map((_, i) => (i + 0.2 + R() * 0.6) / n * Math.PI * 2), far = 2 * Math.hypot(k.w, k.h);
    const ring = (a) => Math.min(k.w, k.h) * (0.32 + 0.1 * Math.sin(a * 3 + 1)), P = (a, r) => [o[0] + Math.cos(a + 0.06 * Math.sin(r * 0.06)) * r, o[1] + Math.sin(a + 0.06 * Math.sin(r * 0.06)) * r];
    const snap = document.createElement('canvas'); snap.width = this.c.width; snap.height = this.c.height; snap.getContext('2d').drawImage(this.c, 0, 0);
    const pieces = [], lines = [];
    for (let i = 0; i < n; i++) {
      const a0 = A[i], a1 = i + 1 < n ? A[i + 1] : A[0] + Math.PI * 2, arc = (r, rev) => { const p = []; for (let s = 0; s <= 6; s++) { const a = a0 + (a1 - a0) * (rev ? 1 - s / 6 : s / 6); p.push(P(a, r(a))); } return p; };
      const inner = [o, ...arc(ring)], outer = [...arc(ring), ...arc(() => far, true)];
      for (const poly of [inner, outer]) { const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length, out = Math.atan2(cy - o[1], cx - o[0]);
        pieces.push({ poly, cx, cy, vx: Math.cos(out) * (30 + 60 * R()), vy: -60 - 90 * R(), va: (R() - 0.5) * 5, delay: R() * 0.12 }); }
      const ray = []; for (let r = 0; r <= far; r += 8) ray.push(P(a0, r)); lines.push(ray, arc(ring));
    }
    return { snap, pieces, lines };
  }
  drawCrack(C, u, t) {   // u: 0..1 cracks spreading; t: seconds of falling
    const { x, d } = this; x.clearRect(0, 0, this.W, this.H);
    if (t <= 0) { x.drawImage(C.snap, 0, 0, this.W, this.H); x.save(); x.beginPath(); x.roundRect(this.k.x - 6, this.k.y - 6, this.k.w + 12, this.k.h + 12, this.k.r + 6); x.clip(); x.lineWidth = 1.4; x.strokeStyle = 'rgba(255,255,255,.95)'; x.shadowColor = 'rgba(120,180,255,.9)'; x.shadowBlur = 6;
      for (const L of C.lines) { const nn = Math.max(2, Math.ceil(L.length * u)); x.beginPath(); x.moveTo(...L[0]); for (let i = 1; i < nn; i++) x.lineTo(...L[i]); x.stroke(); } x.restore(); return; }
    for (const p of C.pieces) {
      const s = Math.max(0, t - p.delay), dx = p.vx * s, dy = p.vy * s + 900 * s * s, a = p.va * s;
      x.save(); x.globalAlpha = clamp(1.4 - s * 1.1); x.translate(p.cx + dx, p.cy + dy); x.rotate(a); x.translate(-p.cx, -p.cy);
      x.beginPath(); p.poly.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); x.clip();
      x.drawImage(C.snap, 0, 0, this.W, this.H); x.restore();
    }
  }
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let raf = 0, busy = false;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=sw]', 800], ['wait', 2700], ['tap', '[data-k=sw]', 500], ['wait', 1700]], tail: 900, reset: build };
  async function build() {
    cancelAnimationFrame(raf); busy = false;
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.2) 40%,rgba(0,0,0,.55))', bg);
    const title = h('div', `position:absolute;left:${22 * f}px;right:${16 * f}px;top:${26 * f}px;color:#fff;font:400 ${Math.round(25 * f)}px/1.1 "Archivo Black","Arial Black",sans-serif`, null, 'Lost your key card?');
    h('div', `margin-top:8px;font:500 15px/1.35 Inter,system-ui,sans-serif;color:rgba(255,255,255,.8)`, title, 'Freeze it. Then no door opens with it.');
    const cw = Math.round(W * 0.8), ch = Math.round(cw / 1.586), cx = Math.round((W - cw) / 2), cy = Math.round(118 * f), r = 16;
    const card = h('div', `position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;height:${ch}px;border-radius:${r}px;overflow:hidden;color:#fff;
      background:radial-gradient(120% 90% at 85% 0%,#3a62c9 0%,rgba(58,98,201,0) 55%),linear-gradient(135deg,#1d3d8f,#0f2257 58%,#081333);box-shadow:0 22px 44px -18px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.25)`);
    h('div', `position:absolute;left:18px;top:16px;font:800 15px/1 Inter,system-ui,sans-serif;letter-spacing:.14em;color:#f3c46b`, card, 'MOON HOTEL');
    const moon = h('div', 'position:absolute;right:20px;top:12px;width:26px;height:26px;border-radius:50%;box-shadow:inset -7px 3px 0 0 #f3c46b', card);
    moon.setAttribute('aria-hidden', 'true');
    const chip = h('div', `position:absolute;left:18px;top:${ch * 0.36}px;width:42px;height:31px;border-radius:7px;background:linear-gradient(135deg,#f7dc9a,#c99a45);box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)`, card);
    h('div', 'position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(0,0,0,.3)', chip); h('div', 'position:absolute;top:0;bottom:0;left:50%;width:1px;background:rgba(0,0,0,.3)', chip);
    h('div', `position:absolute;left:72px;top:${ch * 0.33}px;font:400 ${Math.round(26 * f)}px/1.2 "Archivo Black","Arial Black",sans-serif`, card, 'Room 7');
    h('div', `position:absolute;left:18px;bottom:14px;font:600 15px/1 Inter,system-ui,sans-serif;color:rgba(255,255,255,.75);letter-spacing:.08em`, card, 'KEY CARD');
    h('div', `position:absolute;right:18px;bottom:14px;font:600 15px/1 Inter,system-ui,sans-serif;color:rgba(255,255,255,.75)`, card, '2026');
    const fc = h('canvas', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3');
    const sw = h('button', `position:absolute;left:${cx}px;top:${cy + ch + 34 * f}px;width:${cw}px;height:56px;border-radius:28px;border:1px solid rgba(255,217,143,.45);z-index:4;cursor:pointer;
      background:rgba(20,15,10,.7);color:#fff;font:600 17px/1 Inter,system-ui,sans-serif;text-align:left;padding:0 0 0 22px;transition:background .5s,border-color .5s`);
    sw.dataset.k = 'sw'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', 'false');
    const label = h('span', '', sw, 'Freeze card');
    const track = h('span', 'position:absolute;right:12px;top:12px;width:56px;height:32px;border-radius:16px;background:rgba(255,255,255,.18);transition:background .4s', sw);
    const knob = h('span', 'position:absolute;left:3px;top:3px;width:26px;height:26px;border-radius:50%;background:#ffd98f;box-shadow:0 2px 6px rgba(0,0,0,.4);transition:transform .35s cubic-bezier(.3,1.4,.5,1),background .4s', track);
    const hint = still ? null : sw.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.6)' }, { boxShadow: '0 0 0 14px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    stage.replaceChildren(bg, title, card, fc, sw);
    const ice = new Ice(fc, { x: cx, y: cy, w: cw, h: ch, r }); let frozen = false;
    const set = (on) => { frozen = on; sw.setAttribute('aria-checked', String(on)); label.textContent = on ? 'Frozen' : 'Freeze card';
      knob.style.transform = on ? 'translateX(24px)' : 'none'; knob.style.background = on ? '#e8f6ff' : '#ffd98f'; track.style.background = on ? '#5fb6ff' : 'rgba(255,255,255,.18)';
      sw.style.background = on ? 'rgba(40,90,140,.55)' : 'rgba(20,15,10,.7)'; sw.style.borderColor = on ? 'rgba(190,230,255,.7)' : 'rgba(255,217,143,.45)'; };
    const cardLook = (k) => { card.style.filter = k > 0 ? `saturate(${1 - 0.55 * k}) brightness(${1 + 0.1 * k}) blur(${0.7 * k}px)` : ''; };
    sw.addEventListener('click', () => {
      if (busy) return; busy = true; hint?.cancel(); const t0 = performance.now();
      if (!frozen) {
        set(true);
        const loop = () => { const t = (performance.now() - t0) / 1000, u = Math.min(1.25, t / 1.45);
          ice.draw(u, (t - 1.5) / 0.8, smooth(t / 0.6) * (1 - 0.5 * smooth((t - 2) / 1.5)), t); cardLook(smooth(t / 1.5));
          if (t > 1.6) busy = false; if (t < 3.6) raf = requestAnimationFrame(loop); };
        raf = requestAnimationFrame(loop);
      } else {
        cancelAnimationFrame(raf); const C = ice.crack([cx + cw * 0.62, cy + ch * 0.42]);
        const loop = () => { const t = (performance.now() - t0) / 1000;
          ice.drawCrack(C, smooth(t / 0.28), t - 0.42); cardLook(1 - smooth((t - 0.45) / 0.6));
          if (t < 0.42) set(true); else if (frozen) set(false);
          if (t < 2.0) raf = requestAnimationFrame(loop); else { ice.x.clearRect(0, 0, W, H); busy = false; } };
        raf = requestAnimationFrame(loop);
      }
    });
  }
  ctrl.ready = build();
  return ctrl;
}
