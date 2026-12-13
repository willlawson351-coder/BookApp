// The library document and every change to it (STRATEGY §4, §7.3).
// One JSON document, saved on the device; each record carries updatedAt so two devices can merge.
import { today as todayFn, isValidDate, diffDays } from './dates.js';
import { spreadPages, assignGenreColors, pagesDone } from './calc.js';
import { cleanWord, cleanCategory, MAX_POS, MAX_DEFS } from './dictionary.js';

export const SCHEMA = 1;
const KEY = 'bookapp:library:v1';

export function emptyLibrary() {
  return {
    schema: SCHEMA,
    books: {},
    listOrder: [],
    listOrderUpdatedAt: 0,
    log: {},
    goals: {},
    words: {},
    settings: { dailyTarget: 30, targetOverrides: {}, weekStartsOn: 1, tagColors: {}, updatedAt: 0 },
    deleted: {},
    updatedAt: 0,
  };
}

let counter = 0;
export function newId(prefix = '') {
  counter = (counter + 1) % 1296;
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + counter.toString(36);
}

/** Fill in anything missing so older or hand-edited documents still work. */
export function normalise(raw) {
  const base = emptyLibrary();
  if (!raw || typeof raw !== 'object') return base;
  const lib = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings || {}) },
  };
  for (const k of ['books', 'log', 'goals', 'words', 'deleted']) if (!lib[k] || typeof lib[k] !== 'object' || Array.isArray(lib[k])) lib[k] = {};
  if (!Array.isArray(lib.listOrder)) lib.listOrder = [];
  if (!lib.settings.targetOverrides || typeof lib.settings.targetOverrides !== 'object') lib.settings.targetOverrides = {};
  if (!lib.settings.tagColors || typeof lib.settings.tagColors !== 'object') lib.settings.tagColors = {};
  const t = Number(lib.settings.dailyTarget);
  lib.settings.dailyTarget = Number.isFinite(t) && t >= 0 ? Math.round(t) : 30;
  lib.settings.weekStartsOn = lib.settings.weekStartsOn === 0 ? 0 : 1;
  for (const [id, b] of Object.entries(lib.books)) {
    if (!b || typeof b !== 'object' || !b.title) { delete lib.books[id]; continue; }
    b.id = id;
    b.pages = Math.max(1, Math.round(Number(b.pages) || 1));
    b.tags = Array.isArray(b.tags) ? b.tags.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : [];
    if (!['list', 'reading', 'finished', 'abandoned'].includes(b.status)) b.status = 'list';
    b.currentPage = Math.max(0, Math.min(b.pages, Math.round(Number(b.currentPage) || 0)));
    if (b.status === 'finished') { b.currentPage = b.pages; if (!isValidDate(b.finishedAt)) b.finishedAt = null; }
    b.addedAt = Number(b.addedAt) || 0;
    b.updatedAt = Number(b.updatedAt) || 0;
  }
  for (const [id, e] of Object.entries(lib.log)) {
    // pages only count for books that still exist (a delete on another device removes them too)
    if (!e || !isValidDate(e.date) || !Number.isFinite(Number(e.pages)) || !lib.books[e.bookId]) { delete lib.log[id]; continue; }
    e.id = id;
    e.pages = Math.round(Number(e.pages));
    e.updatedAt = Number(e.updatedAt) || 0;
  }
  for (const [id, g] of Object.entries(lib.goals)) {
    if (!g || !isValidDate(g.start) || !isValidDate(g.end)) { delete lib.goals[id]; continue; }
    g.id = id;
    g.bookIds = Array.isArray(g.bookIds) ? g.bookIds.filter((b) => lib.books[b]) : [];
    g.updatedAt = Number(g.updatedAt) || 0;
  }
  normaliseWords(lib);
  markEstimates(lib);
  // the list holds exactly the list-status books, in order, once each
  const seen = new Set();
  lib.listOrder = lib.listOrder.filter((id) => lib.books[id] && lib.books[id].status === 'list' && !seen.has(id) && seen.add(id));
  for (const b of Object.values(lib.books).sort((a, c) => a.addedAt - c.addedAt)) {
    if (b.status === 'list' && !seen.has(b.id)) { lib.listOrder.push(b.id); seen.add(b.id); }
  }
  lib.schema = SCHEMA;
  return lib;
}

