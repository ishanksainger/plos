// 08-hole.js: Delete opens a black hole.
// Press Delete and a black hole with a bright ring and a spinning disc opens over the photos; the page bends round it,
// the photos are pulled in one by one, spinning and shrinking, then it closes with a flash. One WebGL2 shader, no library.
// How to call it:  import { mount } from './08-hole.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own page: blackHole(glCanvas, pageWithout, pageWith, holeX, holeY, [photo rects as [x,y,w,h]]) returns a promise.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => (t = clamp(t), t * t * (3 - 2 * t));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture ' + s)); i.src = s; });
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const END = 2.35;

const VS = `#version 300 es
out vec2 v; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uE, uF; uniform vec2 uR, uC; uniform float uT, uRs, uLens, uFlash; uniform vec4 uRect[4]; uniform float uS[4];
in vec2 v; out vec4 o;
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 disc(vec2 q, float front) {
  vec2 d = rot(q, -0.32); float e = length(vec2(d.x, d.y / 0.3)), a = atan(d.y / 0.3, d.x);
  if ((d.y > 0.0) != (front > 0.5)) return vec3(0.0);
  float band = smoothstep(uRs * 1.25, uRs * 1.7, e) * smoothstep(uRs * 3.6, uRs * 2.0, e);
  float streak = 0.55 + 0.45 * sin(a * 9.0 - uT * 10.0 + e * 0.2) * sin(a * 4.0 + uT * 6.0);
  vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.92, 0.7), smoothstep(uRs * 3.0, uRs * 1.4, e));
  return col * band * streak * 1.5 * (d.x < 0.0 ? 1.25 : 0.8);
}
void main() {
  vec2 px = vec2(v.x, 1.0 - v.y) * uR, q = px - uC; float r = length(q);
  float bend = uLens * uRs * uRs / max(r * r, 40.0), sw = uLens * 1.3 * uRs / max(r, uRs);
  vec2 sp = uC + rot(q, sw) * max(0.0, 1.0 - min(bend, 0.95));
  vec3 col = texture(uE, clamp(sp / uR, 0.0, 1.0)).rgb;
  for (int i = 0; i < 4; i++) {
    float s = uS[i]; if (s >= 1.0) continue;
    vec4 R = uRect[i]; vec2 c0 = R.xy + R.zw * 0.5;
    float e = pow(s, 1.5), k = max(0.02, 1.0 - e), ang = e * 5.0;
    vec2 pos = uC + rot(c0 - uC, e * 2.6) * (1.0 - e);
    vec2 l = rot(sp - pos, -ang);
    vec2 dir = normalize(uC - pos + 0.001); float st = 1.0 + 1.6 * e;       // stretched towards the hole
    vec2 lr = rot(l, -atan(dir.y, dir.x)); lr.x /= st; lr.y *= mix(1.0, 1.6, e); l = rot(lr, atan(dir.y, dir.x));
    vec2 lp = l / k + c0;
    if (all(greaterThan(lp, R.xy)) && all(lessThan(lp, R.xy + R.zw))) col = texture(uF, lp / uR).rgb * (1.0 + 0.6 * e * vec3(1.0, 0.6, 0.3));
  }
  col += disc(q, 0.0) * uLens;
  col *= smoothstep(uRs - 1.5, uRs + 1.5, r);                                  // the black shadow
  col += vec3(1.0, 0.9, 0.7) * exp(-abs(r - uRs * 1.06) * 0.7) * 1.3 * uLens;   // photon ring
  col += vec3(1.0, 0.75, 0.45) * exp(-abs(r - uRs * 1.5) * 0.25) * 0.25 * uLens * step(q.y, 0.0);
  col += disc(q, 1.0) * uLens;
  col += vec3(1.0, 0.95, 0.85) * (exp(-r * 0.05) * 1.6 + exp(-r * 0.012) * 0.25) * uFlash;
  o = vec4(col, 1.0);
}`;

// blackHole: plays once (CSS px everywhere). Returns a promise.
export function blackHole(canvas, E, F, cx, cy, rects, keep = {}) {
  const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.5 : 2);
  canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
  const g = keep.g || (keep.g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false }));
  if (!g) return Promise.reject(new Error('no webgl2'));
  if (!keep.U) {
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    keep.U = {}; for (const n of ['uE', 'uF', 'uR', 'uC', 'uT', 'uRs', 'uLens', 'uFlash', 'uRect', 'uS']) keep.U[n] = g.getUniformLocation(p, n);
  }
  const U = keep.U;
  (keep.tex || []).forEach((t) => g.deleteTexture(t));
  keep.tex = [E, F].map((im, i) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); return t; });
  g.uniform1i(U.uE, 0); g.uniform1i(U.uF, 1); g.viewport(0, 0, canvas.width, canvas.height);
  g.uniform2f(U.uR, W, H); g.uniform2f(U.uC, cx, cy); g.uniform4fv(U.uRect, rects.flat());
  const Rmax = Math.min(W, H) * 0.095;
  return new Promise((done) => {
    const t0 = performance.now();
    const frame = () => {
      const s = (performance.now() - t0) / 1000, open = smooth(s / 0.3), shut = 1 - smooth((s - 1.82) / 0.16);
      g.uniform1f(U.uT, s); g.uniform1f(U.uRs, Rmax * (open + 0.25 * Math.sin(clamp(s / 0.3) * Math.PI) * 0.6) * shut);
      g.uniform1f(U.uLens, open * shut); g.uniform1f(U.uFlash, Math.max(0, Math.sin(clamp((s - 1.9) / 0.4) * Math.PI)) * (s > 1.9 ? 1 : 0));
      g.uniform1fv(U.uS, [0, 1, 2, 3].map((i) => clamp((s - 0.42 - i * 0.3) / 0.6)));
      g.drawArrays(g.TRIANGLES, 0, 3);
      if (s < END) keep.raf = requestAnimationFrame(frame); else done();
    };
    keep.raf = requestAnimationFrame(frame);
  });
}

