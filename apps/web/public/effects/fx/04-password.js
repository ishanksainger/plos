// 04-password.js: Weak password falls off.
// The password is typed character by character, then Enter. A weak one: its dots turn into shiny steel balls,
// the line tilts and they roll the whole way off and drop out at the bottom. A strong one: the dots lock and the line turns green.
// How to call it:  import { mount } from './04-password.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own form: rollOff(stage, lineElement, dotElements) returns a promise when the balls are gone. Plain DOM, no library.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => (t = clamp(t), t * t * (3 - 2 * t));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const STEEL = 'radial-gradient(circle at 34% 28%,#fff 0%,#fff 8%,rgba(255,255,255,0) 18%),radial-gradient(circle at 50% 100%,rgba(255,110,90,.55),rgba(255,110,90,0) 45%),radial-gradient(circle at 42% 38%,#eef1f6 0%,#b9c0cb 35%,#6d7581 68%,#2a2f36 100%)';

// rollOff: the dots become steel balls, the line tilts and they roll off its end and fall out of the stage.
export function rollOff(stage, line, dots) {
  const sr = stage.getBoundingClientRect(), lr = line.getBoundingClientRect(), H = stage.clientHeight;
  const piv = [lr.left - sr.left + lr.width / 2, lr.top - sr.top + lr.height / 2], L = lr.width / 2, R = 9;
  const layer = h('div', 'position:absolute;inset:0;pointer-events:none;z-index:8', stage);
  const balls = dots.map((d) => { const r = d.getBoundingClientRect(), s = r.left - sr.left + r.width / 2 - piv[0];
    d.style.visibility = 'hidden';
    return { s, v: 0, free: false, x: 0, y: 0, vx: 0, vy: 0, el: h('div', `position:absolute;left:0;top:0;width:${2 * R}px;height:${2 * R}px;margin:${-R}px 0 0 ${-R}px;border-radius:50%;background:${STEEL};box-shadow:0 3px 6px rgba(0,0,0,.55)`, layer) }; });
  return new Promise((done) => {
    let t0 = performance.now(), last = t0, th = 0;
    const frame = (now) => {
      const t = (now - t0) / 1000, dt = Math.min(0.033, (now - last) / 1000); last = now;
      const grow = smooth(t / 0.3); th = (14 * Math.PI / 180) * smooth((t - 0.35) / 0.5);
      line.style.transform = `rotate(${th}rad)`;
      const c = Math.cos(th), s = Math.sin(th);
      let left = 0;
      for (const b of balls) {
        if (!b.free) {
          if (t > 0.35) { b.v += 1500 * s * (5 / 7) * dt; b.s += b.v * dt; }
          const off = -R - 1.5;    // the ball sits on top of the line
          b.x = piv[0] + b.s * c - off * s; b.y = piv[1] + b.s * s + off * c;
          if (b.s > L + R * 0.6) { b.free = true; b.vx = b.v * c; b.vy = b.v * s; }
        } else { b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
        const k = 0.75 + 0.25 * grow, spin = b.s / R;
        b.el.style.transform = `translate(${b.x}px,${b.y}px) scale(${k}) rotate(${spin}rad)`;
        if (b.y < H + 30) left++;
      }
      if (left && t < 6) requestAnimationFrame(frame); else { layer.remove(); done(); }
    };
    requestAnimationFrame(frame);
  });
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let gen = 0;
  const ctrl = { demo: [['wait', 200], ['tap', '[data-k=weak]', 800], ['wait', 4200], ['tap', '[data-k=strong]', 700], ['wait', 3200]], tail: 1200, reset: build };
  async function build() {
    const my = ++gen, alive = () => my === gen;
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:rgba(0,0,0,.28)', bg);
    const cx = Math.round(18 * f), cw = W - 2 * cx, cy = Math.round(30 * f);
    const card = h('div', `position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;border-radius:24px;background:linear-gradient(180deg,rgba(28,22,16,.88),rgba(14,11,8,.92));
      border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 60px -30px #000,inset 0 1px 0 rgba(255,255,255,.12);padding:${20 * f}px;color:#fff;font:500 16px/1.3 Inter,system-ui,sans-serif`);
    const head = h('div', `font:400 ${Math.round(26 * f)}px/1.08 "Archivo Black","Arial Black",sans-serif;margin-bottom:${16 * f}px`, card, 'Make a password.');
    h('div', 'font:700 15px/1 Inter,system-ui,sans-serif;letter-spacing:.12em;color:#f3c46b;margin-bottom:12px', card, 'PASSWORD');
    const row = h('div', 'position:relative;display:flex;align-items:center;gap:10px', card);
    const fieldBox = h('div', 'position:relative;flex:1;height:40px', row);
    const field = h('div', 'position:absolute;left:2px;right:0;bottom:12px;height:22px;display:flex;align-items:center;gap:7px;color:rgba(255,255,255,.45)', fieldBox, 'Type a password');
    const line = h('div', 'position:absolute;left:0;right:0;bottom:4px;height:3px;border-radius:2px;background:rgba(255,255,255,.25);transform-origin:50% 50%;transition:background .35s,box-shadow .35s', fieldBox);
    const enter = h('div', 'flex:none;height:44px;padding:0 12px;display:grid;place-items:center;border-radius:12px;border:1px solid rgba(255,255,255,.2);font:600 15px/1 Inter,system-ui,sans-serif;color:rgba(255,255,255,.8)', row, 'Enter');
    const meter = h('div', 'display:flex;gap:6px;margin:14px 0 8px', card);
    const segs = [0, 1, 2].map(() => h('div', 'flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,.12);transition:background .3s', meter));
    const msg = h('div', 'font-size:15px;color:rgba(255,255,255,.6);min-height:20px', card, 'Use 12 characters or more.');
    const chips = h('div', `position:absolute;left:0;right:0;top:${cy + 250 * f}px;display:flex;justify-content:center;gap:12px;z-index:4`);
    const chip = (k, txt) => { const b = h('button', 'height:50px;padding:0 22px;border-radius:25px;cursor:pointer;background:rgba(20,15,10,.78);border:1px solid rgba(255,217,143,.6);color:#fff;font:600 17px/1 Inter,system-ui,sans-serif', chips, txt); b.dataset.k = k; return b; };
    const weak = chip('weak', '1234'), strong = chip('strong', 'a strong one');
    const tip = h('div', `position:absolute;left:0;right:0;top:${cy + 250 * f + 62}px;text-align:center;font:500 15px/1.3 Inter,system-ui,sans-serif;color:rgba(255,255,255,.72)`, null, 'Pick one to type it.');
    stage.replaceChildren(bg, card, chips, tip);
    const pulses = still ? [] : [weak, strong].map((b, i) => b.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.55)' }, { boxShadow: '0 0 0 12px rgba(255,217,143,0)' }], { duration: 1500, delay: i * 750, iterations: Infinity }));
    let busy = false, dots = [];
    const type = async (word) => {
      field.textContent = ''; field.style.color = '#fff'; dots = []; line.style.background = 'rgba(255,255,255,.4)';
      for (const ch of word) {
        if (!alive()) return;
        const prev = dots[dots.length - 1]; if (prev) { prev.textContent = ''; Object.assign(prev.style, { width: '11px', height: '11px', borderRadius: '50%', background: '#fff' }); }
        const d = h('span', 'flex:none;display:inline-block;width:11px;text-align:center;font:600 18px/22px Inter,system-ui,sans-serif;color:#fff', field, ch); dots.push(d);
        await wait(170);
      }
      await wait(220); if (!alive()) return;
      const lastD = dots[dots.length - 1]; lastD.textContent = ''; Object.assign(lastD.style, { width: '11px', height: '11px', borderRadius: '50%', background: '#fff' });
      enter.animate([{ scale: 1, background: 'rgba(255,255,255,0)' }, { scale: 0.9, background: 'rgba(255,217,143,.35)' }, { scale: 1, background: 'rgba(255,255,255,0)' }], { duration: 320 });
      await wait(360);
    };
    weak.addEventListener('click', async () => {
      if (busy) return; busy = true; pulses.forEach((p) => p.cancel()); weak.style.opacity = strong.style.opacity = '.45';
      await type('1234'); if (!alive()) return;
      segs[0].style.background = '#ff5a4a'; msg.textContent = 'Too weak.'; msg.style.color = '#ff8a7a';
      line.style.background = '#ff5a4a'; line.style.boxShadow = '0 0 14px rgba(255,90,74,.8)';
      await wait(380); if (!alive()) return;
      await rollOff(stage, line, dots); if (!alive()) return;
      line.animate([{ transform: line.style.transform }, { transform: 'rotate(0rad)' }], { duration: 450, easing: 'cubic-bezier(.3,1.5,.5,1)' }); line.style.transform = 'none';
      field.textContent = 'Type a password'; field.style.color = 'rgba(255,255,255,.45)'; line.style.background = 'rgba(255,255,255,.25)'; line.style.boxShadow = 'none';
      segs[0].style.background = 'rgba(255,255,255,.12)'; msg.textContent = 'Too weak. Try a strong one.';
      weak.style.opacity = strong.style.opacity = '1'; busy = false;
    });
    strong.addEventListener('click', async () => {
      if (busy) return; busy = true; pulses.forEach((p) => p.cancel()); weak.style.opacity = strong.style.opacity = '.45';
      await type('Moon-Hotel!7'); if (!alive()) return;
      dots.forEach((d, i) => d.animate([{ scale: 1, background: '#fff' }, { scale: 1.5, background: '#7be3a5', offset: 0.4 }, { scale: 1, background: '#3fe08a' }], { duration: 380, delay: i * 45, fill: 'forwards', easing: 'ease-out' }));
      await wait(45 * dots.length + 200); if (!alive()) return;
      line.style.background = '#3fe08a'; line.style.boxShadow = '0 0 16px rgba(63,224,138,.85)';
      segs.forEach((s, i) => setTimeout(() => (s.style.background = '#3fe08a'), i * 120));
      msg.textContent = 'Strong. Locked in.'; msg.style.color = '#7be3a5'; head.textContent = 'Strong password.';
      head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
    });
  }
  ctrl.ready = build();
  return ctrl;
}
