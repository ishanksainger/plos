// 09-stretch.js: Pull down, it stretches.
// Pull the page down with your finger: it stretches like rubber between its top edge and your finger and gets thinner in the middle.
// Let go: it snaps back with a wobble, and a fresh ticket drops in. Plain 2D canvas (the page is cut into thin strips), no library.
// How to call it:  import { mount } from './09-stretch.js';  mount(document.querySelector('#stage'), { src: (f) => 'img/' + f });
//   For your own page: draw it into a canvas, then rubber(ctx, pageCanvas, W, H, pull, fingerX, fingerY) every frame.
// Yours to use on any website you build.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const h = (tag, css, par, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; if (par) par.append(e); return e; };
const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture ' + s)); i.src = s; });
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// rubber: draws the page pulled down by `pull` px at the finger (gx, gy); the top edge stays pinned.
export function rubber(x, S, W, H, pull, gx, gy) {
  const N = 90, d = S.width / W, top = Math.max(40, gy), k = pull / top;
  x.fillStyle = '#07060a'; x.fillRect(0, 0, W, H);
  const map = (y) => (y < top ? y + pull * Math.pow(y / top, 0.8) : y + pull);
  for (let i = 0; i < N; i++) {
    const y0 = (i * H) / N, y1 = ((i + 1) * H) / N, D0 = map(y0), D1 = map(y1); if (D0 > H) break;
    const m = (y0 + y1) / 2, bell = m < top ? Math.sin(Math.PI * Math.pow(m / top, 0.9)) : Math.max(0, 1 - (m - top) / 120) * 0.15;
    const pinch = clamp(0.2 * k, -0.06, 0.24) * bell, w = W * (1 - pinch), cx = W / 2 + (gx - W / 2) * 0.35 * bell * clamp(k);
    x.drawImage(S, 0, y0 * d, S.width, (y1 - y0) * d, cx - w / 2, D0, w, D1 - D0 + 0.7);
  }
  if (pull > 2) {   // light runs along the stretched rubber
    const a = clamp(pull / 160) * 0.5, gT = map(top);
    for (let j = 0; j < 7; j++) {
      const sx = W * (0.12 + 0.125 * j) + (gx - W / 2) * 0.2, g = x.createLinearGradient(0, 0, 0, gT);
      g.addColorStop(0, 'rgba(255,240,215,0)'); g.addColorStop(0.5, `rgba(255,240,215,${a * (0.5 + 0.5 * Math.sin(j * 2.3))})`); g.addColorStop(1, 'rgba(255,240,215,0)');
      x.fillStyle = g; x.fillRect(sx - 1.5, 0, 3, gT);
    }
    const sh = x.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, `rgba(0,0,0,${a})`); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, `rgba(0,0,0,${a})`);
    x.fillStyle = sh; x.fillRect(0, 0, W, gT);
  }
}