/**
 * Kept words (STRATEGY §8.13): tidy each one, drop sightings of books that are gone, and fold two
 * records of the same word (kept on two devices before they synced) into one. The fold is the same
 * on every device: the earliest kept record stays, the other gets a tombstone as new as itself.
 */
function normaliseWords(lib) {
  const byText = new Map();
  for (const [id, w] of Object.entries(lib.words)) {
    const text = w && cleanWord(w.word);
    if (!text) { delete lib.words[id]; continue; }
    w.id = id;
    w.word = text;
    w.phonetic = typeof w.phonetic === 'string' ? w.phonetic.slice(0, 80) : '';
    w.meanings = (Array.isArray(w.meanings) ? w.meanings : [])
      .filter((m) => m && typeof m.pos === 'string' && Array.isArray(m.defs))
      .map((m) => ({ pos: m.pos.slice(0, 30), defs: m.defs.filter((d) => typeof d === 'string' && d.trim()).map((d) => d.slice(0, 600)).slice(0, MAX_DEFS) }))
      .filter((m) => m.defs.length).slice(0, MAX_POS);
    w.category = cleanCategory(w.category);
    const seen = new Set();
    w.sightings = (Array.isArray(w.sightings) ? w.sightings : []).filter((x) => x && lib.books[x.bookId] && !seen.has(x.bookId) && seen.add(x.bookId))
      .map((x) => ({ bookId: x.bookId, page: Number.isFinite(Number(x.page)) && x.page !== null && x.page !== '' ? Math.max(0, Math.round(Number(x.page))) : null, date: isValidDate(x.date) ? x.date : null }));
    w.addedAt = Number(w.addedAt) || 0;
    w.updatedAt = Number(w.updatedAt) || 0;
    if (!byText.has(text)) byText.set(text, []);
    byText.get(text).push(w);
  }
  for (const group of byText.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1));
    const [keep, ...others] = group;
    const newest = [...group].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    for (const o of others) {
      for (const x of o.sightings) if (!keep.sightings.some((k) => k.bookId === x.bookId)) keep.sightings.push(x);
      if (!keep.meanings.length && o.meanings.length) { keep.meanings = o.meanings; keep.phonetic = o.phonetic; }
      delete lib.words[o.id];
      lib.deleted[o.id] = Math.max(lib.deleted[o.id] || 0, o.updatedAt);
    }
    if (newest.category) keep.category = newest.category;
    keep.updatedAt = Math.max(...group.map((w) => w.updatedAt));
  }
}

/**
 * Past reads added before estimates were marked: their spread entries were all written at the same
 * moment, on consecutive days, with near-equal pages (or all pages on one day as the book was added).
 * Real reading never looks like that, so those entries are marked as estimates.
 */
function markEstimates(lib) {
  const byBook = new Map();
  for (const e of Object.values(lib.log)) {
    const b = lib.books[e.bookId];
    // spread entries are written in the same instant the finished book is added
    if (e.est || !b || b.status !== 'finished' || Math.abs((e.updatedAt || 0) - (b.addedAt || 0)) > 5000) continue;
    if (!byBook.has(b.id)) byBook.set(b.id, []);
    byBook.get(b.id).push(e);
  }
  for (const [id, g] of byBook) {
    const b = lib.books[id];
    if (g.length === 1) {
      if (g[0].pages === b.pages && !b.startedAt) g[0].est = true;
      continue;
    }
    const days = g.map((e) => e.date).sort();
    const pages = g.map((e) => e.pages);
    let consecutive = true;
    for (let i = 1; i < days.length; i++) if (diffDays(days[i - 1], days[i]) !== 1) consecutive = false;
    if (consecutive && Math.max(...pages) - Math.min(...pages) <= 1) for (const e of g) e.est = true;
  }
}

