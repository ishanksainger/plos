// The EFFECTS page: mounts each effect when its card comes near, plays it once with a finger if nobody touches it,
// keeps at most two WebGL pictures alive, and puts one text for Claude on the clipboard.
const BASE = '/effects/';
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const noGL = (() => { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return true; g.getExtension('WEBGL_lose_context')?.loseContext(); return false; } catch { return true; } })();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// never more than two WebGL contexts alive: the oldest one is put to sleep
const alive = [];
const gl = {
  acquire(c) { const i = alive.indexOf(c); if (i >= 0) alive.splice(i, 1); alive.push(c); while (alive.length > 2) alive.shift().sleep?.(); },
  release(c) { const i = alive.indexOf(c); if (i >= 0) alive.splice(i, 1); },
};

const cards = [...document.querySelectorAll('.card')].map((el) => ({
  el, n: +el.dataset.n, file: el.dataset.file, stage: el.querySelector('.stage'), note: el.querySelector('.note'),
  ctrl: null, loading: null, demoRun: 0, played: false, touched: false, timer: 0,
}));

function mount(c) {
  if (c.loading) return c.loading;
  c.stage.innerHTML = '<div class="fx-wait">Loading</div>';
  c.loading = import(BASE + 'fx/' + c.file).then(async (m) => {
    c.ctrl = m.mount(c.stage, { src: (f) => BASE + 'img/' + f, gl, noGL });
    await c.ctrl.ready;
    return c.ctrl;
  }).catch((e) => { console.error(e); c.stage.innerHTML = '<div class="fx-wait">Could not load this one. Reload the page.</div>'; });
  return c.loading;
}

// ----- the finger -----
function pt(c, target) {
  const r = c.stage.getBoundingClientRect();
  if (Array.isArray(target)) return [r.left + target[0] * r.width, r.top + target[1] * r.height];
  const el = c.stage.querySelector(target); if (!el) return [r.left + r.width / 2, r.top + r.height / 2];
  const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];
}
function fire(type, x, y) {
  const el = document.elementFromPoint(x, y); if (!el) return;
  const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 };
  el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, o) : new MouseEvent(type, o));
}
async function demo(c) {
  const ctrl = c.ctrl; if (!ctrl || !ctrl.demo) return;
  const run = ++c.demoRun, live = () => run === c.demoRun && c.ctrl === ctrl;
  const f = document.createElement('div'); f.className = 'fx-finger'; c.stage.append(f);
  const r0 = () => c.stage.getBoundingClientRect();
  let x = r0().left + r0().width * 0.5, y = r0().top + r0().height * 1.02, down = false;
  const place = () => { const r = r0(); f.style.transform = `translate(${x - r.left}px,${y - r.top}px)`; };
  place(); requestAnimationFrame(() => f.classList.add('on'));
  const glide = async (to, ms) => {
    const x0 = x, y0 = y, t0 = performance.now();
    while (live()) {
      const [tx, ty] = typeof to === 'function' ? to() : to;
      const u = Math.min(1, (performance.now() - t0) / ms), e = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      x = x0 + (tx - x0) * e; y = y0 + (ty - y0) * e; place(); fire('pointermove', x, y);
      if (u >= 1) break; await new Promise((r) => requestAnimationFrame(r));
    }
  };
  try {
    await wait(300);
    for (const [act, a, b] of ctrl.demo) {
      if (!live()) break;
      if (act === 'wait') await wait(a);
      else if (act === 'move') await glide(() => pt(c, a), b || 600);
      else if (act === 'tap') { await glide(() => pt(c, a), b || 650); if (!live()) break; f.classList.add('down'); fire('pointerdown', x, y); await wait(120); fire('pointerup', x, y); fire('click', x, y); f.classList.remove('down'); }
      else if (act === 'down') { await glide(() => pt(c, a), b || 650); f.classList.add('down'); fire('pointerdown', x, y); down = true; await wait(150); }
      else if (act === 'drag') await glide(() => pt(c, a), b || 800);
      else if (act === 'up') { fire('pointerup', x, y); down = false; f.classList.remove('down'); }
    }
    if (live()) { f.classList.remove('on'); await wait(ctrl.tail ?? 1600); }
    if (live()) { c.demoRun++; await ctrl.reset(); }
  } finally {
    if (down) fire('pointercancel', x, y);
    f.classList.remove('on'); setTimeout(() => f.remove(), 300);
  }
}
function stopDemo(c) { c.demoRun++; c.stage.querySelectorAll('.fx-finger').forEach((f) => f.remove()); }

// ----- watching where the cards are -----
const near = new IntersectionObserver((es) => es.forEach((e) => {
  const c = cards.find((k) => k.el === e.target);
  if (e.isIntersecting) mount(c);
}), { rootMargin: '900px 0px' });
const far = new IntersectionObserver((es) => es.forEach((e) => {
  const c = cards.find((k) => k.el === e.target);
  if (!e.isIntersecting && c.ctrl?.sleep) { stopDemo(c); c.ctrl.sleep(); }
}), { rootMargin: '1600px 0px' });
const seen = new IntersectionObserver((es) => es.forEach((e) => {
  const c = cards.find((k) => k.stage === e.target);
  clearTimeout(c.timer);
  if (e.isIntersecting && !c.played && !c.touched && !still) {
    c.timer = setTimeout(async () => {
      await mount(c); if (c.touched || c.played) return;
      c.played = true; demo(c);
    }, 2500);
  }
}), { threshold: 0.6 });

for (const c of cards) {
  near.observe(c.el); far.observe(c.el); seen.observe(c.stage);
  c.stage.addEventListener('pointerdown', (e) => { if (!e.isTrusted) return; c.touched = true; clearTimeout(c.timer); stopDemo(c); }, true);
  c.el.querySelector('.again').addEventListener('click', async () => {
    stopDemo(c); c.touched = false; await mount(c); await c.ctrl?.reset(); if (!still) demo(c);
  });
  c.el.querySelector('.copy').addEventListener('click', () => copy(c));
}
let lastW = innerWidth;
addEventListener('resize', () => {
  if (Math.abs(innerWidth - lastW) < 2) return; lastW = innerWidth;
  clearTimeout(window.__rs); window.__rs = setTimeout(() => cards.forEach((c) => { if (c.ctrl) { stopDemo(c); c.ctrl.reset(); } }), 250);
});

// ----- one text for Claude -----
async function copy(c) {
  const text = window.FX_CODE?.[c.n];
  if (!text) { c.note.textContent = 'Still loading. Try again in a second.'; return; }
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove();
  }
  c.note.textContent = ok ? 'Copied. Paste it into Claude, ChatGPT or Lovable and say which button it belongs to.' : 'Your browser blocked copying. Download the zip below instead.';
}

// for the page check only: lets the test read the state (nothing is sent anywhere)
window.__fx = { cards, alive, mount };
