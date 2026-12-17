// 01-burn.js: Launch burns the page.
// You press the button, and the page burns away from that exact point: the paper browns, a glowing ragged edge runs
// outwards with sparks, and the next page is already standing behind it. One WebGL2 shader, no library.
// How to call it:  import { mount } from './01-burn.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   The stage is any box (position: relative; overflow: hidden; for example 400 x 500). Pictures: cover.webp, rocket.webp, orbit.webp.
//   For your own pages: draw page A and page B into two canvases and call burn(glCanvas, pageA, pageB, x, y).
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture ' + s)); i.src = s; });
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DUR = 2.1;

const VS = `#version 300 es
out vec2 v; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uA, uB; uniform vec2 uR, uP; uniform float uT, uF, uFmax, uDur;
in vec2 v; out vec4 o;
float hs(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float edge(vec2 px) { return length(px - uP) + (fbm(px * 0.016 + 3.0) * 2.0 - 1.0) * 60.0 + (ns(px * 0.09 + 9.0) - 0.5) * 16.0; }
void main() {
  vec2 px = vec2(v.x, 1.0 - v.y) * uR, uv = px / uR;
  float e = uF - edge(px);                       // > 0: burned through
  vec3 a = texture(uA, uv).rgb, b = texture(uB, uv).rgb, col;
  float fl = 0.65 + 0.7 * ns(px * 0.11 + vec2(0.0, uT * 7.0));
  if (e < 0.0) {
    float heat = smoothstep(-90.0, -6.0, e);
    col = mix(a, a * vec3(0.62, 0.36, 0.17) + vec3(0.05, 0.02, 0.0), heat * 0.9);   // the paper browns ahead of the fire
    col = mix(col, vec3(0.035, 0.02, 0.012), smoothstep(-16.0, -2.0, e));            // black charred rim
    col += vec3(1.0, 0.36, 0.05) * exp(-(-e) * 0.18) * fl * 1.5;                       // glow on the rim
    col += vec3(1.0, 0.75, 0.3) * smoothstep(-26.0, -4.0, e) * 0.18 * fl * ns(px * 0.4 + uT * 3.0);
  } else {
    float hot = exp(-e * 0.05);
    col = b * (1.0 - 0.55 * hot) + vec3(0.6, 0.18, 0.02) * hot * 0.35;               // the next page, still warm near the edge
    col += vec3(1.0, 0.82, 0.45) * exp(-e * 0.9) * 1.6 * fl;                          // white-hot ragged line
  }
  // the first spark where the finger pressed
  float d0 = length(px - uP);
  col += vec3(1.0, 0.6, 0.2) * exp(-d0 * 0.06) * smoothstep(0.0, 0.08, uT) * (1.0 - smoothstep(0.1, 0.45, uT)) * 2.0;
  // sparks: every cell the fire reaches may throw one spark up
  vec2 c0 = floor(px / 22.0);
  for (int dx = -1; dx <= 1; dx++) for (int dy = 0; dy <= 4; dy++) {
    vec2 c = c0 + vec2(float(dx), float(dy)); float r = hs(c + 0.37);
    if (r < 0.62) continue;
    vec2 cc = (c + vec2(0.3 + 0.4 * hs(c + 1.7), 0.3 + 0.4 * hs(c + 2.9))) * 22.0;
    float ti = uDur * pow(clamp((edge(cc) + 20.0) / uFmax, 0.0, 1.0), 1.0 / 1.3), age = uT - ti;
    if (age < 0.0 || age > 0.95) continue;
    vec2 sp = cc + vec2(sin(age * 7.0 + r * 30.0) * 5.0 + (r - 0.8) * 90.0 * age, -age * (55.0 + 70.0 * hs(c + 5.1)));
    float k = 1.0 - age / 0.95;
    col += vec3(1.0, 0.62, 0.22) * k * k * exp(-length(px - sp) * 0.9) * 2.4;
  }
  o = vec4(col, 1.0);
}`;

