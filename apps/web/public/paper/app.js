// app.js: the page. Pick 6 photos -> tap Make -> the film plays and the video gets ready -> Save video.
import PF from './engine.js';
import { probe, encodeClip, recordClip, deliver, outOfApp, platform } from './saver.js';

const $ = (id) => document.getElementById(id);
const N = 6, FPS = 30, FRAMES = Math.round(PF.DURATION * FPS);
const DEBUG = /[?&]debug=1/.test(location.search);
const SAMPLES = ['sample4', 'sample5', 'sample2', 'sample1', 'sample6', 'sample3'].map((s) => `samples/${s}.jpg`);
const SAMPLE_WORDS = ['JAN', 'MAR', 'MAY', 'AUG', 'OCT', 'DEC'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WORD_MAX = 10;
const BUSY = 'pf_busy';
const plat = platform();

const state = { photos: [], film: null, info: null, clip: null, playing: false, raf: 0, light: false, fontsReady: null, sound: null, audio: null,
  sampleMode: false, saving: null, job: 0, cutter: null };
window.__pf = state; // for tests
const log = (...a) => { if (DEBUG) { $('debug').hidden = false; $('debug').textContent += a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n'; } };
function showErr(msg) { const e = $('err'); e.textContent = msg; e.hidden = !msg; }

// ---------------------------------------------------------------- start
state.fontsReady = PF.loadFonts('fonts/').catch((e) => log('fonts', String(e)));
(function crashCheck() { // iOS kills a tab that runs out of memory and reloads it: catch that here
  const was = sessionStorage.getItem(BUSY);
  if (was) { sessionStorage.removeItem(BUSY); state.light = true; showErr('Your phone ran out of memory last time. Close other apps and try again: this time we use a lighter version.'); }
})();
const out = outOfApp();
if (out.inApp) {
  $('steps').hidden = true; $('inapp').hidden = false;
  document.querySelector('.head').after($('inapp')); // first screen: read it in one second
  const tries = $('inappTries');
  if (plat === 'android') { // no forced package: many phones use Samsung Internet
    const u = new URL(location.href), a = document.createElement('a');
    a.className = 'btn'; a.textContent = 'Open in my browser';
    a.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
    tries.appendChild(a);
  }
}
probe().then((info) => { state.info = info; log('probe', { path: info.path, h264: info.h264, fallback: info.fallbackSize, rec: info.mediaRecorder, share: info.canShareMp4, secure: info.secure, mem: info.deviceMemory }); });
fetch('film.m4a').then((r) => r.arrayBuffer()).then((b) => { state.sound = b; }).catch(() => {});

// the cut-out library loads only when someone picks photos (about 10 MB, once)
let cutMod = null;
async function getCutter() {
  if (state.light) return null; // a phone that ran out of memory gets prints only
  try { cutMod = cutMod || (await import('./cutout.js')); return await cutMod.loadCutter('vendor/'); } catch (e) { log('cutter', String(e)); return null; }
}

// ---------------------------------------------------------------- photos
function readExifDate(buf) { // JPEG EXIF DateTimeOriginal, or null
  try {
    const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null;
    let p = 2;
    while (p < v.byteLength - 4) {
      const m = v.getUint16(p), len = v.getUint16(p + 2);
      if (m === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = v.getUint16(t) === 0x4949, g16 = (o) => v.getUint16(t + o, le), g32 = (o) => v.getUint32(t + o, le);
        const ifd = (off, want) => { const n = g16(off); for (let i = 0; i < n; i++) { const e = off + 2 + i * 12; if (g16(e) === want) return e; } return -1; };
        const e0 = ifd(g32(4), 0x8769); if (e0 < 0) return null;
        const e1 = ifd(g32(e0 + 8), 0x9003); if (e1 < 0) return null;
        const o = g32(e1 + 8); let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(t + o + i));
        const m2 = s.match(/^(\d{4}):(\d\d):(\d\d)/); return m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3]) : null;
      }
      if ((m & 0xFF00) !== 0xFF00) break; p += 2 + len;
    }
  } catch {}
  return null;
}
function decode(url) { // one photo at a time through <img> (it applies the EXIF rotation)
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = url; });
}
const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;

