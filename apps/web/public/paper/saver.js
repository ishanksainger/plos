// saver.js: turn a canvas animation into a vertical MP4 (H.264 + AAC) in the
// browser and hand it to the phone's share sheet. Plain ES module, no deps.
//   probe()        what this browser can do
//   encodeClip()   VideoEncoder + own MP4 writer (main path)
//   recordClip()   MediaRecorder fallback (real time)
//   deliver()      share sheet on phones (call inside a fresh tap), download elsewhere
//   outOfApp()     how to get out of Instagram's / Facebook's own browser

const ua = () => (typeof navigator !== 'undefined' && navigator.userAgent) || '';

export const H264_CODECS = ['avc1.640028', 'avc1.64002a', 'avc1.4d0028', 'avc1.4d002a', 'avc1.42002a', 'avc1.420028'];
const HW = ['prefer-hardware', 'no-preference'];
// Safari 27 (macOS): 'quality' gave no output after ~8 frames and flush() never
// finished; 'realtime' worked (1.4 s for 120 frames). Chrome: 'quality' 0.7 s,
// 'realtime' 2.6 s. So WebKit (Safari, every iPhone browser) starts with
// 'realtime', others with 'quality'; a stall falls through to the other mode.
const isWebKit = () => platform() === 'ios' || (/AppleWebKit/.test(ua()) && !/Chrome\/|Chromium|Edg\//.test(ua()));
const latencyOrder = () => (isWebKit() ? ['realtime', 'quality'] : ['quality', 'realtime']);

export function platform() {
  const u = ua();
  if (/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(u)) return 'android';
  return 'desktop';
}

// Order matters: Messenger before Facebook.
const IN_APPS = [
  ['instagram', /Instagram/i],
  ['messenger', /FBAN\/Messenger|MessengerForiOS|\bOrca-Android/i],
  ['facebook', /FBAN|FBAV|FB_IAB|FBIOS|FB4A|\[FB/i],
  ['threads', /Barcelona/i],
  ['whatsapp', /WhatsApp/i],
  ['tiktok', /musical_ly|Bytedance|TikTok/i],
  ['snapchat', /Snapchat/i],
  ['twitter', /Twitter/i],
  ['linkedin', /LinkedInApp/i],
  ['pinterest', /Pinterest/i],
  ['line', /\bLine\//i],
  ['telegram', /Telegram/i],
  ['google-app', /\bGSA\//],
];

export function inAppBrowser() {
  const u = ua(), p = platform();
  for (const [name, re] of IN_APPS) if (re.test(u)) return { inApp: true, app: name };
  // Generic web views: Android "; wv)", iOS WKWebView has no "Safari/" token
  // (real Safari, Chrome iOS = CriOS, Firefox iOS = FxiOS, Edge = EdgiOS all have it).
  if (p === 'android' && /; wv\)/.test(u)) return { inApp: true, app: 'android-webview' };
  if (p === 'ios' && !/Safari\//.test(u)) return { inApp: true, app: 'ios-webview' };
  return { inApp: false, app: null };
}

// H.264 4:2:0 needs even sizes. Tested: 721x1281 -> no encoder config at all,
// and Chrome's MediaRecorder then gave a 0.6 s clip with no sound.
const evenSize = (w, h) => Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w % 2 === 0 && h % 2 === 0;
const sizeErr = (w, h) => new Error(`BAD_SIZE: ${w}x${h}; width and height must be even whole numbers (e.g. 1080x1920, 720x1280)`);
// Smaller size with the same shape, for phones whose hardware encoder cannot do
// a 1920-high portrait frame (cheap Androids on 32-bit Chrome have no software H.264).
const smaller = (w, h) => { const k = 1280 / Math.max(w, h); return { width: Math.round((w * k) / 2) * 2, height: Math.round((h * k) / 2) * 2 }; };

function encoderConfig(codec, hw, lat, { width, height, fps, bitrate }) {
  return { codec, width, height, bitrate, framerate: fps, hardwareAcceleration: hw, latencyMode: lat, avc: { format: 'avc' } };
}

async function supportedConfigs(opts, codecs = H264_CODECS, tried, latency = latencyOrder()) {
  const ok = [];
  if (typeof VideoEncoder !== 'function') return ok;
  for (const lat of latency) for (const codec of codecs) for (const hw of HW) {
    const cfg = encoderConfig(codec, hw, lat, opts);
    try {
      const r = await VideoEncoder.isConfigSupported(cfg);
      tried && tried.push({ codec, hw, lat, ok: !!r.supported });
      if (r.supported) ok.push(cfg);
    } catch (e) { tried && tried.push({ codec, hw, lat, ok: false, error: String(e && e.message || e) }); }
  }
  return ok;
}

export async function probe({ width = 1080, height = 1920, fps = 30, bitrate = 11e6 } = {}) {
  const out = {
    platform: platform(), ...inAppBrowser(), ua: ua(),
    secure: typeof isSecureContext !== 'undefined' ? isSecureContext : false,
    videoEncoder: typeof VideoEncoder === 'function', videoFrame: typeof VideoFrame === 'function',
    h264: null, h264Tried: [],
    share: typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    canShareMp4: false, mediaRecorder: null, captureStream: false,
    deviceMemory: (typeof navigator !== 'undefined' && navigator.deviceMemory) || null,
    cores: (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || null,
  };
  out.width = width; out.height = height; out.fallbackSize = null; out.reason = null;
  const ok = evenSize(width, height) ? await supportedConfigs({ width, height, fps, bitrate }, H264_CODECS, out.h264Tried) : [];
  if (ok.length) out.h264 = { codec: ok[0].codec, hardwareAcceleration: ok[0].hardwareAcceleration, latencyMode: ok[0].latencyMode };
  else if (out.videoEncoder && Math.max(width, height) > 1280) {
    // 1080x1920 refused: say whether 720x1280 would work, so the page can resize its canvas
    const fb = smaller(width, height);
    if ((await supportedConfigs({ ...fb, fps, bitrate: Math.round(bitrate / 2) })).length) out.fallbackSize = fb;
  }
  try {
    out.canShareMp4 = !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(64)], 'clip.mp4', { type: 'video/mp4' })] }));
  } catch { out.canShareMp4 = false; }
  if (typeof MediaRecorder === 'function') out.mediaRecorder = recorderType();
  out.captureStream = typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  // what to do: 'encode' (best), 'record' (real time fallback), 'none'
  out.path = out.h264 && out.videoFrame ? 'encode' : (out.mediaRecorder && out.captureStream ? 'record' : 'none');
  if (!evenSize(width, height)) { out.path = 'none'; out.reason = 'BAD_SIZE'; }
  return out;
}