// burn(glCanvas, pageA, pageB, x, y): plays the burn once on a WebGL2 canvas (x, y in CSS px). Returns a promise.
export function burn(canvas, A, B, x, y, keep = {}) {
  const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.5 : 2);
  canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
  const g = keep.g || (keep.g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false }));
  if (!g) return Promise.reject(new Error('no webgl2'));
  if (!keep.U) {
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    keep.U = {}; for (const n of ['uA', 'uB', 'uR', 'uP', 'uT', 'uF', 'uFmax', 'uDur']) keep.U[n] = g.getUniformLocation(p, n);
  }
  const U = keep.U;
  (keep.tex || []).forEach((t) => g.deleteTexture(t));
  keep.tex = [A, B].map((im, i) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); return t; });
  g.uniform1i(U.uA, 0); g.uniform1i(U.uB, 1);
  const fmax = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([cx, cy]) => Math.hypot(cx - x, cy - y))) + 90;
  g.viewport(0, 0, canvas.width, canvas.height); g.uniform2f(U.uR, W, H); g.uniform2f(U.uP, x, y); g.uniform1f(U.uFmax, fmax); g.uniform1f(U.uDur, DUR);
  return new Promise((done) => {
    const t0 = performance.now();
    const frame = () => {
      const t = (performance.now() - t0) / 1000;
      g.uniform1f(U.uT, t); g.uniform1f(U.uF, fmax * Math.pow(clamp(t / DUR), 1.3) - 20);
      g.drawArrays(g.TRIANGLES, 0, 3);
      if (t < DUR + 0.15) keep.raf = requestAnimationFrame(frame); else done();
    };
    keep.raf = requestAnimationFrame(frame);
  });
}