// ---------- the Moon Hotel demo page ----------
function sheet(W, H) { const d = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas'); c.width = Math.round(W * d); c.height = Math.round(H * d); const x = c.getContext('2d'); x.scale(d, d); return [c, x]; }
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  const keep = {}; let glc = null, pics = null;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=del]', 800], ['wait', 2600]], tail: 1500, reset: build, sleep };
  async function paint(W, H) {
    pics = pics || await Promise.all(['lounge.webp', 'photo0.webp', 'photo1.webp', 'photo2.webp', 'photo3.webp'].map((f) => load(src(f))));
    if (document.fonts) await Promise.all([document.fonts.load('30px "Archivo Black"'), document.fonts.load('700 16px Inter')]).catch(() => {});
    const f = W / 360, gx = 20 * f, gap = 12, pw = (W - 2 * gx - gap) / 2, ph = pw / 1.833, gy = 112 * f;
    const rects = [0, 1, 2, 3].map((i) => [gx + (i % 2) * (pw + gap), gy + Math.floor(i / 2) * (ph + gap), pw, ph]);
    const bx = W / 2 - 90, by = gy + 2 * ph + gap + 34 * f, bw = 180, bh = 54;
    const page = (photos, state) => {
      const [c, x] = sheet(W, H), bg = pics[0], s = Math.max(W / bg.width, H / bg.height);
      x.drawImage(bg, (W - bg.width * s) / 2, (H - bg.height * s) / 2, bg.width * s, bg.height * s); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#fff'; x.font = `${Math.round(27 * f)}px "Archivo Black", "Arial Black", sans-serif`; x.fillText('Old photos', 22 * f, 56 * f);
      x.font = '500 15px Inter, system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,.72)'; x.fillText(state === 2 ? 'Nothing left.' : '4 photos', 22 * f, 82 * f);
      rects.forEach(([rx, ry, rw, rh], i) => {
        x.beginPath(); x.roundRect(rx, ry, rw, rh, 10);
        if (photos) { x.save(); x.clip(); x.drawImage(pics[1 + i], rx, ry, rw, rh); x.restore(); }
        else { x.setLineDash([5, 5]); x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 1.5; x.stroke(); x.setLineDash([]); }
      });
      if (state === 2) { x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `${Math.round(24 * f)}px "Archivo Black", "Arial Black", sans-serif`; x.fillText('All gone.', W / 2, gy + ph + gap / 2 + 9 * f); x.textAlign = 'left'; }
      x.beginPath(); x.roundRect(bx, by, bw, bh, bh / 2);
      if (state === 0) { const g = x.createLinearGradient(0, by, 0, by + bh); g.addColorStop(0, '#ffe3a3'); g.addColorStop(0.55, '#f3c46b'); g.addColorStop(1, '#d6a043'); x.fillStyle = g; }
      else x.fillStyle = 'rgba(255,255,255,.12)';
      x.fill(); x.fillStyle = state === 0 ? '#1c1406' : 'rgba(255,255,255,.75)'; x.font = '700 18px Inter, system-ui, sans-serif'; x.textAlign = 'center';
      x.fillText(state === 0 ? 'Delete all' : state === 1 ? 'Deleting' : 'Deleted', W / 2, by + bh / 2 + 6); x.textAlign = 'left';
      return c;
    };
    return { start: page(true, 0), E: page(false, 1), F: page(true, 1), end: page(false, 2), rects, btn: [bx, by, bw, bh], hole: [W / 2, gy + ph + gap / 2] };
  }
  async function build() {
    cancelAnimationFrame(keep.raf);
    const W = stage.clientWidth, H = stage.clientHeight, P = await paint(W, H);
    const base = h('canvas', 'position:absolute;inset:0;width:100%;height:100%'); base.width = P.start.width; base.height = P.start.height; base.getContext('2d').drawImage(P.start, 0, 0);
    const [bx, by, bw, bh] = P.btn, btn = h('button', `position:absolute;left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px;border-radius:${bh / 2}px;border:0;background:transparent;color:transparent;cursor:pointer;z-index:4;font:700 16px/1 Inter,system-ui,sans-serif`, null, 'Delete all');
    btn.dataset.k = 'del';
    if (!still) btn.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.75)' }, { boxShadow: '0 0 0 16px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    stage.replaceChildren(base, btn); if (glc) { glc.style.display = 'none'; stage.append(glc); }
    if (opt.noGL) h('div', '', stage, 'Open this page in Chrome or Safari to play it.').className = 'fx-nogl';
    let busy = false;
    btn.addEventListener('click', async () => {
      if (busy) return; busy = true; btn.remove();
      if (opt.noGL) return;
      if (!glc) glc = h('canvas', 'position:absolute;inset:0;width:100%;height:100%;z-index:3', stage);
      glc.style.display = 'block'; opt.gl?.acquire(ctrl);
      try { await blackHole(glc, P.E, P.F, P.hole[0], P.hole[1], P.rects, keep); } catch (e) { console.error(e); }
      if (!base.isConnected) return;
      base.getContext('2d').drawImage(P.end, 0, 0); glc.style.display = 'none';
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