// ---------------------------------------------------------------- audio input
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const fourcc = (u, p) => String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]);
const rd32 = (u, p) => ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0;

// Ready-made AAC-LC: ADTS (.aac) or MP4 audio (.m4a). Returns
// { asc, sampleRate, channels, frames: [Uint8Array], priming }.
// priming = encoder delay in samples. ADTS cannot carry it: ffmpeg's aac
// encoder = 1024 (default here), Apple's = 2112. .m4a: read from its edit list.
export function parseAudio(data, { priming } = {}) {
  let u = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (fourcc(u, 0) === 'ID3\u0003' || (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33)) {
    const n = ((u[6] & 127) << 21) | ((u[7] & 127) << 14) | ((u[8] & 127) << 7) | (u[9] & 127);
    u = u.subarray(10 + n);
  }
  if (u[0] === 0xff && (u[1] & 0xf6) === 0xf0) return parseADTS(u, priming ?? 1024);
  if (fourcc(u, 4) === 'ftyp') return parseM4A(u, priming);
  throw new Error('AUDIO_FORMAT: give an ADTS .aac or an .m4a (AAC-LC)');
}

function parseADTS(u, priming) {
  const frames = [];
  let p = 0, rateIdx = -1, ch = 0, obj = 2;
  while (p + 7 <= u.length) {
    if (u[p] !== 0xff || (u[p + 1] & 0xf6) !== 0xf0) throw new Error('ADTS sync lost at byte ' + p);
    const noCrc = u[p + 1] & 1;
    obj = ((u[p + 2] >> 6) & 3) + 1;
    rateIdx = (u[p + 2] >> 2) & 15;
    ch = ((u[p + 2] & 1) << 2) | ((u[p + 3] >> 6) & 3);
    const len = ((u[p + 3] & 3) << 11) | (u[p + 4] << 3) | (u[p + 5] >> 5);
    if ((u[p + 6] & 3) !== 0) throw new Error('ADTS with several raw blocks per frame is not supported');
    const hdr = noCrc ? 7 : 9;
    if (len < hdr || p + len > u.length) break;
    frames.push(u.subarray(p + hdr, p + len));
    p += len;
  }
  if (!frames.length) throw new Error('ADTS: no frames');
  return { asc: new Uint8Array([(obj << 3) | (rateIdx >> 1), ((rateIdx & 1) << 7) | (ch << 3)]), sampleRate: AAC_RATES[rateIdx], channels: ch, frames, priming };
}

function boxes(u, start, end) {
  const out = [];
  for (let p = start; p + 8 <= end;) {
    let size = rd32(u, p), hdr = 8;
    if (size === 1) { size = rd32(u, p + 8) * 2 ** 32 + rd32(u, p + 12); hdr = 16; }
    else if (size === 0) size = end - p;
    if (size < hdr) break;
    out.push({ type: fourcc(u, p + 4), start: p, body: p + hdr, end: Math.min(p + size, end) });
    p += size;
  }
  return out;
}
const child = (u, b, type) => b && boxes(u, b.body, b.end).find((x) => x.type === type);
const path = (u, b, ...types) => types.reduce((acc, t) => child(u, acc, t), b);

