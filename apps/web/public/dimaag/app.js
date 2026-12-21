// app.js: the DIMAAG page. Note -> cards fly onto the board "Tomorrow" -> "Today": tap = done, a star flies to its dot -> night.
// Everything stays in localStorage (key dimaag.v4). No requests to any other host.
import { plan, ordered, EXAMPLE, iso, tomorrow } from './parse.js';

const KEY = 'dimaag.v4';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const anim = (el, kf, dur, easing = 'ease', o = {}) => el.animate(kf, { duration: RM.matches ? 1 : dur, easing, fill: 'forwards', ...o });
const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

const FY = { gym: 55, train: 50, plant: 55, bulb: 42, desk: 75, brush: 60, eggs: 50, mummy: 60, beach: 60, cake: 62, popcorn: 50, robot: 45, guitar: 62, sofa: 85 };   // which height of the photo stays in view (the reel's)
const CAP = { note: 'Brain full? <b>Type it out.</b> Then press Enter.', cards: 'Every thought <b>becomes a card.</b>', board: 'This is <b>your tomorrow.</b>', today: 'Done? <b>Tap it.</b>', stars: 'Done things <b>become stars.</b>', night: '' };
const STAR = '<span class="star"><svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="M0-9.5Q2-2 9.5 0Q2 2 0 9.5Q-2 2-9.5 0Q-2-2 0-9.5Z"/></svg></span>';
const NIGHT = [[11, 27], [20.5, 15], [31.6, 23], [42.8, 11], [55, 20], [66.6, 30.6], [77.2, 15.6], [88.4, 24.8]];   // where the eight stars of the reel end up (percent of the screen)

// ---------- state
const fresh = () => ({ cards: [], date: null, screen: 'note', draft: '' });
let S = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.cards)) return { ...fresh(), ...s }; } catch {} return fresh(); })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const group = (g) => ordered(S.cards).filter((c) => c.group === g);

// ---------- one card (the reel's paintCard as HTML)
function cardEl(c, { tag = 'div', big = false, raw = false, full = false } = {}) {
  const el = document.createElement(tag);
  el.className = `card${big ? ' big' : ''}${raw ? ' raw' : ''}${big && c.done ? ' done' : ''}`;
  el.style.setProperty('--fy', (FY[c.photo] ?? 50) + '%');
  const tm = raw ? '' : big ? c.time : c.group === 'later' ? c.when : '';
  const tt = raw ? c.text : big || full ? c.title : c.short;
  el.innerHTML = `<img alt="" draggable="false" decoding="async" src="assets/photos/${esc(c.photo)}.jpg"><span class="txt">${tm ? `<i class="tm">${esc(tm)}</i>` : ''}<b class="tt">${esc(tt)}</b></span>${big ? '<span class="tick" aria-hidden="true"><i></i><i></i></span>' : ''}`;
  if (tag === 'button') { el.type = 'button'; el.dataset.id = c.id; el.setAttribute('aria-label', [tm, c.title].filter(Boolean).join(' ')); if (big) el.setAttribute('aria-pressed', String(!!c.done)); }
  return el;
}
// titles that are too wide shrink (and go on two lines when shrinking a lot), like paintCard
const M = document.createElement('canvas').getContext('2d');
function fitText(root) {
  for (const el of $$('.card:not(.raw) .tt, .card .tm', root)) {
    el.style.fontSize = ''; el.style.whiteSpace = '';
    const mw = el.parentElement.clientWidth; if (!mw) continue;
    const cs = getComputedStyle(el), px = parseFloat(cs.fontSize), s = el.textContent;
    M.font = `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`;
    const tw = M.measureText(s).width; if (tw <= mw) { el.style.whiteSpace = 'nowrap'; continue; }
    let k = mw / tw;
    if (el.classList.contains('tt') && s.includes(' ') && k < 0.9) {
      let best = Infinity; for (const m of s.matchAll(/ /g)) best = Math.min(best, Math.max(M.measureText(s.slice(0, m.index)).width, M.measureText(s.slice(m.index + 1)).width));
      k = Math.min(1, mw / best);
    } else el.style.whiteSpace = 'nowrap';
    el.style.fontSize = px * Math.max(k, 0.55) * 0.98 + 'px';
  }
}