// cut every photo that has no cut-out yet; the status line counts them
async function cutAll(job) {
  const todo = state.photos.filter((p) => p.cutDone !== true);
  if (!todo.length) return;
  const st = $('cutStatus'); st.hidden = false; st.textContent = 'Getting the scissors…';
  const seg = await getCutter();
  if (job !== state.job) return;
  let k = 0;
  for (const p of state.photos) {
    k++;
    if (p.cutDone === true) continue;
    st.textContent = `Cutting you out… ${k} of ${state.photos.length}`;
    await new Promise((r) => setTimeout(r, 30)); // let the line paint
    if (job !== state.job) return;
    if (seg) { try { await cutMod.cutOut(p, seg); } catch (e) { log('cut', String(e)); p.cut = null; p.cutOn = false; } }
    p.cutDone = true; p.thumb = null;
    renderTray();
  }
  st.hidden = true;
  log('cuts', state.photos.map((p) => (p.cut ? (p.cut.off ? `off ${Math.round((p.cut.cover || 0) * 100)}%` : `on ${Math.round(p.cut.cover * 100)}%`) : 'none')));
}

async function addFiles(files) {
  showErr(''); const bad = [];
  // a pick that fits in the tray is added; a pick that would make more than 6 starts a new set (its first 6)
  if (state.sampleMode) { state.photos = []; state.sampleMode = false; }
  const job = ++state.job, mine = new Set(), oldKeys = new Set(state.photos.map((p) => p.key));
  const picked = [...files].filter((f) => { const k = fileKey(f); if (mine.has(k)) return false; mine.add(k); return true; });
  const adding = picked.filter((f) => !oldKeys.has(fileKey(f)));
  let fresh = adding;
  if (state.photos.length + adding.length > N || (state.photos.length >= N && picked.length)) { state.photos = []; fresh = picked; } // a full tray: any pick is a new set
  const list = fresh.slice(0, N - state.photos.length);
  if (fresh.length > list.length) showErr(`We use ${N} photos. The first ${N} are in.`);
  for (const f of list) {
    const url = URL.createObjectURL(f);
    try {
      const img = await decode(url);
      const date = /jpe?g/i.test(f.type) || /\.jpe?g$/i.test(f.name) ? readExifDate(await f.slice(0, 196608).arrayBuffer()) : null;
      const src = PF.sourceFrom(img, img.naturalWidth, img.naturalHeight, state.light ? 1000 : 1280, { date, label: date ? MONTHS[date.getMonth()] : '' });
      img.src = ''; src.key = fileKey(f);
      if (job !== state.job) return;
      state.photos.push(src);
    } catch { bad.push(f.name || 'a photo'); } finally { URL.revokeObjectURL(url); }
    renderTray();
  }
  if (list.length && job === state.job) showTray();
  if (bad.length) showErr(`${bad.length === 1 ? 'One photo' : bad.length + ' photos'} can't be read. Pick a JPG or PNG, or take a screenshot of it.`);
  await cutAll(job);
}