function parseM4A(u, priming) {
  const moov = boxes(u, 0, u.length).find((b) => b.type === 'moov');
  if (!moov) throw new Error('m4a: no moov');
  for (const trak of boxes(u, moov.body, moov.end).filter((b) => b.type === 'trak')) {
    const hdlr = path(u, trak, 'mdia', 'hdlr');
    if (!hdlr || fourcc(u, hdlr.body + 8) !== 'soun') continue;
    const stbl = path(u, trak, 'mdia', 'minf', 'stbl');
    const stsd = child(u, stbl, 'stsd');
    const entry = boxes(u, stsd.body + 8, stsd.end)[0];
    if (!entry || entry.type !== 'mp4a') throw new Error('m4a: audio is not AAC (mp4a)');
    const version = (u[entry.body + 8] << 8) | u[entry.body + 9];
    const extra = version === 1 ? 16 : version === 2 ? 36 : 0;
    let esds = boxes(u, entry.body + 28 + extra, entry.end).find((b) => b.type === 'esds');
    if (!esds) esds = child(u, boxes(u, entry.body + 28 + extra, entry.end).find((b) => b.type === 'wave'), 'esds');
    if (!esds) throw new Error('m4a: no esds');
    // walk descriptors to tag 5 (DecoderSpecificInfo)
    let p = esds.body + 4, asc = null;
    while (p < esds.end && !asc) {
      const tag = u[p++]; let len = 0, b;
      do { b = u[p++]; len = (len << 7) | (b & 127); } while (b & 128);
      if (tag === 3) { const fl = u[p + 2]; p += 3 + (fl & 128 ? 2 : 0) + (fl & 64 ? 1 + u[p + 3] : 0) + (fl & 32 ? 2 : 0); }
      else if (tag === 4) p += 13;
      else if (tag === 5) asc = u.slice(p, p + len);
      else p += len;
    }
    if (!asc) throw new Error('m4a: no AudioSpecificConfig');
    const rateIdx = ((asc[0] & 7) << 1) | (asc[1] >> 7);
    const channels = (asc[1] >> 3) & 15;
    const stsz = child(u, stbl, 'stsz'), stsc = child(u, stbl, 'stsc');
    const stco = child(u, stbl, 'stco'), co64 = child(u, stbl, 'co64');
    const fixed = rd32(u, stsz.body + 4), count = rd32(u, stsz.body + 8);
    const sizes = Array.from({ length: count }, (_, i) => fixed || rd32(u, stsz.body + 12 + 4 * i));
    const offs = [];
    if (stco) { const n = rd32(u, stco.body + 4); for (let i = 0; i < n; i++) offs.push(rd32(u, stco.body + 8 + 4 * i)); }
    else { const n = rd32(u, co64.body + 4); for (let i = 0; i < n; i++) offs.push(rd32(u, co64.body + 8 + 8 * i) * 2 ** 32 + rd32(u, co64.body + 12 + 8 * i)); }
    const runs = []; const nr = rd32(u, stsc.body + 4);
    for (let i = 0; i < nr; i++) runs.push([rd32(u, stsc.body + 8 + 12 * i), rd32(u, stsc.body + 12 + 12 * i)]);
    const frames = []; let s = 0;
    for (let c = 0; c < offs.length && s < count; c++) {
      let per = 0; for (const [first, n] of runs) if (c + 1 >= first) per = n;
      let o = offs[c];
      for (let k = 0; k < per && s < count; k++, s++) { frames.push(u.subarray(o, o + sizes[s])); o += sizes[s]; }
    }
    if (priming == null) {
      priming = 0;
      const elst = path(u, trak, 'edts', 'elst');
      if (elst) {
        const v = u[elst.body], n = rd32(u, elst.body + 4);
        for (let i = 0, q = elst.body + 8; i < n; i++, q += v ? 20 : 12) {
          const mt = v ? rd32(u, q + 8) * 2 ** 32 + rd32(u, q + 12) : rd32(u, q + 4) | 0;
          if (mt >= 0 && !(v === 0 && rd32(u, q + 4) === 0xffffffff)) { priming = mt; break; }
        }
      }
    }
    return { asc, sampleRate: AAC_RATES[rateIdx], channels, frames, priming };
  }
  throw new Error('m4a: no sound track');
}

// ---------------------------------------------------------------- MP4 writer
const U16 = (n) => [(n >> 8) & 255, n & 255];
const U32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const STR = (s) => Array.from(s, (c) => c.charCodeAt(0) & 255);
function cat(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function box(type, ...parts) {
  const body = cat(parts), out = new Uint8Array(8 + body.length);
  out.set(U32(out.length), 0); out.set(STR(type), 4); out.set(body, 8);
  return out;
}
const fbox = (type, v, f, ...parts) => box(type, [v, (f >> 16) & 255, (f >> 8) & 255, f & 255], ...parts);
const MATRIX = [...U32(0x10000), ...U32(0), ...U32(0), ...U32(0), ...U32(0x10000), ...U32(0), ...U32(0), ...U32(0), ...U32(0x40000000)];
const MOVIE_TS = 1000;
const desc = (tag, body) => [tag, 0x80, 0x80, 0x80, body.length, ...body];

function runs(values) { // run-length [count, value]
  const out = [];
  for (const v of values) { const l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); }
  return out;
}

