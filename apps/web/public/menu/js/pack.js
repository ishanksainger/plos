// Packs a whole menu into the link hash, and back. No server: the link IS the menu.
// Format: "m1z<base64url>" (deflate-raw) or "m1p<base64url>" (plain).
// "m1" is the version marker. Inside: 2-byte checksum + UTF-8 text.
import { DISH_BY_CODE, GROUPS } from './dishes.js';

export const MAX_DISHES = 40;
export const TYPES = ['dhaba', 'cafe', 'sweets', 'tiffin', 'other'];
const TYPE_CODE = { dhaba: 'd', cafe: 'c', sweets: 's', tiffin: 't', other: 'o' };
const CODE_TYPE = { d: 'dhaba', c: 'cafe', s: 'sweets', t: 'tiffin', o: 'other' };

const FS = '\x1f'; // field separator
const RS = '\x1e'; // item separator
export const LIMITS = { name: 40, hours: 40, note: 80, dish: 40, price: 999999 };

export class MenuLinkError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

export function clean(s, max) {
  const t = String(s == null ? '' : s)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // cut by whole characters, so an emoji is never split in half
  return Array.from(t).slice(0, max).join('').trim();
}

// Prices are rupees with up to 2 decimals (12.50 stays 12.50, never 1250).
export function cleanPrice(v) {
  let s = String(v == null ? '' : v).replace(/[,\s₹]/g, '').replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  return s;
}
export function priceNum(v) {
  const n = typeof v === 'number' ? v : Number(cleanPrice(v));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(LIMITS.price, Math.round(n * 100) / 100);
}

export function cleanPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 14 && d.startsWith('0091')) d = d.slice(4);
  if (d.length === 13 && d.startsWith('091')) d = d.slice(3);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
export function phoneOk(p) { return /^[6-9]\d{9}$/.test(p); }

// ---- text form -------------------------------------------------------------
export function serialize(menu) {
  const head = [
    clean(menu.name, LIMITS.name),
    TYPE_CODE[menu.type] || 'o',
    phoneOk(cleanPhone(menu.phone)) ? cleanPhone(menu.phone) : '',
    clean(menu.hours, LIMITS.hours),
    clean(menu.note, LIMITS.note),
  ];
  const items = (menu.items || []).slice(0, MAX_DISHES).map(it => {
    const price = priceNum(it.price);
    const base = it.code && DISH_BY_CODE.has(it.code) ? DISH_BY_CODE.get(it.code) : null;
    if (base) {
      const flip = !!it.veg !== base.veg;
      return base.code.toString(36) + (flip ? '!' : '') + ':' + price;
    }
    const g = Math.max(0, Math.min(GROUPS.length - 1, it.group | 0));
    return '*' + g + (it.veg ? 'v' : 'n') + clean(it.name, LIMITS.dish) + ':' + price;
  });
  return head.join(FS) + FS + items.join(RS);
}

export function parse(text) {
  const parts = text.split(FS);
  if (parts.length < 6) throw new MenuLinkError('broken');
  const [name, t, phone, hours, note] = parts;
  const itemsTxt = parts.slice(5).join(FS);
  const items = [];
  if (itemsTxt) {
    for (const raw of itemsTxt.split(RS)) {
      const colon = raw.lastIndexOf(':');
      if (colon < 1) throw new MenuLinkError('broken');
      const ptxt = raw.slice(colon + 1);
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(ptxt)) throw new MenuLinkError('broken');
      const price = Math.min(LIMITS.price, Number(ptxt));
      const left = raw.slice(0, colon);
      if (left[0] === '*') {
        const g = parseInt(left[1], 10);
        const veg = left[2] === 'v';
        const nm = clean(left.slice(3), LIMITS.dish);
        if (!(g >= 0 && g < GROUPS.length) || !nm) throw new MenuLinkError('broken');
        items.push({ code: 0, name: nm, group: g, veg, price });
      } else {
        const flip = left.endsWith('!');
        const code = parseInt(flip ? left.slice(0, -1) : left, 36);
        const base = DISH_BY_CODE.get(code);
        if (!base) throw new MenuLinkError('unknown');
        items.push({ code, name: base.name, group: base.group, veg: flip ? !base.veg : base.veg, price });
      }
    }
  }
  // never trust the link: a phone that is not a real 10-digit number is dropped
  return {
    name: clean(name, LIMITS.name), type: CODE_TYPE[t] || 'other', phone: phoneOk(phone) ? phone : '',
    hours: clean(hours, LIMITS.hours), note: clean(note, LIMITS.note), items: items.slice(0, MAX_DISHES),
  };
}

// ---- bytes helpers -------------------------------------------------------
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

