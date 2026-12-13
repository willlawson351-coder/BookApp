// The dictionary: look a word up, and the word book's pure helpers (STRATEGY §8.13).
// Definitions come from the Free Dictionary API (dictionaryapi.dev: free, no key), which draws on
// Wiktionary. A kept word stores its definition, so the word book works offline.

const BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';

/** Starter categories, offered (dashed) until you have a few of your own. */
export const STARTER_CATEGORIES = ['sound', 'light & colour', 'weather & land', 'ideas', 'people', 'time & change'];
export const MAX_POS = 3;   // parts of speech kept per word
export const MAX_DEFS = 3;  // definitions kept per part of speech

/** A word as typed, tidied for looking up: trimmed, single spaces, lower case. Null if it isn't a word. */
export function cleanWord(q) {
  const w = String(q ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!w || w.length > 60) return null;
  return /^[\p{L}][\p{L}\p{M}'’\- ]*$/u.test(w) ? w : null;
}

/** A category name, tidied: trimmed, single spaces, at most 40 characters. */
export function cleanCategory(c) {
  return String(c ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
}

const sameText = (a, b) => a.toLocaleLowerCase('en-GB') === b.toLocaleLowerCase('en-GB');

/** The API's entries as one record: { word, phonetic, meanings: [{ pos, defs: [] }] }. */
export function parseEntries(json, asked = '') {
  const entries = Array.isArray(json) ? json : [];
  if (!entries.length) return null;
  const byPos = new Map();
  let phonetic = '';
  for (const e of entries) {
    if (!phonetic) phonetic = e.phonetic || ((e.phonetics || []).find((p) => p && p.text) || {}).text || '';
    for (const m of e.meanings || []) {
      const pos = String(m.partOfSpeech || '').trim().toLowerCase();
      if (!pos) continue;
      if (!byPos.has(pos)) byPos.set(pos, []);
      const defs = byPos.get(pos);
      for (const d of m.definitions || []) {
        const text = String((d && d.definition) || '').trim();
        if (text && !defs.includes(text)) defs.push(text);
      }
    }
  }
  const meanings = [...byPos].filter(([, d]) => d.length).slice(0, MAX_POS).map(([pos, defs]) => ({ pos, defs: defs.slice(0, MAX_DEFS) }));
  if (!meanings.length) return null;
  return { word: cleanWord(entries[0].word) || cleanWord(asked) || String(asked), phonetic: String(phonetic), meanings };
}

/**
 * Look a word up. Resolves to the record, or null when the dictionary has no entry for it.
 * Throws when the dictionary can't be reached (offline, or a server error).
 */
export async function lookupWord(word, { fetchFn = globalThis.fetch, signal } = {}) {
  const w = cleanWord(word);
  if (!w) return null;
  const res = await fetchFn(BASE + encodeURIComponent(w), { signal, headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The dictionary replied ${res.status}`);
  return parseEntries(await res.json(), w);
}

// ---------------------------------------------------------------------------
// The word book (pure: everything takes the library)
// ---------------------------------------------------------------------------

/** Every kept word, a to z. */
export function allWords(lib) {
  return Object.values(lib.words || {}).sort((a, b) => a.word.localeCompare(b.word, 'en-GB'));
}

/** A kept word by its text (any case), or null. */
export function findWord(lib, text) {
  const w = cleanWord(text);
  if (!w) return null;
  return Object.values(lib.words || {}).find((x) => sameText(x.word, w)) || null;
}

/** The words met in one book, a to z. */
export function wordsOfBook(lib, bookId) {
  return allWords(lib).filter((w) => w.sightings.some((s) => s.bookId === bookId));
}

/** Your categories, most words first: [{ name, count }]. */
export function categories(lib) {
  const counts = new Map();
  for (const w of Object.values(lib.words || {})) {
    if (!w.category) continue;
    const key = [...counts.keys()].find((k) => sameText(k, w.category)) || w.category;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en-GB'));
}

/** The name to store for a category: an existing one with the same letters keeps its spelling. */
export function matchCategory(lib, name) {
  const c = cleanCategory(name);
  if (!c) return '';
  const hit = categories(lib).find((x) => sameText(x.name, c));
  return hit ? hit.name : c;
}

/** Category choices to show: yours, then starters (dashed) while you have fewer than four. */
export function categoryChoices(lib, selected = '') {
  const mine = categories(lib).map((c) => c.name);
  const starters = mine.length < 4 ? STARTER_CATEGORIES.filter((s) => !mine.some((m) => sameText(m, s))) : [];
  if (selected && !mine.some((m) => sameText(m, selected)) && !starters.some((s) => sameText(s, selected))) mine.push(selected);
  return { mine, starters };
}

/** A word's most recent sighting date (or when it was kept). */
export function lastSeen(w) {
  return w.sightings.reduce((d, s) => (s.date && s.date > d ? s.date : d), '');
}

/** Group words for the word book. sort: az | book | category | newest. Returns [{ key, title, words }]. */
export function groupWords(lib, list, sort) {
  if (sort === 'newest') return [{ key: 'newest', title: '', words: [...list].sort((a, b) => b.addedAt - a.addedAt || a.word.localeCompare(b.word)) }];
  if (sort === 'category') {
    const groups = categories(lib)
      .map((c) => ({ key: 'c:' + c.name, title: c.name, category: c.name, words: list.filter((w) => w.category && sameText(w.category, c.name)) }))
      .filter((g) => g.words.length);
    const loose = list.filter((w) => !w.category);
    if (loose.length) groups.push({ key: 'c:', title: 'not filed yet', category: '', words: loose });
    return groups;
  }
  if (sort === 'book') {
    const byBook = new Map();
    const loose = [];
    for (const w of list) {
      const seen = w.sightings.filter((s) => lib.books[s.bookId]);
      if (!seen.length) loose.push(w);
      for (const s of seen) {
        if (!byBook.has(s.bookId)) byBook.set(s.bookId, { words: [], last: '' });
        const g = byBook.get(s.bookId);
        g.words.push(w);
        if (s.date > g.last) g.last = s.date;
      }
    }
    const groups = [...byBook].sort((a, b) => (b[1].last || '').localeCompare(a[1].last || '') || lib.books[a[0]].title.localeCompare(lib.books[b[0]].title))
      .map(([id, g]) => ({ key: 'b:' + id, title: lib.books[id].title, bookId: id, words: g.words }));
    if (loose.length) groups.push({ key: 'b:', title: 'no book', words: loose });
    return groups;
  }
  // a to z, by first letter
  const groups = new Map();
  for (const w of list) {
    const first = w.word.normalize('NFD').charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(w);
  }
  return [...groups].sort((a, b) => (a[0] === '#' ? 1 : b[0] === '#' ? -1 : a[0].localeCompare(b[0])))
    .map(([letter, words]) => ({ key: 'l:' + letter, title: letter, letter, words }));
}

/** Search kept words: matches the start of the word first, then anywhere in it or its definitions. */
export function searchWords(lib, q) {
  const s = String(q || '').trim().toLowerCase();
  const list = allWords(lib);
  if (!s) return list;
  const starts = list.filter((w) => w.word.toLowerCase().startsWith(s));
  const rest = list.filter((w) => !starts.includes(w) && (w.word.toLowerCase().includes(s)
    || w.meanings.some((m) => m.defs.some((d) => d.toLowerCase().includes(s)))
    || (w.category && w.category.toLowerCase().includes(s))));
  return [...starts, ...rest];
}

/** Short part-of-speech labels, as a dictionary prints them. */
export function posShort(pos) {
  return ({ noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', pronoun: 'pron.', preposition: 'prep.', conjunction: 'conj.', interjection: 'interj.' })[pos] || pos;
}

/** The first definition, with its part of speech. */
export function firstSense(w) {
  const m = w.meanings && w.meanings[0];
  return m ? { pos: m.pos, def: m.defs[0] || '' } : null;
}
