// QR Menu Maker. One page, two modes:
//   MAKER (no data in the link) for the shop owner,
//   MENU  (#m1... in the link) for the customer.
import { DISHES, GROUPS, DISH_BY_CODE, dishId } from './dishes.js';
import { pack, unpack, MAX_DISHES, cleanPhone, phoneOk, clean, cleanPrice, priceNum, LIMITS } from './pack.js';
import { encodeText } from './qr.js';
import { makeCard, paintQR } from './card.js';
import { LOOKS, GROUP_ICONS, TYPE_ICONS, BUBBLE, CLOCK } from './looks.js';
import { orderText, waLink, cartTotal, cartCount, rupee, SAMPLE_PHONE, isSamplePhone } from './order.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const FILM = params.has('film');
const PREVIEW = params.has('preview');
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DRAFT_KEY = 'nis-menu-draft-v1';

const TYPE_ORDER = ['dhaba', 'cafe', 'sweets', 'tiffin', 'other'];
const TYPE_SUB = { dhaba: 'Bold & warm', cafe: 'Calm & fresh', sweets: 'Festive', tiffin: 'Homely steel', other: 'Simple & clean' };

// ------------------------------------------------------------------ toast
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

// =================================================================== MAKER
const S = {
  step: 1,
  group: 0,
  ownVeg: true,
  menu: { name: '', type: '', phone: '', hours: '', note: '', items: [] },
};
let keySeq = 1;
let makerReady = false;
let lastHash = '';
let lastLink = '';

function saveDraft() {
  if (FILM) return;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ step: S.step, group: S.group, menu: S.menu })); } catch (e) { /* private mode */ }
}
function loadDraft() {
  if (FILM) return false;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !d.menu || !Array.isArray(d.menu.items)) return false;
    const m = d.menu;
    S.menu = {
      name: clean(m.name, LIMITS.name), type: TYPE_ORDER.includes(m.type) ? m.type : '',
      phone: String(m.phone || '').slice(0, 20), hours: clean(m.hours, LIMITS.hours), note: clean(m.note, LIMITS.note),
      items: m.items.slice(0, MAX_DISHES).map(it => ({
        k: keySeq++, code: DISH_BY_CODE.has(it.code) ? it.code : 0,
        name: DISH_BY_CODE.has(it.code) ? DISH_BY_CODE.get(it.code).name : clean(it.name, LIMITS.dish),
        group: Math.max(0, Math.min(GROUPS.length - 1, it.group | 0)), veg: !!it.veg,
        price: cleanPrice(it.price ?? ''),
      })).filter(it => it.name),
    };
    S.step = Math.min(4, Math.max(1, d.step | 0 || 1));
    S.group = Math.min(GROUPS.length - 1, Math.max(0, d.group | 0));
    return true;
  } catch (e) { return false; }
}
function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ } }
function hasContent() { return !!(S.menu.name || S.menu.items.length || S.menu.type); }

function renderTypes() {
  $('#typeGrid').innerHTML = TYPE_ORDER.map(t => {
    const L = LOOKS[t];
    return `<button type="button" class="type t-${L.look}" role="radio" aria-checked="${S.menu.type === t}" data-type="${t}">
      <span class="t-ic">${TYPE_ICONS[t]}</span><span class="t-name">${L.label}</span><span class="t-sub">${TYPE_SUB[t]}</span><span class="t-sw" aria-hidden="true"><i></i><i></i><i></i></span></button>`;
  }).join('');
  $('#typeGrid').setAttribute('role', 'radiogroup');
  $('#typeGrid').setAttribute('aria-label', 'Type of shop');
}

function renderTabs() {
  $('#groupTabs').innerHTML = GROUPS.map((g, i) => {
    const n = S.menu.items.filter(it => it.group === i).length;
    return `<button type="button" role="tab" id="gt${i}" aria-selected="${S.group === i}" data-g="${i}">${GROUP_ICONS[i]}<span>${esc(g.name)}</span>${n ? `<b>${n}</b>` : ''}</button>`;
  }).join('');
  $('#chips').setAttribute('aria-labelledby', 'gt' + S.group);
}

function renderChips() {
  const list = DISHES.filter(d => d.group === S.group);
  const full = S.menu.items.length >= MAX_DISHES;
  const added = new Set(S.menu.items.map(it => it.code).filter(Boolean));
  let html = list.map((d, i) => {
    const on = added.has(d.code);
    return `<button type="button" class="chip${on ? ' on' : ''}" style="--i:${i}" data-code="${d.code}" aria-pressed="${on}" ${full && !on ? 'disabled' : ''}>
      <span class="mk ${d.veg ? 'veg' : 'nv'}" aria-hidden="true"></span>${esc(d.name)}<span class="tick" aria-hidden="true">${on ? '✓' : '+'}</span></button>`;
  }).join('');
  if (S.group === GROUPS.length - 1) {
    html = `<p class="chips-note">Your own special dishes go here. <button type="button" class="linkbtn" id="openOwn">Add your own dish ↓</button></p>`;
  }
  $('#chips').innerHTML = html;
}