function stbl(t, chunkOffsets, chunkCounts) {
  const parts = [fbox('stsd', 0, 0, U32(1), t.entry)];
  parts.push(fbox('stts', 0, 0, ...(() => { const r = runs(t.durations); return [U32(r.length), ...r.map(([c, v]) => [...U32(c), ...U32(v)])]; })()));
  if (t.ctts && t.ctts.some((x) => x !== 0)) { const r = runs(t.ctts); parts.push(fbox('ctts', 0, 0, U32(r.length), ...r.map(([c, v]) => [...U32(c), ...U32(v)]))); }
  if (t.keys && t.keys.length < t.sizes.length) parts.push(fbox('stss', 0, 0, U32(t.keys.length), ...t.keys.map((k) => U32(k + 1))));
  const sc = []; chunkCounts.forEach((n, i) => { if (!sc.length || sc[sc.length - 1][1] !== n) sc.push([i + 1, n]); });
  parts.push(fbox('stsc', 0, 0, U32(sc.length), ...sc.map(([f, n]) => [...U32(f), ...U32(n), ...U32(1)])));
  parts.push(fbox('stsz', 0, 0, U32(0), U32(t.sizes.length), ...t.sizes.map(U32)));
  parts.push(fbox('stco', 0, 0, U32(chunkOffsets.length), ...chunkOffsets.map(U32)));
  if (t.kind === 'audio') { // AAC pre-roll group (roll -1). Without it AVFoundation (iPhone Photos) cuts
    // 2112 extra samples at the start and the sound runs 44 ms early. Tested.
    parts.push(fbox('sgpd', 1, 0, STR('roll'), U32(2), U32(1), U16(0xffff)));
    parts.push(fbox('sbgp', 0, 0, STR('roll'), U32(1), U32(t.sizes.length), U32(1)));
  }
  return box('stbl', ...parts);
}

function trak(t, id, now, chunkOffsets, chunkCounts) {
  const vid = t.kind === 'video';
  const tkhd = fbox('tkhd', 0, 3, U32(now), U32(now), U32(id), U32(0), U32(t.editDur), U32(0), U32(0),
    U16(0), U16(0), U16(vid ? 0 : 0x0100), U16(0), MATRIX, U32(vid ? t.width * 65536 : 0), U32(vid ? t.height * 65536 : 0));
  const elst = box('edts', fbox('elst', 0, 0, U32(1), U32(t.editDur), U32(t.mediaStart), U16(1), U16(0)));
  const mdhd = fbox('mdhd', 0, 0, U32(now), U32(now), U32(t.timescale), U32(t.mediaDur), U16(0x55c4), U16(0));
  const name = vid ? 'VideoHandler' : 'SoundHandler';
  const hdlr = fbox('hdlr', 0, 0, U32(0), STR(vid ? 'vide' : 'soun'), U32(0), U32(0), U32(0), STR(name), [0]);
  const xmhd = vid ? fbox('vmhd', 0, 1, U16(0), U16(0), U16(0), U16(0)) : fbox('smhd', 0, 0, U16(0), U16(0));
  const dinf = box('dinf', fbox('dref', 0, 0, U32(1), fbox('url ', 0, 1)));
  return box('trak', tkhd, elst, box('mdia', mdhd, hdlr, box('minf', xmhd, dinf, stbl(t, chunkOffsets, chunkCounts))));
}

function avc1Entry(width, height, avcC) {
  return box('avc1', [0, 0, 0, 0, 0, 0], U16(1), U16(0), U16(0), new Array(12).fill(0), U16(width), U16(height),
    U32(0x480000), U32(0x480000), U32(0), U16(1), new Array(32).fill(0), U16(0x18), U16(0xffff),
    box('avcC', avcC),
    box('colr', STR('nclx'), U16(1), U16(1), U16(1), [0]), // BT.709 primaries/transfer/matrix, limited range
    box('pasp', U32(1), U32(1)));
}

function mp4aEntry(a, bitrate) {
  // AAC-LC: add the explicit "no SBR" extension (0x2b7, 5, 0) like ffmpeg does, so
  // decoders do not guess HE-AAC.
  const asc = a.asc.length === 2 && (a.asc[0] >> 3) === 2 ? [...a.asc, 0x56, 0xe5, 0x00] : Array.from(a.asc);
  const dsi = desc(5, asc);
  const dcd = desc(4, [0x40, 0x15, 0, 0, 0, ...U32(bitrate), ...U32(bitrate), ...dsi]);
  const esd = desc(3, [...U16(2), 0, ...dcd, ...desc(6, [2])]);
  return box('mp4a', [0, 0, 0, 0, 0, 0], U16(1), U16(0), U16(0), U32(0), U16(a.channels), U16(16), U16(0), U16(0),
    U32((a.sampleRate * 65536) >>> 0), fbox('esds', 0, 0, esd));
}