// ---------- wallpaper (two layers cross-fade) and the line at the top
let wallName = '', wallTop = 0;
function setWall(name) {
  if (name === wallName) return; wallName = name;
  const url = `assets/wall/${name}.jpg`, img = new Image();
  img.onload = img.onerror = () => { if (wallName !== name) return; const w = $$('#wall .w'); wallTop ^= 1; w[wallTop].style.backgroundImage = `url("${img.src}")`; w[wallTop].classList.add('on'); w[wallTop ^ 1].classList.remove('on'); };
  img.src = url;
}
const caption = (k) => { $('#cap').innerHTML = CAP[k]; };
const litCount = () => $$('#dots .lit').length;
function paint() {
  const s = S.screen, d = group('day').length, r = d ? litCount() / d : 0;
  if (s === 'note') { caption('note'); setWall('night'); }
  if (s === 'board') { caption('board'); setWall('dawn'); }
  if (s === 'today') { caption(litCount() ? 'stars' : 'today'); setWall(r < 0.34 ? 'sunrise' : r < 0.67 ? 'gold' : 'pink'); }
  if (s === 'night') { caption('night'); setWall('stars'); }
}
function show(screen, animate = true) {
  S.screen = screen; save();
  document.body.dataset.screen = screen;
  const sec = $('#' + screen); sec.classList.remove('enter'); if (animate && !RM.matches) { void sec.offsetWidth; sec.classList.add('enter'); }
  $('#cancelAdd').hidden = !S.cards.length;
  paint();
}

// ---------- 1. the note
const input = $('#input');
let typing = 0;
$('#example').addEventListener('click', () => {
  clearInterval(typing); let i = 0;
  const step = () => { i = Math.min(EXAMPLE.length, i + 3); input.value = EXAMPLE.slice(0, i); input.scrollTop = input.scrollHeight; if (i >= EXAMPLE.length) { clearInterval(typing); S.draft = input.value; save(); $('#enter').classList.add('ready'); } };
  if (RM.matches) { i = EXAMPLE.length; step(); } else typing = setInterval(step, 16);
});
input.addEventListener('input', () => { S.draft = input.value; save(); $('#enter').classList.toggle('ready', !!input.value.trim()); });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#box').requestSubmit(); } });
$('#box').addEventListener('submit', (e) => { e.preventDefault(); enter(); });
$('#cancelAdd').addEventListener('click', () => show('board'));

let flying = false;
async function enter() {
  if (flying) return;
  clearInterval(typing);
  const now = new Date(), cards = plan(input.value, now, S.cards);
  const box = $('#box');
  if (!cards.length) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); input.focus(); return; }
  flying = true; input.blur(); $('#enter').classList.remove('ready');
  const from = box.getBoundingClientRect();
  setWall('dawn');
  await Promise.race([Promise.all(cards.map((c) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = `assets/photos/${c.photo}.jpg`; }))), wait(800)]);
  if (!S.cards.some((c) => c.group === 'day') || !S.date) S.date = iso(tomorrow(now));
  S.cards.push(...cards); S.draft = ''; input.value = '';
  document.body.classList.add('leaving'); await wait(RM.matches ? 0 : 380); document.body.classList.remove('leaving');
  show('board'); caption('cards'); scrollTo(0, 0);
  renderBoard(new Set(cards.map((c) => c.id)));
  await flyCards(cards, from);
  flying = false; caption('board');
}

