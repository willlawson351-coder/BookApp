import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanWord, cleanCategory, parseEntries, lookupWord, categories, categoryChoices, matchCategory, groupWords, searchWords,
  findWord, wordsOfBook, STARTER_CATEGORIES,
} from '../js/dictionary.js';
import { createStore, merge, normalise } from '../js/store.js';
import { sampleLibrary } from '../js/sample.js';

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function mkStore(day = '2026-12-13', start = 1000) {
  let t = start;
  return createStore({ storage: memory(), now: () => ++t, today: () => day });
}

// the shape dictionaryapi.dev returns (trimmed)
const API = [
  {
    word: 'palimpsest', phonetic: '/ˈpælɪmpsɛst/',
    phonetics: [{ text: '/ˈpælɪmpsɛst/', audio: '' }],
    meanings: [
      { partOfSpeech: 'noun', definitions: [{ definition: 'A manuscript scraped clean for reuse.' }, { definition: 'Something bearing traces of an earlier form.' }, { definition: 'Third.' }, { definition: 'Fourth.' }] },
      { partOfSpeech: 'verb', definitions: [{ definition: 'To scrape clean for reuse.' }] },
    ],
  },
  { word: 'palimpsest', meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A manuscript scraped clean for reuse.' }] }] },
];

test('words are tidied before looking up', () => {
  assert.equal(cleanWord('  Susurrus '), 'susurrus');
  assert.equal(cleanWord('ad  hoc'), 'ad hoc');
  assert.equal(cleanWord("will-o'-the-wisp"), "will-o'-the-wisp");
  assert.equal(cleanWord('café'), 'café');
  assert.equal(cleanWord(''), null);
  assert.equal(cleanWord('42'), null);
  assert.equal(cleanWord('<script>'), null);
  assert.equal(cleanWord('x'.repeat(61)), null);
  assert.equal(cleanCategory('  light   &  colour '), 'light & colour');
});

test('dictionary entries become one record, capped and without repeats', () => {
  const r = parseEntries(API, 'palimpsest');
  assert.equal(r.word, 'palimpsest');
  assert.equal(r.phonetic, '/ˈpælɪmpsɛst/');
  assert.deepEqual(r.meanings.map((m) => m.pos), ['noun', 'verb']);
  assert.equal(r.meanings[0].defs.length, 3); // capped at three, the repeat from the second entry dropped
  assert.equal(parseEntries([]), null);
  assert.equal(parseEntries({ title: 'No Definitions Found' }), null);
});

test('look-up: found, not found, and unreachable', async () => {
  const urls = [];
  const ok = (body, status = 200) => async (url) => { urls.push(url); return { ok: status < 400, status, json: async () => body }; };
  const r = await lookupWord(' Palimpsest ', { fetchFn: ok(API) });
  assert.equal(r.meanings[0].pos, 'noun');
  assert.equal(urls[0], 'https://api.dictionaryapi.dev/api/v2/entries/en/palimpsest');
  assert.equal(await lookupWord('qwzxv', { fetchFn: ok({ title: 'No Definitions Found' }, 404) }), null);
  await assert.rejects(() => lookupWord('word', { fetchFn: ok({}, 500) }));
  await assert.rejects(() => lookupWord('word', { fetchFn: async () => { throw new TypeError('Failed to fetch'); } }));
});

test('keep a word with a book and a category; keeping it again adds the sighting', () => {
  const s = mkStore();
  const a = s.addBook({ title: 'Children of Time', pages: 600, status: 'reading' });
  const b = s.addBook({ title: 'The Name of the Rose', pages: 536, status: 'finished', finishedAt: '2026-03-20' });
  const meanings = parseEntries(API).meanings;
  const id = s.keepWord({ word: 'Palimpsest', meanings, phonetic: '/x/', category: 'writing', bookId: a, page: 212 });
  let w = s.get().words[id];
  assert.equal(w.word, 'palimpsest');
  assert.deepEqual(w.sightings, [{ bookId: a, page: 212, date: '2026-12-13' }]);
  assert.equal(w.category, 'writing');
  // again, from another book: same record, two sightings
  const id2 = s.keepWord({ word: 'palimpsest', bookId: b, date: '2026-03-02', category: 'writing' });
  assert.equal(id2, id);
  w = s.get().words[id];
  assert.equal(w.sightings.length, 2);
  assert.equal(w.meanings.length, 2, 'keeping without a definition keeps the one it had');
  // the same book twice is one sighting
  s.keepWord({ word: 'palimpsest', bookId: a });
  assert.equal(s.get().words[id].sightings.length, 2);
  assert.deepEqual(wordsOfBook(s.get(), b).map((x) => x.word), ['palimpsest']);
  assert.equal(findWord(s.get(), 'PALIMPSEST').id, id);
  // no book at all is fine
  const loose = s.keepWord({ word: 'quotidian' });
  assert.deepEqual(s.get().words[loose].sightings, []);
  assert.equal(s.keepWord({ word: '123' }), null);
});

test('categories: counts, one spelling, starters until you have four, rename and join', () => {
  const s = mkStore();
  s.keepWord({ word: 'susurrus', category: 'Sound' });
  s.keepWord({ word: 'sonorous', category: matchCategory(s.get(), 'sound') });
  s.keepWord({ word: 'lambent', category: 'light & colour' });
  s.keepWord({ word: 'quotidian' });
  assert.deepEqual(categories(s.get()), [{ name: 'Sound', count: 2 }, { name: 'light & colour', count: 1 }]);
  const ch = categoryChoices(s.get());
  assert.deepEqual(ch.mine, ['Sound', 'light & colour']);
  assert.ok(!ch.starters.includes('sound') && ch.starters.includes('ideas'), 'starters skip ones you have');
  for (const c of ['a', 'b']) s.keepWord({ word: 'w' + c, category: c });
  assert.deepEqual(categoryChoices(s.get()).starters, [], 'no starters once you have four');
  assert.equal(s.renameCategory('sound', 'Light & colour'), 2);
  assert.deepEqual(categories(s.get()).slice(0, 1), [{ name: 'light & colour', count: 3 }], 'renaming onto another joins them');
  assert.equal(STARTER_CATEGORIES.length, 6);
});

test('the word book groups a to z, by book, by category and newest; search finds words and meanings', () => {
  const s = mkStore();
  const a = s.addBook({ title: 'Piranesi', pages: 272, status: 'finished', finishedAt: '2026-10-01' });
  const b = s.addBook({ title: 'The Dry', pages: 343, status: 'reading' });
  s.keepWord({ word: 'liminal', bookId: a, date: '2026-09-20', category: 'ideas', meanings: [{ pos: 'adjective', defs: ['At a threshold.'] }] });
  s.keepWord({ word: 'crepuscular', bookId: a, date: '2026-09-25', category: 'light' });
  s.keepWord({ word: 'petrichor', bookId: b, date: '2026-12-10', meanings: [{ pos: 'noun', defs: ['The smell of rain on dry ground.'] }] });
  s.keepWord({ word: 'Éclat' });
  const lib = s.get();
  const list = searchWords(lib, '');
  assert.deepEqual(groupWords(lib, list, 'az').map((g) => g.title), ['C', 'E', 'L', 'P']);
  assert.deepEqual(groupWords(lib, list, 'book').map((g) => g.title), ['The Dry', 'Piranesi', 'no book']);
  assert.deepEqual(groupWords(lib, list, 'category').map((g) => [g.title, g.words.length]), [['ideas', 1], ['light', 1], ['not filed yet', 2]]);
  assert.equal(groupWords(lib, list, 'newest')[0].words[0].word, 'éclat');
  assert.deepEqual(searchWords(lib, 'lim').map((w) => w.word), ['liminal']);
  assert.deepEqual(searchWords(lib, 'li').map((w) => w.word), ['liminal', 'crepuscular'], 'then categories and meanings');
  assert.deepEqual(searchWords(lib, 'rain').map((w) => w.word), ['petrichor']);
});

test('deleting a book keeps its words; undo brings the sighting back', () => {
  const s = mkStore();
  const a = s.addBook({ title: 'Piranesi', pages: 272 });
  const id = s.keepWord({ word: 'liminal', bookId: a });
  const snap = s.snapshot();
  s.deleteBook(a);
  assert.deepEqual(s.get().words[id].sightings, []);
  s.restore(snap);
  assert.equal(s.get().words[id].sightings[0].bookId, a);
  s.deleteWord(id);
  assert.equal(s.get().words[id], undefined);
  assert.ok(s.get().deleted[id]);
});

test('words sync: newest edit wins, deletions travel, and the same word kept on two devices becomes one', () => {
  const phone = mkStore('2026-12-13', 1000);
  const laptop = mkStore('2026-12-13', 5000);
  const book = phone.addBook({ title: 'Piranesi', pages: 272, status: 'reading' });
  laptop.importJSON(phone.exportJSON(), 'replace');
  // both keep "liminal" before syncing, with different books and categories
  const p = phone.keepWord({ word: 'liminal', bookId: book, category: 'ideas' });
  const l = laptop.keepWord({ word: 'liminal', category: 'thresholds' });
  const merged = merge(phone.get(), laptop.get());
  const kept = Object.values(merged.words);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, p, 'the earlier one stays');
  assert.equal(kept[0].category, 'thresholds', 'the newer category wins');
  assert.equal(kept[0].sightings.length, 1);
  assert.ok(merged.deleted[l]);
  // the fold is the same either way round, and stable when merged again
  assert.deepEqual(merge(laptop.get(), phone.get()).words, merged.words);
  assert.deepEqual(merge(merged, laptop.get()).words, merged.words);
  // a deletion on one device removes it on the other
  phone.adopt(merged);
  phone.deleteWord(p);
  assert.deepEqual(merge(merged, phone.get()).words, {});
});