// tracks: [{kind, timescale, durations, sizes, data:[Uint8Array], keys, ctts, entry, editDur, mediaStart, mediaDur, width, height, secOf(i)}]
function writeMP4(tracks) {
  const ftyp = box('ftyp', STR('isom'), U32(512), STR('isom'), STR('iso2'), STR('avc1'), STR('mp41'));
  const now = (Math.floor(Date.now() / 1000) + 2082844800) >>> 0;
  // interleave: one chunk per track per second of media
  const plan = []; // {t, from, to}
  const perTrack = tracks.map((t) => { const c = []; t.sizes.forEach((_, i) => { const s = t.secOf(i); if (!c.length || c[c.length - 1].s !== s) c.push({ s, from: i, to: i + 1 }); else c[c.length - 1].to = i + 1; }); return c; });
  const maxS = Math.max(...perTrack.flat().map((c) => c.s));
  for (let s = 0; s <= maxS; s++) tracks.forEach((t, ti) => perTrack[ti].filter((c) => c.s === s).forEach((c) => plan.push({ ti, ...c })));
  const rel = tracks.map(() => []); let o = 0;
  for (const c of plan) { rel[c.ti].push(o); for (let i = c.from; i < c.to; i++) o += tracks[c.ti].sizes[i]; }
  const mdatSize = 8 + o;
  const counts = perTrack.map((c) => c.map((x) => x.to - x.from));
  const build = (base) => {
    const mvDur = Math.max(...tracks.map((t) => t.editDur));
    const mvhd = fbox('mvhd', 0, 0, U32(now), U32(now), U32(MOVIE_TS), U32(mvDur), U32(0x10000), U16(0x100), new Array(10).fill(0), MATRIX, new Array(24).fill(0), U32(tracks.length + 1));
    return box('moov', mvhd, ...tracks.map((t, i) => trak(t, i + 1, now, rel[i].map((r) => r + base), counts[i])));
  };
  const probeMoov = build(0);
  const moov = build(ftyp.length + probeMoov.length + 8);
  const parts = [ftyp, moov, new Uint8Array(U32(mdatSize).concat(STR('mdat')))];
  for (const c of plan) for (let i = c.from; i < c.to; i++) parts.push(tracks[c.ti].data[i]);
  return new Blob(parts, { type: 'video/mp4' });
}

// Annex B (start codes) -> length-prefixed, plus avcC from SPS/PPS. Only used
// when a browser ignores avc:{format:'avc'} and gives no description.
function nals(u) {
  const out = []; let i = 0, start = -1;
  while (i + 3 <= u.length) {
    if (u[i] === 0 && u[i + 1] === 0 && (u[i + 2] === 1 || (u[i + 2] === 0 && u[i + 3] === 1))) {
      if (start >= 0) out.push(u.subarray(start, i));
      i += u[i + 2] === 1 ? 3 : 4; start = i;
    } else i++;
  }
  if (start >= 0) out.push(u.subarray(start));
  return out.map((n) => { let e = n.length; while (e > 0 && n[e - 1] === 0) e--; return n.subarray(0, e); });
}
const isAnnexB = (u) => u.length > 4 && u[0] === 0 && u[1] === 0 && (u[2] === 1 || (u[2] === 0 && u[3] === 1));
function annexBToAvc(chunks) {
  let sps = null, pps = null;
  for (const c of chunks) {
    const list = nals(c.data).filter((n) => { const t = n[0] & 31; if (t === 7) sps = sps || n; if (t === 8) pps = pps || n; return t !== 9; });
    c.data = cat(list.map((n) => cat([U32(n.length), n])));
  }
  if (!sps || !pps) throw new Error('H.264 stream has no SPS/PPS');
  const high = [100, 110, 122, 144].includes(sps[1]);
  return new Uint8Array([1, sps[1], sps[2], sps[3], 0xff, 0xe1, ...U16(sps.length), ...sps, 1, ...U16(pps.length), ...pps, ...(high ? [0xfd, 0xf8, 0xf8, 0] : [])]);
}

// ---------------------------------------------------------------- encode
const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
function whenVisible(signal) {
  if (!isHidden()) return Promise.resolve();
  return new Promise((res, rej) => {
    const done = () => { if (isHidden()) return; document.removeEventListener('visibilitychange', done); res(); };
    document.addEventListener('visibilitychange', done);
    if (signal) signal.addEventListener('abort', () => { document.removeEventListener('visibilitychange', done); rej(abortErr()); }, { once: true });
  });
}
const abortErr = () => (typeof DOMException === 'function' ? new DOMException('Aborted', 'AbortError') : new Error('AbortError'));