// ---------- 2. the cards: burst out big, hang a second, fly one by one to their place (day by hour, then Later, then Ideas). A tap skips.
const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const T = (x, y, k = 1, rot = 0) => `translate(${x}px,${y}px) rotate(${rot}deg) scale(${k})`;
function flyCards(cards, from) {
  return new Promise((resolve) => {
    const fly = $('#fly'), vw = innerWidth, vh = innerHeight, timers = [];
    const typedIndex = new Map(cards.map((c, i) => [c.id, i]));
    const items = ordered(cards).map((c) => { const li = $(`li[data-id="${c.id}"]`); return { c, li, r: li.querySelector('.cell').getBoundingClientRect() }; });
    let left = items.length;
    const land = (it) => { if (it.done) return; it.done = true; it.el?.remove(); it.li.classList.remove('wait'); it.li.classList.add('on', 'land'); if (--left === 0) finish(); };
    const finish = () => { removeEventListener('pointerdown', skip, true); timers.forEach(clearTimeout); fly.replaceChildren(); resolve(); };
    const skip = () => { for (const it of items) { it.el?.getAnimations().forEach((a) => a.cancel()); land(it); } };
    if (RM.matches) {   // reduce motion: the cards fade in at their place
      items.forEach((it, j) => timers.push(setTimeout(() => land(it), 90 * j)));
      return;
    }
    addEventListener('pointerdown', skip, true);
    const n = items.length, cols = Math.max(2, Math.round(Math.sqrt(n * vw / vh * 0.9))), rows = Math.ceil(n / cols);
    const bw = Math.min(vw < 700 ? 132 : 220, (vw / cols) * 1.3);
    let t = 600 + 35 * n + 1000;   // burst, then hang about a second
    items.forEach((it, j) => {
      const { r } = it, i = typedIndex.get(it.c.id), k = bw / r.width, col = i % cols, row = Math.floor(i / cols);
      const hh = (r.height * k) / 2, top = 64 + hh, bot = vh - hh - 12;
      const cx = (vw * (col + 0.5 + rnd(i, 1) * 0.3)) / cols, cy = top + ((bot - top) * (row + 0.5 + rnd(i, 2) * 0.25)) / rows;
      const b = [cx - (r.width * k) / 2, cy - (r.height * k) / 2, k, rnd(i, 3) * 9];
      const el = (it.el = cardEl(it.c, { raw: true })); el.style.width = r.width + 'px'; el.style.height = r.height + 'px'; el.style.zIndex = i; fly.append(el);
      el.animate([{ transform: T(from.left + from.width / 2, from.top + from.height / 2, k * 0.25, 0), opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: T(...b), opacity: 1 }],
        { duration: 650, delay: 35 * i, easing: 'cubic-bezier(.2,1.1,.3,1)', fill: 'both' });
      const start = t; t += it.c.group === 'day' ? 380 : 240;
      timers.push(setTimeout(() => {
        el.style.zIndex = 100 + j;
        el.animate([{ transform: T(...b) }, { transform: T(r.left, r.top, 1, 0) }], { duration: 720, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' }).finished.then(() => land(it), () => {});
      }, start));
    });
  });
}

// ---------- 3. the board "Tomorrow"
function renderBoard(wait = new Set()) {
  for (const g of ['day', 'later', 'ideas']) {
    const ol = $(`#${g}Row`), list = group(g);
    ol.replaceChildren(...list.map((c) => {
      const li = document.createElement('li'); li.dataset.id = c.id; li.className = wait.has(c.id) ? 'wait' : 'on';
      if (g === 'day') li.innerHTML = `<span class="hr">${esc(c.time)}</span>`;
      const cell = document.createElement('div'); cell.className = 'cell'; cell.append(cardEl(c)); cell.insertAdjacentHTML('beforeend', '<span class="slot"></span>');
      li.append(cell); return li;
    }));
    if (g !== 'day') ol.closest('.shelf').hidden = !list.length;
  }
  if (!group('day').length) $('#dayRow').innerHTML = '<li class="empty">No day things yet. Tap + Add.</li>';
  fitText($('#board'));
}
$('#next').addEventListener('click', () => { renderToday(true); show('today'); });
$('#add').addEventListener('click', () => { show('note'); input.value = S.draft || ''; input.focus(); });

// ---------- 4. the day "Today"
function renderToday(animateIn = false) {
  const d = group('day');
  $('#stripRow').replaceChildren(...d.map((c, i) => { const li = document.createElement('li'); if (animateIn && !RM.matches) { li.className = 'in'; li.style.animationDelay = 70 * i + 'ms'; } li.append(cardEl(c, { tag: 'button', big: true })); return li; }));
  if (!d.length) $('#stripRow').innerHTML = '<li class="empty">Nothing planned for today.</li>';
  $('#dots').replaceChildren(...d.map((c) => { const s = document.createElement('span'); s.dataset.id = c.id; if (c.done) s.className = 'lit'; s.innerHTML = STAR; return s; }));
  for (const t of $$('.tab')) t.querySelector('span').textContent = group(t.dataset.tab).length;
  setCount(false);
  $('#strip').scrollLeft = 0;
  fitText($('#today'));
}
function setCount(pop) {
  const el = $('#count'), n = litCount(), m = group('day').length;
  el.textContent = `${n} of ${m} done`; el.classList.toggle('all', m > 0 && n === m);
  if (pop && !RM.matches) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}
function starFly(a, b) {
  const s = document.createElement('div'); s.innerHTML = STAR; const el = s.firstChild; $('#fly').append(el);
  const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - 90;
  const p = (x, y, k) => `translate(${x}px,${y}px) scale(${k})`;
  return anim(el, [{ transform: p(a.x, a.y, 0.6), opacity: 0 }, { transform: p(a.x, a.y - 16, 2.6), opacity: 1, offset: 0.2 }, { transform: p(mx, my, 1.8), opacity: 1, offset: 0.6 }, { transform: p(b.x, b.y, 0.9), opacity: 1 }], 900, 'cubic-bezier(.45,0,.35,1)')
    .finished.then(() => el.remove(), () => el.remove());
}
async function toggle(btn) {
  const c = S.cards.find((x) => x.id === btn.dataset.id); if (!c || btn.dataset.busy) return;
  btn.dataset.busy = '1'; c.done = !c.done; save(); btn.setAttribute('aria-pressed', String(c.done));
  const dot = $(`#dots span[data-id="${c.id}"]`);
  if (c.done) {
    btn.classList.add('lift', 'done');                            // it comes forward, the tick is drawn
    await wait(RM.matches ? 150 : 650);
    await starFly(mid(btn), mid(dot));                            // it becomes a star that flies to its dot
    dot.classList.add('lit'); setCount(true);
    btn.classList.remove('lift');
  } else {
    dot.classList.remove('lit'); setCount(true);                  // undo: the star goes back
    await starFly(mid(dot), mid(btn));
    btn.classList.remove('done');
  }
  delete btn.dataset.busy; paint();
  const m = group('day').length;
  if (m && litCount() === m && S.cards.filter((x) => x.group === 'day').every((x) => x.done)) { await wait(RM.matches ? 200 : 900); if (S.screen === 'today' && litCount() === m) goNight(true); }
}

// the strip: finger (native), mouse drag, wheel, arrow keys; a tap on a card = done
const strip = $('#strip');
let drag = null, moved = false;
strip.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { drag = { x: e.clientX, s: strip.scrollLeft }; moved = false; } });
addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (!moved && Math.abs(dx) > 6) { moved = true; strip.classList.add('drag'); } if (moved) strip.scrollLeft = drag.s - dx; });
addEventListener('pointerup', () => { drag = null; strip.classList.remove('drag'); });
strip.addEventListener('click', (e) => { if (moved) { moved = false; return; } const b = e.target.closest('button.card'); if (b) toggle(b); });
strip.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const max = strip.scrollWidth - strip.clientWidth;
  if ((e.deltaY > 0 && strip.scrollLeft < max - 1) || (e.deltaY < 0 && strip.scrollLeft > 0)) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
}, { passive: false });
strip.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; e.preventDefault();
  const btns = $$('button.card', strip), i = btns.indexOf(document.activeElement), d = e.key === 'ArrowRight' ? 1 : -1;
  if (i < 0) { strip.scrollBy({ left: d * (btns[0]?.offsetWidth || 240), behavior: RM.matches ? 'auto' : 'smooth' }); return; }
  const b = btns[Math.max(0, Math.min(btns.length - 1, i + d))]; b.focus({ preventScroll: true }); b.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
});
for (const t of $$('.tab')) t.addEventListener('click', () => openShelf(t.dataset.tab));

