// Dash (sheet version, v6): paste a team's task sheet and get a team dashboard.
// Every name and number on screen comes from the sheet: the tasks, their owners, projects, due dates and status.
// The pages: 1 Today (stat cards, Who has what, the task list), 2 Overview, 3 Analytics, 4 Projects, 5 Team, 6 Inbox, 7 Settings.
// Overview, Analytics and Inbox are counted from the same tasks; Recent activity and Inbox Updates come from the app's own log (state.log).
// Data gets in by a paste (⌘V anywhere), an uploaded or dropped CSV, or the sample sheet. It stays in this browser.
// Film hooks: window.__film (see README). Every motion runs on the page clock (CSS, requestAnimationFrame, timers).
(function () {
  'use strict';
  const D = window.DASH_DATA;
  const S = () => window.Store.s;
  const up = (fn, tag) => window.Store.update(fn, tag);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const qs = new URLSearchParams(location.search);
  const film = qs.has('film');
  if (film) document.documentElement.classList.add('film');
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const MOD = film || isMac ? '⌘' : 'Ctrl';

  // ---------- small helpers ----------
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => d.toISOString().slice(0, 10);
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const addDays = (s, n) => isoOf(new Date(parseISO(s).getTime() + n * 864e5));
  const dayDiff = (a, b) => Math.round((parseISO(a) - parseISO(b)) / 864e5);
  const localISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const qToday = qs.get('today') || '';
  const TODAY = film ? D.filmToday : (/^\d{4}-\d{2}-\d{2}$/.test(qToday) ? qToday : localISO(new Date()));
  const YEAR = +TODAY.slice(0, 4);
  const shortDate = (s) => { const d = parseISO(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}${d.getUTCFullYear() !== YEAR ? ' ' + d.getUTCFullYear() : ''}`; };
  const longToday = () => { const d = parseISO(TODAY); return `${WDL[d.getUTCDay()]}, ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  const initials = (name) => { const w = String(name).trim().split(/\s+/).filter(Boolean); if (!w.length) return '?'; return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  // ================= reading a sheet =================
  const FIELDS = ['task', 'project', 'owner', 'due', 'status'];
  const LABEL = { task: 'Task', project: 'Project', owner: 'Owner', due: 'Due', status: 'Status' };
  const EXACT = {
    task: ['task', 'tasks', 'title', 'item', 'to do', 'todo', 'task name'],
    owner: ['owner', 'assignee', 'assigned to', 'assigned', 'person', 'who', 'name', 'owner name'],
    due: ['due', 'due date', 'deadline', 'date', 'by', 'due on', 'due by', 'when'],
    status: ['status', 'state', 'done', 'progress'],
    project: ['project', 'client', 'area', 'group', 'list', 'project name'],
  };
  // a looser second pass for headers like "Task status" or "Deadline (date)"; the order decides ties
  const LOOSE = [['status', ['status', 'state', 'progress']], ['due', ['due', 'deadline']], ['owner', ['owner', 'assignee', 'assigned', 'person', 'responsible']], ['project', ['project', 'client']], ['task', ['task', 'title', 'to do', 'todo']]];
  const normH = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Split text into rows and cells. Tab-separated (what spreadsheets copy) or comma-separated (CSV files).
  // Handles quotes, commas and line breaks inside quotes, doubled quotes, CRLF, blank rows and a byte-order mark.
  function parseTable(text) {
    text = String(text || '').replace(/^﻿/, '');
    const firstLine = text.split(/\r\n|\n|\r/).find((l) => l.trim()) || '';
    const n = (ch) => firstLine.split(ch).length - 1;
    const delim = n('\t') > 0 ? '\t' : n(';') > n(',') ? ';' : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
        continue;
      }
      if (c === '"' && cell.trim() === '') { q = true; cell = ''; continue; }
      if (c === delim) { row.push(cell); cell = ''; continue; }
      if (c === '\r' || c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; if (c === '\r' && text[i + 1] === '\n') i++; continue; }
      cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim())).filter((r) => r.some((c) => c !== ''));
  }
  // Which column is which, by meaning: { task: 0, owner: 2, ... }. Only the task column is required.
  function matchHeaders(cells) {
    const map = {}, used = new Set();
    cells.forEach((h, i) => { const n = normH(h); for (const f of FIELDS) if (map[f] == null && EXACT[f].includes(n)) { map[f] = i; used.add(i); break; } });
    cells.forEach((h, i) => {
      if (used.has(i)) return; const n = ' ' + normH(h) + ' ';
      for (const [f, words] of LOOSE) if (map[f] == null && words.some((w) => n.includes(' ' + w + ' '))) { map[f] = i; used.add(i); break; }
    });
    return map;
  }
  // Dates: 4 Dec, 4 December, Dec 4, 04/12/2026 and 4/12/26 (day first), 2026-12-04. No year means this year.
  // A date that cannot be read gives null ("no date"); a date is never invented.
  function parseDate(raw) {
    let s = String(raw || '').trim().toLowerCase();
    if (!s) return null;
    s = s.replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/(\d)-([a-z])/g, '$1 $2').replace(/([a-z])-(\d)/g, '$1 $2').replace(/\./g, (m, i) => (/\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') ? '.' : ' ')).replace(/\s+/g, ' ').trim();
    s = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]* /, '');
    const mk = (y, mo, d) => { if (y < 100) y += 2000; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; const dt = new Date(Date.UTC(y, mo - 1, d)); return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? isoOf(dt) : null; };
    const mon = (w) => { if (w.length < 3) return 0; const i = MONL.findIndex((x) => x.startsWith(w) || (w === 'sept' && x === 'september')); return i + 1; };
    let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return mk(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) return mk(+m[3], +m[2], +m[1]);
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})$/))) return mk(YEAR, +m[2], +m[1]);
    if ((m = s.match(/^(\d{1,2}) ([a-z]+)(?: (\d{2}|\d{4}))?$/)) && mon(m[2])) return mk(m[3] ? +m[3] : YEAR, mon(m[2]), +m[1]);
    if ((m = s.match(/^([a-z]+) (\d{1,2})(?: (\d{2}|\d{4}))?$/)) && mon(m[1])) return mk(m[3] ? +m[3] : YEAR, mon(m[1]), +m[2]);
    return null;
  }
  const DONE_W = ['done', 'completed', 'complete', 'yes', 'y', '✓', '✔', '✅', 'x', '100%', '100', 'finished', 'true'];
  const DOING_W = ['doing', 'in progress', 'in-progress', 'started', 'wip', 'ongoing', 'working on it'];
  function parseStatus(raw) {
    const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (DONE_W.includes(s)) return 'done';
    if (DOING_W.includes(s)) return 'doing';
    return 'todo';
  }
  const STATUS_L = { todo: 'To do', doing: 'Doing', done: 'Done' };

  // Turn rows into tasks, people and projects. map = { task: col, owner: col, ... }.
  function buildData(rows, map, hasHeader) {
    const header = hasHeader ? rows[0] : null, body = hasHeader ? rows.slice(1) : rows;
    const tasks = [], people = [], projects = [];
    const canon = (list, name) => { if (!name) return ''; const f = list.find((x) => x.toLowerCase() === name.toLowerCase()); if (f) return f; list.push(name); return name; };
    const get = (r, f) => (map[f] == null ? '' : (r[map[f]] || '').trim());
    body.forEach((r) => {
      const t = get(r, 'task'); if (!t) return;
      tasks.push({ id: 't' + (tasks.length + 1), t, project: canon(projects, get(r, 'project')), owner: canon(people, get(r, 'owner')), due: parseDate(get(r, 'due')), status: map.status == null ? 'todo' : parseStatus(get(r, 'status')) });
    });
    // people in the order of their open work (most first), so the busiest person is on top; the order then stays put
    const openOf = (p) => tasks.filter((t) => t.owner === p && t.status !== 'done').length;
    const order = people.map((p, i) => ({ p, i, n: openOf(p) })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.p);
    const cols = Object.keys(map).sort((a, b) => map[a] - map[b]).map((f) => ({ field: f, label: header ? header[map[f]] || LABEL[f] : LABEL[f] }));
    return { tasks, people: order, projects, cols };
  }

  // The current tasks as a sheet again (tab-separated, the same headers), for "Copy as sheet".
  function sheetText() {
    const st = S(), cols = st.source && st.source.cols ? st.source.cols.slice() : [];
    const has = (f) => st.tasks.some((t) => (f === 'task' ? t.t : f === 'status' ? t.status !== 'todo' : t[f]));
    if (!cols.some((c) => c.field === 'task')) cols.unshift({ field: 'task', label: 'Task' });
    FIELDS.forEach((f) => { if (!cols.some((c) => c.field === f) && has(f)) cols.push({ field: f, label: LABEL[f] }); });
    const clean = (v) => String(v || '').replace(/[\t\r\n]+/g, ' ');
    const cell = (t, f) => (f === 'task' ? t.t : f === 'due' ? (t.due ? shortDate(t.due) : '') : f === 'status' ? STATUS_L[t.status] : t[f]);
    return [cols.map((c) => clean(c.label)).join('\t'), ...st.tasks.map((t) => cols.map((c) => clean(cell(t, c.field))).join('\t'))].join('\n');
  }

  // ================= numbers from the tasks =================
  const weekEnd = () => addDays(TODAY, (7 - parseISO(TODAY).getUTCDay()) % 7);
  const isOpen = (t) => t.status !== 'done';
  const isLate = (t) => isOpen(t) && t.due && t.due < TODAY;
  const isWeek = (t) => isOpen(t) && t.due && t.due >= TODAY && t.due <= weekEnd();
  const FILTERS = {
    open: { title: 'Open tasks', test: isOpen, empty: 'Nothing open. Everything on the sheet is done.' },
    done: { title: 'Done', test: (t) => !isOpen(t), empty: 'Nothing ticked yet.' },
    week: { title: 'Due this week', test: isWeek, empty: 'Nothing else is due this week.' },
    late: { title: 'Late', test: isLate, empty: 'Nothing is late. Good work.' },
  };
  function stats() {
    const T = S().tasks, open = T.filter(isOpen).length, done = T.length - open;
    return { total: T.length, open, done, pct: T.length ? Math.round((done * 100) / T.length) : 0, week: T.filter(isWeek).length, late: T.filter(isLate).length };
  }
  function personStats(name) {
    const T = S().tasks.filter((t) => t.owner === name), open = T.filter(isOpen);
    return { open: open.length, late: T.filter(isLate).length, done: T.length - open.length, all: T.length };
  }
  // The normal load: how many open tasks one person should have (Settings, or the "Limit 4" label on Today).
  // It is saved with the data (settings.limit). Over the limit = "Over by N", at it = "Full", under it = "Room for N".
  const limitOf = () => { const n = Math.round(+(S().settings && S().settings.limit)); return n >= 1 && n <= 20 ? n : 4; };
  function isBusy(name) { return !!name && personStats(name).open > limitOf(); }
  function loadChip(open) { const d = open - limitOf(); return d > 0 ? { c: 'over', w: `Over by ${d}` } : d === 0 ? { c: 'full', w: 'Full' } : { c: 'room', w: `Room for ${-d}` }; }
  const busyTag = (p) => `<span class="busy-tag">${loadChip(personStats(p).open).w}</span>`;
  // the one summary line under the date: true in every state
  function summaryText() {
    const late = S().tasks.filter(isLate), n = late.length;
    if (!n) return 'Nothing is late.';
    if (n === 1) return '1 task late.';
    const by = {}; late.forEach((t) => { if (t.owner) by[t.owner] = (by[t.owner] || 0) + 1; });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]);
    if (top.length && top[0][1] >= 2 && (top.length === 1 || top[0][1] > top[1][1])) return `${n} tasks late. ${top[0][0]} has ${top[0][1]} of them.`;
    return `${n} tasks late.`;
  }
  const byDue = (a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0;
  function dueWords(t) {
    if (!t.due) return { w: 'No date', c: 'none' };
    if (!isOpen(t)) return { w: 'Due ' + shortDate(t.due), c: 'none' };
    const n = dayDiff(t.due, TODAY);
    if (n < 0) return { w: `${plural(-n, 'day')} late`, c: 'late' };
    if (n === 0) return { w: 'today', c: 'soon' };
    if (n === 1) return { w: 'tomorrow', c: 'soon' };
    if (n < 14) return { w: `in ${n} days`, c: '' };
    return { w: shortDate(t.due), c: '' };
  }

  // avatar: initials and a colour picked from the name (the next free colour if two names land on the same one)
  const PAIRS = [['#FFC9A8', '#F2763A'], ['#C9C2FF', '#6E5BF5'], ['#BDEFD9', '#24A67A'], ['#FFC2D6', '#E04677'], ['#BFE3FF', '#2E8FD6'], ['#FFE1A0', '#D48A0C'], ['#BFEDEA', '#11968F'], ['#E3CCFF', '#9250DE']];
  let colorKey = '', colorMap = {};
  function colorOf(name) {
    const key = S().people.join('|');
    if (key !== colorKey) {
      colorKey = key; colorMap = {}; const taken = new Set();
      S().people.forEach((p) => { let h = 0; for (const ch of p.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0; let k = h % PAIRS.length; for (let j = 0; j < PAIRS.length && taken.has(k); j++) k = (k + 1) % PAIRS.length; taken.add(k); colorMap[p] = PAIRS[k]; });
    }
    return colorMap[name] || ['#D5DCE6', '#7A8799'];
  }
  const av = (name, cls = '') => { if (!name) return `<span class="av ${cls} av-none" aria-hidden="true">?</span>`; const c = colorOf(name); return `<span class="av ${cls}" style="--a:${c[0]};--b:${c[1]}" aria-hidden="true">${esc(initials(name))}</span>`; };
  const task = (id) => S().tasks.find((t) => t.id === id);
  const nextId = () => 't' + (S().tasks.reduce((m, t) => Math.max(m, +String(t.id).slice(1) || 0), 0) + 1);
  const projColor = (name) => { if (!name) return 'var(--p0)'; const i = S().projects.indexOf(name); return `var(--p${((i < 0 ? 0 : i) % 6) + 1})`; };
  const PHEX = ['#2DD4BF', '#A78BFA', '#60A5FA', '#818CF8', '#22D3EE', '#94A3B8']; // the same colours as hex, for the reel's flying rows
  const projHex = (name) => { const i = S().projects.indexOf(name); return name ? PHEX[(i < 0 ? 0 : i) % 6] : '#94A3B8'; };

  // ---------- motion helpers ----------
  function tween(dur, step, done) {
    const t0 = performance.now();
    const f = (now) => { const k = Math.min(1, Math.max(0, (now - t0) / dur)); step(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(f); else if (done) done(); };
    requestAnimationFrame(f);
  }
  const statPrev = {};
  function syncStats(mode) {
    // mode: 'build' counts the numbers up from 0 after the tasks have landed; 'change' tweens the ones that changed; 'still' sets them at once
    const plan = mode === 'build' ? planFor(S().tasks) : null;
    $$('[data-snum]').forEach((el) => {
      const k = el.dataset.snum, v = +el.dataset.v, suf = el.dataset.suf || '';
      const from = mode === 'build' ? 0 : statPrev[k];
      statPrev[k] = v;
      if (mode === 'build' && (k === 'done' || k === 'pct')) return; // the ring ticks these up as done tasks land (runBuild)
      if (mode === 'still' || from == null || from === v) { el.textContent = v + suf; return; }
      el.textContent = from + suf;
      const go = () => tween(mode === 'build' ? 600 : 800, (e) => { el.textContent = Math.round(from + (v - from) * e) + suf; });
      if (mode === 'build') buildTimers.push(setTimeout(go, plan.numbersAt)); else go();
    });
    if (mode !== 'build') syncRing(mode);
  }
  // the Done ring: its arc is --p (0 to 100). A change grows it smoothly (0.8 s, CSS); 'still' sets it at once.
  let ringShown = null;
  function syncRing(mode) {
    const r = $('#ring'); if (!r) return;
    const v = +r.dataset.v;
    r.classList.toggle('zero', v <= 0);
    if (mode === 'still' || ringShown == null) { r.classList.add('no-tr'); r.style.setProperty('--p', v); void r.getBoundingClientRect(); r.classList.remove('no-tr'); ringShown = v; return; }
    void r.getBoundingClientRect(); r.style.setProperty('--p', v); ringShown = v;
  }
  // The paste build, in a fixed order on the page clock: each task lands in sheet order (an open task pops into its
  // owner's bar, a done task ticks into the ring), then the numbers count up, the list fills and the summary line fades in.
  // window.__film.buildPlan() gives the same times to the reel.
  let buildTimers = [];
  function planFor(tasks) {
    const n = tasks.length, step = n > 1 ? Math.min(70, Math.round(1200 / (n - 1))) : 70, first = 140;
    const items = tasks.map((t, i) => ({ row: i + 2, id: t.id, task: t.t, owner: t.owner, project: t.project, status: t.status, late: !!isLate(t),
      lands: isOpen(t) ? 'bar' : 'ring', selector: isOpen(t) ? `.blk[data-id="${t.id}"]` : '#ring', color: !isOpen(t) ? '#22C55E' : isLate(t) ? '#EF4444' : projHex(t.project), at: first + i * step }));
    const last = items.length ? items[items.length - 1].at : first;
    return { items, first, step, numbersAt: last + 120, countsAt: last + 80, listAt: last + 80, summaryAt: last + 380, end: last + 120 + 640 };
  }
  function runBuild(el) {
    buildTimers.forEach(clearTimeout); buildTimers = [];
    const plan = planFor(S().tasks), total = S().tasks.length, t0 = performance.now();
    if (window.__film) window.__film.buildLog = [];
    el.style.setProperty('--la', plan.listAt + 'ms'); el.style.setProperty('--ca', plan.countsAt + 'ms');
    $('.top').style.setProperty('--sa', plan.summaryAt + 'ms');
    const ring = $('#ring');
    if (ring) { ring.classList.add('no-tr', 'zero'); ring.style.setProperty('--p', 0); void ring.getBoundingClientRect(); ring.classList.remove('no-tr'); }
    const setDone = (k) => { const d = $('[data-snum="done"]'), p = $('[data-snum="pct"]'); if (d) d.textContent = k; if (p) p.textContent = (total ? Math.round((k * 100) / total) : 0) + '%'; };
    setDone(0);
    let k = 0;
    plan.items.forEach((x) => {
      if (x.lands === 'ring') buildTimers.push(setTimeout(() => {
        k++; setDone(k);
        const r = $('#ring'); if (r) { r.classList.remove('zero'); r.style.setProperty('--p', (k * 100) / total); r.classList.remove('tickin'); void r.offsetWidth; r.classList.add('tickin'); ringShown = (k * 100) / total; }
        if (window.__film) window.__film.buildLog.push({ id: x.id, lands: 'ring', ms: Math.round(performance.now() - t0) });
      }, x.at));
    });
    buildTimers.push(setTimeout(() => { const r = $('#ring'); if (r) r.classList.remove('tickin'); syncRing('still'); }, plan.end));
  }

  // ================= pages =================
  let current = 0, building = 0;
  const PAGES = {};
  const names = ['today', 'overview', 'analytics', 'projects', 'team', 'inbox', 'settings'];
  const NPAGES = names.length;
  const rg = (name) => `<div class="rg" data-r="${name}">${PAGES[building].r[name]()}</div>`;
  const hasData = () => S().tasks.length > 0;
  const noSheet = (what) => `<div class="empty-wrap"><article class="glass card empty" style="--i:0"><span class="ic" style="--c:var(--accent)">${icon('sheet')}</span><h2>No sheet yet</h2><p>${what} come from your sheet. Paste it on the Today page.</p><div class="empty-btns"><button class="ghost ghost-lg" data-act="goto-today">${icon('paste', 'i i-xs')}Paste a sheet</button><button class="btn" data-act="sample">Try a sample sheet</button></div></article></div>`;

  // ---- 1 · Today
  let swapList = false, stay = new Map(), landed = null;
  function tile(k, label, ic, v, sub, extra, i) {
    const f = S().ui.filter;
    return `<button class="glass card scard s-${k}${f === k ? ' on' : ''}" data-act="filter" data-k="${k}" aria-pressed="${f === k}" style="--i:${i}">
      <span class="sc-h"><span class="sc-ic">${icon(ic)}</span><span class="sc-l">${label}</span><span class="sc-on" aria-hidden="true">${icon('tick')}</span></span>
      <span class="sc-n"><b data-snum="${k}" data-v="${v}">${v}</b>${extra || ''}</span><span class="sc-s">${sub}</span></button>`;
  }
  PAGES[1] = {
    title: () => 'Your team today',
    sub: () => `<span class="sub-date">${longToday()}</span>${S().source && hasData() ? srcChip() : ''}`,
    summary: () => { if (!hasData()) return ''; const n = S().tasks.filter(isLate).length; return `<i class="sum-dot ${n ? 'late' : 'ok'}" aria-hidden="true"></i><span id="summary-text">${esc(summaryText())}</span>`; },
    tools: () => (hasData() ? `<button class="ghost ghost-lg" data-act="paste-new" id="paste-new">${icon('paste', 'i i-xs')}Paste new sheet</button><button class="btn btn-top" data-act="copy-sheet" id="copy-sheet">${icon('copy', 'i i-xs')}Copy as sheet</button>` : ''),
    shape: () => (hasData() ? 'data' : 'empty'),
    html() {
      if (!hasData()) return `<div class="paste-wrap"><article class="glass card paste-card" id="paste-card" style="--i:0">
        <div class="paste-art" aria-hidden="true">
          <div class="mini-sheet"><div class="ms-h"><span>Task</span><span>Owner</span><span>Due</span><span>Status</span></div>${[0, 1, 2, 3].map((i) => `<div class="ms-r" style="--w:${[72, 58, 80, 64][i]}%"><i></i><i></i><i></i><i></i></div>`).join('')}</div>
          <span class="paste-keys"><kbd>${MOD}</kbd><kbd>V</kbd></span>
        </div>
        <h2>Paste your team's sheet here</h2>
        <p class="paste-sub">Copy your task list from any spreadsheet and press <kbd>${MOD}</kbd><kbd>V</kbd></p>
        <p class="paste-note">Needs a Task column. Owner, Due, Status and Project are used when they are there.</p>
        <div class="paste-btns"><button class="ghost ghost-lg" data-act="upload">${icon('upload', 'i i-xs')}Upload a CSV</button><button class="btn" data-act="sample">${icon('sheet', 'i i-xs')}Try a sample sheet</button></div>
        <p class="paste-priv">${icon('check', 'i i-xs')}Your sheet stays in this browser. Nothing is sent anywhere.</p>
      </article></div>`;
      return `<div class="td"><div class="td-l">${rg('statsL')}
        <article class="glass card who" style="--i:2"><header class="card-h who-h"><div><h2>Who has what</h2><p>One bar per person · drag a task to give it</p></div>${rg('limit')}</header>${rg('who')}</article>
        <article class="glass card pk" style="--i:3">${rg('proj')}</article></div>
        <div class="td-r">${rg('statsR')}<article class="glass card tl" style="--i:4">${rg('lhead')}${rg('list')}</article></div></div>`;
    },
    r: {
      statsL() {
        const s = stats(), we = weekEnd();
        return `<div class="stats stats-l">${tile('open', 'Open tasks', 'list', s.open, 'not done yet', '', 0)}${tile('week', 'Due this week', 'calendar', s.week, `${WD[parseISO(TODAY).getUTCDay()]} ${parseISO(TODAY).getUTCDate()} to Sun ${shortDate(we)}`, '', 1)}</div>`;
      },
      statsR() {
        const s = stats(), f = S().ui.filter, p = s.total ? (s.done * 100) / s.total : 0;
        const hero = `<button class="glass card scard s-done hero${f === 'done' ? ' on' : ''}" data-act="filter" data-k="done" aria-pressed="${f === 'done'}" aria-label="Done: ${s.done} of ${s.total}, ${s.pct}% done" style="--i:2">
          <span class="ring${(ringShown == null ? p : ringShown) <= 0 ? ' zero' : ''}" id="ring" data-v="${p}" style="--p:${ringShown == null ? p : ringShown}"><svg viewBox="0 0 132 132" aria-hidden="true"><circle class="ring-t" cx="66" cy="66" r="60"/><circle class="ring-a" cx="66" cy="66" r="60" pathLength="100"/></svg><span class="ring-c">${icon('tick')}</span></span>
          <span class="hero-t"><span class="sc-h"><span class="sc-l">Done</span><span class="sc-on" aria-hidden="true">${icon('tick')}</span></span>
            <span class="hero-n"><b data-snum="done" data-v="${s.done}">${s.done}</b><span class="hero-of">of ${s.total}</span></span>
            <span class="hero-p"><span data-snum="pct" data-v="${s.pct}" data-suf="%">${s.pct}%</span> done</span></span></button>`;
        return `<div class="stats stats-r">${hero}${tile('late', 'Late', 'alert', s.late, s.late ? 'past due, not done' : 'nothing is late', s.late ? '<span class="sc-bang" aria-hidden="true">!</span>' : '', 3).replace('scard s-late', `scard s-late${s.late ? ' has-late' : ''}`)}</div>`;
      },
      limit() { return `<button class="lim-btn" id="limit-btn" data-act="limit" aria-haspopup="menu" aria-expanded="false" aria-label="Normal load: ${limitOf()} open tasks per person. Change it"><span class="lim-ic" aria-hidden="true"></span>Limit ${limitOf()}</button>`; },
      who() {
        const L = limitOf(), rows = S().people.slice();
        if (S().tasks.some((t) => !t.owner && isOpen(t))) rows.push('');
        const opens = rows.map((p) => S().tasks.filter((t) => t.owner === p && isOpen(t)).sort((a, b) => (isLate(b) - isLate(a)) || byDue(a, b)));
        const cap = Math.max(L + 2, ...opens.map((o) => o.length + 1));
        const at = {}; planFor(S().tasks).items.forEach((x) => { at[x.id] = x.at; });
        return `<ul class="who-list" style="--cap:${cap};--lim:${L}">${rows.map((p, r) => {
          const open = opens[r], late = open.filter(isLate).length, nm = p || 'No owner', ch = loadChip(open.length);
          return `<li class="who-row${p ? ' ' + ch.c : ''}" data-person="${esc(p)}" data-give="Give to ${esc(nm)}">
            ${av(p, 'lg')}
            <div class="who-n"><b class="who-nm">${esc(nm)}</b><span class="who-c">${open.length ? `${open.length} open${late ? ` · <em>${late} late</em>` : ''}` : 'Nothing open'}</span></div>
            <div class="bar blks" role="group" aria-label="${esc(nm)}: ${open.length} open, the limit is ${L}">${open.length > L ? `<span class="bar-over" style="--a:${L};--b:${open.length}" aria-hidden="true"></span>` : ''}${open.map((t, k) => `<button class="blk${isLate(t) ? ' late' : ''}${landed === t.id ? ' land' : ''}" data-id="${t.id}" data-name="${esc(t.t)}" style="--k:${k};--c:${isLate(t) ? 'var(--late)' : projColor(t.project)};--d:${at[t.id] || 0}ms" aria-label="${esc(t.t)}, ${esc(dueWords(t).w)}. Drag to give it to someone, or press Enter for more.">${isLate(t) ? '<span aria-hidden="true">!</span>' : ''}</button>`).join('')}<span class="lim" aria-hidden="true">${r === 0 ? `<b>${L}</b>` : ''}</span></div>
            ${p ? `<span class="load-chip ${ch.c}">${ch.w}</span>` : '<span class="load-chip none"></span>'}
          </li>`; }).join('')}</ul>`;
      },
      proj() {
        return `<header class="card-h"><div><h2>Projects</h2><p>The bar colours in Who has what</p></div></header><ul class="pk-list">${S().projects.map((p) => {
          const T = S().tasks.filter((t) => t.project === p), d = T.filter((t) => !isOpen(t)).length;
          return `<li style="--c:${projColor(p)}"><i></i><b>${esc(p)}</b><span class="pk-bar"><span style="width:${T.length ? Math.round((d * 1000) / T.length) / 10 : 0}%"></span></span><span class="pk-n">${d} of ${T.length} done</span></li>`; }).join('')}</ul>`;
      },
      lhead() {
        const f = S().ui.filter, n = S().tasks.filter(FILTERS[f].test).length;
        return `<header class="card-h tl-h"><div><h2 id="list-title">${FILTERS[f].title}</h2><p>${f === 'week' ? `Not done, due ${WD[parseISO(TODAY).getUTCDay()]} ${parseISO(TODAY).getUTCDate()} to Sun ${shortDate(weekEnd())}` : f === 'late' ? 'Not done and past the due date' : f === 'open' ? 'Everything not done yet' : 'Ticked off · untick to bring one back'}</p></div><span class="tl-n${f === 'late' && n ? ' late' : ''}">${n}</span></header>`;
      },
      list() {
        const f = S().ui.filter, test = FILTERS[f].test;
        const list = S().tasks.filter((t) => test(t) || stay.has(t.id)).sort((a, b) => (f === 'done' ? byDue(b, a) : byDue(a, b)));
        if (!list.length) return `<div class="tl-empty">${icon('check')}<b>${FILTERS[f].empty}</b></div>`;
        return `<ul class="tlist"${swapList ? ' data-swap' : ''}>${list.map((t, i) => { const d = dueWords(t); return `<li class="trow${isOpen(t) ? '' : ' done'}${isLate(t) ? ' is-late' : ''}" data-id="${t.id}" data-name="${esc(t.t)}" style="--i:${i}">
          <label class="tick"><input type="checkbox" data-tick="${t.id}"${isOpen(t) ? '' : ' checked'} aria-label="Done: ${esc(t.t)}" /><span class="cbox">${icon('tick')}</span></label>
          <div class="tmain"><span class="tname">${esc(t.t)}</span><span class="tproj">${t.project ? `<i style="--c:${projColor(t.project)}"></i>${esc(t.project)}` : 'No project'}</span></div>
          <span class="towner">${av(t.owner, 'sm')}<span>${esc(t.owner || 'No owner')}</span></span>
          <span class="tdue ${d.c}">${esc(d.w)}</span></li>`; }).join('')}</ul>`;
      },
    },
  };
  function srcChip() {
    const src = S().source, when = agoText(src);
    const from = src.kind === 'csv' && src.name ? esc(src.name) : src.kind === 'sample' ? 'the sample sheet' : 'your sheet';
    return `<button class="src" id="src-chip" data-act="src" aria-haspopup="dialog">${icon('sheet', 'i i-xs')}<span>From ${from}</span><i></i><b>${plural(src.rows, 'row')}</b><i></i><span class="src-t">${src.kind === 'csv' ? 'uploaded' : src.kind === 'sample' ? 'loaded' : 'pasted'} ${when}</span></button>`;
  }
  function agoText(src) {
    if (film || !src.at) return 'just now';
    const m = Math.floor((Date.now() - src.at) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.floor(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
  }

  // ================= v6: the activity log, ranges, buckets (shared by Overview, Analytics and Inbox) =================
  // The log is the app's own record of what you did (state.log, newest first, at most 50). Times come from the page clock;
  // film mode reads Monday 7 Dec 2026, 9:06, so the fixed reset() times (9:02, 9:04, 9:05) read "4 min ago" and so on.
  const FILM_NOW = new Date(2026, 11, 7, 9, 6).getTime();
  const nowMs = () => (film ? FILM_NOW : Date.now());
  const ST_C = { done: 'var(--st-done)', doing: 'var(--st-doing)', todo: 'var(--st-todo)', late: 'var(--st-late)' };
  const MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  let logSeq = 0;
  function pushLog(s, e) {
    if (!Array.isArray(s.log)) s.log = [];
    s.log.unshift({ id: 'l' + Date.now().toString(36) + (++logSeq).toString(36), at: nowMs(), ...e });
    if (s.log.length > 50) s.log.length = 50;
  }
  const clockOf = (ms) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}`; };
  function relTime(ms) {
    const m = Math.floor((nowMs() - ms) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.floor(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
  }
  const srcWord = (e) => (e.src === 'csv' && e.name ? [esc(e.name), 'uploaded'] : e.src === 'sample' ? ['Sample sheet', 'loaded'] : ['Sheet', 'pasted']);
  // one line per log entry (HTML; every name in it comes from the entry)
  function logHTML(e) {
    const b = (x) => `<b>${esc(x)}</b>`;
    switch (e.k) {
      case 'paste': { const [w, v] = srcWord(e); return `<b>${w} ${v}</b> · ${plural(e.rows, 'row')}, ${plural(e.people, 'person', 'people')}, ${plural(e.projects, 'project')}`; }
      case 'give': return `${b(e.task)} given to ${b(e.to || 'No owner')}${e.from ? ` from ${esc(e.from)}` : ''}`;
      case 'tick': return `${b(e.task)} marked done${e.owner ? ` · ${esc(e.owner)}` : ''}`;
      case 'untick': return `${b(e.task)} back to open${e.owner ? ` · ${esc(e.owner)}` : ''}`;
      case 'limit': return `Normal load set to ${b(e.to)} open tasks (was ${e.from})`;
      case 'project': return `New project ${b(e.name)}`;
      case 'task': return `Task added: ${b(e.task)}${e.project ? ` · ${esc(e.project)}` : ''}${e.owner ? ` · ${esc(e.owner)}` : ''}`;
      case 'clear': return `<b>All data cleared</b> · ${plural(e.rows, 'task')}`;
      default: return 'A change';
    }
  }
  const logText = (e) => logHTML(e).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const LOG_IC = { paste: 'sheet', limit: 'settings', project: 'folder', clear: 'trash', task: 'plus' };
  const logWho = (e) => (e.k === 'give' ? e.to : e.k === 'tick' || e.k === 'untick' || e.k === 'task' ? e.owner : '');
  const logAv = (e, cls = '') => (logWho(e) ? av(logWho(e), cls) : `<span class="lg-ic ${cls}" aria-hidden="true">${icon(LOG_IC[e.k] || 'activity')}</span>`);

  // dates: weeks start on Monday
  const mondayOf = (iso) => addDays(iso, -((parseISO(iso).getUTCDay() + 6) % 7));
  const wdOf = (iso) => WD[parseISO(iso).getUTCDay()];
  const dayNum = (iso) => parseISO(iso).getUTCDate();
  const dayLabel = (iso) => `${wdOf(iso)} ${shortDate(iso)}`;
  const isWkd = (iso) => { const d = parseISO(iso).getUTCDay(); return d === 0 || d === 6; };
  const rangeWords = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? `${wdOf(a)} ${dayNum(a)} to ${dayLabel(b)}` : `${dayLabel(a)} to ${dayLabel(b)}`);
  const dueList = () => S().tasks.map((t) => t.due).filter(Boolean).sort();
  // the range toggles: This week (Mon to Sun), 2 weeks (this week and next) or All
  const RANGES = { week: 'This week', two: '2 weeks', all: 'All' };
  function spanFor(k, page) {
    const mon = mondayOf(TODAY);
    if (k === 'week') return [mon, addDays(mon, 6)];
    if (k === 'two') return [mon, addDays(mon, 13)];
    const d = dueList(); if (!d.length) return null;
    const a = d[0] < TODAY ? d[0] : TODAY, b = d[d.length - 1] > TODAY ? d[d.length - 1] : TODAY;
    return page === 'an' ? [mondayOf(a), addDays(mondayOf(b), 6)] : [a, b]; // Analytics shows whole weeks
  }
  const rangeKey = (page) => { const k = S().ui[page === 'an' ? 'anRange' : 'ovRange']; return RANGES[k] ? k : 'all'; };
  const inRange = (t, k, sp) => k === 'all' || (!!t.due && !!sp && t.due >= sp[0] && t.due <= sp[1]);
  // one column per day (or per week when the dates spread over more than 45 days)
  function buckets(a, b) {
    const out = [];
    if (dayDiff(b, a) < 45) for (let d = a; d <= b; d = addDays(d, 1)) out.push({ from: d, to: d, day: true });
    else for (let d = mondayOf(a); d <= b; d = addDays(d, 7)) out.push({ from: d, to: addDays(d, 6), day: false });
    out.forEach((x) => { x.tasks = S().tasks.filter((t) => t.due && t.due >= x.from && t.due <= x.to); x.today = TODAY >= x.from && TODAY <= x.to; });
    return out;
  }
  const stackOrder = (a, b) => (!isOpen(a) - !isOpen(b)) * -1 || (!!isLate(a) - !!isLate(b)) || (S().projects.indexOf(a.project) - S().projects.indexOf(b.project)) || byDue(a, b);
  const stWords = (t) => (!isOpen(t) ? 'Done' : isLate(t) ? `${STATUS_L[t.status]} · ${plural(-dayDiff(t.due, TODAY), 'day')} late` : STATUS_L[t.status]);
  const dotOf = (t) => (!isOpen(t) ? 'var(--st-done)' : isLate(t) ? 'var(--st-late)' : projColor(t.project));
  const rangeSeg = (page, labels) => `<div class="seg seg-glass rseg" role="group" aria-label="Date range">${Object.keys(RANGES).map((k, i) => `<button data-act="range" data-pg="${page}" data-v="${k}" class="${rangeKey(page) === k ? 'on' : ''}" aria-pressed="${rangeKey(page) === k}">${labels[i]}</button>`).join('')}</div>`;
  let rangeAnim = false;

  // a small floating tip for chart cells (the heatmap): it follows the pointer
  function showTip(html, x, y) {
    const t = $('#tip'); t.innerHTML = html; t.hidden = false;
    const w = t.offsetWidth, h = t.offsetHeight;
    const left = x + 16 + w > innerWidth - 8 ? x - w - 16 : x + 16, top = Math.max(8, Math.min(innerHeight - h - 8, y - h / 2));
    t.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
  function hideTip() { const t = $('#tip'); if (t) t.hidden = true; }
  const tipList = (T, more) => `<ul class="tip-l">${T.map((t) => `<li><i style="--c:${dotOf(t)}"></i><span><b>${esc(t.t)}</b> · ${esc(t.owner || 'No owner')} · ${esc(stWords(t))}</span></li>`).join('')}</ul>${more ? `<span class="tip-more">+ ${more} more</span>` : ''}`;

  // ---- 2 · Overview: your sheet at a glance
  function dueTipHTML(from, to) {
    const T = S().tasks.filter((t) => t.due && t.due >= from && t.due <= to).sort((a, b) => (!!isLate(b) - !!isLate(a)) || (isOpen(b) - isOpen(a)) || byDue(a, b));
    const n = from === to ? dayDiff(from, TODAY) : null;
    const head = from === to ? `${dayLabel(from)}${n === 0 ? ' · today' : n === 1 ? ' · tomorrow' : n === -1 ? ' · yesterday' : ''}` : `Week of ${shortDate(from)}`;
    return `<b class="dt-h">${head}</b><span class="dt-s">${T.length ? plural(T.length, 'task') + ' due' : 'Nothing due'}</span>${T.length ? tipList(T.slice(0, 5), T.length - 5 > 0 ? T.length - 5 : 0) : ''}`;
  }
  function placeDueTip(col) {
    const wrap = col && col.closest('.dcols'); if (!wrap) return;
    let tip = $('.dtip', wrap);
    if (!tip) { tip = document.createElement('div'); tip.className = 'dtip'; tip.setAttribute('role', 'tooltip'); }
    const cols = $$('.dcol', wrap), i = cols.indexOf(col);
    tip.innerHTML = dueTipHTML(col.dataset.day, col.dataset.to);
    tip.classList.toggle('l', i >= cols.length / 2);
    if (tip.parentElement !== col) col.appendChild(tip);
    cols.forEach((c) => c.classList.toggle('hov', c === col));
  }
  const pinCol = (bs) => { let i = bs.findIndex((b) => b.to >= TODAY && b.tasks.length); if (i < 0) for (let j = bs.length - 1; j >= 0; j--) if (bs[j].tasks.length) { i = j; break; } return i; };
  function niceMax(m) { if (m <= 4) return Math.max(2, m + 1); if (m <= 6) return m + 1; const st = Math.ceil(m / 4); return st * 4; }
  PAGES[2] = {
    title: () => 'Overview',
    sub: () => (hasData() ? `${plural(S().tasks.length, 'task')} · ${plural(S().people.length, 'person', 'people')} · ${plural(S().projects.length, 'project')} · from your sheet` : 'Your sheet at a glance'),
    tools: () => '',
    shape: () => (hasData() ? 'data' : 'empty'),
    html() {
      if (!hasData()) return noSheet('The overview numbers');
      return `<div class="ovw">${rg('tiles')}
        <article class="glass card ov-due" style="--i:4">${rg('due')}</article>
        <article class="glass card ov-donut" style="--i:5">${rg('donut')}</article>
        <article class="glass card ov-feed" style="--i:5">${rg('feed')}</article>
        <article class="glass card ov-proj" style="--i:5">${rg('rings')}</article></div>`;
    },
    r: {
      tiles() {
        const T = S().tasks, n = T.length, by = (st) => T.filter((t) => t.status === st);
        const dn = by('done').length, dg = by('doing'), td = by('todo'), d = dueList();
        const sp = spanFor('all', 'ov'), bs = sp ? buckets(sp[0], sp[1]) : [];
        const micro = (test) => { const v = bs.map((b) => b.tasks.filter(test).length), m = Math.max(1, ...v); return `<span class="ot-mc" aria-hidden="true">${v.map((k, i) => `<i class="${k ? '' : 'z'}${bs[i].today ? ' t' : ''}" style="--h:${(k / m).toFixed(3)}"></i>`).join('')}</span>`; };
        const lateOf = (L) => L.filter(isLate).length;
        const tile = (k, label, ic, v, sub, test, i) => `<article class="glass card otile o-${k}" style="--i:${i}"><span class="sc-h"><span class="sc-ic">${icon(ic)}</span><span class="sc-l">${label}</span></span><span class="ot-row"><b data-ov="${k}">${v}</b>${micro(test)}</span><span class="ot-s">${sub}</span></article>`;
        const ls = (L) => { const l = lateOf(L); return l ? `<em>${l} late</em>` : 'none late'; };
        return `<div class="otiles">${tile('total', 'Tasks in your sheet', 'sheet', n, d.length ? `due ${rangeWords(d[0], d[d.length - 1])}` : 'no due dates', () => true, 0)}
          ${tile('done', 'Done', 'check', dn, `<span data-ov="pct">${n ? Math.round((dn * 100) / n) : 0}%</span> of the sheet`, (t) => t.status === 'done', 1)}
          ${tile('doing', 'Doing', 'activity', dg.length, ls(dg), (t) => t.status === 'doing', 2)}
          ${tile('todo', 'To do', 'list', td.length, ls(td), (t) => t.status === 'todo', 3)}</div>`;
      },
      due() {
        const k = rangeKey('ov'), sp = spanFor(k, 'ov'), bs = sp ? buckets(sp[0], sp[1]) : [];
        const n = bs.reduce((a, b) => a + b.tasks.length, 0), m = niceMax(Math.max(0, ...bs.map((b) => b.tasks.length))), pin = pinCol(bs);
        const ticks = Array.from({ length: m + 1 }, (_, i) => i).filter((i) => m <= 6 || i % (m / 4) === 0);
        const label = (b, i) => { if (!b.day) return `<b>${shortDate(b.from)}</b><span>week</span>`; const first = i === 0 || dayNum(b.from) === 1; return `<b>${dayNum(b.from)}</b><span${first && !b.today ? ' class="mo"' : ''}>${b.today ? 'Today' : first ? MONF[+b.from.slice(5, 7) - 1].slice(0, 3) : wdOf(b.from)}</span>`; };
        const col = (b, i) => { const T = b.tasks.slice().sort(stackOrder), d = T.filter((t) => !isOpen(t)).length, l = T.filter(isLate).length;
          return `<div class="dcol${b.today ? ' today' : ''}${i === pin ? ' pin hov' : ''}${b.day && isWkd(b.from) ? ' wkd' : ''}" data-day="${b.from}" data-to="${b.to}" data-n="${T.length}" data-done="${d}" data-open="${T.length - d - l}" data-late="${l}">
            <div class="dstk" style="--h:${(T.length / m).toFixed(4)}">${T.map((t) => `<i class="dbk ${!isOpen(t) ? 'd' : isLate(t) ? 'l' : 'o'}" style="--c:${dotOf(t)}"></i>`).join('')}</div>${i === pin ? `<div class="dtip${i >= bs.length / 2 ? ' l' : ''}" role="tooltip">${dueTipHTML(b.from, b.to)}</div>` : ''}</div>`; };
        return `<header class="card-h"><div><h2>Due dates</h2><p>${sp ? `${plural(n, 'task')} due ${rangeWords(sp[0], sp[1])}` : 'No due dates in your sheet'}</p></div>
            <div class="card-tools"><div class="legend"><span><i style="--c:var(--st-done)"></i>Done</span><span><i class="lg-proj"></i>Open</span><span><i style="--c:var(--st-late)"></i>Late</span></div>${rangeSeg('ov', ['This week', '2 weeks', 'All'])}</div></header>
          <div class="dchart${rangeAnim ? ' anim' : ''}" style="--n:${bs.length}">
            <div class="dplot"><div class="dy">${ticks.map((i) => `<span style="--y:${i / m}"><em>${i}</em></span>`).join('')}</div>
              <div class="dcols">${bs.map(col).join('')}</div></div>
            <div class="dxl">${bs.map((b, i) => `<span class="${b.today ? 't' : ''}${b.day && isWkd(b.from) ? ' w' : ''}">${label(b, i)}</span>`).join('')}</div></div>`;
      },
      donut() {
        const T = S().tasks, n = T.length || 1, c = { done: 0, doing: 0, todo: 0 }, late = { doing: 0, todo: 0 };
        T.forEach((t) => { c[t.status]++; if (isLate(t)) late[t.status]++; });
        const L = late.doing + late.todo, open = c.doing + c.todo, R = 74, gap = T.length > 1 ? 0.9 : 0;
        let acc = 0, segs = '', marks = '';
        ['done', 'doing', 'todo'].forEach((k) => {
          const p = (c[k] * 100) / n; if (!c[k]) return;
          const len = Math.max(0.4, p - gap);
          segs += `<circle class="dseg" data-seg="${k}" cx="100" cy="100" r="${R}" pathLength="100" style="stroke:${ST_C[k]}" stroke-dasharray="${len.toFixed(2)} ${(100 - len).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`;
          if (late[k]) { const lp = Math.max(0.4, (late[k] * 100) / n - gap); marks += `<circle class="dlate" data-seg="late" cx="100" cy="100" r="90" pathLength="100" stroke-dasharray="${lp.toFixed(2)} ${(100 - lp).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`; }
          acc += p;
        });
        const pc = (v) => Math.round((v * 100) / (T.length || 1));
        const row = (k, label, v, sub) => `<li data-seg="${k}" data-cb="${v}" data-cs="${esc(label)} · ${sub}"><i style="--c:${ST_C[k]}"></i><span>${label}</span><b>${v}</b><em>${sub}</em></li>`;
        return `<header class="card-h"><div><h2>Status</h2><p>Every task on the sheet</p></div></header>
          <div class="dn-wrap"><svg class="dnut" viewBox="0 0 200 200" aria-hidden="true"><circle class="dtrack" cx="100" cy="100" r="${R}"/><g transform="rotate(-90 100 100)">${segs}${marks}</g></svg>
            <div class="dn-c" data-total="${T.length}"><b>${T.length}</b><span>tasks</span></div></div>
          <ul class="dn-key">${row('done', 'Done', c.done, `${pc(c.done)}%`)}${row('doing', 'Doing', c.doing, `${pc(c.doing)}%`)}${row('todo', 'To do', c.todo, `${pc(c.todo)}%`)}${row('late', 'Late', L, `of ${open} open`)}</ul>`;
      },
      feed() {
        const L = S().log;
        return `<header class="card-h"><div><h2>Recent activity</h2><p>What you did in this app · newest first</p></div>${L.length ? `<span class="chip">${plural(L.length, 'change')}</span>` : ''}</header>
          ${L.length ? `<ul class="feed6 scroll-list${L.length < 4 ? ' short' : ''}">${L.slice(0, 12).map((e) => `<li data-log="${esc(e.id)}" data-k="${e.k}">${logAv(e)}<p>${logHTML(e)}</p><time title="${clockOf(e.at)}">${relTime(e.at)}</time></li>`).join('')}</ul>${L.length < 4 ? `<p class="feed-hint">${icon('activity', 'i i-xs')}Give, tick or add a task and it shows here.</p>` : ''}`
            : `<div class="mempty">${icon('activity')}<b>Nothing yet</b><span>Give, tick or add a task and it shows here.</span></div>`}`;
      },
      rings() {
        const P = projList().slice(0, 6);
        return `<header class="card-h"><div><h2>Projects</h2><p>Done of total · click one for its tasks</p></div></header>
          <div class="prings" style="--np:${P.length}">${P.map((name) => {
            const T = S().tasks.filter((t) => t.project === name), d = T.filter((t) => !isOpen(t)).length, late = T.filter(isLate).length, pc = T.length ? (d * 100) / T.length : 0;
            return `<button class="pr" data-act="open-project" data-id="${esc(name)}" style="--c:${name ? projColor(name) : 'var(--ink-3)'}" aria-label="Open ${esc(name || 'No project')}: ${d} of ${T.length} done">
              <span class="pr-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="t" cx="50" cy="50" r="42"/><circle class="a" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${pc.toFixed(2)} 100"${pc ? '' : ' opacity="0"'}/></svg><b><span data-pr="done">${d}</span><em>/${T.length}</em></b></span>
              <span class="pr-n">${esc(name || 'No project')}</span><span class="pr-s">${d} of ${T.length} done${late ? ` · <em>${late} late</em>` : ''}</span></button>`; }).join('')}</div>`;
      },
    },
  };

  // ---- 3 · Analytics: how the work is spread
  const anTasks = () => { const k = rangeKey('an'), sp = spanFor(k, 'an'); return S().tasks.filter((t) => inRange(t, k, sp)); };
  const rowPeople = (T) => { const r = S().people.slice(); if (T.some((t) => !t.owner)) r.push(''); return r; };
  PAGES[3] = {
    title: () => 'Analytics',
    sub: () => { if (!hasData()) return 'How the work is spread, from your sheet'; const k = rangeKey('an'), sp = spanFor(k, 'an'); return `How the work is spread · ${k === 'all' ? 'every task' : 'due ' + rangeWords(sp[0], sp[1])} · ${plural(anTasks().length, 'task')}`; },
    tools: () => (hasData() ? rangeSeg('an', ['This week', 'Next 2 weeks', 'All']) : ''),
    shape: () => (hasData() ? 'data' : 'empty'),
    html() {
      if (!hasData()) return noSheet('The charts');
      return `<div class="anl"><article class="glass card an-heat" style="--i:0">${rg('heat')}</article>
        <article class="glass card an-open" style="--i:1">${rg('open')}</article>
        <article class="glass card an-proj" style="--i:2">${rg('pstat')}</article>
        <article class="glass card an-done" style="--i:3">${rg('done')}</article></div>`;
    },
    r: {
      heat() {
        const k = rangeKey('an'), sp = spanFor(k, 'an'), T = anTasks(), bs = sp ? buckets(sp[0], sp[1]) : [];
        const cols = bs.map((b) => ({ ...b, tasks: b.tasks.filter((t) => T.includes(t)) }));
        if (k === 'all' && T.some((t) => !t.due)) cols.push({ from: '', to: '', day: false, none: true, tasks: T.filter((t) => !t.due) });
        const rows = rowPeople(T);
        const head = (b) => { if (b.none) return '<b>–</b><span>No date</span>'; if (!b.day) return `<b>${shortDate(b.from)}</b><span>week</span>`; const first = dayNum(b.from) === 1 || b === cols[0]; return `<b>${dayNum(b.from)}</b><span${first && !b.today ? ' class="mo"' : ''}>${b.today ? 'Today' : first ? MONF[+b.from.slice(5, 7) - 1].slice(0, 3) : wdOf(b.from).slice(0, 2)}</span>`; };
        const cell = (p, b) => {
          const L = b.tasks.filter((t) => t.owner === p), open = L.filter(isOpen).length, late = L.some(isLate);
          const cls = !L.length ? 'e' : late ? 'l' : open ? 'o o' + Math.min(open, 3) : 'd';
          return `<i class="hc ${cls}${b.today ? ' t' : ''}${b.day && isWkd(b.from) ? ' w' : ''}" data-hc="${esc(p)}" data-from="${b.from}" data-to="${b.to}" data-n="${L.length}">${L.length || ''}</i>`;
        };
        return `<header class="card-h"><div><h2>Who has work due when</h2><p>One row per person · a cell is how many of their tasks are due that day</p></div>
            <div class="hkey"><span><i class="hc o o1"></i>Open</span><span><i class="hc l"></i>Late</span><span><i class="hc d"></i>Done</span><span><i class="hc e t"></i>Today</span></div></header>
          <div class="hm" style="--n:${cols.length};--r:${rows.length}"><span class="hm-0"></span>${cols.map((b) => `<span class="hm-d${b.today ? ' t' : ''}${b.day && isWkd(b.from) ? ' w' : ''}">${head(b)}</span>`).join('')}
            ${rows.map((p) => `<span class="hm-p">${av(p, 'sm')}<b>${esc(p || 'No owner')}</b></span>${cols.map((b) => cell(p, b)).join('')}`).join('')}</div>`;
      },
      open() {
        const T = anTasks().filter(isOpen), L = limitOf(), rows = rowPeople(T);
        const data = rows.map((p) => { const M = T.filter((t) => t.owner === p), l = M.filter(isLate).length, g = M.filter((t) => !isLate(t) && t.status === 'doing').length; return { p, l, g, o: M.length - l - g, n: M.length }; });
        const cap = Math.max(L + 1, ...data.map((d) => d.n + 1));
        return `<header class="card-h"><div><h2>Open tasks by person</h2><p>The dashed line is the normal load (${L})${rangeKey('an') === 'all' ? '' : ' · tasks due in this range'}</p></div></header>
          <div class="legend ob-key"><span><i style="--c:var(--st-late)"></i>Late</span><span><i style="--c:var(--st-doing)"></i>Doing</span><span><i style="--c:var(--st-todo)"></i>To do</span></div>
          <ul class="obars" style="--cap:${cap};--lim:${L}">${data.map((d, r) => `<li data-person="${esc(d.p)}" data-late="${d.l}" data-doing="${d.g}" data-todo="${d.o}" class="${d.n > L ? 'over' : ''}">${av(d.p, 'sm')}
            <span class="ob-n"><b>${esc(d.p || 'No owner')}</b><span>${d.n} open${d.l ? ` · <em>${d.l} late</em>` : ''}</span></span>
            <span class="ob-bar"><i class="obs l" style="--w:${d.l}"></i><i class="obs g" style="--w:${d.g}"></i><i class="obs t" style="--w:${d.o}"></i><span class="ob-lim">${r === 0 ? `<b>${L}</b>` : ''}</span></span></li>`).join('')}</ul>`;
      },
      pstat() {
        const T = anTasks(), P = projList().filter((p) => T.some((t) => t.project === p));
        return `<header class="card-h"><div><h2>Status by project</h2><p>Done · doing · to do</p></div></header>
          <div class="legend ob-key"><span><i style="--c:var(--st-done)"></i>Done</span><span><i style="--c:var(--st-doing)"></i>Doing</span><span><i style="--c:var(--st-todo)"></i>To do</span></div>
          ${P.length ? `<ul class="pstat">${P.map((name) => { const M = T.filter((t) => t.project === name), d = M.filter((t) => t.status === 'done').length, g = M.filter((t) => t.status === 'doing').length, o = M.length - d - g;
            return `<li data-project="${esc(name)}" data-done="${d}" data-doing="${g}" data-todo="${o}"><span class="ps-h"><i style="--c:${name ? projColor(name) : 'var(--ink-3)'}"></i><b>${esc(name || 'No project')}</b><span>${d} of ${M.length} done</span></span>
              <span class="ps-bar" style="--t:${M.length}"><i class="obs d" style="--w:${d}"></i><i class="obs g" style="--w:${g}"></i><i class="obs t" style="--w:${o}"></i></span>
              <span class="ps-k">${d} done · ${g} doing · ${o} to do</span></li>`; }).join('')}</ul>` : `<div class="mempty">${icon('calendar')}<b>Nothing due in this range</b></div>`}`;
      },
      done() {
        const T = anTasks(), rows = rowPeople(T).map((p, i) => { const M = T.filter((t) => t.owner === p); return { p, i, d: M.filter((t) => !isOpen(t)).length, n: M.length }; }).filter((x) => x.n).sort((a, b) => b.d - a.d || a.i - b.i);
        const m = Math.max(1, ...rows.map((x) => x.d));
        return `<header class="card-h"><div><h2>Done by person</h2><p>Ticked off, most first</p></div></header>
          ${rows.length ? `<ol class="drank">${rows.map((x, r) => `<li data-person="${esc(x.p)}" data-done="${x.d}"><span class="dr-i">${r + 1}</span>${av(x.p, 'sm')}<b class="dr-nm">${esc(x.p || 'No owner')}</b><span class="dr-s">${x.d} of ${x.n}</span>
            <i class="dr-bar"><i style="width:${((x.d * 100) / m).toFixed(1)}%"></i></i></li>`).join('')}</ol>` : `<div class="mempty">${icon('check')}<b>Nothing due in this range</b></div>`}`;
      },
    },
  };

  // ---- 6 · Inbox: what needs you, worked out from the tasks, plus Updates from the log
  // Each item has a stable id built from what it says (kind, task, owner, date), so an item that is still true stays read after a reload.
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  function inboxItems() {
    const T = S().tasks, L = limitOf(), out = [];
    T.filter(isLate).sort(byDue).forEach((t) => { const n = -dayDiff(t.due, TODAY);
      out.push({ id: `late|${t.t}|${t.owner}|${t.due}`, kind: 'late', tab: 'late', tid: t.id, title: `${t.t} is ${plural(n, 'day')} late`, who: t.owner, sub: `${t.project || 'No project'} · was due ${dayLabel(t.due)}`, when: dayLabel(t.due) }); });
    T.filter((t) => isOpen(t) && t.due && t.due >= TODAY && dayDiff(t.due, TODAY) <= 1).sort(byDue).forEach((t) => { const n = dayDiff(t.due, TODAY);
      out.push({ id: `soon|${t.t}|${t.owner}|${t.due}`, kind: 'soon', tab: 'soon', tid: t.id, title: `${t.t} is due ${n ? 'tomorrow' : 'today'}`, who: t.owner, sub: `${t.project || 'No project'} · ${dayLabel(t.due)}`, when: n ? 'Tomorrow' : 'Today' }); });
    S().people.filter(isBusy).forEach((p) => { const o = personStats(p).open;
      out.push({ id: `load|${p}|${o}|${L}`, kind: 'load', tab: null, person: p, title: `${p} has ${o} open tasks`, who: '', sub: `The normal load is ${L} · over by ${o - L}`, when: `Limit ${L}` }); });
    T.filter((t) => isOpen(t) && !t.owner).forEach((t) => out.push({ id: `noowner|${t.t}`, kind: 'noowner', tab: null, tid: t.id, title: `${t.t} has no owner`, who: '', sub: `${t.project || 'No project'}${t.due ? ' · due ' + dayLabel(t.due) : ''}`, when: t.due ? shortDate(t.due) : '' }));
    T.filter((t) => isOpen(t) && !t.due).forEach((t) => out.push({ id: `nodate|${t.t}`, kind: 'nodate', tab: null, tid: t.id, title: `${t.t} has no due date`, who: t.owner, sub: t.project || 'No project', when: '' }));
    S().log.slice(0, 20).forEach((e) => out.push({ id: 'log|' + e.id, kind: 'update', tab: 'updates', entry: e, tid: e.tid && task(e.tid) ? e.tid : null, title: logText(e), who: '', sub: relTime(e.at), when: clockOf(e.at) }));
    return out;
  }
  const isRead = (x) => !!S().read[x.id];
  const needsUnread = () => inboxItems().filter((x) => x.kind !== 'update' && !isRead(x)).length;
  const needWords = (n) => `${plural(n, 'new thing needs', 'new things need')} you`;
  const inboxTab = () => (['all', 'late', 'soon', 'updates'].includes(S().ui.inboxTab) ? S().ui.inboxTab : 'all');
  const tabItems = () => { const k = inboxTab(); return inboxItems().filter((x) => k === 'all' || x.tab === k); };
  const openItem = () => { const L = tabItems(); return L.find((x) => x.id === S().ui.inboxOpen) || L[0] || null; };
  const IK = { late: ['alert', 'var(--st-late)'], soon: ['clock', 'var(--amber)'], load: ['person', 'var(--st-late)'], noowner: ['person', 'var(--ink-3)'], nodate: ['calendar', 'var(--ink-3)'] };
  const itemIcon = (x) => (x.kind === 'update' ? logAv(x.entry, 'ii-av') : `<span class="ii-ic" style="--c:${IK[x.kind][1]}" aria-hidden="true">${icon(IK[x.kind][0])}</span>`);
  function reminderText(t) {
    if (!t || !t.owner || !isOpen(t)) return '';
    const hi = `Hi ${firstName(t.owner)}, `;
    if (!t.due) return `${hi}${t.t} has no due date yet. When do you think it will be done?`;
    const n = dayDiff(t.due, TODAY);
    if (n < 0) return `${hi}${t.t} was due ${dayLabel(t.due)}. Any update?`;
    if (n === 0) return `${hi}${t.t} is due today. All good?`;
    if (n === 1) return `${hi}${t.t} is due tomorrow (${dayLabel(t.due)}). All good?`;
    return `${hi}a quick check on ${t.t}, due ${dayLabel(t.due)}. All good?`;
  }
  const LTAG = { late: 'Late', soon: 'Soon', load: 'Load', noowner: 'No owner', nodate: 'No date', update: 'Update' };
  const KTAG = { late: 'Late', soon: 'Due soon', load: 'Over the load', noowner: 'No owner', nodate: 'No date', update: 'Update' };
  function otherOpen(t) {
    if (!t.owner) return '';
    const L = S().tasks.filter((u) => u.owner === t.owner && u.id !== t.id && isOpen(u)).sort((a, b) => (!!isLate(b) - !!isLate(a)) || byDue(a, b));
    if (!L.length) return `<p class="ipv-more-none">${esc(firstName(t.owner))} has no other open tasks.</p>`;
    return `<div class="ipv-more"><h3>${esc(firstName(t.owner))}'s other open tasks <span class="mono">${L.length}</span></h3><ul class="ipv-l">${L.slice(0, 8).map((u) => { const d = dueWords(u); return `<li><i style="--c:${dotOf(u)}"></i><b>${esc(u.t)}</b><em class="${d.c}">${esc(d.w)}</em></li>`; }).join('')}</ul>${L.length > 8 ? `<span class="ipv-plus">+ ${L.length - 8} more</span>` : ''}</div>`;
  }
  // the owner's open tasks against the normal load (Settings), the same bar as on Team
  function ownerLoad(name) {
    if (!name) return '';
    const ps = personStats(name), L = limitOf(), open = S().tasks.filter((t) => t.owner === name && isOpen(t)), ch = loadChip(ps.open);
    return `<div class="ipv-load"><span class="il-h">${esc(firstName(name))}'s load · <b>${plural(ps.open, 'open task')}</b> · normal load ${L}</span>
      <div class="mc-load"><span class="ob-bar" style="--cap:${Math.max(L + 1, ps.open + 1)};--lim:${L}"><i class="obs l" style="--w:${ps.late}"></i><i class="obs g" style="--w:${open.filter((t) => !isLate(t) && t.status === 'doing').length}"></i><i class="obs t" style="--w:${open.filter((t) => !isLate(t) && t.status !== 'doing').length}"></i><span class="ob-lim"></span></span><span class="ml-w ${ch.c}">${ch.w}</span></div></div>`;
  }
  // people with a late task or one due today or tomorrow: one Copy reminder each, for their most urgent task
  function nudges() {
    const out = [];
    S().people.forEach((p) => {
      const L = S().tasks.filter((t) => t.owner === p && isOpen(t) && t.due && dayDiff(t.due, TODAY) <= 1).sort(byDue);
      if (L.length) out.push({ p, t: L[0], late: L.filter(isLate).length, soon: L.length - L.filter(isLate).length });
    });
    return out.sort((a, b) => b.late - a.late || byDue(a.t, b.t));
  }
  function taskCard(t, x) {
    const d = dueWords(t), msg = reminderText(t);
    return `<dl class="ipv-d"><div><dt>Project</dt><dd>${t.project ? `<i style="--c:${projColor(t.project)}"></i>${esc(t.project)}` : 'No project'}</dd></div>
        <div><dt>Owner</dt><dd>${av(t.owner, 'xs')}${esc(t.owner || 'No owner')}</dd></div>
        <div><dt>Due</dt><dd>${t.due ? `${dayLabel(t.due)}${isOpen(t) ? ` · <span class="${d.c}">${esc(d.w)}</span>` : ''}` : 'No date'}</dd></div>
        <div><dt>Status</dt><dd><span class="st-chip st-${t.status}">${STATUS_L[t.status]}</span></dd></div></dl>
      ${msg ? `<div class="ipv-msg"><span>${icon('message', 'i i-xs')}Reminder for ${esc(firstName(t.owner))}</span><p>${esc(msg)}</p></div>` : ''}
      ${otherOpen(t)}${isOpen(t) ? ownerLoad(t.owner) : ''}
      <footer class="ipv-f">${isOpen(t) ? `<button class="btn btn-sm" data-act="mark-done" data-id="${t.id}">${icon('tick', 'i i-xs')}Mark done</button>` : ''}<button class="ghost" data-act="give-menu" data-id="${t.id}" aria-haspopup="menu" aria-expanded="false">${icon('person', 'i i-xs')}Give to…</button>${msg ? `<button class="ghost" data-act="remind" data-id="${t.id}">${icon('copy', 'i i-xs')}Copy reminder</button>` : ''}</footer>`;
  }
  // under "Sheet pasted": what the sheet holds now, project by project
  function sheetNow() {
    const P = projList(); if (!P.length) return '';
    return `<div class="ipv-more"><h3>In your sheet now</h3><ul class="ipv-l">${P.map((name) => { const T = S().tasks.filter((t) => t.project === name), d = T.filter((t) => !isOpen(t)).length;
      return `<li><i style="--c:${name ? projColor(name) : 'var(--ink-3)'}"></i><b>${esc(name || 'No project')}</b><em>${d} of ${plural(T.length, 'task')} done</em></li>`; }).join('')}</ul>
      <div class="stackav ipv-people">${S().people.map((p) => av(p, 'sm')).join('')}<span>${plural(S().people.length, 'person', 'people')}</span></div></div>`;
  }
  function previewHTML(x) {
    if (!x) return `<section class="ipv ipv-empty"><div class="mempty">${icon('check')}<b>All caught up</b><span>Nothing needs you here.</span></div></section>`;
    const t = x.tid ? task(x.tid) : null, n = x.kind === 'late' && t ? -dayDiff(t.due, TODAY) : 0;
    const tag = `<span class="ik-tag k-${x.kind}">${KTAG[x.kind]}${n ? ` · ${plural(n, 'day')}` : ''}</span>`;
    let body = '';
    if (x.kind === 'load') {
      const open = S().tasks.filter((u) => u.owner === x.person && isOpen(u)).sort((a, b) => (!!isLate(b) - !!isLate(a)) || byDue(a, b));
      body = `<h2>${esc(x.person)} has ${plural(open.length, 'open task')}</h2><p class="ipv-sub">The normal load is ${limitOf()} open tasks per person (Settings).</p>
        <ul class="ipv-l">${open.map((u) => { const d = dueWords(u); return `<li><i style="--c:${dotOf(u)}"></i><b>${esc(u.t)}</b><em class="${d.c}">${esc(d.w)}</em></li>`; }).join('')}</ul>${ownerLoad(x.person)}
        <footer class="ipv-f"><button class="btn btn-sm" data-act="open-person" data-stay="1" data-id="${esc(x.person)}">${icon('person', 'i i-xs')}Open ${esc(firstName(x.person))}'s tasks</button></footer>`;
    } else if (x.kind === 'update') {
      const e = x.entry;
      body = `<h2 class="ipv-up">${logHTML(e)}</h2><p class="ipv-sub">${clockOf(e.at)} · ${relTime(e.at)}</p>`;
      if (t) body += taskCard(t, x);
      else if (e.k === 'paste') body += `<dl class="read3 ipv-read"><div><dt>Rows</dt><dd>${e.rows}</dd></div><div><dt>People</dt><dd>${e.people}</dd></div><div><dt>Projects</dt><dd>${e.projects}</dd></div></dl>${sheetNow()}`;
    } else if (t) {
      body = `<h2>${esc(t.t)}</h2>${taskCard(t, x)}`;
    }
    return `<section class="ipv" aria-label="Open item"><div class="ipv-top">${tag}<time>${esc(x.when)}</time></div>${body}</section>`;
  }
  function calHTML() {
    const mo = /^\d{4}-\d{2}$/.test(S().ui.calMonth || '') ? S().ui.calMonth : TODAY.slice(0, 7), [y, m] = mo.split('-').map(Number);
    const first = `${mo}-01`, lead = (parseISO(first).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate(), sel = S().ui.calSel, cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="out" aria-hidden="true"></span>');
    for (let d = 1; d <= days; d++) {
      const iso = `${mo}-${pad(d)}`, T = S().tasks.filter((t) => t.due === iso), l = T.some(isLate), o = T.some((t) => isOpen(t) && !isLate(t)), dn = T.some((t) => !isOpen(t));
      cells.push(`<button class="cday${iso === TODAY ? ' today' : ''}${iso < TODAY ? ' past' : ''}${sel === iso ? ' sel' : ''}" data-act="cal-day" data-v="${iso}" data-n="${T.length}" aria-pressed="${sel === iso}" aria-label="${dayLabel(iso)}${T.length ? ', ' + plural(T.length, 'task') + ' due' : ''}"><span>${d}</span><span class="cdots">${l ? '<i class="l"></i>' : ''}${o ? '<i class="o"></i>' : ''}${dn ? '<i class="d"></i>' : ''}</span></button>`);
    }
    while (cells.length % 7) cells.push('<span class="out" aria-hidden="true"></span>');
    return `<header class="card-h"><div><h2>${MONF[m - 1]} ${y}</h2><p class="ckey"><span><i class="l"></i>Late</span><span><i class="o"></i>Open</span><span><i class="d"></i>Done</span></p></div><div class="arrows"><button class="icon-ghost" data-act="cal-month" data-v="-1" aria-label="Previous month">${icon('left')}</button><button class="icon-ghost" data-act="cal-month" data-v="1" aria-label="Next month">${icon('right')}</button></div></header>
      <div class="cgrid6">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => `<b>${w}</b>`).join('')}${cells.join('')}</div>`;
  }
  PAGES[6] = {
    title: () => 'Inbox',
    // the same words and number as the rail badge: "N new things need you" = unread items that are not Updates
    sub: () => { if (!hasData()) return 'What needs you, worked out from your sheet'; const it = inboxItems(), u = it.filter((x) => !isRead(x)).length, nd = it.filter((x) => x.kind !== 'update').length, nu = needsUnread();
      const lead = nu ? needWords(nu) : nd ? 'Nothing new needs you' : 'Nothing needs you';
      return `${lead} · ${u} unread · worked out from your tasks`; },
    tools: () => (hasData() ? `<button class="ghost ghost-lg" data-act="read-all"${inboxItems().some((x) => !isRead(x)) ? '' : ' disabled'}>${icon('mail-open', 'i i-xs')}Mark all read</button>` : ''),
    shape: () => (hasData() ? 'data' : 'empty'),
    html() {
      if (!hasData()) return noSheet('Inbox items');
      return `<div class="inb"><article class="glass card in-mail" style="--i:0">${rg('tabs')}<div class="in-wrap">${rg('list')}${rg('pv')}</div></article>
        <article class="glass card in-nudge" style="--i:1">${rg('nudge')}</article>
        <article class="glass card in-cal" style="--i:1">${rg('cal')}</article>
        <article class="glass card in-next" style="--i:2">${rg('next')}</article></div>`;
    },
    r: {
      tabs() {
        const it = inboxItems(), k = inboxTab(), c = { all: it.length, late: it.filter((x) => x.tab === 'late').length, soon: it.filter((x) => x.tab === 'soon').length, updates: it.filter((x) => x.tab === 'updates').length };
        return `<header class="card-h in-h"><div><h2>What needs you</h2><p>From your tasks · Updates from what you did</p></div>
          <div class="tabs" role="tablist">${[['all', 'All'], ['late', 'Late'], ['soon', 'Due soon'], ['updates', 'Updates']].map(([v, l]) => `<button role="tab" data-act="inbox-tab" data-v="${v}" class="${k === v ? 'on' : ''}" aria-selected="${k === v}">${l} <span class="mono" data-tabn="${v}">${c[v]}</span></button>`).join('')}</div></header>`;
      },
      list() {
        const L = tabItems(), sel = openItem();
        if (!L.length) return `<div class="mempty ilist-empty">${icon('check')}<b>All caught up</b><span>Nothing here right now.</span></div>`;
        // on All, a small heading over each group: what needs you, then the Updates from the log
        const nNeed = L.filter((x) => x.kind !== 'update').length, nUp = L.length - nNeed, heads = inboxTab() === 'all' && nNeed && nUp;
        const sec = (x, i) => (!heads ? '' : i === 0 ? `<li class="il-sec">Needs you <span class="mono">${nNeed}</span></li>` : x.kind === 'update' && L[i - 1].kind !== 'update' ? `<li class="il-sec">Updates <span class="mono">${nUp}</span></li>` : '');
        return `<ul class="ilist scroll-list${heads ? ' grouped' : ''}">${L.map((x, i) => `${sec(x, i)}<li><button class="ii k-${x.kind}${isRead(x) ? '' : ' unread'}${sel && sel.id === x.id ? ' sel' : ''}" data-act="open-item" data-id="${esc(x.id)}" data-kind="${x.kind}">
          ${itemIcon(x)}<span class="ii-b"><span class="ii-t">${isRead(x) ? '' : '<i class="udot" aria-label="Unread"></i>'}<b>${esc(x.title)}</b></span><span class="ii-s">${x.who ? `<span class="ii-who">${esc(x.who)}</span> · ` : ''}${String(x.sub).split(' · ').map((w) => `<span class="nw">${esc(w)}</span>`).join(' · ')}</span></span>
          <span class="ii-r"><time>${esc(x.when)}</time><span class="ik-tag ii-tag k-${x.kind}">${LTAG[x.kind]}</span></span></button></li>`).join('')}</ul>`;
      },
      pv() { return previewHTML(openItem()); },
      nudge() {
        const N = nudges();
        return `<header class="card-h"><div><h2>Nudge someone <span class="h-note">Late or due by tomorrow · copy a short reminder</span></h2></div>${N.length ? `<span class="chip">${plural(N.length, 'person', 'people')}</span>` : ''}</header>
          ${N.length ? `<ul class="nudge">${N.map((x) => { const d = dueWords(x.t);
          return `<li data-person="${esc(x.p)}">${av(x.p, 'sm')}<span class="ng-b"><b>${esc(x.p)} <em class="${d.c}">${esc(d.w)}</em></b><span>${esc(x.t.t)}</span></span><button class="ghost ng-btn" data-act="remind" data-id="${x.t.id}" aria-label="Copy a reminder for ${esc(x.p)}">${icon('copy', 'i i-xs')}Copy</button></li>`; }).join('')}</ul>`
            : `<p class="ng-none">${icon('check', 'i i-xs')}Nobody to nudge: nothing is late or due by tomorrow.</p>`}`;
      },
      cal: calHTML,
      next() {
        const sel = S().ui.calSel;
        const L = sel ? S().tasks.filter((t) => t.due === sel).sort((a, b) => (!!isLate(b) - !!isLate(a)) || (isOpen(b) - isOpen(a))) : S().tasks.filter((t) => isOpen(t) && t.due && t.due >= TODAY).sort(byDue);
        return `<header class="card-h"><div><h2>${sel ? dayLabel(sel) : 'Up next'}</h2><p>${sel ? (L.length ? plural(L.length, 'task') + ' due' : 'Nothing due') : 'Open tasks from today, soonest first'}</p></div>${sel ? '<button class="link" data-act="cal-clear">Show all</button>' : ''}</header>
          ${L.length ? `<ul class="nlist scroll-list">${L.slice(0, 10).map((t) => { const n = dayDiff(t.due, TODAY); return `<li data-id="${t.id}" class="${isOpen(t) ? '' : 'done'}"><span class="nday${isLate(t) ? ' late' : ''}${n === 0 ? ' now' : ''}"><b>${dayNum(t.due)}</b><span>${wdOf(t.due)}</span></span>
            <span class="nmain"><b>${esc(t.t)}</b><span>${esc(t.owner || 'No owner')} · ${esc(t.project || 'No project')}</span></span>${isOpen(t) ? av(t.owner, 'sm') : '<span class="st-chip st-done">Done</span>'}</li>`; }).join('')}</ul>`
            : `<div class="mempty">${icon('calendar')}<b>${sel ? 'A free day' : 'Nothing coming up'}</b><span>${sel ? 'No task is due that day.' : 'No open task has a date from today on.'}</span></div>`}`;
      },
    },
  };

  // ---- 4 · Projects
  const projList = () => { const l = S().projects.slice(); if (S().tasks.some((t) => !t.project)) l.push(''); return l; };
  PAGES[4] = {
    title: () => 'Projects',
    sub: () => (hasData() || S().projects.length ? `${plural(S().projects.length, 'project')} from your sheet · ${plural(stats().open, 'open task')}` : 'Projects come from the Project column of your sheet'),
    tools: () => `<button class="btn" data-act="new-project">${icon('plus')}New project</button>`,
    shape: () => (hasData() || S().projects.length ? 'data' : 'empty'),
    html() { return hasData() || S().projects.length ? `<div class="pjw${projList().length > 3 ? ' many' : ''}">${rg('grid')}<article class="glass card pj-time" style="--i:3">${rg('time')}</article></div>` : noSheet('Projects'); },
    r: {
      // one lane per project: each task sits on its due date, coloured by status, with its owner's initials
      time() {
        const sp = spanFor('all', 'ov'), P = projList();
        if (!sp) return `<header class="card-h"><div><h2>Due dates by project</h2><p>No due dates in your sheet</p></div></header>`;
        const days = []; for (let d = sp[0]; d <= sp[1]; d = addDays(d, 1)) days.push(d);
        const n = days.length, x = (iso) => (((dayDiff(iso, sp[0]) + 0.5) * 100) / n).toFixed(3), every = n > 31 ? 7 : 1;
        const lane = (name) => {
          const T = S().tasks.filter((t) => t.project === name && t.due).sort((a, b) => byDue(a, b) || (S().tasks.indexOf(a) - S().tasks.indexOf(b))), seen = {};
          const cnt = {}; T.forEach((t) => { cnt[t.due] = (cnt[t.due] || 0) + 1; });
          const all = S().tasks.filter((t) => t.project === name), d = all.filter((t) => !isOpen(t)).length;
          return `<div class="pt-row" data-project="${esc(name)}"><span class="pt-n"><i style="--c:${name ? projColor(name) : 'var(--ink-3)'}"></i><b>${esc(name || 'No project')}</b><em>${d} of ${all.length} done</em></span>
            <div class="pt-track">${T.map((t) => { const k = (seen[t.due] = (seen[t.due] || 0) + 1) - 1; return `<span class="pt-t ${!isOpen(t) ? 'd' : isLate(t) ? 'l' : 'o'}" data-id="${t.id}" style="--x:${x(t.due)}%;--k:${k - (cnt[t.due] - 1) / 2};--c:${dotOf(t)}" title="${esc(t.t)} · ${esc(t.owner || 'No owner')} · ${esc(stWords(t))}">${t.owner ? esc(initials(t.owner)) : '?'}</span>`; }).join('')}</div></div>`;
        };
        return `<header class="card-h"><div><h2>Due dates by project</h2><p>Every task on its due date · ${rangeWords(sp[0], sp[1])}</p></div><div class="legend"><span><i style="--c:var(--st-done)"></i>Done</span><span><i class="lg-proj"></i>Open</span><span><i style="--c:var(--st-late)"></i>Late</span></div></header>
          <div class="pt-wrap" style="--n:${n}"><div class="pt-rows">${P.map(lane).join('')}<span class="pt-today" style="--x:${x(TODAY)}%"></span></div>
            <div class="pt-ax">${days.map((d, i) => `<span class="${d === TODAY ? 't' : ''}${isWkd(d) ? ' w' : ''}" style="--x:${x(d)}%">${i % every === 0 || d === TODAY ? `<b>${dayNum(d)}</b><span${(i === 0 || dayNum(d) === 1) && d !== TODAY ? ' class="mo"' : ''}>${d === TODAY ? 'Today' : i === 0 || dayNum(d) === 1 ? MONF[+d.slice(5, 7) - 1].slice(0, 3) : wdOf(d)}</span>` : ''}</span>`).join('')}</div></div>`;
      },
      grid() {
        return `<div class="pgrid">${projList().map((name, i) => {
          const T = S().tasks.filter((t) => t.project === name), d = T.filter((t) => !isOpen(t)).length, late = T.filter(isLate).length;
          const owners = [...new Set(T.map((t) => t.owner).filter(Boolean))], next = T.filter(isOpen).filter((t) => t.due).sort(byDue)[0], pc = T.length ? Math.round((d * 100) / T.length) : 0;
          return `<article class="glass card pcard" style="--i:${Math.min(i, 5)}" role="button" tabindex="0" data-act="open-project" data-id="${esc(name)}" aria-label="Open ${esc(name || 'No project')}">
            <div class="pc-h"><span class="pc-dot" style="--c:${name ? projColor(name) : 'var(--ink-3)'}"></span><h2>${esc(name || 'No project')}</h2>${late ? `<span class="late-chip">${late} late</span>` : ''}</div>
            <div class="pc-prog"><b>${d}</b><span>of ${plural(T.length, 'task')} done</span><span class="pc-pct">${pc}%</span></div>
            <i class="pbar pc-bar"><i style="width:${pc}%"></i></i>
            <div class="pc-f"><div class="stackav">${owners.slice(0, 5).map((o) => av(o, 'sm')).join('')}${owners.length ? '' : '<span class="muted">No owners yet</span>'}</div>
              <span class="pc-next">${next ? `Next due <b>${shortDate(next.due)}</b>` : T.length ? (T.some(isOpen) ? 'No due dates' : 'All done') : 'No tasks yet'}</span></div>
            <ul class="mc-t pc-t scroll-list">${T.filter(isOpen).sort((a, b) => (isLate(b) - isLate(a)) || byDue(a, b)).map((t) => { const dw = dueWords(t); return `<li><span>${esc(t.t)}</span><em class="${dw.c}">${esc(t.owner || 'No owner')} · ${esc(dw.w)}</em></li>`; }).join('') || `<li class="muted"><span>${T.length ? 'Everything is done' : 'Add a task to start'}</span></li>`}${T.filter((t) => !isOpen(t)).sort(byDue).map((t) => `<li class="dn"><span>${icon('tick', 'i i-xs')}${esc(t.t)}</span><em>${esc(t.owner || 'No owner')} · done</em></li>`).join('')}</ul>
            ${T.length ? `<div class="pc-st"><span class="ps-bar" style="--t:${T.length}"><i class="obs d" style="--w:${d}"></i><i class="obs g" style="--w:${T.filter((t) => t.status === 'doing').length}"></i><i class="obs t" style="--w:${T.filter((t) => t.status === 'todo').length}"></i></span><span class="ps-k">${d} done · ${T.filter((t) => t.status === 'doing').length} doing · ${T.filter((t) => t.status === 'todo').length} to do</span></div>` : ''}
          </article>`; }).join('')}</div>`;
      },
    },
  };

  // ---- 5 · Team
  PAGES[5] = {
    title: () => 'Team',
    sub: () => (S().people.length ? `${plural(S().people.length, 'person', 'people')} from the Owner column of your sheet` : 'People come from the Owner column of your sheet'),
    tools: () => '',
    shape: () => (S().people.length ? 'data' : 'empty'),
    html() { return S().people.length ? rg('grid') : noSheet('People'); },
    r: {
      grid() {
        return `<div class="tgrid">${S().people.map((p, i) => {
          const ps = personStats(p), open = S().tasks.filter((t) => t.owner === p && isOpen(t)).sort((a, b) => (isLate(b) - isLate(a)) || byDue(a, b));
          return `<article class="glass card mcard${isBusy(p) ? ' busy' : ''}" style="--i:${Math.min(i, 5)}" role="button" tabindex="0" data-act="open-person" data-id="${esc(p)}" aria-label="Open ${esc(p)}">
            <div class="mc-h">${av(p, 'lg')}<div><h2>${esc(p)}</h2>${isBusy(p) ? busyTag(p) : ''}</div></div>
            <dl class="mc-s"><div><dt>Open</dt><dd>${ps.open}</dd></div><div class="${ps.late ? 'late' : ''}"><dt>Late</dt><dd>${ps.late}</dd></div><div><dt>Done</dt><dd>${ps.done}</dd></div></dl>
            <div class="mc-load"><span class="ob-bar" style="--cap:${Math.max(limitOf() + 1, ps.open + 1)};--lim:${limitOf()}"><i class="obs l" style="--w:${ps.late}"></i><i class="obs g" style="--w:${open.filter((t) => !isLate(t) && t.status === 'doing').length}"></i><i class="obs t" style="--w:${open.filter((t) => !isLate(t) && t.status !== 'doing').length}"></i><span class="ob-lim"></span></span><span class="ml-w ${loadChip(ps.open).c}">${loadChip(ps.open).w}</span></div>
            <ul class="mc-t scroll-list">${open.map((t) => { const d = dueWords(t); return `<li><span>${esc(t.t)}</span><em class="${d.c}">${esc(d.w)}</em></li>`; }).join('') || '<li class="muted"><span>Nothing open</span></li>'}${S().tasks.filter((t) => t.owner === p && !isOpen(t)).sort(byDue).map((t) => `<li class="dn"><span>${icon('tick', 'i i-xs')}${esc(t.t)}</span><em>done</em></li>`).join('')}</ul>
          </article>`; }).join('')}</div>`;
      },
    },
  };

  // ---- 7 · Settings
  const ACCENTS = [['orange', 'Orange', '#FF6B2C'], ['teal', 'Teal', '#0FA3A0'], ['indigo', 'Indigo', '#6E5BF5'], ['rose', 'Rose', '#F0457E'], ['lime', 'Lime', '#7CC21E']];
  PAGES[7] = {
    title: () => 'Settings', sub: () => 'Your data and the look of the app · saved in this browser',
    tools: () => '', shape: () => 'one',
    html() {
      return `<div class="st"><div class="st-col">
        <article class="glass card sdata2" style="--i:0">
          <header class="card-h"><div><h2>Data</h2><p>Everything comes from your sheet and stays in this browser</p></div></header>
          ${rg('data')}
          <ul class="dacts">
            <li><div><b>Paste new sheet</b><span>Copy rows in your spreadsheet, then press ${MOD} V anywhere here</span></div><button class="ghost" data-act="paste-new">${icon('paste', 'i i-xs')}Paste</button></li>
            <li><div><b>Upload a CSV</b><span>Or drop a .csv file on the page</span></div><button class="ghost" data-act="upload">${icon('upload', 'i i-xs')}Upload</button></li>
            <li><div><b>Copy as sheet</b><span>Your tasks with your changes, ready to paste back into the sheet</span></div><button class="ghost" data-act="copy-sheet">${icon('copy', 'i i-xs')}Copy</button></li>
            <li><div><b>Load the sample sheet</b><span>18 tasks for a team of five, to try things out</span></div><button class="ghost" data-act="sample">${icon('sheet', 'i i-xs')}Load</button></li>
            <li><div><b>Clear all data</b><span>Removes the tasks from this browser (you can undo)</span></div><button class="ghost danger-btn" data-act="clear">${icon('trash', 'i i-xs')}Clear</button></li>
          </ul>
        </article></div><div class="st-col">
        <article class="glass card slook" style="--i:1">
          <header class="card-h"><div><h2>Appearance</h2><p>Every change shows at once</p></div></header>
          ${rg('look')}
        </article>
        <article class="glass card skeys" style="--i:2">
          <header class="card-h"><div><h2>Keyboard</h2><p>Work without the mouse</p></div></header>
          <ul class="keys">${[[MOD + ' V', 'Paste a sheet (when no text box is in use)'], [MOD + ' K', 'Find a task, a person or a project'], ['1 to 7', 'Open a page'], ['Esc', 'Close a card, form or menu'], ['Tab', 'Move between buttons']].map(([k, t]) => `<li><span class="kc">${/ to /.test(k) ? k.split(' to ').map((x) => `<kbd>${x}</kbd>`).join(' to ') : k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${t}</span></li>`).join('')}</ul>
        </article></div></div>`;
    },
    r: {
      data() {
        const st = S(), src = st.source;
        return `<dl class="dcounts dc3">${[['Tasks', st.tasks.length, 'list', 'var(--accent)'], ['People', st.people.length, 'users', 'var(--indigo)'], ['Projects', st.projects.length, 'folder', 'var(--teal)']].map(([l, n, ic, c]) => `<div><span class="ic" style="--c:${c}">${icon(ic)}</span><span><dt>${l}</dt><dd>${n}</dd></span></div>`).join('')}</dl>
          <p class="store-info">${src ? `Read ${plural(src.rows, 'row')} from ${src.kind === 'csv' && src.name ? esc(src.name) : src.kind === 'sample' ? 'the sample sheet' : 'your sheet'} · ` : 'No sheet yet · '}Saved in this browser${st.log.length ? ` · ${plural(st.log.length, 'change')} in Recent activity` : ''}</p>`;
      },
      look() {
        const st = S().settings, th = themeOf();
        return `<div class="sgroup sg-limit"><h3>Normal load</h3><div class="stepper"><button class="step" data-act="limit-step" data-v="-1" aria-label="One task less"${limitOf() <= 1 ? ' disabled' : ''}>−</button><b id="limit-n">${limitOf()}</b><button class="step" data-act="limit-step" data-v="1" aria-label="One task more"${limitOf() >= 12 ? ' disabled' : ''}>+</button><span>open tasks per person</span></div></div>
          <div class="sgroup sg-theme"><h3>Theme${st.theme !== 'light' && st.theme !== 'dark' ? ' <em>· follows your system</em>' : ''}</h3><div class="themes">${['light', 'dark'].map((t) => `<button class="theme-card${th === t ? ' on' : ''}" data-act="theme" data-v="${t}" aria-pressed="${th === t}"><span class="mini mini-${t}"><i></i><i></i><i></i><i></i></span><span class="tc-l">${icon(t === 'light' ? 'sun' : 'moon', 'i i-xs')}${t === 'light' ? 'Light glass' : 'Dark glass'}</span></button>`).join('')}</div></div>
          <div class="sgroup"><h3>Accent colour</h3><div class="swatches">${ACCENTS.map(([k, n, c]) => `<button class="sw${st.accent === k ? ' on' : ''}" data-act="accent" data-v="${k}" aria-pressed="${st.accent === k}" aria-label="${n} accent" style="--sw:${c}"><i></i><span>${n}</span></button>`).join('')}</div></div>
          <div class="sgroup"><h3>Density</h3><div class="seg" role="group" aria-label="Density">${['comfortable', 'compact'].map((d) => `<button data-act="density" data-v="${d}" class="${st.density === d ? 'on' : ''}" aria-pressed="${st.density === d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}</div></div>`;
      },
    },
  };

  // ================= render, navigation =================
  const links = $$('.nav [data-go]');
  const pill = $('.nav-pill');
  function movePill(n, instant) {
    const a = links[n - 1]; if (!a) return;
    if (instant) pill.style.transition = 'none';
    pill.style.transform = `translateY(${a.offsetTop}px)`; pill.style.height = a.offsetHeight + 'px';
    if (instant) { pill.getBoundingClientRect(); pill.style.transition = ''; }
  }
  const setHTML = (el, html) => { if (el._h !== html) { el.innerHTML = html; el._h = html; return true; } return false; };
  function header(def, swap) {
    $('#title').textContent = def.title();
    setHTML($('#subtitle'), def.sub());
    setHTML($('#summary'), def.summary ? def.summary() : '');
    $('.top').classList.toggle('is-today', def === PAGES[1]);
    setHTML($('#tool-slot'), def.tools());
    if (swap) { const t = $('.top-title'); t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap'); }
  }
  let enterTimer = 0, buildTimer = 0, pageShape = '';
  function render(n, opt = {}) {
    n = Math.max(1, Math.min(NPAGES, n | 0));
    const def = PAGES[n];
    hidePop(); hideTip();
    buildTimers.forEach(clearTimeout); buildTimers = [];
    $$('.page').forEach((p) => p.classList.remove('on', 'enter', 'build'));
    $('.top').classList.remove('build');
    const el = $(`.page[data-page="${n}"]`);
    building = n; el.innerHTML = def.html(); el.scrollTop = 0; pageShape = def.shape();
    $$('[data-r]', el).forEach((r) => { r._h = r.innerHTML; });
    el.classList.add('on');
    clearTimeout(enterTimer); clearTimeout(buildTimer);
    const build = opt.build && n === 1 && hasData();
    if (build) { el.classList.add('build'); $('.top').classList.add('build'); const end = planFor(S().tasks).end; buildTimer = setTimeout(() => { el.classList.remove('build'); $('.top').classList.remove('build'); }, end + 120); }
    else if (!opt.still) { el.classList.add('enter'); enterTimer = setTimeout(() => el.classList.remove('enter'), 900); }
    header(def, !opt.still && !build);
    if (build) runBuild(el);
    syncStats(build ? 'build' : 'still');
    links.forEach((a, i) => { a.classList.toggle('on', i === n - 1); if (i === n - 1) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    movePill(n, current === 0 || opt.still);
    current = n;
    return n;
  }
  function goto(n, opt) {
    if (typeof n === 'string') n = names.indexOf(n.replace(/^#/, '').toLowerCase()) + 1 || +n || 1;
    n = Math.max(1, Math.min(NPAGES, n | 0));
    const h = '#' + names[n - 1];
    if (location.hash !== h) history.pushState(null, '', h);
    if (current !== n || opt) render(n, opt);
    return n;
  }
  addEventListener('popstate', () => { const n = names.indexOf(location.hash.slice(1)) + 1; if (n && n !== current) { closeAll(); render(n); } });
  addEventListener('hashchange', () => { const n = names.indexOf(location.hash.slice(1)) + 1; if (n && n !== current) { closeAll(); render(n); } });

  // redraw what the store changed: header, sidebar, the open page's regions, the drawer, the open card
  function refresh(tag) {
    applySettings(); sidebar();
    if (!current) return;
    const def = PAGES[current];
    if (tag === 'import') return; // importApply draws the page with the build-up
    if (def.shape() !== pageShape) { render(current, { still: true }); return; }
    header(def, false);
    const el = $(`.page[data-page="${current}"]`);
    building = current;
    $$('[data-r]', el).forEach((r) => { const fn = def.r && def.r[r.dataset.r]; if (fn) setHTML(r, fn()); });
    syncStats(tag === 'undo' || tag === 'tick' || tag === 'give' ? 'change' : 'change');
    if (drawer.kind) drawerRefresh();
    if (!$('#pop').hidden) popRefresh();
  }

  // ---------- settings, sidebar ----------
  const darkMQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const themeOf = () => { const t = S().settings.theme; return t === 'light' || t === 'dark' ? t : film || (darkMQ && darkMQ.matches) ? 'dark' : 'light'; };
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', () => applySettings());
  function applySettings() {
    const st = S().settings, d = document.documentElement.dataset, th = themeOf();
    if (d.theme !== th) d.theme = th;
    if (d.accent !== st.accent) d.accent = st.accent;
    if (d.density !== st.density) d.density = st.density;
  }
  function sidebar() {
    const st = S();
    setHTML($('#pins'), st.projects.length ? st.projects.slice(0, 6).map((p) => `<button data-act="open-project" data-id="${esc(p)}" data-nav="1"><i style="--c:${projColor(p)}"></i><span>${esc(p)}</span></button>`).join('') : '<p class="pins-none">From your sheet</p>');
    const nb = st.tasks.length ? needsUnread() : 0, bd = $('#ibadge');
    if (bd) { bd.hidden = !nb; bd.textContent = nb ? String(nb) : ''; const a = bd.closest('a'); if (a) a.dataset.tip = nb ? `Inbox · ${needWords(nb)}` : 'Inbox'; }
    setHTML($('#side-data'), `<span class="ic" style="--c:var(--accent)">${icon('sheet')}</span><div><b>${st.source ? 'From your sheet' : 'No sheet yet'}</b><span>${st.tasks.length ? `${plural(st.tasks.length, 'task')} · ${plural(st.people.length, 'person', 'people')}` : `Paste one with ${MOD} V`}</span></div>`);
  }

  // ---------- toasts with Undo ----------
  function toast(msg, undo, ms) {
    const box = $('#toasts');
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status');
    t.innerHTML = `${icon('check')}<span>${esc(msg)}</span>${undo ? '<button class="undo">Undo</button>' : ''}`;
    const close = () => { if (!t.isConnected || t.classList.contains('out')) return; t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    if (undo) $('.undo', t).addEventListener('click', () => { undo(); close(); });
    [...box.children].forEach((o) => o.remove()); // one toast at a time
    box.appendChild(t);
    setTimeout(close, ms || (film ? 2600 : 5000)); // in film mode a toast lives 2.6 s (or ms), so it never sits over the next beat
    return t;
  }
  function withUndo(msg, fn, after) {
    const snap = window.Store.snapshot();
    fn();
    toast(msg, () => { stay.clear(); window.Store.restore(snap, 'undo'); if (after) after(); });
  }

  // ---------- popover menu (Give to…) ----------
  let menuPick = null, menuAnchor = null;
  function openMenu(anchor, items, onPick) {
    const m = $('#menu');
    m.innerHTML = items.map((it, i) => `<button role="menuitem" data-mi="${i}">${it.av || ''}<span>${esc(it.label)}</span>${it.hint ? `<em>${esc(it.hint)}</em>` : ''}</button>`).join('');
    m.hidden = false; menuPick = (i) => onPick(items[i].value); menuAnchor = anchor;
    const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    const left = Math.max(8, Math.min(innerWidth - w - 8, r.left)), top = r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8;
    m.style.transform = `translate(${left}px, ${top}px)`;
    anchor.setAttribute('aria-expanded', 'true');
    const b = $('button', m); if (b) b.focus({ preventScroll: true });
  }
  function closeMenu() { const m = $('#menu'); if (m.hidden) return false; m.hidden = true; if (menuAnchor && menuAnchor.isConnected) menuAnchor.setAttribute('aria-expanded', 'false'); menuAnchor = null; return true; }
  $('#menu').addEventListener('click', (e) => { const b = e.target.closest('[data-mi]'); if (!b) return; const f = menuPick; closeMenu(); f(+b.dataset.mi); });
  function giveMenu(anchor, id) {
    const t = task(id); if (!t) return;
    const ppl = S().people.filter((p) => p !== t.owner);
    openMenu(anchor, ppl.map((p) => { const ps = personStats(p); return { label: p, value: p, av: av(p, 'xs'), hint: `${ps.open} open` }; }).concat(t.owner ? [{ label: 'No owner', value: '', hint: '' }] : []), (to) => { hidePop(); giveTask(id, to); });
  }

  // ---------- the small card (a task, or what was read from the sheet) ----------
  const pop = { kind: null, id: null, pinned: false, anchor: null };
  let popHideT = 0;
  function popHTML() {
    if (pop.kind === 'src') {
      const st = S(), src = st.source; if (!src) return '';
      return `<h3>What was read from ${src.kind === 'csv' && src.name ? esc(src.name) : src.kind === 'sample' ? 'the sample sheet' : 'your sheet'}</h3>
        <dl class="read3"><div><dt>Rows</dt><dd>${src.rows}</dd></div><div><dt>People</dt><dd>${st.people.length}</dd></div><div><dt>Projects</dt><dd>${st.projects.length}</dd></div></dl>
        <p class="pop-l">Columns found</p><div class="cols">${src.cols.map((c) => `<span class="colchip">${normH(c.label) === c.field ? esc(c.label) : `${esc(c.label)} <i>→</i> ${LABEL[c.field]}`}</span>`).join('')}</div>
        <p class="pop-l">People</p><p class="pop-ppl">${st.people.map((p) => esc(p)).join(', ') || 'No Owner column'}</p>
        <p class="pop-note">Nothing else is added. It stays in this browser.</p>`;
    }
    const t = task(pop.id); if (!t) return '';
    const d = dueWords(t);
    return `<div class="pop-h"><b>${esc(t.t)}</b><span class="st-chip st-${t.status}">${STATUS_L[t.status]}</span></div>
      <dl class="pop-d"><div><dt>Project</dt><dd>${esc(t.project || 'No project')}</dd></div><div><dt>Owner</dt><dd>${esc(t.owner || 'No owner')}</dd></div><div><dt>Due</dt><dd>${t.due ? `${shortDate(t.due)} · <span class="${d.c}">${esc(d.w)}</span>` : 'No date'}</dd></div></dl>
      <div class="pop-f"><button class="ghost" data-act="give-menu" data-id="${t.id}" aria-haspopup="menu" aria-expanded="false">${icon('person', 'i i-xs')}Give to…</button>${isOpen(t) ? `<button class="btn btn-sm" data-act="mark-done" data-id="${t.id}">${icon('tick', 'i i-xs')}Mark done</button>` : ''}</div>`;
  }
  function placePop() {
    const p = $('#pop'), a = pop.anchor; if (!a || !a.isConnected) return;
    const r = a.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    const left = Math.max(12, Math.min(innerWidth - w - 12, pop.kind === 'src' ? r.left : r.left + r.width / 2 - w / 2)); // the source card lines up with its chip
    const top = r.bottom + 10 + h > innerHeight - 8 ? r.top - h - 10 : r.bottom + 10;
    p.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
  function showPop(kind, id, anchor, pinned) {
    clearTimeout(popHideT);
    const same = pop.kind === kind && pop.id === id && !$('#pop').hidden;
    pop.kind = kind; pop.id = id; pop.anchor = anchor; pop.pinned = pinned || (same && pop.pinned);
    const p = $('#pop'); p.innerHTML = popHTML(); p.className = 'pop glass pop-' + kind; p.hidden = false;
    $$('.blk.sel, .src.sel').forEach((x) => x.classList.remove('sel')); anchor.classList.add('sel');
    if (!same) { p.classList.remove('in'); void p.offsetWidth; p.classList.add('in'); }
    placePop();
  }
  function hidePop() {
    clearTimeout(popHideT);
    const p = $('#pop'); if (!p || p.hidden) return false;
    p.hidden = true; pop.kind = null; pop.id = null; pop.pinned = false; pop.anchor = null;
    $$('.blk.sel, .src.sel').forEach((x) => x.classList.remove('sel'));
    return true;
  }
  function popRefresh() {
    if (pop.kind === 'task') { const a = $(`.blk[data-id="${pop.id}"]`); if (!a || !task(pop.id)) { hidePop(); return; } pop.anchor = a; a.classList.add('sel'); }
    else { const a = $('#src-chip'); if (!a) { hidePop(); return; } pop.anchor = a; a.classList.add('sel'); }
    $('#pop').innerHTML = popHTML(); placePop();
  }
  // hover shows the card after a short pause (350 ms), so a pointer that only passes over a block, or presses it to drag, shows nothing.
  // A capture script can turn hover cards off with window.__film.hoverCards = false (a click still opens the card).
  let popShowT = 0;
  document.addEventListener('pointerover', (e) => {
    if (drag || e.pointerType === 'touch' || (window.__film && window.__film.hoverCards === false)) return;
    if (e.target.closest('#pop')) { clearTimeout(popHideT); return; }
    const b = e.target.closest('.blk'), c = e.target.closest('#src-chip');
    if (!(b || c) || (pop.pinned && !$('#pop').hidden)) return;
    const go = () => { if (drag || !(b || c).isConnected) return; if (b) showPop('task', b.dataset.id, b, false); else showPop('src', null, c, false); };
    clearTimeout(popShowT);
    if (!$('#pop').hidden) go(); else popShowT = setTimeout(go, 350);
  });
  document.addEventListener('pointerdown', () => clearTimeout(popShowT), true);
  document.addEventListener('pointerout', (e) => {
    if (e.target.closest('.blk, #src-chip')) clearTimeout(popShowT);
    if (pop.pinned || $('#pop').hidden) return;
    const to = e.relatedTarget;
    if (to && (to.closest('#pop') || (pop.anchor && pop.anchor.contains(to)))) return;
    if (e.target.closest('.blk, #src-chip, #pop')) { clearTimeout(popHideT); popHideT = setTimeout(() => { if (!pop.pinned) hidePop(); }, 160); }
  });

  // v6 chart hovers: the Due dates tip follows the hovered column (and goes back to its pinned column), the donut key lights its
  // segment, the heatmap cells show a small tip. All of them stay off while a capture runs with hover cards off.
  const hoverOff = () => drag || (window.__film && window.__film.hoverCards === false);
  document.addEventListener('pointerover', (e) => {
    if (hoverOff() || e.pointerType === 'touch') return;
    const col = e.target.closest('.dcol'); if (col) placeDueTip(col);
    const seg = e.target.closest('.ov-donut [data-seg]'); if (seg) donutFocus(seg.dataset.seg);
  });
  document.addEventListener('pointerout', (e) => {
    const to = e.relatedTarget;
    const cols = e.target.closest('.dcols');
    if (cols && !(to && cols.contains(to))) { const pin = $('.dcol.pin', cols); if (pin) placeDueTip(pin); }
    const dn = e.target.closest('.ov-donut');
    if (dn && !(to && to.closest('.ov-donut [data-seg]'))) donutFocus(null);
    if (e.target.closest('.hc') && !(to && to.closest('.hc'))) hideTip();
  });
  document.addEventListener('pointermove', (e) => {
    const c = e.target.closest('.hm .hc[data-hc]');
    if (!c || hoverOff() || e.pointerType === 'touch') return;
    const p = c.dataset.hc, inR = anTasks(), T = S().tasks.filter((t) => t.owner === p && (c.dataset.from ? t.due >= c.dataset.from && t.due <= c.dataset.to : !t.due) && inR.includes(t));
    const head = !c.dataset.from ? 'No date' : c.dataset.from === c.dataset.to ? dayLabel(c.dataset.from) : `Week of ${shortDate(c.dataset.from)}`;
    showTip(`<b class="dt-h">${esc(p || 'No owner')} · ${head}</b><span class="dt-s">${T.length ? plural(T.length, 'task') + ' due' : 'Nothing due'}</span>${T.length ? tipList(T.slice(0, 5), Math.max(0, T.length - 5)) : ''}`, e.clientX, e.clientY);
  });
  function donutFocus(k) {
    const card = $('.ov-donut'); if (!card) return;
    $$('.dseg, .dlate', card).forEach((c) => c.classList.toggle('dim', !!k && c.dataset.seg !== k));
    $$('.dn-key li', card).forEach((li) => li.classList.toggle('on', li.dataset.seg === k));
    const li = k && $(`.dn-key li[data-seg="${k}"]`, card), cen = $('.dn-c', card);
    if (cen) cen.innerHTML = li ? `<b>${li.dataset.cb}</b><span>${esc(li.dataset.cs)}</span>` : `<b>${cen.dataset.total}</b><span>tasks</span>`;
  }

  // ================= giving and ticking =================
  function giveTask(id, to, after) {
    const t = task(id); if (!t || t.owner === to) return false;
    landed = id; setTimeout(() => { if (landed === id) landed = null; }, 700);
    const from = t.owner;
    withUndo(`${t.t} → ${to || 'No owner'}`, () => up((s) => { s.tasks.find((x) => x.id === id).owner = to; if (to && !s.people.includes(to)) s.people.push(to); pushLog(s, { k: 'give', tid: id, task: t.t, from, to }); }, 'give'));
    if (after) after();
    return true;
  }
  function tickTask(id, done) {
    const t = task(id); if (!t || isOpen(t) === !done) return;
    const name = t.t, snap = window.Store.snapshot();
    if (current === 1) { stay.set(id, true); }
    up((s) => { const x = s.tasks.find((y) => y.id === id); x.status = done ? 'done' : 'todo'; pushLog(s, { k: done ? 'tick' : 'untick', tid: id, task: x.t, owner: x.owner }); }, 'tick');
    toast(done ? `Done: ${name}` : `Back to open: ${name}`, () => { stay.clear(); window.Store.restore(snap, 'undo'); });
    if (current === 1) {
      setTimeout(() => {
        const row = $(`.trow[data-id="${id}"]`);
        const stillIn = task(id) && FILTERS[S().ui.filter].test(task(id));
        if (!row || stillIn) { stay.delete(id); return; }
        row.style.height = row.offsetHeight + 'px'; row.classList.add('leave');
        setTimeout(() => { stay.delete(id); refresh('leave'); }, 300);
      }, 600);
    }
  }

  // ================= drag a block onto another person's row (pointer events: mouse and finger) =================
  let drag = null, suppressClick = false;
  const chip = $('#dragchip');
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.blk'); if (!b || e.button !== 0) return;
    drag = { id: b.dataset.id, el: b, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId, from: b.closest('.who-row').dataset.person, row: null };
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  });
  function rowAt(x, y) { const el = document.elementFromPoint(x, y); return el && el.closest('.who-row'); }
  function dragMove(x, y) {
    chip.style.transform = `translate(${Math.round(x - 22)}px, ${Math.round(y - 66)}px)`; // above the pointer, so the row's "Give to" label stays in view
    const row = rowAt(x, y), ok = row && row.dataset.person !== drag.from ? row : null;
    if (ok !== drag.row) { if (drag.row) drag.row.classList.remove('drop-on'); if (ok) ok.classList.add('drop-on'); drag.row = ok; chip.classList.toggle('over', !!ok); }
  }
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      const t = task(drag.id); if (!t) { drag = null; return; }
      drag.on = true; hidePop(); closeMenu();
      drag.el.classList.add('dragging'); document.documentElement.classList.add('is-dragging');
      chip.innerHTML = `<i style="--c:${isLate(t) ? 'var(--late)' : projColor(t.project)}"></i><span>${esc(t.t)}</span>`; chip.hidden = false; chip.className = 'dragchip';
    }
    e.preventDefault(); dragMove(e.clientX, e.clientY);
  });
  function dragEnd(e, cancel) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    const d = drag; drag = null;
    if (!d.on) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
    document.documentElement.classList.remove('is-dragging');
    if (d.row) d.row.classList.remove('drop-on');
    const to = !cancel && d.row ? d.row.dataset.person : null;
    if (to != null) giveTask(d.id, to);
    const target = $(`.blk[data-id="${d.id}"]`);
    if (target) target.classList.remove('dragging');
    const r = target ? target.getBoundingClientRect() : null;
    chip.classList.add('fly');
    if (r) chip.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px) scale(.6)`;
    chip.style.opacity = '0';
    setTimeout(() => { chip.hidden = true; chip.classList.remove('fly', 'over'); chip.style.opacity = ''; }, 280);
  }
  addEventListener('pointerup', (e) => dragEnd(e, false));
  addEventListener('pointercancel', (e) => dragEnd(e, true));

  // ================= getting a sheet in =================
  function importText(text, src) {
    const rows = parseTable(text);
    if (!rows.length) { toast('Nothing to read. Copy a header row and at least one task.'); return 0; }
    const map = matchHeaders(rows[0]);
    if (map.task == null) { matchDialog(rows, src); return 0; }
    return importApply(rows, map, true, src);
  }
  function importApply(rows, map, hasHeader, src, opt = {}) {
    const data = buildData(rows, map, hasHeader);
    if (!data.tasks.length) { toast('No tasks found. The Task column is empty.'); return 0; }
    closeAll(); stay.clear();
    const snap = window.Store.snapshot();
    up((s) => {
      s.tasks = data.tasks; s.people = data.people; s.projects = data.projects;
      s.source = { kind: src.kind, name: src.name || null, rows: data.tasks.length, at: film ? 0 : Date.now(), cols: data.cols };
      s.ui.filter = 'week'; s.ui.inboxOpen = null; s.ui.calSel = null;
      pushLog(s, { k: 'paste', src: src.kind, name: src.name || null, rows: data.tasks.length, people: data.people.length, projects: data.projects.length });
    }, 'import');
    if (!opt.quiet) toast(`Read ${plural(data.tasks.length, 'row')} from ${src.kind === 'csv' && src.name ? src.name : src.kind === 'sample' ? 'the sample sheet' : 'your sheet'}`, () => { stay.clear(); window.Store.restore(snap, 'undo'); });
    if (location.hash !== '#today') history.pushState(null, '', '#today');
    render(1, opt.still ? { still: true } : { build: true });
    return data.tasks.length;
  }
  // the Match your columns dialog: one dropdown per column and the first 3 rows, instead of guessing
  function matchDialog(rows, src) {
    const ncol = Math.max(...rows.slice(0, 20).map((r) => r.length));
    const guess = matchHeaders(rows[0]);
    const pick = (i) => FIELDS.find((f) => guess[f] === i) || '';
    const opts = (i) => [['', 'Skip'], ...FIELDS.map((f) => [f, LABEL[f]])].map(([v, l]) => `<option value="${v}"${pick(i) === v ? ' selected' : ''}>${l}</option>`).join('');
    const cell = (r, i) => `<td>${esc(r[i] || '')}</td>`;
    openModal('Match your columns', `<p class="mtext">We could not tell which column holds the tasks. Pick what each column is. Only Task is needed.</p>
      <label class="chk"><input type="checkbox" name="hdr" checked /><span class="cbox">${icon('tick')}</span><span>The first row has the column names</span></label>
      <div class="mc-wrap"><table class="mc"><thead><tr>${Array.from({ length: ncol }, (_, i) => `<th><select name="c${i}" aria-label="Column ${i + 1}">${opts(i)}</select></th>`).join('')}</tr></thead>
      <tbody>${rows.slice(0, 4).map((r, k) => `<tr class="${k === 0 ? 'hdr' : ''}">${Array.from({ length: ncol }, (_, i) => cell(r, i)).join('')}</tr>`).join('')}</tbody></table></div>`,
    `${icon('grid')}Build the dashboard`, (form) => {
      const map = {};
      for (let i = 0; i < ncol; i++) { const v = form[`c${i}`].value; if (!v) continue; if (map[v] != null) return `${LABEL[v]} is picked twice. Pick it for one column only.`; map[v] = i; }
      if (map.task == null) return 'Pick which column is the Task.';
      setTimeout(() => importApply(rows, map, form.hdr.checked, src), 0);
      return null;
    }, 'wide');
  }
  // The sample's dates are written for Monday 7 Dec 2026 (film mode). On any other day they move with the calendar,
  // so the sample always reads the way it was made (3 late, Kabir has 2 of them). In film mode the shift is 0.
  function sampleRowsToday() {
    const rows = D.sampleRows.map((r) => r.slice()), off = Math.round((parseISO(TODAY) - parseISO(D.filmToday)) / 864e5), c = matchHeaders(rows[0]).due;
    if (off && c != null) rows.slice(1).forEach((r) => { const iso = parseDate(r[c] + ' ' + D.filmToday.slice(0, 4)); if (iso) { const x = parseISO(addDays(iso, off)); r[c] = `${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; } });
    return rows;
  }
  function loadSample(opt = {}) { const rows = sampleRowsToday(); return importApply(rows, matchHeaders(rows[0]), true, { kind: opt.kind || 'sample' }, opt); }

  // ⌘V anywhere (not in a text box): read text/plain from the paste event
  document.addEventListener('paste', (e) => {
    const tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('input, textarea, select, [contenteditable]') && !tgt.closest('#paste-box')) return;
    const dt = e.clipboardData; if (!dt) return;
    const text = dt.getData('text/plain') || dt.getData('text');
    if (text) { e.preventDefault(); importText(text, { kind: 'paste' }); return; }
    const f = dt.files && dt.files[0];
    if (f) { e.preventDefault(); readFile(f); }
  });
  function readFile(f) {
    const r = new FileReader();
    r.onload = () => importText(String(r.result || ''), { kind: 'csv', name: f.name });
    r.onerror = () => toast('Could not read that file.');
    r.readAsText(f);
  }
  $('#csv-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) readFile(f); e.target.value = ''; });
  // drop a .csv file on the page (files only; blocks are moved with pointer events, not this)
  let dzT = 0;
  const hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); $('#dropzone').hidden = false; clearTimeout(dzT); dzT = setTimeout(() => { $('#dropzone').hidden = true; }, 400); });
  addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); $('#dropzone').hidden = true; const f = e.dataTransfer.files[0]; if (f) readFile(f); });

  // Copy as sheet: the copy event handler writes the tab-separated text into the event's clipboardData.
  // In film mode the app fires its own synthetic copy event with a fresh DataTransfer, so the Mac's clipboard is never touched.
  let pendingCopy = null;
  document.addEventListener('copy', (e) => {
    if (pendingCopy == null || !e.clipboardData) return;
    e.clipboardData.setData('text/plain', pendingCopy); e.preventDefault(); pendingCopy = null;
  });
  // one copy path for Copy as sheet and Copy reminder: the copy event handler above writes the text into the event's clipboardData
  function copyText(text) {
    let ok = false;
    pendingCopy = text;
    if (film) { const dt = new DataTransfer(); document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); window.__film.lastCopy = dt.getData('text/plain'); ok = window.__film.lastCopy === text; }
    else { try { ok = document.execCommand('copy'); } catch (err) { ok = false; } }
    pendingCopy = null;
    return ok;
  }
  function copyReminder(id) {
    const t = task(id), text = reminderText(t); if (!text) return null;
    if (copyText(text)) toast(`Reminder for ${firstName(t.owner)} copied`);
    else openModal('Copy reminder', `<p class="mtext">Select the text below and copy it.</p><label class="field"><span>Reminder</span><textarea readonly rows="3" id="copy-box">${esc(text)}</textarea></label>`, 'Done', () => null);
    return text;
  }
  function copySheet(anchor) {
    if (!hasData()) { toast('Nothing to copy yet. Paste a sheet first.'); return null; }
    const text = sheetText(), n = S().tasks.length;
    const ok = copyText(text);
    if (ok) showCopyCard(n, anchor);
    else openModal('Copy as sheet', `<p class="mtext">Select the text below and copy it, then paste it into your spreadsheet.</p><label class="field"><span>Your tasks</span><textarea readonly rows="9" id="copy-box">${esc(text)}</textarea></label>`, 'Done', () => null);
    return text;
  }
  let copyT = 0;
  function showCopyCard(n, anchor) {
    const c = $('#copy-card');
    c.innerHTML = `<span class="cc-ic">${icon('tick')}</span><span class="cc-t"><b>Copied ${plural(n, 'row')}.</b> Paste them into your sheet.</span>`;
    c.hidden = false; c.classList.remove('in'); void c.offsetWidth; c.classList.add('in');
    const a = anchor && anchor.isConnected && anchor.getBoundingClientRect().width ? anchor : $('#copy-sheet');
    const w = c.offsetWidth, h = c.offsetHeight;
    let left = (innerWidth - w) / 2, top = innerHeight - h - 24;
    if (a) { const r = a.getBoundingClientRect(); left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)); top = r.bottom + 10; if (top + h > innerHeight - 8) top = r.top - h - 10; }
    c.style.left = Math.round(left) + 'px'; c.style.top = Math.round(top) + 'px';
    clearTimeout(copyT); copyT = setTimeout(() => { c.hidden = true; }, film ? 3600 : 5000);
  }
  function hideCopyCard() { clearTimeout(copyT); $('#copy-card').hidden = true; }
  function setLimit(n) {
    n = Math.max(1, Math.min(12, Math.round(n)));
    if (n === limitOf()) return;
    const was = limitOf();
    withUndo(`Normal load: ${n} open tasks per person`, () => up((s) => { s.settings.limit = n; pushLog(s, { k: 'limit', from: was, to: n }); }, 'limit'));
  }
  function pasteForm() {
    openModal('Paste a new sheet', `<p class="mtext">Copy the rows in your spreadsheet (with the header row), click in the box and press ${MOD} V. The new sheet replaces the tasks here, and you can undo it.</p>
      <label class="field"><span>Your sheet</span><textarea id="paste-box" name="sheet" rows="8" placeholder="Task&#9;Owner&#9;Due&#9;Status" spellcheck="false"></textarea></label>`, `${icon('sheet')}Read the sheet`, (form) => {
      const v = form.sheet.value; if (!v.trim()) return 'Paste your sheet in the box first.';
      setTimeout(() => importText(v, { kind: 'paste' }), 0); return null;
    });
  }

  // ---------- drawer (project or person) ----------
  const drawer = { kind: null, id: null };
  let lastFocus = null;
  function openDrawer(kind, id) {
    closeMenu(); hidePop();
    if (!drawer.kind) lastFocus = document.activeElement;
    drawer.kind = kind; drawer.id = id;
    const d = $('#drawer');
    d.innerHTML = drawerHTML(); d._h = null;
    d.hidden = false; $('#scrim').hidden = false;
    d.classList.remove('in'); void d.offsetWidth; d.classList.add('in');
    $('#scrim').classList.remove('in'); void d.offsetWidth; $('#scrim').classList.add('in');
    d.setAttribute('tabindex', '-1'); d.focus({ preventScroll: true });
  }
  function closeDrawer() {
    if (!drawer.kind) return false;
    drawer.kind = null; drawer.id = null;
    $('#drawer').hidden = true; $('#scrim').hidden = true; $('#drawer').innerHTML = '';
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
    return true;
  }
  const taskLine = (t, showOwner) => { const d = dueWords(t); return `<li class="${isOpen(t) ? '' : 'done'}" data-id="${t.id}"><label><input type="checkbox" data-tick="${t.id}"${isOpen(t) ? '' : ' checked'} /><span class="cbox">${icon('tick', 'i')}</span><span class="tt">${esc(t.t)}</span></label>
    ${showOwner ? `<button class="own-btn" data-act="give-menu" data-id="${t.id}" aria-haspopup="menu" aria-expanded="false" aria-label="Give ${esc(t.t)} to someone">${av(t.owner, 'xs')}<span>${esc(t.owner || 'No owner')}</span>${icon('chev', 'i i-xs')}</button>` : `<button class="own-btn" data-act="give-menu" data-id="${t.id}" aria-haspopup="menu" aria-expanded="false">Give to…</button>`}
    <span class="due-w ${d.c}">${esc(d.w)}</span></li>`; };
  function drawerHTML() {
    const id = drawer.id;
    if (drawer.kind === 'project') {
      const T = S().tasks.filter((t) => t.project === id), d = T.filter((t) => !isOpen(t)).length, pc = T.length ? Math.round((d * 100) / T.length) : 0;
      return `<div class="dtop"><button class="dclose" data-act="close-drawer" aria-label="Close">${icon('x')}</button></div>
        <div class="dbody"><div class="dhead"><span class="pc-dot" style="--c:${id ? projColor(id) : 'var(--ink-3)'}"></span><h2 id="dr-title">${esc(id || 'No project')}</h2></div>
          <p class="dsub">${T.length ? `${d} of ${plural(T.length, 'task')} done` : 'No tasks yet'}</p><i class="pbar pc-bar"><i style="width:${pc}%"></i></i>
          <section class="dsec"><h3>Tasks</h3>${T.length ? `<ul class="tasks dtasks">${T.slice().sort((a, b) => (isOpen(b) - isOpen(a)) || byDue(a, b)).map((t) => taskLine(t, true)).join('')}</ul>` : '<p class="muted">No tasks yet. Add the first one below.</p>'}
            <form class="addtask2" data-form="add-task"><input name="t" type="text" placeholder="Add a task" aria-label="New task" maxlength="80" autocomplete="off" />
              <select name="owner" aria-label="Owner"><option value="">No owner</option>${S().people.map((p) => `<option>${esc(p)}</option>`).join('')}</select>
              <input name="due" type="date" aria-label="Due date" /><button class="btn btn-sm" aria-label="Add task">${icon('plus', 'i i-xs')}Add</button></form></section></div>
        <footer class="dfoot"><span class="muted">${T.length ? 'Changes show on Today at once' : ''}</span><button class="btn" data-act="close-drawer">Done</button></footer>`;
    }
    const ps = personStats(id), T = S().tasks.filter((t) => t.owner === id).sort((a, b) => (isOpen(b) - isOpen(a)) || (isLate(b) - isLate(a)) || byDue(a, b));
    return `<div class="dtop"><button class="dclose" data-act="close-drawer" aria-label="Close">${icon('x')}</button></div>
      <div class="dbody"><div class="pwho">${av(id, 'xl')}<div><h2 id="dr-title">${esc(id)}</h2>${isBusy(id) ? busyTag(id) : `<p>${plural(ps.all, 'task')} on the sheet</p>`}</div></div>
        <dl class="mc-s dstats"><div><dt>Open</dt><dd>${ps.open}</dd></div><div class="${ps.late ? 'late' : ''}"><dt>Late</dt><dd>${ps.late}</dd></div><div><dt>Done</dt><dd>${ps.done}</dd></div></dl>
        <section class="dsec"><h3>Tasks</h3>${T.length ? `<ul class="tasks dtasks">${T.map((t) => taskLine(t, false)).join('')}</ul>` : '<p class="muted">No tasks.</p>'}</section></div>
      <footer class="dfoot"><span></span><button class="btn" data-act="close-drawer">Done</button></footer>`;
  }
  function drawerRefresh() {
    if (drawer.kind === 'person' && !S().people.includes(drawer.id)) { closeDrawer(); return; }
    const d = $('#drawer'), body = $('.dbody', d), st = body ? body.scrollTop : 0;
    const focusAdd = document.activeElement && document.activeElement.closest('[data-form="add-task"]');
    d.innerHTML = drawerHTML();
    if (body) { const b2 = $('.dbody', d); if (b2) b2.scrollTop = st; }
    if (focusAdd) { const i = $('[data-form="add-task"] [name=t]', d); if (i) i.focus({ preventScroll: true }); }
  }

  // ---------- modal forms ----------
  function openModal(title, body, submitLabel, onSubmit, cls = '') {
    closeMenu(); hidePop();
    const w = $('#modal');
    if (w.hidden) lastFocus = document.activeElement;
    w.innerHTML = `<form class="modal glass ${cls}" role="dialog" aria-modal="true" aria-labelledby="mt" novalidate>
      <header><h2 id="mt">${title}</h2><button type="button" class="icon-ghost" data-act="close-modal" aria-label="Close">${icon('x')}</button></header>
      <div class="mbody">${body}</div>
      <p class="merr" role="alert" hidden></p>
      <footer><button type="button" class="ghost ghost-lg" data-act="close-modal">Cancel</button><button type="submit" class="btn">${submitLabel}</button></footer></form>`;
    w.hidden = false; w.classList.remove('in'); void w.offsetWidth; w.classList.add('in');
    const form = $('form', w);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = onSubmit(form);
      if (err) { const p = $('.merr', form); p.textContent = err; p.hidden = false; return; }
      closeModal();
    });
    const f = $('textarea, input[type=text], select', form); if (f) f.focus({ preventScroll: true });
  }
  function closeModal() { const w = $('#modal'); if (w.hidden) return false; w.hidden = true; w.innerHTML = ''; if (lastFocus && lastFocus.isConnected && !drawer.kind) lastFocus.focus({ preventScroll: true }); return true; }
  function newProjectForm() {
    openModal('New project', `<label class="field"><span>Project name</span><input name="name" type="text" maxlength="40" placeholder="For example: Spring sale" autocomplete="off" required /></label><p class="mtext">It starts with no tasks. Add them in the project, or paste a new sheet.</p>`,
      `${icon('plus')}Create project`, (form) => {
        const name = form.name.value.trim();
        if (!name) { form.name.focus(); return 'Give the project a name.'; }
        if (S().projects.some((p) => p.toLowerCase() === name.toLowerCase())) return 'There is already a project with that name.';
        withUndo(`Created ${name}`, () => up((s) => { s.projects.push(name); pushLog(s, { k: 'project', name }); }, 'create'));
        setTimeout(() => { if (current !== 4) goto(4); openDrawer('project', name); }, 0);
        return null;
      });
  }
  function confirmClear() {
    openModal('Clear all data?', `<p class="mtext">This removes the tasks, people and projects from this browser. Your spreadsheet is not touched. You can undo it right after.</p>`, `${icon('trash')}Clear all data`, () => {
      const snap = window.Store.snapshot(); stay.clear();
      window.Store.clear();
      up((s) => { pushLog(s, { k: 'clear', rows: snap.tasks.length }); }, 'clear');
      toast('All data cleared', () => window.Store.restore(snap, 'undo'));
      return null;
    });
  }

  // ---------- command palette: tasks, people and projects from the sheet ----------
  let palItems = [], palIdx = 0;
  function palSource() {
    const st = S();
    const pages = ['Today', 'Overview', 'Analytics', 'Projects', 'Team', 'Inbox', 'Settings'].map((n, i) => ({ g: 'Pages', label: n, hint: String(i + 1), icon: ['grid', 'pie', 'chart', 'folder', 'users', 'inbox', 'settings'][i], run: () => goto(i + 1) }));
    const tasks = st.tasks.map((t) => ({ g: 'Tasks', label: t.t, hint: [t.owner, t.due ? shortDate(t.due) : ''].filter(Boolean).join(' · '), icon: isOpen(t) ? 'list' : 'check', run: () => showTask(t.id) }));
    const people = st.people.map((p) => ({ g: 'People', label: p, hint: `${personStats(p).open} open`, av: p, run: () => { goto(5); openDrawer('person', p); } }));
    const projects = st.projects.map((p) => ({ g: 'Projects', label: p, hint: `${st.tasks.filter((t) => t.project === p && !isOpen(t)).length}/${st.tasks.filter((t) => t.project === p).length} done`, icon: 'folder', run: () => { goto(4); openDrawer('project', p); } }));
    const actions = [
      { g: 'Actions', label: 'Paste new sheet', icon: 'paste', run: pasteForm },
      { g: 'Actions', label: 'Upload a CSV', icon: 'upload', run: () => $('#csv-file').click() },
      { g: 'Actions', label: 'Copy as sheet', icon: 'copy', run: copySheet },
      { g: 'Actions', label: 'Load the sample sheet', icon: 'sheet', run: () => loadSample() },
      { g: 'Actions', label: 'New project', icon: 'plus', run: newProjectForm },
    ];
    return { pages, tasks, people, projects, actions };
  }
  function palFilter(q) {
    const src = palSource(); q = q.trim().toLowerCase();
    if (!q) return [...src.pages, ...src.actions.slice(0, 2)];
    const all = [...src.tasks, ...src.people, ...src.projects, ...src.pages, ...src.actions];
    const score = (it) => { const l = it.label.toLowerCase(); if (l.startsWith(q)) return 0; if (l.split(/\s+/).some((w) => w.startsWith(q))) return 1; if (l.includes(q)) return 2; if ((it.hint || '').toLowerCase().includes(q)) return 3; return 9; };
    return all.map((it, i) => ({ it, s: score(it), i })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, 9).map((x) => x.it);
  }
  function palRender() {
    const q = $('#pal-q').value; palItems = palFilter(q); palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
    let g = '', html = '';
    palItems.forEach((it, i) => {
      if (it.g !== g) { g = it.g; html += `<li class="pal-g" role="presentation">${g}</li>`; }
      const ql = q.trim().toLowerCase(), at = ql ? it.label.toLowerCase().indexOf(ql) : -1;
      const shown = at >= 0 ? `${esc(it.label.slice(0, at))}<mark>${esc(it.label.slice(at, at + ql.length))}</mark>${esc(it.label.slice(at + ql.length))}` : esc(it.label);
      html += `<li role="option" id="pal-${i}" class="pal-i${i === palIdx ? ' on' : ''}" aria-selected="${i === palIdx}" data-pi="${i}">${it.av ? av(it.av, 'sm') : `<span class="pal-ic">${icon(it.icon)}</span>`}<span class="pal-l">${shown}</span>${it.hint ? `<span class="pal-h">${esc(it.hint)}</span>` : ''}${i === palIdx ? `<span class="pal-enter">${icon('enter', 'i i-xs')}</span>` : ''}</li>`;
    });
    $('#pal-list').innerHTML = html || `<li class="pal-none">Nothing found for “${esc(q)}”</li>`;
    $('#pal-q').setAttribute('aria-activedescendant', palItems.length ? 'pal-' + palIdx : '');
  }
  function openPalette() {
    closeMenu(); closeModal(); hidePop();
    const w = $('#palette'); if (!w.hidden) return;
    lastFocus = document.activeElement;
    w.hidden = false; w.classList.remove('in'); void w.offsetWidth; w.classList.add('in');
    $('#pal-q').value = ''; palIdx = 0; palRender(); $('#pal-q').focus({ preventScroll: true });
  }
  function closePalette() { const w = $('#palette'); if (w.hidden) return false; w.hidden = true; return true; }
  function palRun(i) { const it = palItems[i]; if (!it) return; closePalette(); it.run(); }
  $('#pal-q').addEventListener('input', () => { palIdx = 0; palRender(); });
  $('#pal-q').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = (palIdx + 1) % Math.max(1, palItems.length); palRender(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = (palIdx - 1 + palItems.length) % Math.max(1, palItems.length); palRender(); }
    else if (e.key === 'Enter') { e.preventDefault(); palRun(palIdx); }
  });
  $('#pal-list').addEventListener('click', (e) => { const li = e.target.closest('[data-pi]'); if (li) palRun(+li.dataset.pi); });
  $('#pal-list').addEventListener('pointermove', (e) => { const li = e.target.closest('[data-pi]'); if (li && +li.dataset.pi !== palIdx) { palIdx = +li.dataset.pi; palRender(); } });
  $('#palette').addEventListener('pointerdown', (e) => { if (e.target.id === 'palette') closePalette(); });
  // show one task on Today: pick the list it is in, then light up its row
  function showTask(id) {
    const t = task(id); if (!t) return;
    const f = !isOpen(t) ? 'done' : isLate(t) ? 'late' : isWeek(t) ? 'week' : 'open';
    goto(1); if (S().ui.filter !== f) { swapList = true; up((s) => { s.ui.filter = f; }, 'filter'); swapList = false; }
    const row = $(`.trow[data-id="${id}"]`);
    if (row) { row.scrollIntoView({ block: 'nearest' }); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
  }

  // ================= one click handler for every [data-act] =================
  const ACT = {
    'filter': (b) => { const k = b.dataset.k; if (S().ui.filter === k) return; swapList = true; up((s) => { s.ui.filter = k; }, 'filter'); swapList = false; stay.clear(); },
    'src': (b) => { if (!$('#pop').hidden && pop.kind === 'src' && pop.pinned) hidePop(); else showPop('src', null, b, true); },
    'give-menu': (b) => giveMenu(b, b.dataset.id),
    'mark-done': (b) => { const id = b.dataset.id; hidePop(); tickTask(id, true); },
    'paste-new': pasteForm,
    'copy-sheet': (b) => copySheet(b),
    'limit': (b) => { const L = limitOf(); openMenu(b, [2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `${n} open tasks`, value: n, hint: n === L ? 'now' : '' })), (n) => setLimit(n)); },
    'limit-step': (b) => setLimit(limitOf() + +b.dataset.v),
    'upload': () => $('#csv-file').click(),
    'sample': () => loadSample(),
    'goto-today': () => goto(1),
    'clear': confirmClear,
    'new-project': newProjectForm,
    'open-project': (b) => { if (b.dataset.nav && current !== 4) goto(4); openDrawer('project', b.dataset.id); },
    'open-person': (b) => { if (!b.dataset.stay && current !== 5) goto(5); openDrawer('person', b.dataset.id); },
    'close-drawer': () => closeDrawer(),
    'theme': (b) => up((s) => { s.settings.theme = b.dataset.v; }, 'theme'),
    'accent': (b) => up((s) => { s.settings.accent = b.dataset.v; }, 'accent'),
    'density': (b) => up((s) => { s.settings.density = b.dataset.v; }, 'density'),
    'close-modal': () => closeModal(),
    // v6: range toggles, Inbox and the calendar
    'range': (b) => { const key = b.dataset.pg === 'an' ? 'anRange' : 'ovRange'; if (S().ui[key] === b.dataset.v) return; rangeAnim = true; up((s) => { s.ui[key] = b.dataset.v; }, 'range'); rangeAnim = false; },
    'inbox-tab': (b) => up((s) => { s.ui.inboxTab = b.dataset.v; }, 'inbox'),
    'open-item': (b) => up((s) => { s.ui.inboxOpen = b.dataset.id; s.read[b.dataset.id] = 1; const k = Object.keys(s.read); if (k.length > 400) k.slice(0, k.length - 400).forEach((x) => delete s.read[x]); }, 'read'),
    'read-all': () => { const it = inboxItems().filter((x) => !isRead(x)); if (!it.length) return; up((s) => { it.forEach((x) => { s.read[x.id] = 1; }); }, 'read'); toast(`${plural(it.length, 'item')} marked read`); },
    'remind': (b) => copyReminder(b.dataset.id),
    'cal-day': (b) => up((s) => { s.ui.calSel = s.ui.calSel === b.dataset.v ? null : b.dataset.v; }, 'cal'),
    'cal-clear': () => up((s) => { s.ui.calSel = null; }, 'cal'),
    'cal-month': (b) => up((s) => { const mo = /^\d{4}-\d{2}$/.test(s.ui.calMonth || '') ? s.ui.calMonth : TODAY.slice(0, 7); const [y, m] = mo.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + +b.dataset.v, 1)); s.ui.calMonth = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; s.ui.calSel = null; }, 'cal'),
  };
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('.nav [data-go]');
    if (nav) { e.preventDefault(); closeAll(); goto(+nav.dataset.go); return; }
    const blk = e.target.closest('.blk');
    if (blk) { if (suppressClick) return; const same = pop.kind === 'task' && pop.id === blk.dataset.id && pop.pinned && !$('#pop').hidden; if (same) hidePop(); else showPop('task', blk.dataset.id, blk, true); return; }
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled && ACT[b.dataset.act]) { e.preventDefault(); ACT[b.dataset.act](b, e); }
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target.closest && e.target.closest('[role="button"][data-act]');
    if (t && (e.key === 'Enter' || e.key === ' ') && e.target === t) { e.preventDefault(); t.click(); }
  });
  document.addEventListener('change', (e) => { const c = e.target.closest('[data-tick]'); if (c) tickTask(c.dataset.tick, c.checked); });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-form="add-task"]'); if (!f) return;
    e.preventDefault();
    const v = f.t.value.trim(); if (!v) { f.t.focus(); return; }
    const proj = drawer.kind === 'project' ? drawer.id : '', owner = f.owner.value, due = f.due.value || null;
    const nid = nextId();
    up((s) => { s.tasks.push({ id: nid, t: v, project: proj, owner, due, status: 'todo' }); if (proj && !s.projects.includes(proj)) s.projects.push(proj); pushLog(s, { k: 'task', tid: nid, task: v, project: proj, owner }); }, 'task-add');
    toast(`Added ${v}`);
  });
  $('#scrim').addEventListener('click', closeDrawer);
  $('#open-palette').addEventListener('click', openPalette);
  document.addEventListener('pointerdown', (e) => {
    if (!$('#menu').hidden && !e.target.closest('#menu') && !e.target.closest('[aria-haspopup="menu"]')) closeMenu();
    if (!$('#pop').hidden && !e.target.closest('#pop') && !e.target.closest('#menu') && !(pop.anchor && pop.anchor.contains(e.target))) hidePop();
    if (!$('#modal').hidden && e.target.id === 'modal') closeModal();
  });
  function closeAll() { closeMenu(); hidePop(); closeModal(); closePalette(); closeDrawer(); hideCopyCard(); }
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if ($('#palette').hidden) openPalette(); else closePalette(); return; }
    if (e.key === 'Escape') {
      if (drag) { dragEnd(null, true); e.preventDefault(); return; }
      if (closePalette() || closeMenu() || hidePop() || closeModal() || closeDrawer()) e.preventDefault();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (!$('#modal').hidden || !$('#palette').hidden) return;
    if (e.key >= '1' && e.key <= String(NPAGES)) { closeAll(); goto(+e.key); }
  });

  // ---------- film cursor: a drawn arrow that follows real pointer events, and a click ring ----------
  if (film) {
    const cur = $('#fcur');
    addEventListener('pointermove', (e) => { cur.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; cur.classList.add('on'); }, true);
    addEventListener('pointerdown', (e) => {
      cur.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; cur.classList.add('on', 'press');
      const r = document.createElement('span'); r.className = 'fring'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(() => r.remove(), 400);
    }, true);
    addEventListener('pointerup', () => cur.classList.remove('press'), true);
  }

  // ---------- start ----------
  window.Store.on(refresh);
  addEventListener('resize', () => { movePill(current, true); if (!$('#pop').hidden) placePop(); });
  // outside film mode the relative times ("4 min ago") move on every 30 s on the pages that show them
  if (!film) setInterval(() => { if (!current || !S().source) return; setHTML($('#subtitle'), PAGES[current].sub()); if (current === 2 || current === 6) refresh('clock'); }, 30000);
  applySettings(); sidebar();
  render(Math.max(1, names.indexOf(location.hash.slice(1)) + 1), { still: film });

  function counts() {
    const s = stats(), people = {};
    S().people.forEach((p) => { const ps = personStats(p); people[p] = { open: ps.open, late: ps.late, done: ps.done, busy: isBusy(p), chip: loadChip(ps.open).w }; });
    return { ...s, limit: limitOf(), summary: hasData() ? summaryText() : '', people };
  }
  // C1-C5: the parts of Today the reel zooms on (css px). box = the union of the elements; cam = the 4:3 box around it (12 px margin).
  function unionBox(sels) {
    let u = null;
    sels.forEach((sel) => $$(sel).forEach((el) => { if (el.hidden) return; const b = el.getBoundingClientRect(); if (!b.width && !b.height) return;
      u = u ? { l: Math.min(u.l, b.left), t: Math.min(u.t, b.top), r: Math.max(u.r, b.right), b: Math.max(u.b, b.bottom) } : { l: b.left, t: b.top, r: b.right, b: b.bottom }; }));
    if (!u) return null;
    const box = { x: Math.round(u.l), y: Math.round(u.t), w: Math.round(u.r - u.l), h: Math.round(u.b - u.t) };
    const W = Math.round(Math.max(box.w + 24, ((box.h + 24) * 4) / 3)), H = Math.round((W * 3) / 4);
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const x = Math.round(Math.max(0, Math.min(innerWidth - W, cx - W / 2))), y = Math.round(Math.max(0, Math.min(innerHeight - H, cy - H / 2)));
    return { ...box, cam: { x, y, w: W, h: H } };
  }
  const BOXES = {
    C1: ['.scard[data-k="late"]', '.tl-h', '.tlist .trow:nth-child(-n+3)'],
    C2: ['.scard[data-k="done"]', '.scard[data-k="late"]', '.tlist .trow:nth-child(-n+3)'],
    C3: ['.who'],
    C4: ['#src-chip', '#pop.pop-src'],
    C5: ['#copy-sheet', '#copy-card'],
  };
  const sampleTasks = () => buildData(D.sampleRows.map((r) => r.slice()), matchHeaders(D.sampleRows[0]), true).tasks;
  window.Sheet = { parseTable, matchHeaders, parseDate, parseStatus, sheetText };
  window.__film = {
    today: TODAY,
    pages: NPAGES,
    pageNames: names.slice(),
    get buildMs() { return planFor(hasData() ? S().tasks : sampleTasks()).end; }, // the whole paste build, ms after the paste event
    hoverCards: true, // set false to stop hover cards on segments and the source chip (clicks still open them)
    sampleTSV: D.sampleTSV,
    lastCopy: null,
    buildLog: [], // filled during a build: when each done task ticked into the ring (ms after the paste)
    goto: (n) => { closeAll(); return goto(n); }, // a number 1-7 or a name: 'today', 'overview', 'analytics', 'projects', 'team', 'inbox', 'settings'
    get page() { return current; },
    // reset('empty' | 'sample' | 'afterDrag' | 'final'), always with the limit at 4:
    // 'sample' = the sheet just pasted (list: Due this week); 'afterDrag' = Banner designs given to Ananya (list: Late);
    // 'final' = also Product photos done (list: Late).
    reset(kind = 'sample') {
      closeAll(); stay.clear(); landed = null; hideCopyCard(); buildTimers.forEach(clearTimeout); buildTimers = [];
      window.Store.clear();
      up((s) => { s.settings.limit = 4; }, 'film');
      if (location.hash !== '#today') history.replaceState(null, '', '#today');
      if (kind !== 'empty') {
        loadSample({ kind: 'paste', quiet: true, still: true });
        if (kind === 'final' || kind === 'afterDrag') {
          up((s) => { const b = s.tasks.find((t) => t.t === 'Banner designs'); if (b) b.owner = 'Ananya'; if (kind === 'final') { const p = s.tasks.find((t) => t.t === 'Product photos'); if (p) p.status = 'done'; } s.ui.filter = 'late'; }, 'film');
        }
        // the log the reel shows: the paste at 9:02, the give at 9:04, the tick at 9:05 (Mon 7 Dec 2026), newest first
        up((s) => {
          const at = (h, m) => new Date(2026, 11, 7, h, m).getTime(), id = (n) => (s.tasks.find((t) => t.t === n) || {}).id || null;
          const L = [{ id: 'f1', at: at(9, 2), k: 'paste', src: 'paste', name: '', rows: s.tasks.length, people: s.people.length, projects: s.projects.length }];
          if (kind === 'afterDrag' || kind === 'final') L.unshift({ id: 'f2', at: at(9, 4), k: 'give', tid: id('Banner designs'), task: 'Banner designs', from: 'Kabir', to: 'Ananya' });
          if (kind === 'final') L.unshift({ id: 'f3', at: at(9, 5), k: 'tick', tid: id('Product photos'), task: 'Product photos', owner: 'Zoya' });
          s.log = L;
        }, 'film');
      } else up((s) => { s.log = []; }, 'film');
      up((s) => { s.read = {}; Object.assign(s.ui, { ovRange: 'all', anRange: 'all', inboxTab: 'all', inboxOpen: null, calMonth: null, calSel: null }); }, 'film');
      ringShown = null;
      render(1, { still: true }); $$('#toasts .toast').forEach((t) => t.remove());
      return counts();
    },
    // fire a synthetic paste event (a DataTransfer carrying text/plain) at the app, the same path as a real ⌘V
    paste(text) {
      const dt = new DataTransfer(); dt.setData('text/plain', text == null ? D.sampleTSV : text);
      (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return S().tasks.length;
    },
    // for each sheet row: row (sheet row number, the header is row 1), task, owner, status, lands ('bar' or 'ring'),
    // selector (its segment, or '#ring'), color (its pill colour), at (ms after the paste event). Uses the sample if no sheet is in.
    buildPlan: () => planFor(hasData() ? S().tasks : sampleTasks()).items.map(({ id, ...x }) => ({ ...x, id })),
    buildTimes: () => { const p = planFor(hasData() ? S().tasks : sampleTasks()); return { first: p.first, step: p.step, countsAt: p.countsAt, numbersAt: p.numbersAt, listAt: p.listAt, summaryAt: p.summaryAt, end: p.end }; },
    theme(t) { if (t) up((s) => { s.settings.theme = t; }, 'theme'); return themeOf(); },
    // accent('orange' | 'teal' | 'indigo' | 'rose' | 'lime')
    accent(a) { if (a && ACCENTS.some((x) => x[0] === a)) up((s) => { s.settings.accent = a; }, 'accent'); return S().settings.accent; },
    inbox: () => inboxItems().map((x) => ({ id: x.id, kind: x.kind, tab: x.tab, title: x.title, read: isRead(x) })),
    get log() { return S().log.map((e) => ({ ...e, text: logText(e) })); },
    limit(n) { if (n) up((s) => { s.settings.limit = Math.max(1, Math.min(12, n | 0)); }, 'limit'); return limitOf(); },
    boxes() { const o = {}; Object.keys(BOXES).forEach((k) => { o[k] = unionBox(BOXES[k]); }); return o; },
    copySheet: () => copySheet($('#copy-sheet')),
    sheetText,
    counts,
    get state() { return window.Store.snapshot(); },
  };
})();