export async function encodeClip({ canvas, width = 1080, height = 1920, fps = 30, frames, drawFrame, audio, onProgress, signal, bitrate = 11e6, maxQueue = 3, codecs, audioBitrate = 160000, stallMs = 8000, latencyModes = latencyOrder(), onRetry }) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') throw new Error('NO_VIDEOENCODER');
  if (!(frames > 0)) throw new Error('frames must be > 0');
  if (!evenSize(width, height)) throw sizeErr(width, height);
  if (canvas.width !== width || canvas.height !== height) throw new Error(`canvas is ${canvas.width}x${canvas.height}, expected ${width}x${height}`);
  let a = null;
  if (audio) a = audio.frames ? audio : parseAudio(audio.data || audio, audio);
  const configs = await supportedConfigs({ width, height, fps, bitrate }, codecs || H264_CODECS, null, latencyModes);
  if (!configs.length) throw new Error('NO_H264');
  let lastErr; const badLatency = new Set();
  for (const cfg of configs) {
    if (badLatency.has(cfg.latencyMode)) continue; // a stall is about the mode, not the codec string
    if (lastErr) await whenVisible(signal); // phone locked / app left: retry only once the page is back
    try {
      const v = await encodeVideo(cfg, { canvas, fps, frames, drawFrame, onProgress, signal, maxQueue, stallMs });
      return mux(v, a, { width, height, fps, frames, audioBitrate });
    } catch (e) {
      if (e && (e.name === 'AbortError' || e.fromDraw)) throw e;
      lastErr = e; // config looked fine but failed for real: try the next one
      // a stall while the page was hidden says nothing about the mode
      if (e && e.message === 'ENCODER_STALL' && !e.hidden) badLatency.add(cfg.latencyMode);
      if (onProgress) onProgress(0);
      if (onRetry) onRetry(cfg, e);
    }
  }
  throw lastErr || new Error('ENCODE_FAILED');
}

async function encodeVideo(cfg, { canvas, fps, frames, drawFrame, onProgress, signal, maxQueue, stallMs }) {
  let lastOut = performance.now(), lastTick = lastOut, sawHidden = false;
  // A locked phone or a left app pauses JS; the clock jumps on return. That time
  // is not the encoder's fault, so it does not count towards stallMs.
  const stalled = () => {
    const now = performance.now();
    if (isHidden()) { sawHidden = true; lastOut = now; }
    else if (now - lastTick > 1000) lastOut = Math.max(lastOut, now - 250);
    lastTick = now;
    return now - lastOut > stallMs;
  };
  const stallErr = () => { const e = new Error('ENCODER_STALL'); e.hidden = sawHidden; return e; };
  // Waits for the encoder (flush or a short queue). Throws ENCODER_STALL when no
  // output came for stallMs, so encodeClip can try the next config.
  const settle = async (done) => {
    let fin = false; const p = done.then(() => { fin = true; }, (e) => { fin = true; throw e; });
    p.catch(() => {});
    const ref = performance.now();
    while (!fin) {
      await Promise.race([p.catch(() => {}), new Promise((r) => { waiters.push(r); setTimeout(r, 250); })]);
      if (err) throw err;
      if (!fin && stalled() && performance.now() - ref > stallMs) throw stallErr();
    }
    await p;
  };
  const chunks = []; let description = null, err = null; const waiters = [];
  const wake = () => { while (waiters.length) waiters.shift()(); };
  const enc = new VideoEncoder({
    output(chunk, meta) {
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
      chunks.push({ data, key: chunk.type === 'key', ts: chunk.timestamp }); lastOut = performance.now();
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d && !description) description = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
      wake();
    },
    error(e) { err = e || new Error('encoder error'); wake(); },
  });
  const onDequeue = () => wake();
  try {
    enc.configure(cfg);
    enc.addEventListener && enc.addEventListener('dequeue', onDequeue);
    const step = 1e6 / fps, gop = Math.max(1, Math.round(fps)); // a key frame every second, also for 29.97
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) throw abortErr();
      if (err) throw err;
      try { await drawFrame(i); } catch (e) { if (e && typeof e === 'object') e.fromDraw = true; throw e; }
      lastTick = performance.now(); // a slow drawFrame is not a pause
      const vf = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step), alpha: 'discard' });
      try { enc.encode(vf, { keyFrame: i % gop === 0 }); } finally { vf.close(); }
      if (i === 0) { await settle(enc.flush()); if (err) throw err; if (!chunks.length) throw new Error('encoder gave no output'); }
      // keep the queue short (memory on cheap phones). Wakes on dequeue/output;
      // the timer is only a safety net for browsers without the dequeue event.
      if (enc.encodeQueueSize > maxQueue) { lastOut = Math.max(lastOut, performance.now() - 1); }
      while (enc.encodeQueueSize > maxQueue && !err) {
        await new Promise((r) => { waiters.push(r); setTimeout(r, 50); });
        if (stalled()) throw stallErr();
      }
      onProgress && onProgress((i + 1) / frames);
    }
    await settle(enc.flush());
    if (err) throw err;
  } finally {
    enc.removeEventListener && enc.removeEventListener('dequeue', onDequeue);
    if (enc.state !== 'closed') try { enc.close(); } catch {}
  }
  if (chunks.length !== frames) throw new Error(`encoder gave ${chunks.length} frames, expected ${frames}`);
  if (!description || isAnnexB(chunks[0].data)) description = annexBToAvc(chunks);
  return { chunks, description, codec: cfg.codec, hw: cfg.hardwareAcceleration, lat: cfg.latencyMode };
}

