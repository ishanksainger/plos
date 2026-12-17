// 06-perks.js: Pick Basic, perks fall off.
// Pick the cheaper plan and the extras lose their hold one after another: they swing, tear off, fall, bounce and pile up.
// Pick the better plan and they fly back and click into place.
// How to call it:  import { mount } from './06-perks.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own pricing card: new Perks(stage, chipElements, floorY).drop() and .back(). Plain DOM, no library.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const outBack = (t, s = 1.6) => { t = clamp(t) - 1; return 1 + (s + 1) * t * t * t + s * t * t; };
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const G = 2600;

// Perks: chips are absolutely placed in the stage; home = their resting place on the card; floor = y of the ground.
export class Perks {
  constructor(stage, chips, floor) {
    this.chips = chips.map((el) => ({ el, w: el.offsetWidth, h: el.offsetHeight, home: { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, a: 0 }, m: 'home' }));
    const W = stage.clientWidth, D = Math.PI / 180, c = this.chips[0];
    // where they come to rest: two on the ground, two on top of them
    const spots = [[W * 0.3, floor - c.h / 2, -4 * D], [W * 0.72, floor - c.h / 2 - 1, 5 * D], [W * 0.5, floor - c.h * 1.35, -11 * D], [W * 0.64, floor - c.h * 1.6, 15 * D]];
    this.chips.forEach((k, i) => { k.rest = { x: spots[i][0], y: spots[i][1], a: spots[i][2] }; k.el.style.left = k.el.style.top = '0px'; this.put(k, k.home.x, k.home.y, 0, 1); });
    this.raf = 0;
  }
  put(k, x, y, a, s = 1) { k.el.style.transform = `translate(${x - k.w / 2}px,${y - k.h / 2}px) rotate(${a}rad) scale(${s})`; }
  pose(k, t) {
    if (k.m === 'home' || t < 0) return [k.home.x, k.home.y, 0, 1];
    if (k.m === 'fall') {
      const sw = 0.32, D = Math.PI / 180;
      if (t < sw) {   // loses its hold: swings on its top left corner
        const a = 22 * D * (1 - Math.cos(t / sw * Math.PI)) / 2 + Math.sin(t * 30) * 2 * D * (1 - t / sw), px = k.home.x - k.w / 2, py = k.home.y - k.h / 2;
        return [px + Math.cos(a) * k.w / 2 - Math.sin(a) * k.h / 2, py + Math.sin(a) * k.w / 2 + Math.cos(a) * k.h / 2 + 3 * t / sw, a, 1];
      }
      const s0 = this.pose({ ...k, m: 'fall' }, sw - 1e-4), u = t - sw, v0 = 60, tf = (-v0 + Math.sqrt(v0 * v0 + 2 * G * Math.max(1, k.rest.y - s0[1]))) / G;
      if (u < tf) { const e = u / tf; return [lerp(s0[0], k.rest.x, e), s0[1] + v0 * u + 0.5 * G * u * u, lerp(s0[2], k.rest.a + 0.35, e * e), 1]; }
      const b = u - tf, hop = Math.abs(Math.sin(b * 11)) * 16 * Math.exp(-b * 7);   // bounces on the ground
      return [k.rest.x + 6 * Math.exp(-b * 6) * Math.sin(b * 9), k.rest.y - hop, k.rest.a + 0.35 * Math.exp(-b * 8) * Math.cos(b * 14), 1];
    }
    // back: flies home on an arc and clicks in
    const e = clamp(t / 0.55), f = outBack(e), from = k.from;
    const x = lerp(from[0], k.home.x, f), y = lerp(from[1], k.home.y, f) - Math.sin(e * Math.PI) * 70, a = lerp(from[2], 0, f);
    const click = t > 0.55 ? 1 + 0.1 * Math.sin(clamp((t - 0.55) / 0.2) * Math.PI) : 1;
    return [x, y, a, click];
  }
  run(mode, gap) {
    cancelAnimationFrame(this.raf); const t0 = performance.now();
    this.chips.forEach((k, i) => { k.from = this.pose(k, (t0 - (k.t0 || t0)) / 1000); k.m = mode; k.t0 = t0 + (mode === 'fall' ? i : this.chips.length - 1 - i) * gap * 1000; });
    return new Promise((done) => {
      const frame = (now) => {
        let busy = false;
        this.chips.forEach((k, i) => { const t = (now - k.t0) / 1000, p = this.pose(k, t); this.put(k, ...p); k.el.style.zIndex = String(10 + (mode === 'fall' ? i : 0)); if (t < 1.6) busy = true;
          if (mode === 'back' && t > 0.55 && !k.lit) { k.lit = 1; k.el.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.9)' }, { boxShadow: '0 0 0 12px rgba(255,217,143,0)' }], { duration: 500 }); } });
        if (busy) this.raf = requestAnimationFrame(frame); else done();
      };
      this.chips.forEach((k) => (k.lit = 0));
      this.raf = requestAnimationFrame(frame);
    });
  }
  drop() { return this.run('fall', still ? 0 : 0.3); }
  back() { return this.run('back', still ? 0 : 0.12); }
  stop() { cancelAnimationFrame(this.raf); }
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let P = null;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=basic]', 800], ['wait', 2900], ['tap', '[data-k=suite]', 700], ['wait', 1400]], tail: 1200, reset: build };
  async function build() {
    P?.stop();
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.25),rgba(0,0,0,.45))', bg);
    h('div', 'position:absolute;left:0;right:0;bottom:0;height:16px;background:linear-gradient(180deg,rgba(255,217,143,0),rgba(255,217,143,.08))', bg);
    const tabs = h('div', `position:absolute;left:50%;top:${14 * f}px;translate:-50% 0;display:flex;padding:4px;border-radius:28px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.12);z-index:5`);
    const tab = (k, txt) => { const b = h('button', 'height:44px;padding:0 20px;border-radius:22px;border:0;cursor:pointer;font:700 16px/1 Inter,system-ui,sans-serif;background:transparent;color:rgba(255,255,255,.75);transition:background .3s,color .3s', tabs, txt); b.dataset.k = k; return b; };
    const basic = tab('basic', 'Basic'), suite = tab('suite', 'Moon Suite');
    const cx = Math.round(16 * f), cw = W - 2 * cx, cy = Math.round(78 * f), ih = Math.round(108 * f);
    const card = h('div', `position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;border-radius:22px;overflow:hidden;background:linear-gradient(180deg,rgba(30,24,17,.92),rgba(16,12,9,.95));
      border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 60px -30px #000;color:#fff;font:500 15px/1.3 Inter,system-ui,sans-serif`);
    const pic = h('div', `height:${ih}px;background:#000 url("${src('suite.webp')}") center 30%/cover;transition:filter .6s`, card);
    const body = h('div', `padding:${12 * f}px ${14 * f}px ${14 * f}px`, card);
    const title = h('div', `font:400 ${Math.round(23 * f)}px/1.1 "Archivo Black","Arial Black",sans-serif`, body, 'Moon Suite');
    const sub = h('div', 'margin:3px 0 10px;color:rgba(255,255,255,.7)', body, 'Everything in, Earth view.');
    const grid = h('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px', body);
    const names = ['Earth window', 'Breakfast', 'Oxygen', 'Return ticket'];
    const slots = names.map(() => h('div', 'height:44px;border-radius:12px;border:1.5px dashed rgba(255,255,255,.16)', grid));
    stage.replaceChildren(bg, card, tabs);
    const chips = slots.map((s, i) => {
      const c = h('div', `position:absolute;left:${cx + s.offsetLeft}px;top:${cy + s.offsetTop}px;width:${s.offsetWidth}px;height:44px;border-radius:12px;display:flex;align-items:center;gap:8px;padding:0 10px;box-sizing:border-box;
        background:linear-gradient(180deg,#3a2f22,#2a2118);border:1px solid rgba(255,217,143,.45);color:#fff;font:600 15px/1 Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 14px -6px rgba(0,0,0,.8);z-index:10`, stage);
      h('span', 'flex:none;width:16px;height:16px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9b8,#f3c46b 60%,#b98a35)', c); h('span', '', c, names[i]); return c;
    });
    P = new Perks(stage, chips, H - 6);
    let mode = 'suite', busy = false;
    const look = () => { for (const [b, on] of [[basic, mode === 'basic'], [suite, mode === 'suite']]) { b.style.background = on ? 'linear-gradient(180deg,#ffe3a3,#f3c46b 55%,#d6a043)' : 'transparent'; b.style.color = on ? '#1c1406' : 'rgba(255,255,255,.75)'; } };
    look();
    const pulse = still ? null : basic.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.6)' }, { boxShadow: '0 0 0 12px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    basic.addEventListener('click', async () => {
      if (mode === 'basic' || busy) return; busy = true; pulse?.cancel(); mode = 'basic'; look();
      title.textContent = 'Basic'; sub.textContent = 'Just a bed.'; pic.style.filter = 'grayscale(1) brightness(.55)';
      await P.drop(); busy = false;
    });
    suite.addEventListener('click', async () => {
      if (mode === 'suite' || busy) return; busy = true; mode = 'suite'; look();
      title.textContent = 'Moon Suite'; sub.textContent = 'Everything in, Earth view.'; pic.style.filter = '';
      await P.back(); busy = false;
    });
  }
  ctrl.ready = build();
  return ctrl;
}