/** Merge two copies of the library: newest record wins, deletions travel as tombstones. */
export function merge(a, b) {
  a = normalise(a); b = normalise(b);
  const out = emptyLibrary();
  out.deleted = { ...a.deleted };
  for (const [id, t] of Object.entries(b.deleted)) out.deleted[id] = Math.max(out.deleted[id] || 0, t);
  for (const k of ['books', 'log', 'goals', 'words']) {
    const ids = new Set([...Object.keys(a[k]), ...Object.keys(b[k])]);
    for (const id of ids) {
      const x = a[k][id], y = b[k][id];
      const pick = !x ? y : !y ? x : (y.updatedAt > x.updatedAt ? y : x);
      if (out.deleted[id] !== undefined && out.deleted[id] >= (pick.updatedAt || 0)) continue;
      out[k][id] = JSON.parse(JSON.stringify(pick));
    }
  }
  const newerOrder = b.listOrderUpdatedAt > a.listOrderUpdatedAt ? b : a;
  out.listOrder = [...newerOrder.listOrder];
  out.listOrderUpdatedAt = Math.max(a.listOrderUpdatedAt, b.listOrderUpdatedAt);
  const newerSettings = b.settings.updatedAt > a.settings.updatedAt ? b : a;
  const olderSettings = newerSettings === a ? b : a;
  out.settings = JSON.parse(JSON.stringify(newerSettings.settings));
  out.settings.tagColors = { ...olderSettings.settings.tagColors, ...newerSettings.settings.tagColors };
  out.updatedAt = Math.max(a.updatedAt, b.updatedAt);
  return normalise(out);
}

/** Two libraries hold the same data (ignoring top-level timestamps). */
export function sameData(a, b) {
  const strip = (l) => JSON.stringify({ ...l, updatedAt: 0 });
  return strip(normalise(a)) === strip(normalise(b));
}