// ---------- the Moon Hotel demo page ----------
function sheet(W, H) { const d = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas'); c.width = Math.round(W * d); c.height = Math.round(H * d); const x = c.getContext('2d'); x.scale(d, d); return [c, x]; }
function cover(x, im, W, H) { const s = Math.max(W / im.width, H / im.height); x.drawImage(im, (W - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s); }

export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  const keep = {}; let glc = null, pics = null, busy = false;
  const ctrl = { demo: [['wait', 300], ['tap', '[data-k=go]', 800]], tail: 1900, reset: build, sleep };
  async function paint(W, H) {
    pics = pics || await Promise.all(['cover.webp', 'rocket.webp', 'orbit.webp'].map((f) => load(src(f))));
    if (document.fonts) await Promise.all([document.fonts.load('30px "Archivo Black"'), document.fonts.load('700 16px Inter')]).catch(() => {});
    const [cov, rocket, orbit] = pics, f = W / 360;
    const [A, a] = sheet(W, H); cover(a, cov, W, H);
    let gr = a.createLinearGradient(0, 0, 0, H * 0.4); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = gr; a.fillRect(0, 0, W, H * 0.4);
    a.fillStyle = '#fff'; a.font = `${Math.round(31 * f)}px "Archivo Black", "Arial Black", sans-serif`; a.textBaseline = 'alphabetic'; a.fillText('MOON HOTEL', 20 * f, 52 * f);
    a.font = `500 ${Math.max(15, Math.round(16 * f))}px Inter, system-ui, sans-serif`; a.fillStyle = 'rgba(255,255,255,.86)'; a.fillText('Your rocket is ready.', 20 * f, 76 * f);
    const rh = H * 0.36, rw = rh * rocket.width / rocket.height; a.drawImage(rocket, W / 2 - rw / 2, H * 0.80 - rh, rw, rh);
    const bw = 168 * f, bh = 52, bx = W / 2 - bw / 2, by = H - bh - 26 * f;
    gr = a.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, '#ffe3a3'); gr.addColorStop(0.55, '#f3c46b'); gr.addColorStop(1, '#d6a043');
    a.shadowColor = 'rgba(243,196,107,.55)'; a.shadowBlur = 24; a.fillStyle = gr; a.beginPath(); a.roundRect(bx, by, bw, bh, bh / 2); a.fill(); a.shadowBlur = 0;
    a.fillStyle = '#1c1406'; a.font = '700 18px Inter, system-ui, sans-serif'; a.textAlign = 'center'; a.fillText('Launch', W / 2 - 8, by + bh / 2 + 6);
    a.beginPath(); const ax = W / 2 + 32, ay = by + bh / 2; a.moveTo(ax, ay + 6); a.lineTo(ax, ay - 6); a.moveTo(ax - 5, ay - 1); a.lineTo(ax, ay - 6); a.lineTo(ax + 5, ay - 1); a.strokeStyle = '#1c1406'; a.lineWidth = 2.2; a.lineCap = 'round'; a.stroke();
    const [B, b] = sheet(W, H); cover(b, orbit, W, H);
    gr = b.createLinearGradient(0, 0, 0, H * 0.5); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = gr; b.fillRect(0, 0, W, H * 0.5);
    b.textAlign = 'center'; b.fillStyle = '#fff'; b.font = `${Math.round(36 * f)}px "Archivo Black", "Arial Black", sans-serif`;
    b.fillText('Welcome', W / 2, H * 0.2); b.fillText('aboard.', W / 2, H * 0.2 + 40 * f);
    b.font = `500 ${Math.max(15, Math.round(16 * f))}px Inter, system-ui, sans-serif`; b.fillStyle = 'rgba(255,255,255,.88)'; b.fillText('Your rocket is on its way.', W / 2, H * 0.2 + 72 * f);
    return { A, B, btn: [bx, by, bw, bh] };
  }
  async function build() {
    cancelAnimationFrame(keep.raf); busy = false;
    const W = stage.clientWidth, H = stage.clientHeight, P = await paint(W, H);
    const base = h('canvas', 'position:absolute;inset:0;width:100%;height:100%');
    base.width = P.A.width; base.height = P.A.height; base.getContext('2d').drawImage(P.A, 0, 0);
    const [bx, by, bw, bh] = P.btn;
    const btn = h('button', `position:absolute;left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px;border-radius:${bh / 2}px;border:0;background:transparent;cursor:pointer;z-index:4;color:transparent;font:700 16px/1 Inter,system-ui,sans-serif`, null, 'Launch');
    btn.dataset.k = 'go'; btn.setAttribute('aria-label', 'Launch');
    if (!still) btn.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.75)' }, { boxShadow: '0 0 0 16px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity, easing: 'ease-out' });
    stage.replaceChildren(base, btn); if (glc) { glc.style.display = 'none'; stage.append(glc); }
    if (opt.noGL) h('div', '', stage, 'Open this page in Chrome or Safari to play it.').className = 'fx-nogl';
    btn.addEventListener('click', async (e) => {
      if (busy) return; busy = true; btn.remove();
      const r = stage.getBoundingClientRect(), x = e.clientX ? e.clientX - r.left : bx + bw / 2, y = e.clientY ? e.clientY - r.top : by + bh / 2;
      if (opt.noGL) return;
      if (!glc) { glc = h('canvas', 'position:absolute;inset:0;width:100%;height:100%;z-index:3', stage); }
      glc.style.display = 'block'; opt.gl?.acquire(ctrl);
      try { await burn(glc, P.A, P.B, x, y, keep); } catch (err) { console.error(err); }
      if (!base.isConnected) return;
      const bc = base.getContext('2d'); bc.drawImage(P.B, 0, 0); glc.style.display = 'none';
    });
  }
  function sleep() {
    cancelAnimationFrame(keep.raf);
    if (keep.g) { keep.g.getExtension('WEBGL_lose_context')?.loseContext(); opt.gl?.release(ctrl); }
    for (const k in keep) delete keep[k]; glc?.remove(); glc = null; return build();
  }
  ctrl.ready = build();
  return ctrl;
}
