// The printable QR card (A6 at 300 dpi = 1240 x 1748 px) and the on-screen QR.
import { encodeText, drawQR } from './qr.js';
import { LOOKS } from './looks.js';

export const CARD_W = 1240, CARD_H = 1748;
const SANS = '"Sora", "Noto Sans Devanagari", "Kohinoor Devanagari", system-ui, sans-serif';
const SERIF = '"Instrument Serif", Georgia, "Noto Serif Devanagari", serif';

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('700 100px "Sora"'),
      document.fonts.load('400 60px "Instrument Serif"'),
      document.fonts.load('italic 400 60px "Instrument Serif"'),
    ]);
  } catch (e) { /* draw with fallback fonts */ }
}

function twoLines(g, text, maxW, big, weight, family) {
  const words = text.split(' ');
  if (words.length < 2) return null;
  let bestCut = 1, bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (d < bestDiff) { bestDiff = d; bestCut = i; }
  }
  const lines = [words.slice(0, bestCut).join(' '), words.slice(bestCut).join(' ')];
  for (let s = big; s >= 40; s -= 4) {
    g.font = `${weight} ${s}px ${family}`;
    if (lines.every(l => g.measureText(l).width <= maxW)) return { size: s, lines };
  }
  return null;
}

export function fitName(g, text, maxW, big, small, weight, family) {
  const one = fit(g, text, maxW, big, small, weight, family);
  if (one.lines.length === 1 && one.size >= big * 0.82) return one;
  const two = twoLines(g, text, maxW, big, weight, family);
  if (two && (one.lines.length > 1 || two.size > one.size * 1.15)) return two;
  return one;
}

function fit(g, text, maxW, big, small, weight, family) {
  for (let s = big; s >= small; s -= 4) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= maxW) return { size: s, lines: [text] };
  }
  const words = text.split(' ');
  if (words.length > 1) {
    let bestCut = 1, bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
      if (d < bestDiff) { bestDiff = d; bestCut = i; }
    }
    const lines = [words.slice(0, bestCut).join(' '), words.slice(bestCut).join(' ')];
    for (let s = Math.min(big, small + 8); s >= 40; s -= 4) {
      g.font = `${weight} ${s}px ${family}`;
      if (lines.every(l => g.measureText(l).width <= maxW)) return { size: s, lines };
    }
    return { size: 40, lines };
  }
  for (let s = small; s >= 36; s -= 4) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= maxW) return { size: s, lines: [text] };
  }
  return { size: 36, lines: [text] };
}

// Shop name that must fit a height (one or two lines, never below 56 px).
function fitNameIn(g, text, maxW, maxH, big, weight, family) {
  let one = null, two = null;
  for (let s = Math.min(big, Math.floor(maxH / 1.04)); s >= 56; s -= 4) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= maxW) { one = { size: s, lines: [text] }; break; }
  }
  const t = twoLines(g, text, maxW, Math.min(big, Math.floor(maxH / 2.08)), weight, family);
  if (t && t.size >= 56) two = t;
  if (one && (!two || one.size >= two.size * 0.87)) return one;
  return two;
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function bubble(g, cx, cy, r, color) {
  g.save();
  g.strokeStyle = color; g.lineWidth = r * 0.2; g.lineJoin = 'round';
  const k = r / 10;
  g.beginPath();
  g.arc(cx, cy, r * 0.82, Math.PI * 0.72, Math.PI * 0.72 + Math.PI * 1.86);
  g.lineTo(cx - 8.2 * k, cy + 8.6 * k);
  g.closePath();
  g.stroke();
  g.restore();
}