export function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64url(str) {
  if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new MenuLinkError('broken');
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  if (s.length % 4 === 1) throw new MenuLinkError('cut');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function fletcher16(bytes) {
  let a = 0, b = 0;
  for (let i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 255; b = (b + a) % 255; }
  return (b << 8) | a;
}

async function streamThrough(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export function hasCompression() {
  try { new CompressionStream('deflate-raw'); return true; } catch (e) { return false; }
}

// ---- pack / unpack --------------------------------------------------------
export async function pack(menu, opts = {}) {
  const raw = enc.encode(serialize(menu));
  const ck = fletcher16(raw);
  const payload = new Uint8Array(raw.length + 2);
  payload[0] = ck >> 8; payload[1] = ck & 255; payload.set(raw, 2);
  let best = 'm1p' + b64url(payload);
  if (!opts.noCompress && hasCompression()) {
    try {
      const z = await streamThrough(payload, new CompressionStream('deflate-raw'));
      const cand = 'm1z' + b64url(z);
      if (cand.length < best.length) best = cand;
    } catch (e) { /* keep plain */ }
  }
  return best;
}

export async function unpack(hash, opts = {}) {
  let h = String(hash || '').replace(/^#/, '');
  try { h = decodeURIComponent(h); } catch (e) { /* keep */ }
  h = h.trim();
  if (!h) throw new MenuLinkError('empty');
  if (h[0] !== 'm') throw new MenuLinkError('broken');
  if (h[1] !== '1') throw new MenuLinkError(/^[2-9]$/.test(h[1]) ? 'newer' : 'broken');
  const mode = h[2];
  if (mode !== 'z' && mode !== 'p') throw new MenuLinkError('broken');
  const body = unb64url(h.slice(3));
  let payload;
  if (mode === 'p') payload = body;
  else {
    try {
      if (!opts.forceJsInflate && typeof DecompressionStream === 'function') {
        payload = await streamThrough(body, new DecompressionStream('deflate-raw'));
      } else payload = inflateRaw(body);
    } catch (e) { throw new MenuLinkError('cut'); }
  }
  if (payload.length < 3) throw new MenuLinkError('cut');
  const raw = payload.subarray(2);
  if (fletcher16(raw) !== ((payload[0] << 8) | payload[1])) throw new MenuLinkError('cut');
  let text;
  try { text = dec.decode(raw); } catch (e) { throw new MenuLinkError('cut'); }
  return parse(text);
}

// ---- tiny inflate (for phones without DecompressionStream) ----------------
const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function huff(lengths) {
  const counts = new Uint16Array(16);
  for (const l of lengths) counts[l]++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
  const symbols = new Uint16Array(lengths.length);
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) symbols[offs[lengths[s]]++] = s;
  return { counts, symbols };
}

export function inflateRaw(src) {
  let pos = 0, bitBuf = 0, bitCnt = 0;
  const out = [];
  const bits = n => {
    while (bitCnt < n) {
      if (pos >= src.length) throw new Error('eof');
      bitBuf |= src[pos++] << bitCnt; bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n; bitCnt -= n;
    return v;
  };
  const decode = h => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const count = h.counts[len];
      if (code - count < first) return h.symbols[index + (code - first)];
      index += count; first += count; first <<= 1; code <<= 1;
    }
    throw new Error('bad code');
  };
  let fixedL = null, fixedD = null;
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      if (pos + 4 > src.length) throw new Error('eof');
      const len = src[pos] | (src[pos + 1] << 8);
      const nlen = src[pos + 2] | (src[pos + 3] << 8);
      if ((len ^ 0xffff) !== nlen) throw new Error('bad stored');
      pos += 4;
      if (pos + len > src.length) throw new Error('eof');
      for (let i = 0; i < len; i++) out.push(src[pos++]);
      continue;
    }
    let lcode, dcode;
    if (type === 1) {
      if (!fixedL) {
        const l = new Uint8Array(288);
        for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        fixedL = huff(l); fixedD = huff(new Uint8Array(30).fill(5));
      }
      lcode = fixedL; dcode = fixedD;
    } else if (type === 2) {
      const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) cl[CLORDER[i]] = bits(3);
      const clh = huff(cl);
      const lens = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist;) {
        const sym = decode(clh);
        if (sym < 16) lens[i++] = sym;
        else {
          let rep, val = 0;
          if (sym === 16) { if (!i) throw new Error('bad rep'); val = lens[i - 1]; rep = 3 + bits(2); }
          else if (sym === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          if (i + rep > hlit + hdist) throw new Error('bad rep');
          while (rep--) lens[i++] = val;
        }
      }
      lcode = huff(lens.subarray(0, hlit)); dcode = huff(lens.subarray(hlit));
    } else throw new Error('bad block');
    for (;;) {
      let sym = decode(lcode);
      if (sym < 256) out.push(sym);
      else if (sym === 256) break;
      else {
        sym -= 257;
        if (sym >= 29) throw new Error('bad len');
        const len = LBASE[sym] + bits(LEXT[sym]);
        const ds = decode(dcode);
        if (ds >= 30) throw new Error('bad dist');
        const dist = DBASE[ds] + bits(DEXT[ds]);
        if (dist > out.length) throw new Error('bad dist');
        for (let i = 0; i < len; i++) out.push(out[out.length - dist]);
      }
    }
  } while (!last);
  return Uint8Array.from(out);
}
