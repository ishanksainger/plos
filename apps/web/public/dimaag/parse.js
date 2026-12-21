// parse.js: turns what is in your head into cards for tomorrow. Pure functions, no DOM, no network.
// plan(text, now, existing) -> new cards. A card: {id, text, title, short, group: 'day'|'later'|'ideas', min, time, when, photo, done}

export const EXAMPLE = "gym 6 am, pay light bill, dentist 4 pm, call mummy, milk eggs bread, send resume, Goa in January, book the train, new sofa?, Riya's birthday Saturday, water the plants, reel idea: chai robot, movie on Sunday, learn guitar";
export const MAX_THOUGHTS = 30, MAX_LEN = 60, TITLE_MAX = 34;

// ---------- splitting
export function splitThoughts(text) {
  return String(text || '').split(/[,\n\r]+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => /[\p{L}\p{N}]/u.test(s))
    .slice(0, MAX_THOUGHTS).map((s) => (s.length > MAX_LEN ? s.slice(0, MAX_LEN).trim() : s));
}

// ---------- words
const norm = (s) => s.toLowerCase().replace(/[‘’]/g, "'");
const W = (list) => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'iu');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ---------- clock time: "6 am", "4pm", "6:30 pm", "6.30pm", "18:30", "at 7", "7 baje", "subah 7 baje"
const PART = { morning: 'am', subah: 'am', subha: 'am', afternoon: 'pm', dopahar: 'pm', evening: 'pm', shaam: 'pm', sham: 'pm', night: 'pm', raat: 'pm', tonight: 'pm' };
const PARTS = Object.keys(PART).join('|');
export function findTime(s, kind = null) {
  const low = norm(s), R = [
    [/(?:\b(?:at|by)\s+|@\s*)?\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![\p{L}])/iu, 'mer'],
    [/(?:\b(?:at|by)\s+|@\s*)?\b(\d{1,2})[:.](\d{2})(?:\s*(?:baje|bje|o'?clock))?(?![\d\p{L}])/iu, 'clock'],
    [/(?:\b(?:at|by)\s+)?\b(\d{1,2})()\s*(?:baje|bje|o'?clock)(?![\p{L}])/iu, 'baje'],
    [/(?:\b(?:at|by)\s+|@\s*)(\d{1,2})()(?![\d:.%\p{L}]|\s*(?:kg|km|g|l|min|mins|minutes|hours|hrs|people|th|st|nd|rd)\b)/iu, 'at'],
  ];
  for (const [rx, how] of R) {
    const m = rx.exec(low); if (!m) continue;
    let h = +m[1]; const mi = +(m[2] || 0); if (h > 23 || mi > 59) continue;
    let mer = how === 'mer' ? (m[3][0] === 'a' ? 'am' : 'pm') : null;
    const spans = [[m.index, m.index + m[0].length]];
    const end = m.index + m[0].length, before = new RegExp(`(?:^|\\s)(${PARTS})(?:\\s+(?:ko|me|mein|at))?\\s*$`).exec(low.slice(0, m.index));
    const after = before ? null : new RegExp(`^\\s*(?:in the\\s+)?(${PARTS})(?![\\p{L}])`, 'u').exec(low.slice(end));
    const pm = before || after;
    if (pm) { mer = mer || PART[pm[1]]; const a = before ? pm.index : end + pm.index; spans.push([a, a + pm[0].length]); }
    if (mer === 'am') h = h === 12 ? 0 : h;
    else if (mer === 'pm') h = h === 12 ? 12 : h < 12 ? h + 12 : h;
    else if (h >= 1 && h <= 6) h = kind === 'exercise' ? h : h + 12;              // "at 5" = 5 PM, but "gym at 6" = 6 AM
    else if (h >= 7 && h <= 11 && (kind === 'family' || kind === 'shopping')) h += 12; // "call papa at 8" = 8 PM
    return { min: h * 60 + mi, spans };
  }
  return null;
}
export function fmt(min) { if (min == null) return ''; const h = Math.floor(min / 60) % 24, m = min % 60; return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; }

// ---------- a later day: weekday, next week, a month, a date
const DAYS = [['sunday', 'itvaar', 'itwar', 'ravivaar', 'raviwar'], ['monday', 'somvaar', 'somwar'], ['tuesday', 'tues', 'mangalvaar', 'mangalwar'], ['wednesday', 'budhvaar', 'budhwar'], ['thursday', 'thurs', 'guruvaar', 'guruwar', 'veervaar'], ['friday', 'shukravaar', 'shukrawar'], ['saturday', 'shanivaar', 'shaniwar']];
const DSHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['jan|january', 'feb|february', 'mar|march', 'apr|april', 'may', 'jun|june', 'jul|july', 'aug|august', 'sep|sept|september', 'oct|october', 'nov|november', 'dec|december'];
const MSHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = MON.join('|');
const PRE = '(?:(?:on|in|by|this|coming|next|agle|is)\\s+)?';
const POST = '(?:\\s+(?:ko|ke din))?';
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const tomorrow = (now) => addDays(now, 1);
const monthOf = (w) => MON.findIndex((m) => m.split('|').includes(w));

// returns {later: bool, when: 'Sat', spans} or null. plan = the day being planned (tomorrow)
export function findDate(s, now = new Date()) {
  const low = norm(s), plan = tomorrow(now), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const hit = (rx) => rx.exec(low);
  const span = (m) => [[m.index + (/^[^\p{L}\p{N}]/u.test(m[0]) ? 1 : 0), m.index + m[0].length]];
  const onDay = (d, m) => (iso(d) === iso(plan) || iso(d) === iso(today) ? { later: false, when: '', spans: span(m) } : { later: true, when: DSHORT[d.getDay()], date: iso(d), spans: span(m) });
  let m;
  if ((m = hit(/(?:^|\s)(?:day after tomorrow|parso|parson)(?![\p{L}])/u))) return onDay(addDays(today, 2), m);
  if ((m = hit(/(?:^|\s)(?:tomorrow|tmrw|kal|today|aaj|tonight)(?![\p{L}])/u))) return { later: false, when: '', spans: m[0].trim() === 'tonight' ? [] : span(m) };
  if ((m = hit(new RegExp(`(?:^|\\s)(?:next week|agle hafte|next month)(?![\\p{L}])`, 'u')))) {
    if (/month/.test(m[0])) { const k = (now.getMonth() + 1) % 12; return { later: true, when: MSHORT[k], spans: span(m) }; }
    return { later: true, when: 'Next week', spans: span(m) };
  }
  if ((m = hit(new RegExp(`(?:^|\\s)${PRE}(?:this\\s+)?weekend(?![\\p{L}])`, 'u')))) return { later: true, when: 'Sat', spans: span(m) };
  for (let d = 0; d < 7; d++) {
    m = hit(new RegExp(`(?:^|[^\\p{L}])(${PRE})(${DAYS[d].join('|')})${POST}(?![\\p{L}])`, 'u'));
    if (!m) continue;
    const next = /next|agle/.test(m[1]); let diff = (d - today.getDay() + 7) % 7 || 7; if (next && diff < 7) diff += 7;
    const date = addDays(today, diff); if (!next && iso(date) === iso(plan)) return onDay(date, m);
    return { later: true, when: DSHORT[d], date: iso(date), spans: span(m) };
  }
  // dates: "22 dec", "22nd december", "dec 22", "22/12"
  const dm = hit(new RegExp(`(?:^|[^\\p{L}\\p{N}])${PRE}(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTHS})(?![\\p{L}])`, 'u')) || hit(new RegExp(`(?:^|[^\\p{L}\\p{N}])${PRE}(${MONTHS})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\p{L}\\p{N}])`, 'u')) || hit(/(?:^|[^\p{L}\p{N}])(?:on\s+)?(\d{1,2})\/(\d{1,2})(?![\d/])/u);
  if (dm) {
    let day, mon; if (/^\d+$/.test(dm[1]) && /^\d+$/.test(dm[2])) { day = +dm[1]; mon = +dm[2] - 1; } else if (/^\d+$/.test(dm[1])) { day = +dm[1]; mon = monthOf(dm[2]); } else { day = +dm[2]; mon = monthOf(dm[1]); }
    if (day >= 1 && day <= 31 && mon >= 0 && mon <= 11) {
      let d = new Date(today.getFullYear(), mon, day); if (d < today) d = new Date(today.getFullYear() + 1, mon, day);
      if (iso(d) === iso(plan) || iso(d) === iso(today)) return { later: false, when: '', spans: span(dm) };
      return { later: true, when: `${day} ${MSHORT[mon]}`, date: iso(d), spans: span(dm) };
    }
  }
  // a month alone ("in January"); "may" only with "in" in front of it
  m = hit(new RegExp(`(?:^|[^\\p{L}])${PRE}(${MON.filter((x) => x !== 'may').join('|')})(?![\\p{L}])`, 'u')) || hit(/(?:^|[^\p{L}])(?:in|by)\s+(may)(?![\p{L}])/u);
  if (m) return { later: true, when: MSHORT[monthOf(m[1])], spans: span(m) };
  return null;
}

// ---------- ideas
export const isIdea = (s) => { const low = norm(s).trim(); return /\bideas?\b/.test(low) || /\?\s*$/.test(low) || /^(learn|try|maybe|someday|some day|what if)\b/.test(low); };

// ---------- an hour by kind (first rule that matches)
export const KINDS = [
  ['exercise', 6 * 60, 'gym|workout|work out|yoga|run|running|jog|jogging|walk|exercise|swim|swimming|cycling|cardio|stretching|vyayam'],
  ['doctor', 16 * 60, 'doctor|dentist|clinic|hospital|appointment|checkup|check-up|check up|dr|physio|daant|vaccine|blood test|eye test|dawai|medicine'],
  ['bills', 10 * 60, 'pay|bill|bills|rent|recharge|fees|fee|emi|bijli|electricity|insurance|tax|kiraya|premium'],
  ['booking', 8 * 60, 'book|booking|ticket|tickets|train|flight|bus|tatkal|irctc|cab|taxi'],
  ['work', 11 * 60, 'send|email|e-mail|mail|resume|cv|report|office|meeting|presentation|ppt|interview|client|boss|deadline|submit|invoice'],
  ['chores', 9 * 60, 'water|plants|plant|clean|cleaning|laundry|dishes|kapde|safai|paudhe|jhadu|iron|ironing|dusting|sweep'],
  ['shopping', 18 * 60 + 30, 'buy|milk|eggs|egg|bread|grocery|groceries|vegetables|veggies|sabzi|doodh|anda|ande|atta|ration|fruits|shopping|market|curd|dahi|butter'],
  ['family', 20 * 60, 'call|mummy|mom|mum|mother|maa|papa|dad|father|nani|dadi|nana|dada|family|phone'],
].map(([k, h, w]) => ({ kind: k, hour: h, rx: W(w) }));
export function kindOf(s) { const r = KINDS.find((k) => k.rx.test(norm(s))); return r ? r.kind : null; }
export const hourOf = (kind) => KINDS.find((k) => k.kind === kind)?.hour ?? null;

// ---------- photo by keyword (the last word that names a picture wins), else a calm picture by a hash of the text
const PHOTO_WORDS = {
  gym: 'gym workout exercise yoga run running jog jogging walk fitness weights dumbbells cardio vyayam',
  train: 'train trains railway station tatkal irctc ticket tickets metro',
  backpack: 'trip travel pack packing bag bags luggage flight airport school college hike trek safar',
  scooter: 'scooter bike car petrol cab bus drive service puncture taxi',
  plant: 'plant plants garden water flowers paudhe paudha',
  bulb: 'bill bills light lights bijli electricity lamp fan rent',
  bolt: 'recharge charge charger battery wifi internet electric power',
  desk: 'resume cv email mail report office laptop work meeting ppt presentation interview project client boss deadline code invoice',
  brush: 'dentist teeth tooth doctor clinic hospital checkup appointment daant dawai medicine',
  eggs: 'milk eggs egg bread grocery groceries doodh anda ande sabzi vegetables ration butter atta dahi curd',
  mummy: 'mummy mom mum mother maa papa dad father family nani dadi nana dada call',
  beach: 'goa beach holiday vacation sea',
  boats: 'boat boats island cruise kerala lake swim swimming',
  cake: 'birthday bday cake anniversary party',
  popcorn: 'movie movies film cinema netflix series show',
  robot: 'robot robots app startup build gadget',
  guitar: 'guitar song songs sing singing piano',
  vinyl: 'music record playlist podcast album',
  sofa: 'sofa couch furniture bed room ghar home clean cleaning curtains',
  chai: 'chai tea',
  coffee: 'coffee cafe read reading book books journal write study padhai notes exam homework',
  dosa: 'dosa idli breakfast nashta',
  thali: 'lunch dinner khana thali meal food cook cooking recipe',
  gift: 'gift gifts present wedding shaadi order',
  paint: 'paint painting art draw drawing sketch colour color',
  pottery: 'pottery clay craft hobby class',
  camera: 'camera photo photos shoot video vlog youtube reel reels',
  church: 'church temple mandir puja pooja prayer gurudwara mosque',
};
const PHOTO = {}; for (const [k, ws] of Object.entries(PHOTO_WORDS)) for (const w of ws.split(' ')) PHOTO[w] = k;
export const CALM = ['leaves', 'trails', 'rainbow', 'mural', 'palms', 'neonhall'];
export const PHOTOS = [...new Set([...Object.keys(PHOTO_WORDS), ...CALM])];
export const hash = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h; };
export function photoFor(s) {
  const words = norm(s).replace(/'s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) { const w = words[i]; const k = PHOTO[w] || (w.endsWith('s') && PHOTO[w.slice(0, -1)]); if (k) return k; }
  return CALM[hash(norm(s).trim()) % CALM.length];
}

// ---------- titles
// the reel's own short titles for its example (title on the day card / in a panel; short on the small board card)
const KNOWN = {
  'pay light bill': { title: 'Light bill', short: 'Bill' }, 'milk eggs bread': { title: 'Milk, eggs', short: 'Milk' }, 'send resume': { title: 'Resume' },
  'book the train': { title: 'Train' }, 'call mummy': { short: 'Mummy' }, 'water the plants': { title: 'Plants' }, "riya's birthday saturday": { short: 'Riya' },
  'reel idea: chai robot': { title: 'Chai robot', short: 'Robot' }, 'learn guitar': { title: 'Guitar' }, 'new sofa?': { short: 'Sofa?' },
};
export function cutTitle(s, max = TITLE_MAX) { if (s.length <= max) return s; const c = s.slice(0, max - 1).replace(/\s+\S*$/, ''); return (c.length > max / 2 ? c : s.slice(0, max - 1)).replace(/[\s,.:;-]+$/, '') + '…'; }
export function cleanTitle(s, spans) {
  let t = s; [...spans].sort((a, b) => b[0] - a[0]).forEach(([a, b]) => { t = t.slice(0, a) + ' ' + t.slice(b); });
  t = t.replace(/\s+([?!.,])/g, '$1').replace(/\s+/g, ' ').trim().replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '').replace(/\s+(?:at|by|on|in|ko|ke|se|for)$/i, '').trim();
  return cap(t || s.trim());
}

// ---------- one thought -> one card (hour not yet made unique)
export function readThought(text, now = new Date()) {
  const kind = kindOf(text), tm = findTime(text, kind), dt = findDate(text, now);
  const spans = [...(tm ? tm.spans : []), ...(dt ? dt.spans : [])];
  const known = KNOWN[norm(text).trim()] || {};
  const title = cutTitle(known.title || cleanTitle(text, spans)), short = cutTitle(known.short || title, 20);
  const card = { text, title, short, photo: photoFor(text), done: false };
  if (dt && dt.later) return { ...card, group: 'later', when: dt.when, date: dt.date || null };
  if (!tm && isIdea(text)) return { ...card, group: 'ideas' };
  return { ...card, group: 'day', min: tm ? tm.min : hourOf(kind), typed: !!tm };
}

// ---------- the next free hour: from `min`, else the next full hour after it, step one hour, around the clock
export function freeHour(min, taken) {
  if (!taken.has(min)) return min;
  for (let h = Math.floor(min / 60) + 1, i = 0; i < 24; i++, h++) { const m = (h % 24) * 60; if (!taken.has(m)) return m; }
  return min;
}

// ---------- the whole text -> new cards. existing = cards already in the plan (their hours are taken)
let seq = 0;
export function plan(text, now = new Date(), existing = []) {
  const cards = splitThoughts(text).map((t) => readThought(t, now));
  const taken = new Set(existing.filter((c) => c.group === 'day').map((c) => c.min));
  // typed times first (in typed order), then hours by kind, then the rest from 12 PM on
  for (const pass of [(c) => c.typed, (c) => !c.typed && c.min != null, (c) => c.min == null]) {
    for (const c of cards) if (c.group === 'day' && pass(c)) { c.min = freeHour(c.min ?? 12 * 60, taken); taken.add(c.min); }
  }
  for (const c of cards) { if (c.group === 'day') c.time = fmt(c.min); delete c.typed; c.id = `c${Date.now().toString(36)}${(seq++).toString(36)}`; }
  return cards;
}

// cards in board order: day by hour, then Later (typed order), then Ideas (named ideas, then learn/try, then questions)
export const ordered = (cards) => [...cards.filter((c) => c.group === 'day').sort((a, b) => a.min - b.min), ...cards.filter((c) => c.group === 'later'), ...cards.filter((c) => c.group === 'ideas').map((c, i) => [ideaRank(c.text), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])];
// ideas: named ideas first, then things to learn or try, then questions (the reel: Robot, Guitar, Sofa?)
const ideaRank = (t) => (/\bideas?\b/i.test(t) ? 0 : /\?\s*$/.test(t) ? 2 : 1);
