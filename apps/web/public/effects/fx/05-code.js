// 05-code.js: Wrong code falls over.
// Type six digits. A wrong code turns red and the boxes fall like dominoes, each one knocking the next, then slide out.
// The right code (604193 in the demo) sends a green wave through the boxes.
// How to call it:  import { mount } from './05-code.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own form: dominoes(arrayOfBoxElements) returns a promise when they have fallen. Plain DOM, no library.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// dominoes(boxes): box 0 tips over its bottom right corner, hits box 1, and so on; each rests leaning on the next.
export function dominoes(boxes) {
  const D = Math.PI / 180, n = boxes.length, fall = 0.55, contact = 18 * D, gap = fall * Math.sqrt(18 / 90);
  boxes.forEach((b) => (b.style.transformOrigin = '100% 100%'));
  return new Promise((done) => {
    const t0 = performance.now();
    const frame = (now) => {
      const t = (now - t0) / 1000, a = new Array(n);
      for (let i = n - 1; i >= 0; i--) {
        const u = clamp((t - i * gap) / fall), free = 90 * D * u * u;
        a[i] = i === n - 1 ? free : Math.min(free, contact + a[i + 1] * 0.8);
      }
      const end = n * gap + fall;
      // a small bounce when the last one lands
      const bounce = t > end - 0.02 ? Math.sin((t - end) * 22) * Math.exp(-(t - end) * 9) * 4 * D : 0;
      boxes.forEach((b, i) => (b.style.transform = `rotate(${a[i] - (i === n - 1 ? Math.abs(bounce) : 0)}rad)`));
      if (t < end + 0.35) requestAnimationFrame(frame); else done();
    };
    requestAnimationFrame(frame);
  });
}

// ---------- the Moon Hotel demo page ----------
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let gen = 0;
  const tap = (d) => ['tap', `[data-d="${d}"]`, 420];
  const ctrl = { demo: [['wait', 200], ...[4, 8, 2, 9, 1, 7].map(tap), ['wait', 3700], ...[6, 0, 4, 1, 9, 3].map(tap), ['wait', 1500]], tail: 1400, reset: build };
  async function build() {
    const my = ++gen, alive = () => my === gen;
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360;
    const bg = h('div', `position:absolute;inset:0;background:#120c07 url("${src('lounge.webp')}") center/cover`);
    h('div', 'position:absolute;inset:0;background:rgba(0,0,0,.3)', bg);
    const pad = Math.round(16 * f), card = h('div', `position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;bottom:${pad}px;border-radius:24px;background:linear-gradient(180deg,rgba(28,22,16,.88),rgba(14,11,8,.93));
      border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 60px -30px #000,inset 0 1px 0 rgba(255,255,255,.12);padding:${16 * f}px;color:#fff;font:500 16px/1.3 Inter,system-ui,sans-serif;display:flex;flex-direction:column`);
    const head = h('div', `font:400 ${Math.round(25 * f)}px/1.05 "Archivo Black","Arial Black",sans-serif`, card, 'Enter the code.');
    h('div', 'margin-top:4px;font-size:15px;color:rgba(255,255,255,.7)', card, 'Six digits, sent to your phone.');
    const row = h('div', `display:flex;gap:${8 * f}px;margin-top:${12 * f}px;height:${62 * f}px`, card);
    const boxes = [...Array(6)].map(() => h('div', `flex:1;border-radius:10px;border:1.5px solid rgba(255,255,255,.22);background:rgba(255,255,255,.05);display:grid;place-items:center;
      font:400 ${Math.round(24 * f)}px/1 "Archivo Black","Arial Black",sans-serif;color:#fff;transition:border-color .2s,background .2s,color .2s,box-shadow .3s`, row));
    const msg = h('div', `height:22px;margin:${8 * f}px 0 ${6 * f}px;font-size:15px;color:rgba(255,255,255,.6)`, card, '');
    const keys = h('div', `display:grid;grid-template-columns:repeat(3,1fr);gap:6px ${8 * f}px;flex:1;max-height:${196 * f}px`, card);
    const add = (lab, d) => { const k = h('button', `min-height:44px;border-radius:12px;border:0;background:rgba(255,255,255,.08);color:#fff;font:600 21px/1 Inter,system-ui,sans-serif;cursor:pointer;touch-action:manipulation`, keys, lab); k.dataset.d = d; return k; };
    [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((d) => add(String(d), d)); h('div', '', keys); add('0', 0); const del = add('Delete', 'x'); del.style.fontSize = '15px';
    h('div', `margin-top:${8 * f}px;text-align:center;font-size:15px;color:#ffd98f`, card, 'Right code: 604193');
    stage.replaceChildren(bg, card);
    const pulse = still ? null : keys.animate([{ boxShadow: '0 0 0 0 rgba(255,217,143,.0)', borderRadius: '12px' }, { boxShadow: '0 0 0 3px rgba(255,217,143,.45)', borderRadius: '12px' }], { duration: 1100, direction: 'alternate', iterations: Infinity });
    let code = '', busy = false;
    const paint = () => boxes.forEach((b, i) => { b.textContent = code[i] || ''; b.style.borderColor = i === code.length && !busy ? 'rgba(255,217,143,.85)' : 'rgba(255,255,255,.22)'; });
    paint();
    keys.addEventListener('click', async (e) => {
      const k = e.target.closest('button'); if (!k || busy || !alive()) return; pulse?.cancel();
      if (k.dataset.d === 'x') { code = code.slice(0, -1); paint(); return; }
      if (code.length >= 6) return;
      code += k.dataset.d; paint();
      boxes[code.length - 1].animate([{ transform: 'translateY(-10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
      if (code.length < 6) return;
      busy = true; paint(); await wait(260); if (!alive()) return;
      if (code === '604193') {
        boxes.forEach((b, i) => { setTimeout(() => { b.style.borderColor = '#3fe08a'; b.style.background = 'rgba(63,224,138,.18)'; b.style.color = '#7be3a5'; b.style.boxShadow = '0 0 22px rgba(63,224,138,.55)'; }, i * 80);
          b.animate([{ transform: 'none' }, { transform: 'translateY(-10px) scale(1.12)' }, { transform: 'none' }], { duration: 420, delay: i * 80, easing: 'ease-in-out' }); });
        await wait(600); if (!alive()) return;
        msg.textContent = 'Right code. You are in.'; msg.style.color = '#7be3a5'; head.textContent = 'Welcome back.';
        return;
      }
      boxes.forEach((b) => { b.style.borderColor = '#ff5a4a'; b.style.background = 'rgba(255,90,74,.2)'; b.style.color = '#ff8a7a'; b.style.boxShadow = '0 0 18px rgba(255,90,74,.45)'; });
      msg.textContent = 'Wrong code.'; msg.style.color = '#ff8a7a';
      await wait(250); if (!alive()) return;
      await dominoes(boxes); if (!alive()) return;
      await row.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${60 * f}px,${30 * f}px)`, opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished;
      if (!alive()) return;
      code = ''; busy = false; row.getAnimations().forEach((a) => a.cancel());
      boxes.forEach((b, i) => { b.style.transform = ''; b.style.background = 'rgba(255,255,255,.05)'; b.style.color = '#fff'; b.style.boxShadow = 'none';
        b.animate([{ transform: 'translateY(-24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: i * 50, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' }); });
      paint(); msg.textContent = 'Wrong code. Try again.';
    });
  }
  ctrl.ready = build();
  return ctrl;
}
