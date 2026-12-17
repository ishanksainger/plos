// 07-upload.js: Upload fills with water.
// Press Upload and water rises inside the photo with real waves (bent light, caustics, bubbles, a bright surface line);
// the percent number rides on the water. At 100 % it drains away and "Shared" shows. One WebGL2 shader, no library.
// How to call it:  import { mount } from './07-upload.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own upload: const w = new Water(canvasOverYourPhoto, photoCanvas); w.draw(seconds, progress 0..1, drain 0..1).
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => (t = clamp(t), t * t * (3 - 2 * t));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture ' + s)); i.src = s; });
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wave = (x, t, amp, chop) => amp * (Math.sin(x * 0.045 - t * 3.1) * 0.55 + Math.sin(x * 0.083 + t * 2.3 + 1.7) * 0.3 + Math.sin(x * 0.16 - t * 4.7) * 0.15 * chop);

const VS = `#version 300 es
out vec2 v; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uP; uniform vec2 uR; uniform float uT, uL, uAmp, uChop;
in vec2 v; out vec4 o;
float hs(float n) { return fract(sin(n * 91.7) * 43758.5453); }
float surf(float x) { return uR.y - uL + uAmp * (sin(x * 0.045 - uT * 3.1) * 0.55 + sin(x * 0.083 + uT * 2.3 + 1.7) * 0.3 + sin(x * 0.16 - uT * 4.7) * 0.15 * uChop); }
void main() {
  vec2 px = vec2(v.x, 1.0 - v.y) * uR;
  float sy = surf(px.x), dep = px.y - sy;
  vec3 c = texture(uP, px / uR).rgb;
  if (dep < 0.0) {
    c *= 1.0 - 0.25 * exp(dep * 0.12);                                   // the water darkens the photo just above it
    c += vec3(0.7, 0.9, 1.0) * 0.18 * exp(dep * 0.5);
  } else {
    float k = clamp(dep / 70.0, 0.0, 1.0);
    vec2 refr = vec2(sin(px.y * 0.06 + uT * 2.0 + px.x * 0.01), sin(px.x * 0.05 + uT * 1.7)) * (2.0 + 5.0 * k);
    c = texture(uP, clamp((px + refr) / uR, 0.0, 1.0)).rgb;
    c = mix(c, vec3(0.03, 0.30, 0.52), 0.30 + 0.32 * clamp(dep / uR.y, 0.0, 1.0));
    c *= vec3(0.82, 1.0, 1.08);
    float cs = sin(px.x * 0.055 + sin(px.y * 0.045 + uT * 1.2) * 2.2 + uT * 1.3) * sin(px.y * 0.07 - uT * 1.1 + sin(px.x * 0.03) * 2.0);
    c += vec3(0.55, 0.85, 1.0) * pow(1.0 - abs(cs), 10.0) * 0.22 * (1.0 - 0.6 * k);      // caustics
    c += vec3(0.6, 0.9, 1.0) * 0.28 * exp(-dep * 0.07);                                   // light just under the surface
    for (int i = 0; i < 14; i++) {                                                        // bubbles
      float fi = float(i), r = 1.5 + 3.0 * hs(fi + 3.1), bx = hs(fi) * uR.x + sin(uT * 2.0 + fi) * 4.0;
      float by = uR.y + 10.0 - mod(uT * (50.0 + 60.0 * hs(fi + 7.3)) + hs(fi + 1.9) * uR.y, uR.y + 20.0);
      float d = length(px - vec2(bx, by));
      if (by > surf(bx) + 4.0) c += vec3(0.85, 0.95, 1.0) * (smoothstep(r + 1.0, r, d) * smoothstep(r - 1.4, r, d) * 0.7 + smoothstep(r, 0.0, d) * 0.08);
    }
  }
  float line = exp(-abs(dep) * 0.55);                                    // the bright surface line and foam
  c = mix(c, vec3(0.92, 0.98, 1.0), line * 0.85);
  c += vec3(0.9, 0.97, 1.0) * smoothstep(9.0, 0.0, dep) * step(0.0, dep) * 0.25 * (0.5 + 0.5 * sin(px.x * 0.35 + uT * 6.0));
  o = vec4(c, 1.0);
}`;