function renderList(focusSel) {
  const items = S.menu.items;
  $('#dishCount').textContent = items.length;
  $('#emptyList').hidden = items.length > 0;
  $('#myList').innerHTML = items.map((it, i) => `
    <li class="row" data-k="${it.k}" style="--i:${i}">
      <button type="button" class="mkbtn" data-act="veg" aria-label="${it.veg ? 'Veg' : 'Non-veg'}. Tap to change"><span class="mk ${it.veg ? 'veg' : 'nv'}" aria-hidden="true"></span></button>
      <span class="rname"><span>${esc(it.name)}</span><small>${DISH_BY_CODE.get(it.code)?.hint ? `Usually ₹${DISH_BY_CODE.get(it.code).hint}` : esc(GROUPS[it.group].name)}</small></span>
      <label class="price${priceNum(it.price) ? '' : ' need'}"><span aria-hidden="true">₹</span><input type="text" inputmode="decimal" maxlength="9" value="${esc(it.price)}" placeholder="Price" aria-label="Price of ${esc(it.name)} in rupees" data-act="price"></label>
      <span class="rtools">
        <span class="updown">
          <button type="button" data-act="up" aria-label="Move ${esc(it.name)} up" ${i === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
          <button type="button" data-act="down" aria-label="Move ${esc(it.name)} down" ${i === items.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
        </span>
        <button type="button" class="rm" data-act="rm" aria-label="Remove ${esc(it.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </span>
    </li>`).join('');
  if (focusSel) { const el = $('#myList').querySelector(focusSel); if (el) el.focus({ preventScroll: false }); }
}

function addBuiltIn(code) {
  const d = DISH_BY_CODE.get(code);
  if (!d) return null;
  const exist = S.menu.items.find(it => it.code === code);
  if (exist) return exist;
  if (S.menu.items.length >= MAX_DISHES) { toast('40 dishes is the limit, so the QR stays easy to scan.'); return null; }
  const it = { k: keySeq++, code, name: d.name, group: d.group, veg: d.veg, price: '' };
  S.menu.items.push(it);
  return it;
}

function afterItemsChange(focusK) {
  renderList(focusK ? `.row[data-k="${focusK}"] input` : null);
  renderTabs(); renderChips();
  if (focusK) { const row = $(`.row[data-k="${focusK}"]`); if (row) row.classList.add('fresh'); }
  hideErr(2);
  saveDraft();
}

function showErr(n, msg) { const e = $('#err' + n); e.textContent = msg; e.hidden = false; }
function hideErr(n) { const e = $('#err' + n); if (e) e.hidden = true; }

function validate(step) {
  const m = S.menu;
  if (step === 1) {
    if (!clean(m.name, LIMITS.name)) { showErr(1, 'Please type your shop name. Dukaan ka naam likho.'); $('#shopName').focus(); return false; }
    if (!m.type) { showErr(1, 'Pick your type of shop below.'); $('#typeGrid button')?.focus(); return false; }
    hideErr(1); return true;
  }
  if (step === 2) {
    if (!m.items.length) { showErr(2, 'Add at least one dish. Neeche se dish chuno.'); return false; }
    const miss = m.items.find(it => !priceNum(it.price));
    if (miss) {
      showErr(2, miss.price === '' ? `Add a price for ${miss.name}. Daam likho.` : `Price for ${miss.name} can't be ₹0. Daam likho.`);
      const inp = $(`.row[data-k="${miss.k}"] input`);
      if (inp) { inp.focus(); inp.closest('.price').classList.add('need'); }
      return false;
    }
    hideErr(2); return true;
  }
  if (step === 3) {
    const p = cleanPhone(m.phone);
    if (m.phone.trim() && !phoneOk(p)) { showErr(3, 'WhatsApp number should be 10 digits, starting with 6, 7, 8 or 9.'); $('#phone').focus(); return false; }
    hideErr(3); return true;
  }
  return true;
}