// ---------- 5. night
function goNight(fromToday) {
  const d = group('day'), dots = fromToday ? $$('#dots span').map(mid) : [];
  show('night');
  const box = $('#nightStars'), vw = innerWidth, vh = innerHeight;
  box.replaceChildren(...d.map((c, i) => {
    const [x, y] = NIGHT[i] || [6 + ((i * 37) % 88), 8 + ((i * 53) % 30)];
    const s = document.createElement('div'); s.innerHTML = STAR; const el = s.firstChild; el.style.left = x + '%'; el.style.top = y + '%';
    if (dots[i] && !RM.matches) anim(el, [{ transform: `translate(${dots[i].x - (x * vw) / 100}px,${dots[i].y - (y * vh) / 100}px) scale(.65)` }, { transform: 'none' }], 1500, 'cubic-bezier(.5,0,.2,1)', { delay: 300 + 80 * i, fill: 'backwards' });
    return el;
  }));
  if (fromToday && !RM.matches) { anim($('.doneLine'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 700, 'ease', { delay: 1300, fill: 'backwards' }); anim($('#again'), [{ opacity: 0 }, { opacity: 1 }], 500, 'ease', { delay: 2000, fill: 'backwards' }); }
}
$('#again').addEventListener('click', () => { S.cards = S.cards.filter((c) => c.group !== 'day'); S.date = null; input.value = ''; S.draft = ''; renderBoard(); show('note'); });
$('#back').addEventListener('click', () => { renderToday(); show('today'); });

// ---------- dialogs: Later / Ideas, confirm, photo credits
const dlg = $('#dlg');
dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); else if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close(); } });
const open = (html) => { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); };
function ask(text, yes, onYes, onNo = () => dlg.close()) {
  open(`<p>${esc(text)}</p><div class="row"><button class="btn" type="button" data-no>Cancel</button><button class="btn main" type="button" data-yes>${esc(yes)}</button></div>`);
  $('[data-no]', dlg).onclick = onNo; $('[data-yes]', dlg).onclick = onYes;
}
function openShelf(g) {
  const list = group(g);
  open(`<h3 class="serif">${g === 'later' ? 'Later' : 'Ideas'}</h3><p>${list.length ? 'Tap a card to remove it.' : 'Nothing here.'}</p><ul class="grid"></ul><div class="row"><button class="btn" type="button" data-close>Close</button></div>`);
  $('.grid', dlg).replaceChildren(...list.map((c) => {
    const li = document.createElement('li'), b = cardEl(c, { tag: 'button', full: true });
    b.onclick = () => ask(`Remove "${c.title}"?`, 'Remove', () => { S.cards = S.cards.filter((x) => x.id !== c.id); save(); renderBoard(); renderToday(); openShelf(g); }, () => openShelf(g));
    li.append(b); return li;
  }));
  fitText(dlg);
}
for (const b of $$('.reset')) b.addEventListener('click', () => ask('Start over? All your cards will be cleared.', 'Start over', () => {
  dlg.close(); S = fresh(); save(); input.value = ''; renderBoard(); renderToday(); $('#nightStars').replaceChildren(); show('note');
}));
$('#credits').addEventListener('click', async () => {
  let list = []; try { list = await (await fetch('assets/credits.json')).json(); } catch {}
  open(`<h3 class="serif">Photos</h3><ul class="credits">${list.map((c) => `<li><a href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.by)}</a> on Unsplash</li>`).join('')}</ul><p>Fonts: Inter and Instrument Serif (SIL Open Font License).</p><div class="row"><button class="btn" type="button" data-close>Close</button></div>`);
});