function fitWord(input) { // shrink the letters until the word (or the grey "add a word") fits its box
  const cx = fitWord.cx || (fitWord.cx = document.createElement('canvas').getContext('2d'));
  const txt = input.value ? input.value.toUpperCase() : input.placeholder, room = input.clientWidth - 12;
  let s = 14;
  for (; s > 9; s--) { cx.font = `${s}px "PF Sans Bold", sans-serif`; if (cx.measureText(txt).width <= room) break; }
  input.style.fontSize = `${s}px`;
}
// after a pick: the tray and "Make my film" in view together (or the tray at the top if both don't fit)
function showTray() {
  const top = $('wordHint').getBoundingClientRect().top, bot = $('makeHint').getBoundingClientRect().bottom, vh = window.innerHeight;
  if (top >= 0 && bot <= vh) return; // already in view
  const y = bot - top + 24 <= vh ? window.scrollY + bot + 16 - vh : window.scrollY + top - 8;
  window.scrollTo({ top: Math.max(0, Math.min(y, window.scrollY + top - 8)), behavior: 'smooth' });
}
function renderTray() {
  const tray = $('tray'); tray.innerHTML = ''; $('wordHint').hidden = !state.photos.length;
  state.photos.forEach((p, i) => {
    const slot = document.createElement('div'); slot.className = 'slot';
    const th = document.createElement('div'); th.className = 'thumb';
    if (!p.thumb) { try { p.thumb = PF.thumb(p, 240).toDataURL('image/jpeg', 0.8); } catch { p.thumb = ''; } }
    th.style.backgroundImage = p.thumb ? `url(${p.thumb})` : '';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = i === 0 ? '1 · star' : String(i + 1);
    th.append(n);
    if (p.cut && !p.cut.off) { // scissors: cut-out on or off for this photo
      const sc = document.createElement('button'); sc.type = 'button'; sc.className = 'cutbtn' + (p.cutOn ? ' on' : '');
      sc.setAttribute('aria-label', p.cutOn ? 'Cut-out on. Tap to use the whole photo.' : 'Whole photo. Tap to cut the person out.');
      sc.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/></svg>';
      sc.addEventListener('click', () => { p.useCut = !p.cutOn; p.cutOn = p.useCut; p.thumb = null; renderTray(); });
      th.append(sc);
    }
    const word = document.createElement('input'); word.maxLength = WORD_MAX; word.placeholder = 'add a word'; word.value = p.label || '';
    word.setAttribute('aria-label', `Word for photo ${i + 1}`); word.autocapitalize = 'characters'; word.spellcheck = false;
    word.addEventListener('input', () => { p.label = word.value; fitWord(word); });
    slot.append(th, word); tray.appendChild(slot);
    requestAnimationFrame(() => fitWord(word));
  });
  const k = state.photos.length;
  $('pickBtn').textContent = k === 0 ? 'Pick 6 photos' : k < N ? `Pick ${N - k} more` : 'Pick 6 new photos';
  $('make').disabled = k < N;
  $('makeHint').textContent = k < N ? (k ? `${k} of 6 picked.` : 'Pick 6 photos first.') : 'Enter works too.';
}
$('files').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; await addFiles(f); });
$('samples').addEventListener('click', async () => {
  state.photos = []; state.sampleMode = true; showErr(''); const job = ++state.job;
  for (let i = 0; i < N; i++) {
    const img = await decode(SAMPLES[i]);
    if (job !== state.job) return;
    const s = PF.sourceFrom(img, img.naturalWidth, img.naturalHeight, 1280, { label: SAMPLE_WORDS[i] });
    s.key = SAMPLES[i]; state.photos.push(s);
  }
  renderTray(); showTray();
  await cutAll(job);
});

// title: up to 22 letters, a counter near the limit
const titleIn = $('title');
titleIn.maxLength = PF.TITLE_MAX;
function titleCount() {
  const n = titleIn.value.length, c = $('titleCount');
  c.hidden = n < PF.TITLE_MAX - 6; c.textContent = `${n} of ${PF.TITLE_MAX}`;
  let s = 30; titleIn.style.fontSize = `${s}px`;
  while (s > 18 && titleIn.scrollWidth > titleIn.clientWidth + 1) { s -= 1; titleIn.style.fontSize = `${s}px`; }
}
titleIn.addEventListener('input', titleCount); titleCount();

// ---------------------------------------------------------------- play
const view = $('view');
let viewCtx = null, lastStep = -1, slowFrames = 0, measured = 0;
function sizeView(half = false) {
  const r = view.parentElement.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2) * (half ? 0.5 : 1);
  view.width = Math.max(2, Math.round((r.width * d) / 2) * 2); view.height = Math.round((view.width * 16) / 9 / 2) * 2;
  viewCtx = view.getContext('2d'); lastStep = -1;
}
function drawAt(t) {
  const st = Math.floor(t * FPS); if (st === lastStep) return; lastStep = st;
  const t0 = performance.now(); state.film.draw(viewCtx, st / FPS); const ms = performance.now() - t0;
  if (measured < 15) { measured++; if (ms > 25) slowFrames++; if (measured === 15 && slowFrames > 7) { sizeView(true); log('preview: half size'); } }
}
function stopPlay() { state.playing = false; cancelAnimationFrame(state.raf); if (state.audio) state.audio.pause(); }
function playFilm(from) { // from: -2 (with BEFORE) or 0
  stopPlay(); state.playing = true; $('replay').disabled = true;
  const audio = state.audio; let startAt = performance.now() - from * 1000, held = false, audioOn = false;
  const loop = () => {
    if (!state.playing) return;
    let t = (performance.now() - startAt) / 1000;
    if (!state.film.built && t > -0.62) { t = -0.62; held = true; }
    else if (held) { held = false; startAt = performance.now() + 0.62 * 1000; t = -0.62; }
    if (t >= 0 && !audioOn && audio) { audioOn = true; try { audio.currentTime = Math.min(t, 13.9); audio.play().catch(() => {}); } catch {} }
    if (audioOn && audio && !audio.paused && audio.currentTime > 0) t = audio.currentTime;
    if (t >= PF.DURATION) { drawAt(PF.DURATION - 1 / FPS); state.playing = false; $('replay').disabled = false; return; }
    drawAt(t);
    state.raf = requestAnimationFrame(loop);
  };
  state.raf = requestAnimationFrame(loop);
}
$('replay').addEventListener('click', () => { if (state.audio) { state.audio.play().then(() => state.audio.pause()).catch(() => {}); } playFilm(0); });