function mux(v, a, { width, height, fps, frames, audioBitrate }) {
  const vts = Math.round(fps * 1000), fdur = 1000; // 30 fps -> 30000 ticks/s, 1000 per frame
  const pts = v.chunks.map((c) => Math.round((c.ts / 1e6) * vts));
  const off = pts.map((p, i) => p - i * fdur);
  const shift = Math.max(0, -Math.min(...off)); // B-frames: shift so composition offsets are >= 0
  const video = {
    kind: 'video', timescale: vts, width, height,
    durations: v.chunks.map(() => fdur), sizes: v.chunks.map((c) => c.data.length), data: v.chunks.map((c) => c.data),
    keys: v.chunks.map((c, i) => (c.key ? i : -1)).filter((i) => i >= 0), ctts: off.map((o) => o + shift),
    entry: avc1Entry(width, height, v.description),
    mediaDur: frames * fdur, mediaStart: shift, editDur: Math.round((frames * MOVIE_TS) / fps),
    secOf: (i) => Math.floor(i / fps),
  };
  const tracks = [video];
  if (a) {
    const seconds = frames / fps;
    const need = Math.ceil((a.priming + seconds * a.sampleRate) / 1024);
    const fr = a.frames.slice(0, Math.min(need, a.frames.length));
    const shown = Math.min(seconds, (fr.length * 1024 - a.priming) / a.sampleRate);
    if (shown > 0) tracks.push({
      kind: 'audio', timescale: a.sampleRate,
      durations: fr.map(() => 1024), sizes: fr.map((f) => f.length), data: fr,
      entry: mp4aEntry(a, audioBitrate), mediaDur: fr.length * 1024, mediaStart: a.priming,
      editDur: Math.round(shown * MOVIE_TS), secOf: (i) => Math.max(0, Math.floor((i * 1024 - a.priming) / a.sampleRate)),
    });
  }
  const blob = writeMP4(tracks);
  blob.info = { codec: v.codec, hardwareAcceleration: v.hw, latencyMode: v.lat, frames, audio: !!a && tracks.length > 1 };
  return blob;
}

// ---------------------------------------------------------------- fallback
function recorderType() {
  if (typeof MediaRecorder !== 'function') return null;
  const list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || null;
}

// Duration as the browser sees it, or null when unknown (WebM from Chrome says
// Infinity; iPhones may not load metadata without a tap).
async function mediaDuration(blob) {
  if (typeof document === 'undefined' || !blob.size) return null;
  const url = URL.createObjectURL(blob), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'metadata';
  try {
    return await new Promise((res) => {
      const t = setTimeout(() => res(null), 2000);
      v.onloadedmetadata = () => { clearTimeout(t); res(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null); };
      v.onerror = () => { clearTimeout(t); res(null); };
      v.src = url;
    });
  } finally { v.removeAttribute('src'); try { v.load(); } catch {} URL.revokeObjectURL(url); }
}