// ---------- the phone keyboard: the note fits above it, the Enter button stays in view
const vv = window.visualViewport;
const onVV = () => { const h = vv ? vv.height : innerHeight; document.documentElement.style.setProperty('--vvh', h + 'px'); const kb = !!vv && h < innerHeight * 0.8 && document.activeElement === input; document.body.classList.toggle('kb', kb); if (kb) scrollTo(0, 0); };
vv?.addEventListener('resize', onVV); input.addEventListener('focus', () => setTimeout(onVV, 300)); input.addEventListener('blur', () => setTimeout(onVV, 100)); onVV();
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => fitText(document.body), 150); });

// ---------- start: the same state as before the reload
(function start() {
  const tw = $('#twinkle'); for (let i = 0; i < 36; i++) { const s = document.createElement('i'); s.style.left = (Math.abs(rnd(i, 7)) * 100).toFixed(1) + '%'; s.style.top = (Math.abs(rnd(i, 8)) * 100).toFixed(1) + '%'; s.style.animationDelay = (-Math.abs(rnd(i, 9)) * 2.6).toFixed(2) + 's'; tw.append(s); }
  if (!S.cards.length) S.screen = 'note';
  if (S.screen === 'board' && S.date && iso(new Date()) >= S.date) S.screen = 'today';    // the plan's own day has come: open Today
  if (S.screen === 'night' && !group('day').every((c) => c.done)) S.screen = 'today';
  input.value = S.draft || ''; $('#enter').classList.toggle('ready', !!input.value.trim());
  renderBoard(); renderToday();
  show(S.screen, false);
  if (S.screen === 'night') goNight(false);
  document.fonts.ready.then(() => fitText(document.body));
})();
