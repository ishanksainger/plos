// 10-plane.js: Send, and it flies away.
// Press Send and the note folds itself into a paper plane, crease by crease (two corners in, then in half),
// turns into the wind and flies off into the sky until it is a small light. CSS 3D with canvas pieces, no library.
// How to call it:  import { mount } from './10-plane.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own note: const p = new PaperPlane(stage, noteCanvas, x, y); p.fly() returns a promise when it is gone.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const io = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// PaperPlane: note = a canvas with the note drawn on it (w x h CSS px), placed at x, y in the stage.
export class PaperPlane {
  constructor(stage, note, x, y) {
    const w = (this.w = note.width / (note.d || 1)), hh = (this.h = note.height / (note.d || 1)), d = note.d || 1;
    stage.style.perspective = '900px';
    const root = (this.root = h('div', `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${hh}px;transform-style:preserve-3d;transform-origin:75% 45%;z-index:5;pointer-events:none`, stage));
    const half = (left) => h('div', `position:absolute;top:0;left:${left ? 0 : w / 2}px;width:${w / 2}px;height:${hh}px;transform-style:preserve-3d;transform-origin:${left ? '100%' : '0%'} 50%`, root);
    const piece = (par, poly, back, off) => {
      const c = h('canvas', `position:absolute;top:0;left:${off}px;width:${w}px;height:${hh}px;clip-path:polygon(${poly.map(([a, b]) => `${a}px ${b}px`).join(',')});backface-visibility:${back ? 'visible' : 'hidden'};${back ? 'transform:translateZ(-.6px)' : ''}`, par);
      c.width = note.width; c.height = note.height; const x2 = c.getContext('2d');
      if (back) { const g = x2.createLinearGradient(0, 0, c.width, c.height); g.addColorStop(0, '#f3eee3'); g.addColorStop(1, '#d9d1c0'); x2.fillStyle = g; x2.fillRect(0, 0, c.width, c.height); }
      else x2.drawImage(note, 0, 0);
      return c;
    };
    const flap = (par, origin, off) => h('div', `position:absolute;top:0;left:${off}px;width:${w}px;height:${hh}px;transform-style:preserve-3d;transform-origin:${origin}`, par);
    const s = w / 2;
    this.L = half(true); this.R = half(false);
    piece(this.L, [[0, s], [s, 0], [s, hh], [0, hh]], false, 0); piece(this.L, [[0, s], [s, 0], [s, hh], [0, hh]], true, 0);
    piece(this.R, [[s, 0], [w, s], [w, hh], [s, hh]], false, -s); piece(this.R, [[s, 0], [w, s], [w, hh], [s, hh]], true, -s);
    this.TL = flap(this.L, `${s}px 0px`, 0); piece(this.TL, [[0, 0], [s, 0], [0, s]], false, 0); piece(this.TL, [[0, 0], [s, 0], [0, s]], true, 0);
    this.TR = flap(this.R, `${s}px 0px`, -s); piece(this.TR, [[s, 0], [w, 0], [w, s]], false, 0); piece(this.TR, [[s, 0], [w, 0], [w, s]], true, 0);
    this.glint = h('div', 'position:absolute;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;box-shadow:0 0 18px 8px rgba(255,236,200,.8);opacity:0;z-index:6;pointer-events:none', stage);
    this.W = stage.clientWidth; this.H = stage.clientHeight; this.x = x; this.y = y;
  }
  pose(t) {   // t seconds since Send
    const D = 'deg', lift = io(t / 0.3), a = 178 * io((t - 0.3) / 0.45), b = 178 * io((t - 0.42) / 0.45), c = 166 * io((t - 0.95) / 0.5);
    this.TL.style.transform = `rotate3d(-1,1,0,${a}${D})`; this.TR.style.transform = `rotate3d(1,1,0,${-b}${D})`;
    this.L.style.transform = `rotateY(${c}${D}) translateZ(.8px)`;
    const turn = io((t - 1.45) / 0.4), fly = clamp((t - 1.8) / 1.35), e = fly * fly;
    const X = lerp(0, this.W * 0.18, turn) + this.W * 0.35 * Math.sin(fly * 2.2) - 40 * fly, Y = -14 * lift + 24 * Math.sin(turn * Math.PI) - this.H * 0.95 * e - 60 * fly, Z = 30 * lift - 1500 * e;
    const rz = lerp(0, 38, turn) + 10 * Math.sin(fly * 6) - 30 * fly, rx = lerp(0, 58, turn);
    this.root.style.transform = `translate3d(${X}px,${Y}px,${Z}px) rotateZ(${rz}deg) rotateX(${rx}deg)`;
    this.root.style.opacity = String(1 - clamp((fly - 0.82) / 0.18));
    if (fly > 0.75) {   // a small light where it goes
      const k = 900 / (900 - Z), gx = this.x + this.w * 0.75 + (X) * k, gy = this.y + this.h * 0.45 + Y * k;
      this.glint.style.transform = `translate(${gx}px,${gy}px) scale(${0.6 + 0.6 * Math.sin(clamp((fly - 0.75) / 0.25) * Math.PI)})`;
      this.glint.style.opacity = String(Math.sin(clamp((fly - 0.75) / 0.3) * Math.PI));
    } else this.glint.style.opacity = '0';
    return t < 3.35;
  }
  fly() { return new Promise((done) => { const t0 = performance.now(); const f = () => { if (this.pose((performance.now() - t0) / 1000)) this.raf = requestAnimationFrame(f); else done(); }; this.raf = requestAnimationFrame(f); }); }
  stop() { cancelAnimationFrame(this.raf); }
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let P = null;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=send]', 800], ['wait', 3700]], tail: 1500, reset: build };
  async function build() {
    P?.stop();
    if (document.fonts) await Promise.all([document.fonts.load('30px "Archivo Black"'), document.fonts.load('700 16px Inter')]).catch(() => {});
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#000 url("${src('orbit.webp')}") center bottom/cover`);
    const w = Math.round(W * 0.62), nh = Math.round(w * 1.22), x = Math.round((W - w) / 2), y = Math.round(36 * f), d = Math.min(devicePixelRatio || 1, 2);
    const note = document.createElement('canvas'); note.width = Math.round(w * d); note.height = Math.round(nh * d); note.d = d;
    const n = note.getContext('2d'); n.scale(d, d);
    const pg = n.createLinearGradient(0, 0, w, nh); pg.addColorStop(0, '#fffdf7'); pg.addColorStop(1, '#efe8da'); n.fillStyle = pg; n.fillRect(0, 0, w, nh);
    n.strokeStyle = 'rgba(0,0,0,.05)'; n.lineWidth = 1; n.beginPath(); n.moveTo(w / 2, 0); n.lineTo(0, w / 2); n.moveTo(w / 2, 0); n.lineTo(w, w / 2); n.moveTo(w / 2, 0); n.lineTo(w / 2, nh); n.stroke();
    n.fillStyle = '#b8862f'; n.font = '800 15px Inter, system-ui, sans-serif'; n.fillText('MOON HOTEL', 16, 30);
    n.beginPath(); n.arc(w - 26, 24, 11, 0, 7); n.fillStyle = '#f3c46b'; n.fill();
    n.fillStyle = '#14110c'; n.font = `${Math.round(31 * f)}px "Archivo Black", "Arial Black", sans-serif`; n.fillText('Hi Earth!', 16, nh * 0.42);
    n.font = '500 16px Inter, system-ui, sans-serif'; n.fillStyle = '#3d362a'; n.fillText('See you soon.', 16, nh * 0.42 + 30); n.fillText('Room 214', 16, nh * 0.42 + 52);
    n.strokeStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 3; i++) { n.beginPath(); n.moveTo(16, nh * 0.72 + i * 22); n.lineTo(w - 16, nh * 0.72 + i * 22); n.stroke(); }
    const send = h('button', `position:absolute;left:50%;translate:-50% 0;top:${y + nh + 24 * f}px;width:170px;height:54px;border-radius:27px;border:0;cursor:pointer;z-index:6;
      background:linear-gradient(180deg,#ffe3a3,#f3c46b 55%,#d6a043);color:#1c1406;font:700 18px/1 Inter,system-ui,sans-serif;box-shadow:0 10px 26px -8px rgba(243,196,107,.7);transition:opacity .3s,transform .3s`, null, 'Send');
    send.dataset.k = 'send';
    const sent = h('div', `position:absolute;left:0;right:0;top:${H * 0.3}px;text-align:center;color:#fff;font:400 ${Math.round(30 * f)}px/1.1 "Archivo Black","Arial Black",sans-serif;opacity:0;text-shadow:0 2px 16px rgba(0,0,0,.7);pointer-events:none`, null, 'Sent to Earth.');
    stage.replaceChildren(bg, sent, send);
    P = new PaperPlane(stage, note, x, y); P.pose(0);
    const pulse = still ? null : send.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.75)' }, { boxShadow: '0 0 0 16px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    let busy = false;
    send.addEventListener('click', async () => {
      if (busy) return; busy = true; pulse?.cancel(); send.style.opacity = '0'; send.style.transform = 'translateY(16px)';
      await P.fly(); if (!sent.isConnected) return;
      sent.style.opacity = '1'; sent.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'ease-out' });
    });
  }
  ctrl.ready = build();
  return ctrl;
}