// ---------------------------------------------------------------------------
// Store: holds the library, saves it, tells the UI when it changes.
// ---------------------------------------------------------------------------
export function createStore({ storage = globalThis.localStorage, now = () => Date.now(), today = () => todayFn() } = {}) {
  let lib = load();
  const listeners = new Set();

  function load() {
    let raw = null;
    try {
      raw = storage && storage.getItem(KEY);
      return raw ? normalise(JSON.parse(raw)) : emptyLibrary();
    } catch {
      // keep the unreadable copy aside rather than overwrite it on the next save
      try { if (raw) storage.setItem(`${KEY}:unreadable:${now()}`, raw); } catch { /* storage full */ }
      return emptyLibrary();
    }
  }

  function save() {
    try { storage && storage.setItem(KEY, JSON.stringify(lib)); } catch (e) { console.warn('Could not save', e); }
  }

  function commit(reason) {
    lib.updatedAt = now();
    lib.settings.tagColors = assignGenreColors(Object.values(lib.books), lib.settings.tagColors);
    save();
    for (const fn of listeners) fn(lib, reason);
  }

  const touch = (rec) => { rec.updatedAt = now(); return rec; };
  const touchList = () => { lib.listOrderUpdatedAt = now(); };
  const touchSettings = () => { lib.settings.updatedAt = now(); };

  function addLog(bookId, date, pages, est = false) {
    if (!pages) return;
    const id = newId('l');
    lib.log[id] = touch(est ? { id, date, bookId, pages, est: true } : { id, date, bookId, pages });
  }

  function removeFromList(id) {
    const i = lib.listOrder.indexOf(id);
    if (i >= 0) { lib.listOrder.splice(i, 1); touchList(); }
  }

  const api = {
    get: () => lib,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    today,

    // ---- books ----
    addBook(input) {
      const id = newId('b');
      const t = today();
      const pages = Math.max(1, Math.round(Number(input.pages) || 1));
      const status = ['list', 'reading', 'finished'].includes(input.status) ? input.status : 'list';
      const b = touch({
        id,
        title: String(input.title || '').trim() || 'Untitled',
        author: String(input.author || '').trim(),
        pages,
        tags: (input.tags || []).map((x) => String(x).trim()).filter(Boolean),
        status,
        currentPage: 0,
        addedAt: now(),
        startedAt: null,
        finishedAt: null,
        rating: input.rating ? Math.max(0, Math.min(5, Math.round(input.rating))) : 0,
        notes: String(input.notes || ''),
        coverUrl: input.coverUrl || '',
        isbn: input.isbn || '',
      });
      lib.books[id] = b;
      if (status === 'list') {
        if (input.position === 'top') lib.listOrder.unshift(id); else lib.listOrder.push(id);
        touchList();
      } else if (status === 'reading') {
        b.startedAt = isValidDate(input.startedAt) ? input.startedAt : t;
        const cp = Math.max(0, Math.min(pages, Math.round(Number(input.currentPage) || 0)));
        if (cp) { b.currentPage = cp; addLog(id, b.startedAt, cp); }
      } else {
        b.finishedAt = isValidDate(input.finishedAt) ? input.finishedAt : t;
        b.startedAt = isValidDate(input.startedAt) && input.startedAt <= b.finishedAt ? input.startedAt : null;
        b.currentPage = pages;
        // a past read: its pages are spread over the dates as estimates (count in totals, not streaks)
        for (const s of spreadPages(pages, b.startedAt, b.finishedAt)) addLog(id, s.date, s.pages, true);
      }
      commit('add-book');
      return id;
    },

    updateBook(id, patch) {
      const b = lib.books[id];
      if (!b) return;
      const allowed = ['title', 'author', 'pages', 'tags', 'notes', 'rating', 'coverUrl', 'isbn', 'startedAt', 'finishedAt'];
      for (const k of allowed) if (k in patch) b[k] = patch[k];
      b.title = String(b.title || '').trim() || 'Untitled';
      b.pages = Math.max(1, Math.round(Number(b.pages) || 1));
      b.tags = (b.tags || []).map((x) => String(x).trim()).filter(Boolean);
      if (b.status === 'finished') b.currentPage = b.pages;
      else b.currentPage = Math.min(b.currentPage, b.pages);
      touch(b);
      commit('update-book');
    },

    deleteBook(id) {
      if (!lib.books[id]) return;
      delete lib.books[id];
      lib.deleted[id] = now();
      removeFromList(id);
      for (const [lid, e] of Object.entries(lib.log)) if (e.bookId === id) { delete lib.log[lid]; lib.deleted[lid] = now(); }
      for (const g of Object.values(lib.goals)) if (g.bookIds.includes(id)) { g.bookIds = g.bookIds.filter((x) => x !== id); touch(g); }
      // kept words stay; they just lose the sighting in this book
      for (const w of Object.values(lib.words)) if (w.sightings.some((x) => x.bookId === id)) { w.sightings = w.sightings.filter((x) => x.bookId !== id); touch(w); }
      commit('delete-book');
    },

    setRating(id, rating) {
      const b = lib.books[id];
      if (!b) return;
      b.rating = Math.max(0, Math.min(5, Math.round(rating)));
      touch(b);
      commit('rate');
    },

    startReading(id, date = today()) {
      const b = lib.books[id];
      if (!b) return;
      removeFromList(id);
      b.status = 'reading';
      b.startedAt = b.startedAt || date;
      b.finishedAt = null;
      touch(b);
      commit('start');
    },

    /** Put a book (back) on the list, at the top or bottom. */
    toList(id, where = 'top') {
      const b = lib.books[id];
      if (!b) return;
      removeFromList(id);
      b.status = 'list';
      b.finishedAt = null;
      if (where === 'top') lib.listOrder.unshift(id); else lib.listOrder.push(id);
      touchList();
      touch(b);
      commit('to-list');
    },

    moveInList(id, toIndex) {
      const from = lib.listOrder.indexOf(id);
      if (from < 0) return;
      const to = Math.max(0, Math.min(lib.listOrder.length - 1, toIndex));
      if (to === from) return;
      lib.listOrder.splice(from, 1);
      lib.listOrder.splice(to, 0, id);
      touchList();
      commit('reorder');
    },

    /**
     * Log reading. Give either { pages } read or { toPage } now on.
     * Returns { delta, finished }.
     */
    logReading(id, { pages, toPage }, date = today()) {
      const b = lib.books[id];
      if (!b || b.status === 'finished') return { delta: 0, finished: false };
      const before = pagesDone(b);
      let after = toPage !== undefined ? Number(toPage) : before + Number(pages || 0);
      after = Math.max(0, Math.min(b.pages, Math.round(after)));
      const delta = after - before;
      if (b.status !== 'reading') { removeFromList(id); b.status = 'reading'; b.startedAt = b.startedAt || date; }
      b.currentPage = after;
      addLog(id, date, delta);
      let finished = false;
      if (after >= b.pages) {
        b.status = 'finished';
        b.finishedAt = date;
        finished = true;
      }
      touch(b);
      commit('log');
      return { delta, finished };
    },

    finishBook(id, date = today()) {
      const b = lib.books[id];
      if (!b) return;
      const rest = b.pages - pagesDone(b);
      removeFromList(id);
      addLog(id, date, rest);
      b.status = 'finished';
      b.currentPage = b.pages;
      b.startedAt = b.startedAt || date;
      b.finishedAt = date;
      touch(b);
      commit('finish');
    },

    // ---- goals ----
    saveGoal(goal) {
      const id = goal.id || newId('g');
      lib.goals[id] = touch({ id, name: String(goal.name || '').trim() || 'Reading goal', start: goal.start, end: goal.end, bookIds: [...goal.bookIds] });
      commit('goal');
      return id;
    },

    deleteGoal(id) {
      if (!lib.goals[id]) return;
      delete lib.goals[id];
      lib.deleted[id] = now();
      commit('goal-delete');
    },

    // ---- words (STRATEGY §8.13) ----
    /**
     * Keep a word: { word, phonetic, meanings, category, bookId, page, date }. A word you've kept before
     * gains the sighting (and the new category or definition) instead of a second entry. Returns its id.
     */
    keepWord(input) {
      const text = cleanWord(input.word);
      if (!text) return null;
      let w = Object.values(lib.words).find((x) => x.word === text);
      if (!w) {
        const id = newId('w');
        w = lib.words[id] = { id, word: text, phonetic: '', meanings: [], category: '', sightings: [], addedAt: now() };
      }
      if (Array.isArray(input.meanings) && input.meanings.length) { w.meanings = JSON.parse(JSON.stringify(input.meanings)); w.phonetic = String(input.phonetic || ''); }
      if ('category' in input) w.category = cleanCategory(input.category);
      if (input.bookId && lib.books[input.bookId] && !w.sightings.some((x) => x.bookId === input.bookId)) {
        w.sightings.push({ bookId: input.bookId, page: input.page ?? null, date: isValidDate(input.date) ? input.date : today() });
      }
      touch(w);
      commit('word');
      return w.id;
    },

    setWordCategory(id, category) {
      const w = lib.words[id];
      if (!w) return;
      w.category = cleanCategory(category);
      touch(w);
      commit('word');
    },

    addSighting(id, { bookId, page = null, date }) {
      const w = lib.words[id];
      if (!w || !lib.books[bookId] || w.sightings.some((x) => x.bookId === bookId)) return;
      w.sightings.push({ bookId, page, date: isValidDate(date) ? date : today() });
      touch(w);
      commit('word');
    },

    removeSighting(id, bookId) {
      const w = lib.words[id];
      if (!w) return;
      w.sightings = w.sightings.filter((x) => x.bookId !== bookId);
      touch(w);
      commit('word');
    },

    /** A fresh definition for a word kept without one (e.g. while offline). */
    setMeaning(id, { phonetic = '', meanings = [] }) {
      const w = lib.words[id];
      if (!w || !meanings.length) return;
      w.meanings = JSON.parse(JSON.stringify(meanings));
      w.phonetic = String(phonetic || '');
      touch(w);
      commit('word');
    },

    deleteWord(id) {
      if (!lib.words[id]) return;
      delete lib.words[id];
      lib.deleted[id] = now();
      commit('word-delete');
    },

    /** Rename a category on every word filed under it. Renaming onto another category joins the two. */
    renameCategory(from, to) {
      const a = cleanCategory(from).toLocaleLowerCase('en-GB');
      let b = cleanCategory(to);
      if (!a) return 0;
      // joining another category takes its spelling
      const other = Object.values(lib.words).find((w) => w.category && w.category.toLocaleLowerCase('en-GB') !== a && w.category.toLocaleLowerCase('en-GB') === b.toLocaleLowerCase('en-GB'));
      if (other) b = other.category;
      let n = 0;
      for (const w of Object.values(lib.words)) {
        if (w.category && w.category.toLocaleLowerCase('en-GB') === a) { w.category = b; touch(w); n++; }
      }
      if (n) commit('word');
      return n;
    },

    // ---- settings ----
    setDailyTarget(n) {
      lib.settings.dailyTarget = Math.max(0, Math.min(2000, Math.round(n)));
      touchSettings();
      commit('settings');
    },

    setOverride(date, pages) {
      const o = { ...lib.settings.targetOverrides };
      if (pages === null || pages === undefined || pages === '') delete o[date];
      else o[date] = Math.max(0, Math.min(2000, Math.round(pages)));
      lib.settings.targetOverrides = o;
      touchSettings();
      commit('settings');
    },

    setWeekStart(d) {
      lib.settings.weekStartsOn = d === 0 ? 0 : 1;
      touchSettings();
      commit('settings');
    },

    // ---- whole library ----
    exportJSON() {
      return JSON.stringify({ app: 'BookApp', exportedAt: new Date(now()).toISOString(), library: lib }, null, 2);
    },

    /** mode 'merge' keeps everything here and adds the file's records; 'replace' swaps the library. */
    importJSON(text, mode = 'merge') {
      const parsed = JSON.parse(text);
      const incoming = normalise(parsed && parsed.library ? parsed.library : parsed);
      const before = Object.keys(lib.books).length;
      lib = mode === 'replace' ? incoming : merge(lib, incoming);
      commit('import');
      return { books: Object.keys(lib.books).length, added: Object.keys(lib.books).length - before };
    },

    /** Replace with a merged copy from sync (no new timestamps). */
    adopt(next, reason = 'sync') {
      lib = normalise(next);
      save();
      for (const fn of listeners) fn(lib, reason);
    },

    /** A copy of the library to hand back to restore() (for undo). */
    snapshot() { return JSON.parse(JSON.stringify(lib)); },

    /**
     * Undo: go back to a snapshot. Anything the snapshot brings back is stamped as newer than its
     * deletion, so a delete that already synced to another device can't win the merge.
     */
    restore(snap) {
      const back = normalise(JSON.parse(JSON.stringify(snap)));
      const t = now();
      for (const k of ['books', 'log', 'goals', 'words']) {
        for (const [id, rec] of Object.entries(back[k])) {
          if (!lib[k][id] || JSON.stringify(lib[k][id]) !== JSON.stringify(rec)) rec.updatedAt = t;
        }
      }
      back.deleted = { ...lib.deleted };
      for (const k of ['books', 'log', 'goals', 'words']) for (const id of Object.keys(back[k])) delete back.deleted[id];
      back.listOrderUpdatedAt = t;
      lib = back;
      commit('undo');
    },

    replaceAll(next) {
      lib = normalise(next);
      commit('replace');
    },

    clearAll() {
      const tomb = { ...lib.deleted };
      for (const k of ['books', 'log', 'goals', 'words']) for (const id of Object.keys(lib[k])) tomb[id] = now();
      const settings = lib.settings;
      lib = emptyLibrary();
      lib.settings = settings;
      lib.deleted = tomb;
      commit('clear');
    },
  };
  return api;
}