function showStep(n, opts = {}) {
  S.step = n;
  document.querySelectorAll('.panel').forEach(p => { p.hidden = Number(p.dataset.step) !== n; });
  document.querySelectorAll('.progress button').forEach(b => {
    const g = Number(b.dataset.go);
    b.classList.toggle('done', g < n);
    if (g === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  if (n > 1) document.body.classList.add('started');
  $('#backBtn').hidden = n === 1;
  $('#backBtn').textContent = n === 4 ? 'Edit menu' : 'Back';
  $('#nextBtn').hidden = n === 4;
  $('#navbar').hidden = n === 4;
  $('#nextBtn').textContent = n === 3 ? 'Make my menu' : 'Next';
  if (n === 4) build(true);
  saveDraft();
  if (opts.scroll !== false) {
    const top = $('.progress').getBoundingClientRect().top + scrollY - 8;
    if (scrollY > top || opts.scroll === 'force') window.scrollTo({ top, behavior: reduced() || FILM ? 'auto' : 'smooth' });
  }
}

function go(n) {
  if (n > S.step) {
    for (let s = S.step; s < n; s++) {
      if (!validate(s)) { if (s !== S.step) showStep(s); return false; }
    }
  }
  showStep(n);
  return true;
}

function menuForLink() {
  const m = S.menu;
  return {
    name: m.name, type: m.type || 'other', phone: cleanPhone(m.phone), hours: m.hours, note: m.note,
    items: m.items.map(it => ({ code: it.code, name: it.name, group: it.group, veg: it.veg, price: priceNum(it.price) })),
  };
}

// The page lives at /menu/ (thenispace.com serves it at /menu and /menu/). Links are always made
// from the folder this script sits in, so they come out as https://thenispace.com/menu/#m1...
// with the slash, whether the page was opened as /menu, /menu/ or /menu/index.html.
const ROOT = new URL('../', import.meta.url).href;
function baseUrl() {
  return ROOT;
}

let buildSeq = 0;
async function build(animate) {
  const seq = ++buildSeq;
  const hash = await pack(menuForLink());
  if (seq !== buildSeq) return;
  lastHash = hash;
  const link = baseUrl() + '#' + hash;
  lastLink = link;
  $('#linkOut').value = link;
  $('#openMenu').href = link;
  const pv = $('#preview');
  const pvSrc = location.pathname + '?preview=1#' + hash; // same address as this page, no redirect
  if (pv.getAttribute('src') !== pvSrc) pv.setAttribute('src', pvSrc);
  fitPreview();
  let qr;
  try { qr = paintQR($('#qrCanvas'), link, animate && !reduced()); } catch (e) { qr = null; }
  const meter = $('#meter');
  const n = S.menu.items.length;
  if (!qr) { meter.className = 'meter warn'; meter.textContent = 'This menu is too long for one QR. Remove a few dishes or shorten names.'; return; }
  const v = qr.version;
  meter.className = 'meter' + (v > 18 ? ' warn' : '');
  meter.innerHTML = v > 18
    ? `<b>Link is getting long for a QR</b> (${link.length} characters, ${n} dishes). It still works. Print the card full size, or remove a few dishes. <span class="hi">Link lamba ho raha hai.</span>`
    : `${n} dish${n === 1 ? '' : 'es'} · link ${link.length} characters · <b>QR is easy to scan</b>`;
}

function fitPreview() {
  const scr = document.querySelector('.screen');
  const pv = $('#preview');
  if (!scr || !scr.clientWidth) return;
  const k = scr.clientWidth / 390;
  pv.style.transform = `scale(${k})`;
  pv.style.height = Math.ceil(scr.clientHeight / k) + 'px';
}
window.addEventListener('resize', fitPreview);

function fileName() {
  const slug = (S.menu.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return (slug || 'my-menu') + '-qr-card.png';
}

async function copyLink() {
  const link = $('#linkOut').value;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch (e) { /* fallback */ }
  if (!ok) {
    try { const i = $('#linkOut'); i.focus(); i.select(); i.setSelectionRange(0, 99999); ok = document.execCommand('copy'); } catch (e) { ok = false; }
  }
  const b = $('#copyBtn span');
  if (ok) {
    b.textContent = 'Copied!'; $('#copyBtn').classList.add('did');
    setTimeout(() => { b.textContent = 'Copy link'; $('#copyBtn').classList.remove('did'); }, 2000);
    toast('Link copied. Paste it on WhatsApp, Instagram or Google Maps.');
  } else {
    const i = $('#linkOut'); i.focus(); i.select();
    toast('Press and hold the link above to copy it.');
  }
}

async function shareLink() {
  const link = $('#linkOut').value;
  const name = S.menu.name || 'Our menu';
  if (navigator.share) {
    try { await navigator.share({ title: name, text: `${name} menu. Order on WhatsApp:`, url: link }); } catch (e) { /* closed */ }
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(`${name} menu: ${link}`), '_blank', 'noopener');
  }
}

async function downloadCard() {
  const btn = $('#cardBtn'); btn.disabled = true;
  try {
    const { canvas } = await makeCard(menuForLink(), $('#linkOut').value);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('QR card saved. Print it A6 size (postcard).');
  } catch (e) { toast('Could not make the card. Please try again.'); }
  btn.disabled = false;
}

async function printCard() {
  const { canvas } = await makeCard(menuForLink(), $('#linkOut').value);
  const img = $('#printImg');
  await new Promise(r => { img.onload = r; img.onerror = r; img.src = canvas.toDataURL('image/png'); });
  window.print();
}

const SAMPLE = {
  name: 'Sharma Dhaba, NH-48', type: 'dhaba', phone: SAMPLE_PHONE, hours: 'Open 24 hours', note: 'Truck parking · Clean washroom · Family seating',
  items: [[1, 20], [3, 25], [28, 60], [30, 90], [37, 110], [41, 180], [45, 220], [51, 280], [54, 12], [57, 45], [62, 110], [7, 60], [66, 40]],
  own: [['Sharma Special Thali', 3, true, 250]],
};
function loadSample() {
  S.menu = { name: SAMPLE.name, type: SAMPLE.type, phone: SAMPLE.phone, hours: SAMPLE.hours, note: SAMPLE.note, items: [] };
  for (const [code, price] of SAMPLE.items) { const it = addBuiltIn(code); it.price = String(price); }
  for (const [name, group, veg, price] of SAMPLE.own) S.menu.items.splice(5, 0, { k: keySeq++, code: 0, name, group, veg, price: String(price) });
  fillInputs(); renderTypes(); renderTabs(); renderChips(); renderList();
  showStep(4, { scroll: 'force' });
}

async function openSampleMenu() {
  const m = { name: SAMPLE.name, type: SAMPLE.type, phone: SAMPLE.phone, hours: SAMPLE.hours, note: SAMPLE.note,
    items: SAMPLE.items.map(([code, price]) => ({ code, veg: DISH_BY_CODE.get(code).veg, price })) };
  window.open(baseUrl() + '#' + (await pack(m)), '_blank', 'noopener');
}

function fillInputs() {
  $('#shopName').value = S.menu.name;
  $('#phone').value = S.menu.phone;
  $('#hours').value = S.menu.hours;
  $('#note').value = S.menu.note;
  phoneHint();
}

function phoneHint() {
  const raw = S.menu.phone.trim();
  const p = cleanPhone(raw);
  const h = $('#phoneHint');
  const wrap = $('#phone').closest('.phone');
  wrap.classList.toggle('ok', phoneOk(p));
  wrap.classList.toggle('bad', !!raw && p.length >= 10 && !phoneOk(p));
  if (isSamplePhone(p)) h.textContent = 'This is the sample number. Type your own WhatsApp number to get orders.';
  else if (phoneOk(p)) h.innerHTML = `<b class="good">✓ Orders will come to +91 ${p.slice(0, 5)} ${p.slice(5)}</b>`;
  else if (!raw) h.textContent = "10 digits. Leave empty if you don't take orders on WhatsApp. Customers will then see \"Show this to the counter\".";
  else h.textContent = `${p.length} of 10 digits`;
}

function initMaker() {
  if (makerReady) return;
  makerReady = true;
  const restored = loadDraft();
  renderTypes(); renderTabs(); renderChips(); renderList(); fillInputs();
  $('#ownGroup').innerHTML = GROUPS.map((g, i) => `<option value="${i}" ${i === GROUPS.length - 1 ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
  if (restored && hasContent()) { $('#sampleBtn').textContent = 'See a sample menu'; }

  $('#startBtn').addEventListener('click', () => { showStep(S.step > 1 ? S.step : 1, { scroll: 'force' }); if (S.step === 1) $('#shopName').focus({ preventScroll: true }); });
  $('#sampleBtn').addEventListener('click', () => { if (hasContent()) openSampleMenu(); else loadSample(); });

  $('#shopName').addEventListener('input', e => { S.menu.name = e.target.value; hideErr(1); saveDraft(); });
  $('#shopName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#typeGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    S.menu.type = b.dataset.type;
    document.querySelectorAll('#typeGrid .type').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    hideErr(1); saveDraft();
  });
  $('#typeGrid').addEventListener('keydown', e => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    const btns = [...document.querySelectorAll('#typeGrid .type')];
    const i = btns.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns[j].focus(); btns[j].click();
  });

  $('#groupTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    S.group = Number(b.dataset.g);
    renderTabs(); renderChips(); saveDraft();
    $('#gt' + S.group).focus({ preventScroll: true });
    centerTab($('#gt' + S.group));
  });
  $('#chips').addEventListener('click', e => {
    if (e.target.closest('#openOwn')) { $('#ownBox').open = true; $('#ownName').focus(); return; }
    const b = e.target.closest('[data-code]'); if (!b) return;
    const code = Number(b.dataset.code);
    const exist = S.menu.items.find(it => it.code === code);
    if (exist) { const inp = $(`.row[data-k="${exist.k}"] input`); if (inp) inp.focus(); return; }
    const it = addBuiltIn(code);
    if (it) afterItemsChange(it.k);
  });

  $('#myList').addEventListener('input', e => {
    if (e.target.dataset.act !== 'price') return;
    const k = Number(e.target.closest('.row').dataset.k);
    const it = S.menu.items.find(x => x.k === k);
    const v = cleanPrice(e.target.value);
    if (v !== e.target.value) e.target.value = v;
    it.price = v;
    e.target.closest('.price').classList.toggle('need', !priceNum(v));
    hideErr(2); saveDraft();
  });
  $('#myList').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset.act === 'price') { e.preventDefault(); e.target.blur(); }
  });
  $('#myList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const k = Number(b.closest('.row').dataset.k);
    const i = S.menu.items.findIndex(x => x.k === k);
    const it = S.menu.items[i];
    const act = b.dataset.act;
    if (act === 'veg') { it.veg = !it.veg; renderList(`.row[data-k="${k}"] [data-act="veg"]`); saveDraft(); return; }
    if (act === 'rm') {
      S.menu.items.splice(i, 1);
      const next = S.menu.items[Math.min(i, S.menu.items.length - 1)];
      renderList(next ? `.row[data-k="${next.k}"] [data-act="rm"]` : null);
      renderTabs(); renderChips(); saveDraft();
      toast(`Removed ${it.name}`);
      return;
    }
    const j = act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= S.menu.items.length) return;
    [S.menu.items[i], S.menu.items[j]] = [S.menu.items[j], S.menu.items[i]];
    const sel = `.row[data-k="${k}"] [data-act="${(act === 'up' && j === 0) ? 'down' : (act === 'down' && j === S.menu.items.length - 1) ? 'up' : act}"]`;
    renderList(sel); saveDraft();
  });

  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
    S.ownVeg = b.dataset.veg === '1';
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-checked', String(x === b)));
  }));
  const addOwn = () => {
    const name = clean($('#ownName').value, LIMITS.dish);
    if (!name) { toast('Type the dish name first.'); $('#ownName').focus(); return; }
    if (S.menu.items.length >= MAX_DISHES) { toast('40 dishes is the limit, so the QR stays easy to scan.'); return; }
    const same = S.menu.items.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (same) {
      toast(`${same.name} is already on your menu.`);
      const inp = $(`.row[data-k="${same.k}"] input`); if (inp) inp.focus();
      return;
    }
    const it = { k: keySeq++, code: 0, name, group: Number($('#ownGroup').value), veg: S.ownVeg, price: '' };
    S.menu.items.push(it);
    $('#ownName').value = '';
    afterItemsChange(it.k);
  };
  $('#ownAdd').addEventListener('click', addOwn);
  $('#ownName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });

  $('#phone').addEventListener('input', e => { S.menu.phone = e.target.value.replace(/[^\d+\s-]/g, ''); if (S.menu.phone !== e.target.value) e.target.value = S.menu.phone; phoneHint(); hideErr(3); saveDraft(); });
  $('#hours').addEventListener('input', e => { S.menu.hours = e.target.value; saveDraft(); });
  $('#note').addEventListener('input', e => { S.menu.note = e.target.value; saveDraft(); });

  $('#nextBtn').addEventListener('click', () => go(S.step + 1));
  $('#backBtn').addEventListener('click', () => showStep(Math.max(1, S.step - 1)));
  document.querySelectorAll('.progress button').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));

  $('#copyBtn').addEventListener('click', copyLink);
  $('#shareBtn').addEventListener('click', shareLink);
  $('#cardBtn').addEventListener('click', downloadCard);
  $('#printBtn').addEventListener('click', printCard);
  $('#editBtn').addEventListener('click', () => showStep(2, { scroll: 'force' }));
  $('#linkOut').addEventListener('focus', e => e.target.select());

  let armed = false, armT;
  $('#resetBtn').addEventListener('click', e => {
    if (!armed) { armed = true; e.target.textContent = 'Tap again to clear everything'; armT = setTimeout(() => { armed = false; e.target.textContent = 'Start fresh'; }, 3000); return; }
    clearTimeout(armT); armed = false; e.target.textContent = 'Start fresh';
    clearDraft();
    document.body.classList.remove('started');
    S.menu = { name: '', type: '', phone: '', hours: '', note: '', items: [] }; S.group = 0;
    fillInputs(); renderTypes(); renderTabs(); renderChips(); renderList();
    $('#sampleBtn').textContent = 'Try a sample';
    showStep(1, { scroll: 'force' });
    toast('Cleared. Start your menu.');
  });

  showStep(S.step, { scroll: false });
  if (S.step === 4) build(false);
}

// ==================================================================== MENU
const M = { menu: null, qty: [], openSheet: false };
let pics = null;

async function loadPics() {
  if (pics) return pics;
  pics = new Set();
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1200);
    const r = await fetch(ROOT + 'assets/dishes/list.json', { signal: ctl.signal, cache: 'no-cache' });
    clearTimeout(t);
    if (r.ok) { const arr = await r.json(); if (Array.isArray(arr)) arr.forEach(x => pics.add(String(x))); }
  } catch (e) { /* no pictures */ }
  return pics;
}

function showOops(code) {
  const T = {
    cut: ['This menu link is incomplete', 'Part of the link is missing. Please scan the QR again, or ask the shop for a fresh link.'],
    newer: ['This menu needs a newer page', 'Please refresh this page, or open the link again in a minute.'],
    other: ["This menu link doesn't look right", 'Please scan the QR again, or ask the shop for a fresh link.'],
  };
  const [h, p] = T[code] || T.other;
  $('#oopsTitle').textContent = h; $('#oopsText').textContent = p;
  $('#maker').hidden = true; $('#menu').hidden = true; $('#oops').hidden = false;
  document.body.className = 'mode-oops';
  document.title = 'Menu link problem · NIS';
}

async function showMenu(hash) {
  let menu;
  try { menu = await unpack(hash); } catch (e) { showOops(e.code); return; }
  const pic = await loadPics();
  M.menu = menu;
  M.qty = menu.items.map(() => 0);
  const L = LOOKS[menu.type] || LOOKS.other;
  $('#maker').hidden = true; $('#oops').hidden = true; $('#menu').hidden = false;
  $('#toast').classList.remove('show');
  document.body.className = 'mode-menu' + (PREVIEW ? ' preview' : '');
  const root = $('#menu');
  root.dataset.look = L.look;
  root.dataset.type = menu.type;
  document.title = (menu.name || 'Menu') + ' · Menu';
  const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = L.card.a;

  $('#mKicker').textContent = menu.type === 'other' ? L.kicker : `${L.label} · ${L.kicker}`;
  $('#mName').textContent = menu.name || 'Our Menu';
  $('#mTag').textContent = L.tag;
  const meta = [];
  if (menu.hours) meta.push(`<span class="m-hours">${CLOCK}${esc(menu.hours)}</span>`);
  if (menu.note) meta.push(`<span class="m-note">${esc(menu.note)}</span>`);
  $('#mMeta').innerHTML = meta.join('');
  $('#mMeta').hidden = !meta.length;

  // groups in the order the owner put them
  const order = [];
  menu.items.forEach((it, i) => { let g = order.find(o => o.g === it.group); if (!g) order.push(g = { g: it.group, idx: [] }); g.idx.push(i); });
  const hasNv = menu.items.some(it => !it.veg), hasVeg = menu.items.some(it => it.veg);
  root.querySelector('.m-legend').hidden = !(hasNv && hasVeg);
  root.classList.toggle('all-veg', !hasNv);

  $('#mTabs').innerHTML = order.map((o, n) => `<button type="button" data-sec="sec${o.g}" ${n === 0 ? 'aria-current="true"' : ''}>${GROUP_ICONS[o.g]}<span>${esc(GROUPS[o.g].name)}</span></button>`).join('');
  $('#mTabs').hidden = order.length < 2;
  let n = 0;
  $('#mList').innerHTML = order.map(o => `
    <section class="m-sec" id="sec${o.g}" aria-labelledby="sh${o.g}">
      <h2 class="m-sec-h" id="sh${o.g}"><span class="ic">${GROUP_ICONS[o.g]}</span><span class="t">${esc(GROUPS[o.g].name)}</span><span class="hi">${esc(GROUPS[o.g].hi)}</span></h2>
      <div class="m-dishes">
      ${o.idx.map(i => {
        const it = menu.items[i];
        const id = it.code ? dishId(it) : '';
        const hasPic = id && pic.has(id);
        return `<article class="dish${hasPic ? ' has-pic' : ''}" style="--i:${Math.min(n++, 14)}" data-i="${i}">
          ${hasPic ? `<img class="d-pic" src="${ROOT}assets/dishes/${id}.webp" alt="" width="76" height="76" loading="lazy" decoding="async">` : ''}
          <div class="d-main">
            <h3 class="d-name"><i class="mk ${it.veg ? 'veg' : 'nv'}" role="img" aria-label="${it.veg ? 'Veg' : 'Non-veg'}"></i><span>${esc(it.name)}</span></h3>
            <span class="lead" aria-hidden="true"></span><span class="d-price">${rupee(it.price)}</span>
          </div>
          <div class="stepper empty" data-i="${i}">
            <button type="button" class="minus" aria-label="Remove one ${esc(it.name)}">−</button>
            <output class="q" aria-live="polite">0</output>
            <button type="button" class="plus" aria-label="Add ${esc(it.name)}"><span class="addw">Add</span><span class="pl">+</span></button>
          </div>
        </article>`;
      }).join('')}
      </div>
    </section>`).join('');
  if (!menu.items.length) $('#mList').innerHTML = '<p class="m-empty">This menu has no dishes yet.</p>';
  $('#cartGoText').textContent = menu.phone ? 'Order on WhatsApp' : 'Show at counter';
  $('#cartGo').classList.toggle('counter', !menu.phone);
  updateCart();
  closeSheet(true);
  window.scrollTo(0, 0);
  watchTabs();
  document.dispatchEvent(new Event('menushown'));
}

function cartItems() {
  return M.menu.items.map((it, i) => ({ name: it.name, price: it.price, qty: M.qty[i] })).filter(c => c.qty > 0);
}

function updateCart() {
  const c = cartItems();
  const count = cartCount(c), total = cartTotal(c);
  $('#cartCount').innerHTML = `${count} item${count === 1 ? '' : 's'} · <u>See order</u>`;
  $('#cartText').textContent = rupee(total);
  $('#cartSum').setAttribute('aria-label', `${count} item${count === 1 ? '' : 's'} · ${rupee(total)}. See order`);
  const cart = $('#cart');
  cart.classList.toggle('show', count > 0);
  cart.setAttribute('aria-hidden', String(count === 0));
  cart.querySelectorAll('a,button').forEach(el => { el.tabIndex = count > 0 ? 0 : -1; });
  document.body.classList.toggle('has-cart', count > 0);
  $('#cartGo').href = M.menu.phone && count ? waLink(M.menu.phone, orderText(M.menu.name || 'there', c)) : '#';
  if (M.openSheet) renderSheet();
}

function setQty(i, q) {
  M.qty[i] = Math.max(0, Math.min(99, q));
  document.querySelectorAll(`.stepper[data-i="${i}"]`).forEach(st => {
    st.classList.toggle('empty', M.qty[i] === 0);
    st.querySelector('.q').textContent = M.qty[i];
    st.classList.remove('bump'); void st.offsetWidth; st.classList.add('bump');
  });
  updateCart();
}

function renderSheet() {
  const c = cartItems();
  const body = $('#sheetBody');
  const phone = M.menu.phone;
  $('#sheetTitle').textContent = phone ? 'Your order' : 'Show this to the counter';
  if (!c.length) { body.innerHTML = '<p class="s-empty">Nothing added yet. Tap <b>Add</b> on a dish.</p>'; return; }
  const rows = M.menu.items.map((it, i) => M.qty[i] ? `
      <li><span class="s-name"><i class="mk ${it.veg ? 'veg' : 'nv'}" aria-hidden="true"></i>${esc(it.name)}</span>
        <span class="stepper sm" data-i="${i}"><button type="button" class="minus" aria-label="Remove one ${esc(it.name)}">−</button><output class="q">${M.qty[i]}</output><button type="button" class="plus" aria-label="Add one more ${esc(it.name)}"><span class="pl">+</span></button></span>
        <span class="s-amt">${rupee(M.qty[i] * it.price)}</span></li>` : '').join('');
  const total = rupee(cartTotal(c));
  if (phone) {
    const text = orderText(M.menu.name || 'there', c);
    body.innerHTML = `<ul class="s-list">${rows}</ul>
      <div class="s-total"><span>Total</span><b>${total}</b></div>
      <p class="s-label">WhatsApp message to ${esc(M.menu.name || 'the shop')}</p>
      <pre class="s-msg" id="orderMsg">${esc(text)}</pre>
      <p class="s-hint">WhatsApp opens with this message. Add your name and address or table, then press send.</p>
      ${isSamplePhone(phone) ? '<p class="s-hint s-sample" id="sampleNote">This is a sample menu. WhatsApp will ask you whom to send it to.</p>' : ''}
      <a class="btn wa" id="sheetGo" href="${esc(waLink(phone, text))}">${BUBBLE}Order on WhatsApp</a>`;
  } else {
    body.innerHTML = `<ul class="s-list big">${rows}</ul>
      <div class="s-total big"><span>Total</span><b>${total}</b></div>
      <p class="s-hint">Show this screen at the counter. <span class="hi">Counter pe yeh screen dikhao.</span></p>`;
  }
}

let lastFocus = null;
function openSheet() {
  M.openSheet = true;
  lastFocus = document.activeElement;
  renderSheet();
  $('#sheet').hidden = false; $('#sheetBack').hidden = false;
  requestAnimationFrame(() => { $('#sheet').classList.add('open'); $('#sheetBack').classList.add('open'); });
  document.body.classList.add('sheet-open');
  $('#sheetClose').focus({ preventScroll: true });
}
function closeSheet(instant) {
  if (!M.openSheet && !instant) return;
  M.openSheet = false;
  $('#sheet').classList.remove('open'); $('#sheetBack').classList.remove('open');
  document.body.classList.remove('sheet-open');
  const done = () => { if (!M.openSheet) { $('#sheet').hidden = true; $('#sheetBack').hidden = true; } };
  if (instant || reduced()) done(); else setTimeout(done, 260);
  if (!instant && lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
}

// Scroll only the tab strip sideways. scrollIntoView would also scroll the page (and, inside the
// step-4 preview, the maker page around it), which made the maker jump past the QR.
function centerTab(t) {
  const bar = t.parentElement;
  if (!bar) return;
  const r = t.getBoundingClientRect(), br = bar.getBoundingClientRect();
  bar.scrollLeft += (r.left + r.width / 2) - (br.left + br.width / 2);
}

let tabObs;
function watchTabs() {
  if (tabObs) tabObs.disconnect();
  if (!('IntersectionObserver' in window)) return;
  const tabs = [...document.querySelectorAll('#mTabs button')];
  tabObs = new IntersectionObserver(entries => {
    const vis = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!vis) return;
    tabs.forEach(t => {
      const on = t.dataset.sec === vis.target.id;
      if (on) { t.setAttribute('aria-current', 'true'); centerTab(t); }
      else t.removeAttribute('aria-current');
    });
  }, { rootMargin: '-120px 0px -60% 0px' });
  document.querySelectorAll('.m-sec').forEach(s => tabObs.observe(s));
}

function initMenuEvents() {
  $('#mTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-sec]'); if (!b) return;
    const sec = document.getElementById(b.dataset.sec);
    if (sec) sec.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  });
  const stepClick = e => {
    const b = e.target.closest('.stepper button'); if (!b) return;
    const i = Number(b.closest('.stepper').dataset.i);
    const plus = b.classList.contains('plus');
    setQty(i, M.qty[i] + (plus ? 1 : -1));
    if (!plus && M.qty[i] === 0) {
      const p = document.querySelector(`#mList .stepper[data-i="${i}"] .plus`);
      if (p && b.closest('#mList')) p.focus({ preventScroll: true });
    }
  };
  $('#mList').addEventListener('click', stepClick);
  $('#sheetBody').addEventListener('click', e => {
    if (e.target.closest('#sheetGo')) { guardNav(e); return; }
    stepClick(e);
    if (!cartItems().length) closeSheet();
  });
  $('#cartSum').addEventListener('click', openSheet);
  $('#cartGo').addEventListener('click', e => {
    if (!M.menu.phone) { e.preventDefault(); openSheet(); return; }
    guardNav(e);
  });
  $('#sheetClose').addEventListener('click', () => closeSheet());
  $('#sheetBack').addEventListener('click', () => closeSheet());
  document.addEventListener('keydown', e => {
    if (!M.openSheet) return;
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key === 'Tab') {
      const f = [...$('#sheet').querySelectorAll('button, a[href]')].filter(x => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  if (PREVIEW) {
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (a && !e.defaultPrevented) { e.preventDefault(); toast(a.closest('.m-foot') ? 'This is a preview of your menu.' : 'In your real menu, this opens WhatsApp with the order.'); }
    });
  }
}
function guardNav(e) {
  if (PREVIEW || FILM) { e.preventDefault(); toast('In your real menu, this opens WhatsApp with the order.'); }
}

// =================================================================== ROUTER
let menuEventsReady = false;
async function route() {
  let h = location.hash;
  try { h = decodeURIComponent(h); } catch (e) { /* keep as is */ }
  if (/^#m/.test(h)) {
    if (!menuEventsReady) { initMenuEvents(); menuEventsReady = true; }
    await showMenu(h);
  } else if (h.length > 1 && !/^#(step|top)/.test(h)) {
    showOops('other');
  } else {
    $('#menu').hidden = true; $('#oops').hidden = true; $('#maker').hidden = false;
    const wasStarted = document.body.classList.contains('started');
    document.body.className = 'mode-maker' + (wasStarted ? ' started' : '');
    document.title = 'Free QR Menu Maker · NIS';
    const fresh = !makerReady;
    initMaker();
    if (fresh && (S.step > 1 || hasContent())) document.body.classList.add('started');
  }
  document.body.classList.remove('booting');
}
window.addEventListener('hashchange', route);
route();

// ================================================================ FILM MODE
// ?film=1 -> window.__film runs the maker by itself on a timer you control.
if (FILM) {
  let wait = ms => new Promise(r => setTimeout(r, ms));
  const film = {
    steps: ['typeName', 'pickType', 'addDishes', 'addPhone', 'buildQR', 'openMenu', 'addItems', 'showOrder'],
    charMs: 75, gapMs: 450,
    shop: 'Sharma Dhaba', phone: SAMPLE_PHONE,
    dishes: [[1, '20'], [13, '20'], [28, '60'], [41, '180'], [57, '45']],
    order: [[1, 2], [28, 1]],
    setClock(fn) { wait = fn; },
    async typeInto(el, text) {
      el.focus({ preventScroll: true });
      el.value = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      for (const ch of text) {
        el.value += ch;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(film.charMs);
      }
    },
    async run(name) {
      switch (name) {
        case 'typeName':
          if (location.hash) { history.replaceState(null, '', location.pathname + location.search); await route(); }
          S.menu = { name: '', type: '', phone: '', hours: '', note: '', items: [] }; S.group = 0;
          fillInputs(); renderTypes(); renderTabs(); renderChips(); renderList(); showStep(1, { scroll: 'force' });
          await film.typeInto($('#shopName'), film.shop); break;
        case 'pickType':
          $('#shopName').blur();
          $('#typeGrid [data-type="dhaba"]').click(); break;
        case 'addDishes':
          go(2);
          for (const [code, price] of film.dishes) {
            const g = DISH_BY_CODE.get(code).group;
            if (S.group !== g) { $(`#groupTabs [data-g="${g}"]`).click(); await wait(film.gapMs); }
            $(`#chips [data-code="${code}"]`).click();
            await wait(film.gapMs / 2);
            const it = S.menu.items.find(x => x.code === code);
            await film.typeInto($(`.row[data-k="${it.k}"] input`), price);
            await wait(film.gapMs / 2);
          }
          document.activeElement?.blur(); break;
        case 'addPhone':
          go(3);
          await film.typeInto($('#phone'), film.phone);
          $('#phone').blur(); break;
        case 'buildQR':
          go(4);
          await build(true);
          await wait(800); break;
        case 'openMenu': {
          const shown = new Promise(r => document.addEventListener('menushown', r, { once: true }));
          location.hash = lastHash;
          await shown; break;
        }
        case 'addItems':
          for (const [code, q] of film.order) {
            const i = M.menu.items.findIndex(x => x.code === code);
            for (let k = 0; k < q; k++) { document.querySelector(`#mList .stepper[data-i="${i}"] .plus`).click(); await wait(film.gapMs); }
          }
          break;
        case 'showOrder':
          openSheet(); break;
        default: throw new Error('Unknown film step ' + name);
      }
      return film.state();
    },
    async play() { for (const s of film.steps) { await film.run(s); await wait(film.gapMs); } return film.state(); },
    state() {
      return {
        mode: $('#menu').hidden ? 'maker' : 'menu', step: S.step, dishes: S.menu.items.length, link: lastLink,
        cart: M.menu ? cartCount(cartItems()) : 0, order: M.menu && M.menu.phone ? orderText(M.menu.name, cartItems()) : '',
      };
    },
  };
  window.__film = film;
}

// small debug hook for tests (read-only)
window.__menuDebug = { encodeVersion: t => encodeText(t).version, get link() { return lastLink; } };