// Real-time recording: drawFrame must be faster than 1/fps, and the page must
// stay visible (browsers slow timers in the background). Result may be WebM.
export async function recordClip({ canvas, fps = 30, frames, drawFrame, audio, onProgress, signal, bitrate = 11e6 }) {
  const type = recorderType();
  if (!type || typeof canvas.captureStream !== 'function') throw new Error('NO_RECORDER');
  const stream = canvas.captureStream(0);
  const vtrack = stream.getVideoTracks()[0];
  const manual = vtrack && typeof vtrack.requestFrame === 'function';
  if (!manual) stream.getTracks().forEach((t) => t.stop()); // not used: free it
  const live = manual ? stream : canvas.captureStream(fps);
  let ac = null, src = null;
  if (audio) {
    // audio.context: an AudioContext made inside the user's tap. One made later
    // (after awaits) stays 'suspended' on iPhones and the clip has no sound.
    const AC = window.AudioContext || window.webkitAudioContext;
    ac = audio.context || new AC();
    const bytes = audio.data || audio;
    const buf = await ac.decodeAudioData((bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).slice().buffer);
    const dest = ac.createMediaStreamDestination();
    src = ac.createBufferSource(); src.buffer = buf; src.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => live.addTrack(t));
    // never await resume(): without a tap Safari keeps that promise pending forever
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  }
  const rec = new MediaRecorder(live, { mimeType: type, videoBitsPerSecond: bitrate, audioBitsPerSecond: 160000 });
  const parts = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  const stopped = new Promise((r) => { rec.onstop = r; });
  await drawFrame(0);
  rec.start(250);
  if (src) src.start();
  const t0 = performance.now();
  try {
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) throw abortErr();
      if (i > 0) await drawFrame(i);
      if (manual) vtrack.requestFrame();
      onProgress && onProgress((i + 1) / frames);
      const wait = t0 + ((i + 1) * 1000) / fps - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    await Promise.race([stopped, new Promise((r) => setTimeout(r, 5000))]);
    live.getTracks().forEach((t) => t.stop());
    if (ac && ac !== (audio && audio.context)) ac.close().catch(() => {});
  }
  const out = new Blob(parts, { type: (rec.mimeType || type).split(';')[0] });
  const audioState = ac ? ac.state : 'none';
  // Check what came out. Tested: at 721x1281 Chrome's recorder gave 0.63 s of
  // the last frames, no sound, and no error.
  const dur = await mediaDuration(out), want = frames / fps;
  out.info = { mimeType: rec.mimeType || type, audioState, duration: dur };
  if (!out.size || (dur != null && dur < want * 0.85)) throw new Error(`RECORD_BROKEN: got ${dur == null ? '?' : dur.toFixed(2)} s of ${want.toFixed(2)} s`);
  return out;
}

// ---------------------------------------------------------------- deliver
// Call SYNCHRONOUSLY from a click/tap handler with a ready blob (no await before
// it): iOS needs a fresh user tap for navigator.share. Files only, no text/url,
// so iOS keeps "Save Video" in the sheet.
// opts.prefer: 'auto' (share sheet on phones), 'share', or 'download'. Android's
// share sheet lists apps (Instagram, WhatsApp...), often with no "save to
// gallery"; a download lands in Downloads, which Gallery/Photos show. So on
// Android a page may offer both buttons.
export function deliver(blob, name = 'my-hook.mp4', opts = {}) {
  const type = (blob.type || 'video/mp4').split(';')[0];
  // the extension must match the bytes (recordClip may give WebM); plain ASCII
  // name (a Hindi line in the name can break some save paths)
  const ext = /webm/.test(type) ? '.webm' : /quicktime/.test(type) ? '.mov' : '.mp4';
  name = String(name || 'my-hook').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'my-hook';
  name += ext;
  const file = new File([blob], name, { type });
  const p = platform(), prefer = opts.prefer || 'auto';
  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch {}
  if (prefer !== 'download' && canShare && (p !== 'desktop' || prefer === 'share')) {
    return navigator.share({ files: [file] }).then(
      () => ({ method: 'share', ok: true }),
      (e) => {
        if (e && e.name === 'AbortError') return { method: 'share', ok: false, cancelled: true };
        // NotAllowedError = the tap was too long ago: ask for one more tap.
        return { method: 'share', ok: false, error: (e && e.name) || String(e) };
      });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  // In an app's own browser a download usually does nothing and says nothing:
  // ok = null means "unknown", so show outOfApp() steps next to it.
  const inApp = inAppBrowser().inApp;
  return Promise.resolve({ method: 'download', ok: inApp ? null : true, inApp });
}

// ---------------------------------------------------------------- out of app
// What to show inside Instagram/Facebook's own browser. Never auto-redirect:
// put each `tries[i].href` on a real link the user taps. None is guaranteed
// (apps block them and change often); `steps` is the text that always works.
export function outOfApp(url = typeof location !== 'undefined' ? location.href : '') {
  const { inApp, app } = inAppBrowser();
  const p = platform();
  const res = { inApp, app, platform: p, steps: null, tries: [], href: null, label: null };
  if (!inApp) return res;
  const u = new URL(url);
  const rest = u.host + u.pathname + u.search;
  if (p === 'android') {
    res.steps = 'Tap the 3 dots (top right), then "Open in Chrome" or "Open in external browser".';
    res.tries.push({ label: 'Open in Chrome', href: `intent://${rest}#Intent;scheme=${u.protocol.replace(':', '')};package=com.android.chrome;end`,
      note: 'Android intent link. Needs Chrome installed and a real tap; some in-app browsers ignore intent links.' });
  } else if (p === 'ios') {
    res.steps = 'Tap the 3 dots (top right), then "Open in external browser". Or copy the link and paste it in Safari.';
    res.tries.push({ label: 'Open in Chrome', href: 'googlechromes://' + rest, note: 'Only if Chrome is installed; iOS asks "Open in Chrome?" first.' });
    res.tries.push({ label: 'Open in Safari', href: 'x-safari-' + u.href, note: 'Reported as blocked inside Instagram; may work in other apps.' });
  } else {
    res.steps = 'Open this link in your normal browser to save the video.';
  }
  if (res.tries[0]) { res.href = res.tries[0].href; res.label = res.tries[0].label; }
  return res;
}