async function make() {
  if (state.photos.length < N || $('make').disabled) return;
  showErr('');
  // sound: unlock inside this tap (iPhones keep later audio silent)
  if (!state.audio) { state.audio = new Audio('film.m4a'); state.audio.preload = 'auto'; }
  state.audio.muted = true; state.audio.play().then(() => { state.audio.pause(); state.audio.muted = false; }).catch(() => { state.audio.muted = false; });
  $('make').disabled = true; state.clip = null; state.saving = null; const job = ++state.job;
  await state.fontsReady;
  if (state.film) state.film.dispose();
  state.film = PF.prepare(state.photos, { title: titleIn.value.trim() || 'My 2026', scale: state.light ? 0.7 : 1 });
  document.body.classList.add('made');
  $('demo').pause(); $('demo').hidden = true; view.hidden = false; $('under').hidden = false; $('done').hidden = true;
  saveState('wait', 0);
  sizeView(); measured = 0; slowFrames = 0;
  view.scrollIntoView({ behavior: 'smooth', block: 'start' });
  playFilm(-2);
  const counter = $('counter'); counter.hidden = false; counter.textContent = 'Tearing your photos… 0 of 6';
  sessionStorage.setItem(BUSY, 'build');
  let ok = false;
  try {
    await new Promise((r) => setTimeout(r, 700)); // let the photos drop first
    await state.film.build((k, n) => { counter.textContent = `Tearing your photos… ${Math.min(N, Math.round((k / n) * N))} of 6`; });
    log('canvas MB', state.film.memoryMB()); ok = true;
  } catch (e) { showErr('Something went wrong while tearing. Try again.'); log('build', String(e)); stopPlay(); }
  finally { sessionStorage.removeItem(BUSY); counter.hidden = true; $('make').disabled = false; }
  if (ok && job === state.job) startSave(job); // the video gets ready while the film plays
}
$('make').addEventListener('click', make);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat && !['BUTTON', 'A'].includes(document.activeElement?.tagName)) { e.preventDefault(); make(); } });

