// One small store for everything the app keeps. It lives in localStorage under its own key.
// The key (atrium.sheet.v4) is kept from the sheet version so saved sheets still open; it is never shown on screen.
// Data saved by the old demo (atrium.state.v2) is never read.
// v6 adds: log (the app's own record of what you did, newest first, at most 50) and read (Inbox items you have opened).
// Older saved data without them gets log [] and read {}.
// update(fn, tag) changes the state, saves it and tells every listener what changed.
(function () {
  'use strict';
  const KEY = 'atrium.sheet.v4';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const UI = { filter: 'week', ovRange: 'all', anRange: 'all', inboxTab: 'all', inboxOpen: null, calMonth: null, calSel: null };
  const blank = () => ({ v: 4, settings: clone(window.DASH_DATA.settings), source: null, tasks: [], people: [], projects: [], ui: clone(UI), log: [], read: {} });
  const fix = (s) => {
    if (!Array.isArray(s.log)) s.log = [];
    if (!s.read || typeof s.read !== 'object' || Array.isArray(s.read)) s.read = {};
    s.ui = Object.assign(clone(UI), s.ui || {});
    return s;
  };
  let state = null;
  try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { state = null; }
  if (!state || state.v !== 4 || !Array.isArray(state.tasks)) state = blank();
  fix(state);
  const subs = new Set();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode: keep it in memory */ } };
  const emit = (tag) => subs.forEach((f) => f(tag || 'all'));
  save();
  window.Store = {
    KEY,
    get s() { return state; },
    blank,
    update(fn, tag) { fn(state); save(); emit(tag); },
    snapshot() { return clone(state); },
    restore(snap, tag) { state = fix(clone(snap)); save(); emit(tag || 'all'); },
    // clear keeps the settings and the log (the clear itself is logged by the app); the Inbox read marks go with the tasks
    clear() { const st = state.settings, lg = state.log; state = blank(); state.settings = st; state.log = lg; save(); emit('clear'); },
    on(f) { subs.add(f); return () => subs.delete(f); },
  };
})();
