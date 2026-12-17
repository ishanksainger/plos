// 03-runaway.js: No password? It runs away.
// While the password is empty, the Log in button hops away from your finger (or mouse), on a short jump with a crouch,
// a stretch and a squash, always inside its box. Type a password and it comes home, stands still, glows and can be pressed.
// How to call it:  import { mount } from './03-runaway.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own form: runAway(button, box, () => passwordInput.value.length > 0). Plain DOM, no library.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// runAway(button, box, isAllowed): the button (position:absolute in box, placed with left/top) hops away while isAllowed() is false.
export function runAway(btn, box, allowed, avoid = []) {
  const home = { x: btn.offsetLeft, y: btn.offsetTop }, bw = btn.offsetWidth, bh = btn.offsetHeight;
  let pos = { ...home }, hopping = false, idle = 0, anim = null;
  btn.style.left = '0px'; btn.style.top = '0px'; btn.style.transform = `translate(${pos.x}px,${pos.y}px)`;
  const hop = (to, dur = 420) => new Promise((done) => {
    hopping = true; const p0 = pos, dx = to.x - p0.x, lift = Math.min(70, 30 + Math.hypot(dx, to.y - p0.y) * 0.25), s = Math.sign(dx) || 1;
    const T = (x, y, sx = 1, sy = 1, r = 0) => ({ transform: `translate(${x}px,${y}px) rotate(${r}deg) scale(${sx},${sy})` });
    const mx = (p0.x + to.x) / 2, my = Math.min(p0.y, to.y) - lift;
    anim = btn.animate([T(p0.x, p0.y), { ...T(p0.x, p0.y + 3, 1.12, 0.84), offset: 0.14 }, { ...T(mx, my, 0.9, 1.12, 7 * s), offset: 0.55 },
      { ...T(to.x, to.y + 2, 1.14, 0.86), offset: 0.86 }, T(to.x, to.y)], { duration: still ? 1 : dur, easing: 'cubic-bezier(.35,.05,.4,1)' });
    pos = to; btn.style.transform = `translate(${to.x}px,${to.y}px)`;
    anim.onfinish = anim.oncancel = () => { hopping = false; done(); };
  });
  const away = (px, py) => {
    const W = box.clientWidth, H = box.clientHeight, m = 12; let best = null, bs = -1;
    for (let i = 0; i < 18; i++) {
      const c = { x: m + Math.random() * (W - bw - 2 * m), y: m + Math.random() * (H - bh - 2 * m) }, d = Math.hypot(c.x + bw / 2 - px, c.y + bh / 2 - py), j = Math.hypot(c.x - pos.x, c.y - pos.y);
      const score = Math.min(d, 230) - Math.max(0, j - 210) * 1.5;
      const br = box.getBoundingClientRect(), hit = avoid.some((el) => { const r = el.getBoundingClientRect(), x0 = r.left - br.left - 8, y0 = r.top - br.top - 8; return c.x < x0 + r.width + 16 && c.x + bw > x0 && c.y < y0 + r.height + 16 && c.y + bh > y0; });
      if (!hit && d > 120 && score > bs) { bs = score; best = c; }
    }
    return best || { x: clamp(W - bw - px, m, W - bw - m), y: clamp(H - bh - py, m, H - bh - m) };
  };
  const near = (e) => {
    if (allowed() || hopping) return;
    const r = box.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const dx = Math.max(pos.x - px, 0, px - pos.x - bw), dy = Math.max(pos.y - py, 0, py - pos.y - bh);
    if (Math.hypot(dx, dy) < (e.type === 'pointerdown' ? 40 : 34)) { idle = performance.now(); hop(away(px, py)); }
  };
  box.addEventListener('pointermove', near, true); box.addEventListener('pointerdown', near, true);
  const timer = setInterval(() => { if (!hopping && performance.now() - idle > 2600 && (pos.x !== home.x || pos.y !== home.y)) hop({ ...home }, 600); }, 400);
  return { home: () => (pos.x === home.x && pos.y === home.y ? Promise.resolve() : hop({ ...home }, 560)), stop: () => { clearInterval(timer); anim?.cancel(); } };
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let ra = null, timers = [];
  const ctrl = { demo: [['wait', 200], ['move', '[data-k=go]', 1000], ['wait', 250], ['move', '[data-k=go]', 900], ['tap', '[data-k=go]', 700], ['wait', 600],
    ['tap', '[data-k=type]', 800], ['wait', 1700], ['tap', '[data-k=go]', 800], ['wait', 900]], tail: 1500, reset: build };
  async function build() {
    ra?.stop(); timers.forEach(clearTimeout); timers = [];
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:rgba(0,0,0,.28)', bg);
    const cx = Math.round(18 * f), cw = W - 2 * cx, cy = Math.round(30 * f), chh = Math.round(H * 0.6);
    const card = h('div', `position:absolute;left:${cx}px;top:${cy}px;width:${cw}px;height:${chh}px;border-radius:24px;background:linear-gradient(180deg,rgba(28,22,16,.86),rgba(14,11,8,.9));
      border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 60px -30px #000,inset 0 1px 0 rgba(255,255,255,.12);padding:${20 * f}px ${20 * f}px;color:#fff;font:500 16px/1.3 Inter,system-ui,sans-serif`);
    const head = h('div', `font:400 ${Math.round(26 * f)}px/1.08 "Archivo Black","Arial Black",sans-serif;margin-bottom:${14 * f}px`, card, 'Welcome aboard.');
    h('div', 'font:700 15px/1 Inter,system-ui,sans-serif;letter-spacing:.12em;color:#f3c46b', card, 'NAME');
    h('div', 'margin:6px 0 12px;padding-bottom:10px;border-bottom:1px solid rgba(255,255,255,.14)', card, 'Guest');
    h('div', 'font:700 15px/1 Inter,system-ui,sans-serif;letter-spacing:.12em;color:#f3c46b', card, 'PASSWORD');
    const field = h('div', 'margin:6px 0 8px;height:28px;display:flex;align-items:center;gap:7px;color:rgba(255,255,255,.45);border-bottom:1px solid rgba(255,255,255,.14);padding-bottom:8px', card, 'Type a password');
    const msg = h('div', 'font-size:15px;color:rgba(255,255,255,.6)', card, 'Use 8 characters or more.');
    const bw = 170, bh = 52;
    const go = h('button', `position:absolute;left:${cx + (cw - bw) / 2}px;top:${cy + chh - bh - 18 * f}px;width:${bw}px;height:${bh}px;border-radius:26px;z-index:5;cursor:pointer;
      background:rgba(255,255,255,.08);border:1px solid rgba(255,217,143,.55);color:#ffd98f;font:700 17px/1 Inter,system-ui,sans-serif;transition:background .4s,color .4s,box-shadow .4s`, null, 'Log in');
    go.dataset.k = 'go';
    const type = h('button', `position:absolute;left:50%;top:${cy + chh + 26 * f}px;translate:-50% 0;height:48px;padding:0 22px;border-radius:24px;cursor:pointer;z-index:4;
      background:rgba(20,15,10,.75);border:1px solid rgba(255,217,143,.6);color:#fff;font:600 16px/1 Inter,system-ui,sans-serif;transition:opacity .4s`, null, 'Type a password');
    type.dataset.k = 'type';
    stage.replaceChildren(bg, card, type, go);
    let typed = '', done = false, pulse = null;
    ra = runAway(go, stage, () => typed.length >= 8, [type]);
    const breathe = still ? null : type.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.55)' }, { boxShadow: '0 0 0 12px rgba(255,217,143,0)' }], { duration: 1500, iterations: Infinity });
    type.addEventListener('click', () => {
      if (typed) return; breathe?.cancel(); type.style.opacity = '.35'; type.disabled = true;
      const word = 'moon2026'; field.textContent = ''; field.style.color = '#fff';
      [...word].forEach((ch, i) => timers.push(setTimeout(() => {
        typed = word.slice(0, i + 1); field.textContent = '';
        for (let k = 0; k < typed.length; k++) h('span', k === typed.length - 1 ? 'font:600 17px/1 Inter,system-ui,sans-serif' : 'width:9px;height:9px;border-radius:50%;background:#fff;display:inline-block', field, k === typed.length - 1 ? ch : null);
        if (i === word.length - 1) timers.push(setTimeout(async () => {
          field.lastChild.replaceWith(h('span', 'width:9px;height:9px;border-radius:50%;background:#fff;display:inline-block'));
          msg.textContent = 'Good password.'; msg.style.color = '#7be3a5';
          await ra.home();
          go.style.background = 'linear-gradient(180deg,#ffe3a3,#f3c46b 55%,#d6a043)'; go.style.color = '#1c1406'; go.style.border = '0';
          pulse = still ? null : go.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.75)' }, { boxShadow: '0 0 0 16px rgba(255,217,143,0)' }], { duration: 1300, iterations: Infinity });
        }, 260));
      }, 140 + i * 130)));
    });
    go.addEventListener('click', () => {
      if (typed.length < 8 || done) return; done = true; pulse?.cancel();
      go.animate([{ scale: 1 }, { scale: 0.94 }, { scale: 1 }], { duration: 260 });
      go.textContent = 'You are in'; go.style.background = '#3fe08a'; go.style.color = '#04210f';
      head.textContent = 'You are in.'; head.style.color = '#7be3a5';
      head.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'ease-out' });
    });
  }
  ctrl.ready = build();
  return ctrl;
}