test('older libraries and odd data still load', () => {
  const lib = normalise({ books: { b1: { title: 'A', pages: 10 } } });
  assert.deepEqual(lib.words, {});
  const odd = normalise({
    books: { b1: { title: 'A', pages: 10 } },
    words: {
      w1: { word: ' Liminal ', meanings: [{ pos: 'adjective', defs: ['ok', 5, ''] }, 'junk'], sightings: [{ bookId: 'gone' }, { bookId: 'b1', page: '12', date: 'nope' }, { bookId: 'b1' }] },
      w2: { word: '' },
      w3: null,
    },
  });
  assert.deepEqual(Object.keys(odd.words), ['w1']);
  assert.equal(odd.words.w1.word, 'liminal');
  assert.deepEqual(odd.words.w1.meanings, [{ pos: 'adjective', defs: ['ok'] }]);
  assert.deepEqual(odd.words.w1.sightings, [{ bookId: 'b1', page: 12, date: null }]);
});

test('the sample library comes with a few words, tied to its books', () => {
  const lib = sampleLibrary('2026-11-29', 1);
  const ws = Object.values(lib.words);
  assert.ok(ws.length >= 10);
  assert.ok(ws.every((w) => w.meanings.length && w.sightings.every((x) => lib.books[x.bookId])));
  assert.ok(ws.some((w) => w.sightings.some((x) => lib.books[x.bookId].status === 'reading')), 'some from the desk');
  assert.ok(ws.some((w) => !w.category), 'one not filed yet');
  assert.ok(categories(lib).length >= 4);
});