// ---------- the Moon Hotel demo page ----------
function sheet(W, H) { const d = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas'); c.width = Math.round(W * d); c.height = Math.round(H * d); const x = c.getContext('2d'); x.scale(d, d); return [c, x]; }
export function mount(stage, opt = {}) {
  const src = opt.src || ((f) => 'img/' + f);
  let pics = null, raf = 0;
  const ctrl = { demo: [['wait', 200], ['down', [0.5, 0.36], 800], ['drag', [0.52, 0.74], 1000], ['wait', 350], ['up'], ['wait', 2000]], tail: 1500, reset: build };
  async function paint(W, H, ready) {
    pics = pics || await Promise.all(['lounge.webp', 'window.webp'].map((f) => load(src(f))));
    if (document.fonts) await Promise.all([document.fonts.load('30px "Archivo Black"'), document.fonts.load('700 16px Inter')]).catch(() => {});
    const f = W / 360, [c, x] = sheet(W, H), [bg, win] = pics, s = Math.max(W / bg.width, H / bg.height);
    x.drawImage(bg, (W - bg.width * s) / 2, (H - bg.height * s) / 2, bg.width * s, bg.height * s); x.fillStyle = 'rgba(0,0,0,.38)'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `${Math.round(28 * f)}px "Archivo Black", "Arial Black", sans-serif`; x.fillText('Your trip', 22 * f, 84 * f);
    x.fillStyle = '#f3c46b'; x.font = '700 15px Inter, system-ui, sans-serif'; x.fillText('ROOM 214  ·  WINDOW', 22 * f, 108 * f);
    const ix = 20 * f, iy = 122 * f, iw = W - 40 * f, ih = iw * 0.6;
    x.save(); x.beginPath(); x.roundRect(ix, iy, iw, ih, 18); x.clip(); const t = Math.max(iw / win.width, ih / win.height); x.drawImage(win, ix + (iw - win.width * t) / 2, iy + (ih - win.height * t) / 2, win.width * t, win.height * t); x.restore();
    x.fillStyle = '#fff'; x.font = '700 18px Inter, system-ui, sans-serif'; x.fillText('Moon, Window Room', 22 * f, iy + ih + 32 * f);
    x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '500 15px Inter, system-ui, sans-serif'; x.fillText('Room 214, Earth side', 22 * f, iy + ih + 54 * f);
    const sy = H - 34 * f;
    if (ready) { x.fillStyle = '#ffd98f'; x.beginPath(); x.arc(32 * f, sy - 5, 10, 0, 7); x.fill(); x.strokeStyle = '#1c1406'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(32 * f - 5, sy - 5); x.lineTo(32 * f - 1, sy - 1); x.lineTo(32 * f + 5, sy - 10); x.stroke(); x.fillStyle = '#fff'; }
    else { x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 2.4; x.beginPath(); x.arc(32 * f, sy - 5, 8, 0.4, 5.2); x.stroke(); x.fillStyle = 'rgba(255,255,255,.8)'; }
    x.font = '600 16px Inter, system-ui, sans-serif'; x.fillText(ready ? 'Your ticket is ready' : 'Ticket: waiting', 32 * f + 20, sy);
    return c;
  }
  async function build() {
    cancelAnimationFrame(raf);
    const W = stage.clientWidth, H = stage.clientHeight, f = W / 360, A = await paint(W, H, false), B = await paint(W, H, true);
    const cv = h('canvas', 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab'); cv.width = A.width; cv.height = A.height;
    const x = cv.getContext('2d'); x.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    const hint = h('div', `position:absolute;left:50%;top:${12 * f}px;translate:-50% 0;height:36px;padding:0 16px;display:flex;align-items:center;gap:8px;border-radius:18px;pointer-events:none;z-index:3;white-space:nowrap;
      background:rgba(0,0,0,.55);border:1px solid rgba(255,217,143,.5);color:#fff;font:600 15px/1 Inter,system-ui,sans-serif`, null, 'Pull the page down');
    const arrow = h('span', 'width:9px;height:9px;border-right:2.5px solid #ffd98f;border-bottom:2.5px solid #ffd98f;transform:translateY(-3px) rotate(45deg)', hint);
    if (!still) arrow.animate([{ translate: '0 -3px' }, { translate: '0 4px' }], { duration: 700, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
    const tw = 128 * f, th = 92 * f, ticket = h('div', `position:absolute;left:${W - tw - 18 * f}px;top:${H - th - 58 * f}px;width:${tw}px;height:${th}px;border-radius:12px;z-index:4;opacity:0;pointer-events:none;
      background:linear-gradient(180deg,#fbf7ee,#ece4d2);color:#14110c;box-shadow:0 16px 30px -10px rgba(0,0,0,.8);padding:10px 12px;box-sizing:border-box;font:700 15px/1.1 Inter,system-ui,sans-serif`);
    h('div', `font:400 ${Math.round(21 * f)}px/1 "Archivo Black","Arial Black",sans-serif`, ticket, 'MOON'); h('div', 'margin:2px 0;color:#7a6a48', ticket, 'to');
    h('div', `font:400 ${Math.round(21 * f)}px/1 "Archivo Black","Arial Black",sans-serif`, ticket, 'EARTH');
    stage.replaceChildren(cv, hint, ticket);
    let S = A, pull = 0, g = [W / 2, H * 0.4], drag = null, done = false;
    const draw = () => rubber(x, S, W, H, pull, g[0], g[1]);
    draw();
    const rub = (dy) => (dy > 0 ? 0.5 * H * (1 - Math.exp(-dy / (0.5 * H))) : 0);
    cv.addEventListener('pointerdown', (e) => {
      if (drag) return; cancelAnimationFrame(raf); const r = stage.getBoundingClientRect();
      drag = { y: e.clientY - r.top - pull }; g = [e.clientX - r.left, e.clientY - r.top]; cv.style.cursor = 'grabbing';
      try { cv.setPointerCapture(e.pointerId); } catch {}
      hint.style.transition = 'opacity .3s'; hint.style.opacity = '0';
    });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = stage.getBoundingClientRect(); g[0] = e.clientX - r.left; pull = rub(e.clientY - r.top - drag.y); draw(); });
    const up = () => {
      if (!drag) return; drag = null; cv.style.cursor = 'grab';
      const p0 = pull, refresh = p0 > 60 && !done, t0 = performance.now();
      let swapped = false;
      const loop = () => {
        const t = (performance.now() - t0) / 1000, w = 2 * Math.PI * 2.6, z = 0.32;
        pull = p0 * Math.exp(-z * w * t) * Math.cos(w * Math.sqrt(1 - z * z) * t); pull = Math.max(pull, -22);
        if (refresh && !swapped && pull < 0) { swapped = true; done = true; S = B;
          ticket.style.opacity = '1';
          ticket.animate([{ transform: `translateY(${-H}px) rotate(-14deg)` }, { transform: 'translateY(0) rotate(5deg)', offset: 0.6 }, { transform: 'translateY(-16px) rotate(3deg)', offset: 0.78 }, { transform: 'translateY(0) rotate(6deg)' }],
            { duration: 700, easing: 'cubic-bezier(.45,0,.6,1)', fill: 'forwards' }); }
        draw();
        if (t < 1.6) raf = requestAnimationFrame(loop); else { pull = 0; draw(); }
      };
      raf = requestAnimationFrame(loop);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  ctrl.ready = build();
  return ctrl;
}