export class Water {
  constructor(canvas, photo) {
    this.c = canvas; const W = (this.W = canvas.clientWidth), H = (this.H = canvas.clientHeight), d = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.5 : 2);
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    const g = (this.g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false }));
    if (!g) throw new Error('no webgl2');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    this.U = {}; for (const n of ['uP', 'uR', 'uT', 'uL', 'uAmp', 'uChop']) this.U[n] = g.getUniformLocation(p, n);
    const t = g.createTexture(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, photo);
    g.uniform1i(this.U.uP, 0); g.uniform2f(this.U.uR, W, H); g.viewport(0, 0, canvas.width, canvas.height);
  }
  level(p, drain) { return (this.H + 30) * smooth(p) * (1 - drain * drain) - 14 * drain; }
  draw(t, p, drain) {   // p: 0..1 filled, drain: 0..1 drained
    const { g, U } = this, amp = 8 + 5 * drain + 3 * Math.sin(t * 1.3), chop = 0.6 + 1.4 * drain;
    g.uniform1f(U.uT, t); g.uniform1f(U.uL, this.level(p, drain)); g.uniform1f(U.uAmp, amp); g.uniform1f(U.uChop, chop);
    g.drawArrays(g.TRIANGLES, 0, 3);
    return this.H - this.level(p, drain) + wave(this.W / 2, t, amp, chop);   // y of the surface in the middle
  }
  lose() { this.g.getExtension('WEBGL_lose_context')?.loseContext(); }
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let pic = null, water = null, glc = null, raf = 0;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=up]', 800], ['wait', 4300]], tail: 1500, reset: build, sleep };
  async function build() {
    cancelAnimationFrame(raf);
    pic = pic || await load(src('window.webp'));
    if (document.fonts) await document.fonts.load('30px "Archivo Black"').catch(() => {});
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:rgba(0,0,0,.35)', bg);
    const top = h('div', `position:absolute;left:${22 * f}px;right:${16 * f}px;top:${24 * f}px;color:#fff`);
    h('div', 'font:700 15px/1 Inter,system-ui,sans-serif;letter-spacing:.14em;color:#f3c46b', top, 'ROOM 214');
    h('div', `margin-top:8px;font:400 ${Math.round(26 * f)}px/1.1 "Archivo Black","Arial Black",sans-serif`, top, 'Share your view.');
    const px = Math.round(20 * f), pw = W - 2 * px, ph = Math.round(pw * 0.78), py = Math.round(98 * f);
    const frame = h('div', `position:absolute;left:${px}px;top:${py}px;width:${pw}px;height:${ph}px;border-radius:20px;overflow:hidden;box-shadow:0 24px 50px -20px #000,0 0 0 1px rgba(255,255,255,.14);background:#000;transform:translateZ(0)`);
    const d = Math.min(devicePixelRatio || 1, 2), photo = h('canvas', 'position:absolute;inset:0;width:100%;height:100%', frame);
    photo.width = Math.round(pw * d); photo.height = Math.round(ph * d);
    const pc = photo.getContext('2d'), s = Math.max(photo.width / pic.width, photo.height / pic.height);
    pc.drawImage(pic, (photo.width - pic.width * s) / 2, (photo.height - pic.height * s) / 2, pic.width * s, pic.height * s);
    const num = h('div', `position:absolute;left:0;top:0;z-index:6;color:#fff;font:400 ${Math.round(40 * f)}px/1 "Archivo Black","Arial Black",sans-serif;text-shadow:0 2px 12px rgba(0,40,80,.7);opacity:0;pointer-events:none;white-space:nowrap`);
    const done = h('div', `position:absolute;left:${px}px;top:${py}px;width:${pw}px;height:${ph}px;display:grid;place-items:center;align-content:center;gap:10px;z-index:6;opacity:0;pointer-events:none;color:#fff;font:400 ${Math.round(28 * f)}px/1 "Archivo Black","Arial Black",sans-serif;text-shadow:0 2px 16px rgba(0,0,0,.6)`);
    const tick = h('div', 'width:54px;height:54px;border-radius:50%;background:#ffd98f;display:grid;place-items:center;box-shadow:0 0 30px rgba(255,217,143,.7)', done);
    h('div', 'width:20px;height:11px;border-left:4px solid #1c1406;border-bottom:4px solid #1c1406;transform:translateY(-3px) rotate(-45deg)', tick);
    h('div', '', done, 'Shared');
    const up = h('button', `position:absolute;left:50%;translate:-50% 0;top:${py + ph + 26 * f}px;width:180px;height:54px;border-radius:27px;border:0;cursor:pointer;z-index:5;
      background:linear-gradient(180deg,#ffe3a3,#f3c46b 55%,#d6a043);color:#1c1406;font:700 18px/1 Inter,system-ui,sans-serif;box-shadow:0 10px 26px -8px rgba(243,196,107,.7)`, null, 'Upload');
    up.dataset.k = 'up';
    stage.replaceChildren(bg, top, frame, num, done, up);
    if (glc) { glc.style.display = 'none'; frame.append(glc); }
    if (opt.noGL) h('div', '', stage, 'Open this page in Chrome or Safari to play it.').className = 'fx-nogl';
    const pulse = still ? null : up.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.75)' }, { boxShadow: '0 0 0 16px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    let busy = false;
    up.addEventListener('click', () => {
      if (busy || opt.noGL) return; busy = true; pulse?.cancel(); up.textContent = 'Uploading'; up.style.opacity = '.75';
      if (opt.noGL) return;
      try {
        if (!water || water.c !== glc || water.W !== pw) { water?.lose(); glc?.remove(); glc = h('canvas', 'position:absolute;inset:0;width:100%;height:100%', frame); water = new Water(glc, photo); }
      } catch (e) { console.error(e); return; }
      glc.style.display = 'block'; opt.gl?.acquire(ctrl); num.style.opacity = '1';
      const FILL = 2.9, HOLD = 0.35, DRAIN = 0.75, t0 = performance.now();
      const loop = () => {
        const t = (performance.now() - t0) / 1000, p = clamp(0.55 * t / FILL + 0.45 * smooth(t / FILL)), dr = smooth((t - FILL - HOLD) / DRAIN);
        const y = water.draw(t, p, dr);
        num.textContent = Math.round(p * 100) + '%';
        const nw = num.offsetWidth, ny = Math.max(py + 8, py + y - num.offsetHeight - 6);
        num.style.transform = `translate(${W / 2 - nw / 2}px,${ny}px)`; num.style.opacity = String(1 - smooth((t - FILL - HOLD) / 0.3));
        if (t < FILL + HOLD + DRAIN + 0.05) raf = requestAnimationFrame(loop);
        else { glc.style.display = 'none'; done.style.opacity = '1'; done.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.4,.5,1)' });
          up.textContent = 'Shared'; up.style.opacity = '1'; }
      };
      raf = requestAnimationFrame(loop);
    });
  }
  function sleep() { cancelAnimationFrame(raf); if (water) { water.lose(); opt.gl?.release(ctrl); } water = null; glc?.remove(); glc = null; return build(); }
  ctrl.ready = build();
  return ctrl;
}