// ---------------------------------------------------------------- save
let exCanvas = null;
function exportCanvas(w, h) {
  if (!exCanvas) { exCanvas = document.createElement('canvas'); exCanvas.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none'; document.body.appendChild(exCanvas); }
  exCanvas.width = w; exCanvas.height = h; return exCanvas;
}
function saveState(kind, p = 0) {
  const b = $('saveBtn'), fill = $('saveFill');
  b.dataset.state = kind;
  if (kind === 'wait') { b.disabled = true; b.querySelector('span').textContent = `Getting your video ready… ${Math.round(p * 100)}%`; fill.style.width = `${Math.round(p * 100)}%`; }
  else if (kind === 'ready') { b.disabled = false; b.querySelector('span').textContent = 'Save video'; fill.style.width = '0%'; }
  else if (kind === 'retry') { b.disabled = false; b.querySelector('span').textContent = 'Try again'; fill.style.width = '0%'; }
}
async function startSave(job) {
  const info = state.info || (await probe());
  let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  sessionStorage.setItem(BUSY, 'save');
  const film = state.film;
  const prog = (p) => { if (job === state.job) saveState('wait', p); };
  try {
    let clip;
    const audio = state.sound ? { data: state.sound } : undefined;
    if (info.path === 'encode' || info.fallbackSize) {
      const sz = info.path === 'encode' ? { width: 1080, height: 1920 } : info.fallbackSize;
      const cv = exportCanvas(sz.width, sz.height), cx = cv.getContext('2d');
      // WebKit (every iPhone browser): 'realtime' only ('quality' stalls), and its rate
      // control drops heavy frames below ~16 Mb/s (tested: 10 Mb/s -> 415 of 420 frames).
      const wk = plat === 'ios' || (/AppleWebKit/.test(navigator.userAgent) && !/Chrome\/|Chromium|Edg\//.test(navigator.userAgent));
      let br = sz.width >= 1080 ? (wk ? 18e6 : 10e6) : (wk ? 11e6 : 6e6);
      for (let attempt = 0; ; attempt++) {
        try {
          clip = await encodeClip({ canvas: cv, width: sz.width, height: sz.height, fps: FPS, frames: FRAMES, bitrate: br, latencyModes: wk && attempt === 0 ? ['realtime'] : undefined,
            drawFrame: async (i) => { if (job !== state.job) throw new Error('STOPPED'); film.draw(cx, i / FPS); if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); }, audio, onProgress: prog,
            onRetry: (cfg, e) => log('retry', cfg.codec, cfg.latencyMode, String(e && e.message)) });
          break;
        } catch (e) {
          if (attempt === 0 && /encoder gave|ENCODER_STALL/.test(String(e && e.message))) { br = Math.round(br * 1.6); prog(0); log('again at', br); continue; }
          throw e;
        }
      }
    } else if (info.path === 'record' && /mp4/.test(info.mediaRecorder || '')) {
      const cv = exportCanvas(720, 1280), cx = cv.getContext('2d');
      clip = await recordClip({ canvas: cv, fps: FPS, frames: FRAMES, drawFrame: (i) => { if (job !== state.job) throw new Error('STOPPED'); film.draw(cx, i / FPS); }, audio, onProgress: prog, bitrate: 6e6 });
    } else {
      throw new Error('NO_SAVE');
    }
    if (job !== state.job) return;
    state.clip = clip; log('clip', clip.size, clip.info);
    saveState('ready');
    $('saveHint').textContent = plat === 'android' ? 'It lands in Downloads. Gallery shows it.' : 'paper-film.mp4, 14 seconds, with music.';
  } catch (e) {
    const m = String(e && e.message || e);
    if (m === 'STOPPED' || job !== state.job) return;
    saveState('retry');
    showErr(m === 'NO_SAVE' || m === 'NO_RECORDER' ? 'This browser can\'t save videos. Update your browser, or open this page in Chrome or Safari.' : 'Getting the video ready stopped. Keep this screen open and tap Try again.');
    log('save', m);
  } finally { sessionStorage.removeItem(BUSY); try { lock && lock.release(); } catch {} if (exCanvas) exCanvas.width = exCanvas.height = 2; }
}
$('saveBtn').addEventListener('click', () => { // must hand over straight inside the tap: no await before deliver()
  const kind = $('saveBtn').dataset.state;
  if (kind === 'retry') { showErr(''); saveState('wait', 0); startSave(state.job); return; }
  if (!state.clip) return;
  const prefer = plat === 'android' || plat === 'desktop' ? 'download' : 'auto';
  let res = null;
  deliver(state.clip, 'paper-film.mp4', { prefer }).then((r) => {
    res = r; log('deliver', r);
    if (r.method === 'share' && r.error) $('saveHint').textContent = 'paper-film.mp4, 14 seconds, with music.';
    if (r.ok === false && r.error === 'NotAllowedError') showErr('Tap Save video once more.');
    else if (r.ok === false && !r.cancelled) showErr('Saving to the phone did not work. Try again.');
    else if (r.ok === null) showErr('If nothing happened: open this page in your normal browser.');
    if (r.ok) $('done').hidden = false;
  });
  if (prefer === 'download') $('done').hidden = false;
  // iPhone only: once the share sheet is open, say which line in it saves to Photos
  if (plat === 'ios' && state.info && state.info.canShareMp4) {
    setTimeout(() => { if (!res || (res.method === 'share' && !res.error)) $('saveHint').textContent = 'Then tap "Save Video".'; }, 350);
  }
});
$('again').addEventListener('click', () => {
  stopPlay(); state.job++; if (state.film) state.film.dispose(); state.film = null; state.clip = null; state.photos = []; renderTray();
  document.body.classList.remove('made');
  $('under').hidden = true; $('done').hidden = true;
  view.hidden = true; view.width = view.height = 0; $('demo').hidden = false; $('demo').play().catch(() => {});
  if (exCanvas) { exCanvas.width = exCanvas.height = 0; }
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
renderTray();