function decorate(g, look, c) {
  const W = CARD_W, H = CARD_H;
  if (look === 'dhaba') {
    g.fillStyle = c.a; g.fillRect(0, 0, W, 190);
    // painted zigzag under the board
    const z = 34;
    for (let i = 0; i < 3; i++) {
      g.fillStyle = [c.b, c.c, c.b][i];
      g.beginPath();
      const y = 190 + i * 14;
      g.moveTo(0, y);
      for (let x = 0; x <= W + z; x += z) { g.lineTo(x + z / 2, y + 22); g.lineTo(x + z, y); }
      g.lineTo(W, y); g.closePath(); g.fill();
    }
    g.fillStyle = c.a; g.fillRect(0, H - 120, W, 120);
    g.fillStyle = c.b; g.fillRect(0, H - 132, W, 12);
    g.strokeStyle = c.ink; g.lineWidth = 10; g.strokeRect(28, 28, W - 56, H - 56);
    // corner flowers
    for (const [x, y] of [[90, 95], [W - 90, 95]]) {
      g.fillStyle = c.c;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + Math.cos(k * Math.PI / 2) * 20, y + Math.sin(k * Math.PI / 2) * 20, 16, 16, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = c.b; g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
    }
  } else if (look === 'sweets') {
    g.fillStyle = c.a; g.fillRect(0, 0, W, 180);
    g.beginPath();
    for (let x = 0; x <= W + 60; x += 62) { g.moveTo(x + 31, 180); g.arc(x + 31, 180, 31, 0, Math.PI); }
    g.fill();
    g.fillStyle = c.b;
    for (let x = 40; x < W; x += 62) { g.beginPath(); g.arc(x + 0, 232, 6, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = c.a; g.fillRect(0, H - 110, W, 110);
    g.strokeStyle = c.b; g.lineWidth = 6; g.strokeRect(34, 34, W - 68, H - 68);
    g.lineWidth = 2; g.strokeRect(48, 48, W - 96, H - 96);
  } else if (look === 'tiffin') {
    const grd = g.createLinearGradient(0, 0, 0, 190);
    grd.addColorStop(0, '#D9DEE2'); grd.addColorStop(0.5, '#AEB7BE'); grd.addColorStop(1, '#C9D0D5');
    g.fillStyle = grd; g.fillRect(0, 0, W, 190);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    for (let y = 10; y < 190; y += 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.fillStyle = c.b; g.fillRect(0, 190, W, 14);
    g.fillStyle = c.c; g.fillRect(0, 204, W, 8);
    g.fillStyle = grd; g.fillRect(0, H - 110, W, 110);
    g.fillStyle = '#8D979F';
    for (const x of [70, W - 70]) { g.beginPath(); g.arc(x, 95, 14, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = c.a; g.lineWidth = 6; rr(g, 30, 30, W - 60, H - 60, 60); g.stroke();
  } else {
    g.fillStyle = c.a; g.fillRect(0, 0, W, 170);
    g.strokeStyle = c.a; g.lineWidth = 4; g.strokeRect(44, 44, W - 88, H - 88);
    g.strokeStyle = c.b; g.lineWidth = 2; g.strokeRect(60, 60, W - 120, H - 120);
    g.fillStyle = c.a; g.fillRect(0, H - 100, W, 100);
  }
}

export async function makeCard(menu, link) {
  await fontsReady();
  const L = LOOKS[menu.type] || LOOKS.other;
  const c = L.card;
  const cv = document.createElement('canvas');
  cv.width = CARD_W; cv.height = CARD_H;
  const g = cv.getContext('2d');
  const W = CARD_W, cx = W / 2;
  g.fillStyle = c.bg; g.fillRect(0, 0, W, CARD_H);
  decorate(g, L.look, c);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';

  // kicker on the top band
  g.fillStyle = L.look === 'tiffin' ? c.ink : (L.look === 'dhaba' ? c.b : '#FFF7EA');
  g.font = `600 40px ${SANS}`;
  const kick = (L.label === 'Other' ? 'MENU' : L.label.toUpperCase()) + '  ·  ' + L.tag.toUpperCase();
  if ('letterSpacing' in g) g.letterSpacing = '6px';
  const kf = fit(g, kick, 1000, 40, 26, 600, SANS);
  g.font = `600 ${kf.size}px ${SANS}`;
  g.fillText(kf.lines.join(' '), cx, 112);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  // measure, then centre everything between the top band and the footer band
  const name = menu.name || 'Our Menu';
  const isSerif = L.look === 'cafe' || L.look === 'sweets';
  const fam = isSerif ? SERIF : SANS;
  const wt = isSerif ? 400 : 700;
  let nf = fitName(g, name, 1030, isSerif ? 156 : 124, isSerif ? 100 : 84, wt, fam);
  const qr = encodeText(link);
  const pad = 22;
  const top0 = 262, bottom0 = CARD_H - 170;
  let rest = 44 + 76 + 22 + 40 + 56 + (menu.phone ? 60 + 52 : 30);
  let compact = false; // true = the small Hinglish line under "Scan for menu" is left out to make room
  const nMod = qr.size + 8;
  let nameH = nf.lines.length * nf.size * 1.04;
  const avail = Math.max(560, Math.min(880, bottom0 - top0 - nameH - rest - pad * 2));
  let px = Math.max(2, Math.floor(avail / nMod));
  // Long menus make a dense QR. Keep 9 px (0.76 mm printed) per square when it fits,
  // and make the shop name smaller (and drop the small Hinglish line) instead,
  // so phones can still read the card from a distance and in poor light.
  const MIN_PX = 9;
  if (px < MIN_PX) {
    search: for (let p = Math.min(MIN_PX, Math.floor(880 / nMod)); p > px; p--) {
      for (const cmp of [false, true]) {
        const r = rest - (cmp ? 62 : 0);
        const room = bottom0 - top0 - r - pad * 2 - nMod * p;
        const n2 = fitNameIn(g, name, 1030, room, isSerif ? 156 : 124, wt, fam);
        if (n2) { nf = n2; px = p; nameH = nf.lines.length * nf.size * 1.04; rest = r; compact = cmp; break search; }
      }
    }
  }
  const fixed = nameH + rest;
  const full = nMod * px;
  const total = fixed + full + pad * 2;
  let y = top0 + Math.max(0, (bottom0 - top0 - total) / 2);

  g.font = `${wt} ${nf.size}px ${fam}`;
  y += nf.size * 0.86;
  for (const line of nf.lines) {
    if (L.look === 'dhaba') { g.fillStyle = c.ink; g.fillText(line, cx + 6, y + 6); g.fillStyle = c.c; }
    else g.fillStyle = c.ink;
    g.fillText(line, cx, y);
    y += nf.size * 1.04;
  }
  y += -nf.size * 1.04 + nf.size * 0.18 + 44 + 62;
  g.fillStyle = c.a;
  g.font = `700 76px ${SANS}`;
  g.fillText('Scan for menu', cx, y);
  if (!compact) {
    y += 22 + 40;
    g.fillStyle = c.soft;
    g.font = `500 38px ${SANS}`;
    g.fillText(menu.phone ? 'Scan karo · Menu dekho · Order karo' : 'Scan karo · Menu dekho', cx, y);
  }
  y += 56;

  // QR panel
  const px0 = Math.round(cx - full / 2), py0 = Math.round(y + pad);
  g.fillStyle = '#FFFFFF';
  rr(g, px0 - pad, py0 - pad, full + pad * 2, full + pad * 2, 36); g.fill();
  g.strokeStyle = c.ink; g.lineWidth = 8; g.stroke();
  drawQR(g, qr, px0, py0, px, { quiet: 4 });
  y = py0 + full + pad;

  if (menu.phone) {
    y += 60 + 40;
    g.font = `700 52px ${SANS}`;
    const t = 'Order on WhatsApp';
    const tw = g.measureText(t).width;
    bubble(g, cx - tw / 2 - 30, y - 18, 25, L.look === 'dhaba' ? c.c : c.a);
    g.fillStyle = c.ink;
    g.textAlign = 'left';
    g.fillText(t, cx - tw / 2 + 12, y);
    g.textAlign = 'center';
  }

  // footer, inside the bottom band and clear of the border lines
  g.font = `500 30px ${SANS}`;
  g.fillStyle = L.look === 'tiffin' ? c.ink : '#FFF7EA';
  const footY = { dhaba: CARD_H - 62, sweets: CARD_H - 62, tiffin: CARD_H - 50 }[L.look] || CARD_H - 72;
  g.fillText('Made free at thenispace.com/menu', cx, footY);
  return { canvas: cv, qr };
}

// on-screen QR that draws itself once
export function paintQR(canvas, link, animate) {
  const qr = encodeText(link);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const css = canvas.clientWidth || 240;
  const px = Math.max(1, Math.floor((css * dpr) / (qr.size + 8)));
  const full = (qr.size + 8) * px;
  canvas.width = full; canvas.height = full;
  const g = canvas.getContext('2d');
  const t0 = performance.now(), dur = 700;
  if (canvas._raf) cancelAnimationFrame(canvas._raf);
  const frame = now => {
    const p = animate ? Math.min(1, (now - t0) / dur) : 1;
    const e = 1 - Math.pow(1 - p, 3);
    drawQR(g, qr, 0, 0, px, { quiet: 4, progress: e });
    if (p < 1) canvas._raf = requestAnimationFrame(frame);
  };
  if (animate) canvas._raf = requestAnimationFrame(frame); else frame(t0);
  return qr;
}
