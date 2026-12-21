// Your word book: every word you've kept, a to z, by book, by category or newest (STRATEGY §8.13).
// Opens from Library ("words ›"), next to the pile; the tab bar stays at five.
import { esc } from '../ui.js';
import { today as dateOf, monthName, monthIndex, yearOf, fmtShortYear } from '../dates.js';
import { allWords, searchWords, groupWords, categories, firstSense, posShort, findWord, cleanWord } from '../dictionary.js';
import { lookupSheet, wordSheet, renameCategorySheet, spineMark } from '../wordsheets.js';
import { Words, words } from '../words.js';

export const title = () => 'Your words';

const SORTS = [['az', 'a to z'], ['book', 'by book'], ['category', 'by category'], ['newest', 'newest']];

export function render(ctx) {
  const { lib, ui } = ctx;
  const all = allWords(lib);
  const sort = ui.wordSort || 'az';
  const n = all.length;
  const head = (h1, sub) => `
  <header class="head">
    <div class="row"><a class="label" href="#/library" style="text-decoration:none">‹ Library</a><button class="link small" data-act="lookup">+ Look up</button></div>
    <div class="label mt-s">Your words</div>
    <h1 class="h1">${esc(h1)}</h1>
    <div class="sub">${esc(sub)}</div>
  </header>`;

  if (!n) {
    return head('No words yet', 'a dictionary of your own, kept while reading') + `
    <p class="pad prose mt">Look up a word you meet in a book and keep it here, with the book you found it in and a category of your own: sound, the sea, people, whatever suits.</p>
    <div class="pad mt links"><button class="link" data-act="lookup">Look up a word</button></div>
    <p class="pad hint mt">You can also look words up from Today, or from any book's details.</p>`;
  }

  const first = Math.min(...all.map((w) => w.addedAt || Date.now()));
  const since = dateOf(new Date(first));
  const sinceText = `${monthName(monthIndex(since))}${yearOf(since) === yearOf(ctx.today) ? '' : ' ' + yearOf(since)}`;
  const cats = categories(lib).length;
  const sub = sort === 'category' && cats
    ? `in ${words(cats)} ${cats === 1 ? 'category' : 'categories'} of your own`
    : `kept while reading, since ${sinceText}`;
  return head(`${Words(n)} ${n === 1 ? 'word' : 'words'}`, sub) + `
  <div class="pad mt-s">
    <form class="lookup-form" data-wsearch role="search">
      <label class="visually-hidden" for="wb-q">Search your words, or look up a new one</label>
      <input class="input" id="wb-q" type="search" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" maxlength="60" placeholder="Search, or look up a word" value="${esc(ui.wordQuery || '')}">
      <button class="btn ghost" type="submit">Look up</button>
    </form>
  </div>
  <div class="pad mt-s"><div class="words" role="group" aria-label="Order">${SORTS.map(([k, label]) =>
    `<button class="word" data-act="wsort" data-id="${k}" aria-pressed="${k === sort}">${label}</button>`).join('')}</div></div>
  <div data-results>${results(ctx)}</div>`;
}

function results(ctx) {
  const { lib, ui } = ctx;
  const q = (ui.wordQuery || '').trim();
  const sort = ui.wordSort || 'az';
  if (q) {
    const found = searchWords(lib, q);
    const exact = findWord(lib, q);
    const offer = cleanWord(q) && !exact
      ? `<div class="pad mt"><button class="link" data-act="lookup-q">Look up “${esc(q)}” in the dictionary</button></div>` : '';
    if (!found.length) return `<p class="pad prose mt" style="font-size:17px">No word you've kept matches “${esc(q)}”.</p>${offer}`;
    return `<section class="pad wlist" aria-label="Matches">${found.map((w) => entry(lib, w, sort)).join('')}</section>${offer}`;
  }
  const groups = groupWords(lib, allWords(lib), sort);
  let html = '';
  if (sort === 'category') {
    html += `<nav class="pad contents mt-s" aria-label="Categories">${groups.map((g, i) =>
      `<button class="leader${g.category ? '' : ' quiet'}" data-act="wjump" data-id="wg-${i}"><span class="t">${esc(g.title)}</span><span class="fill"></span><span class="v">${g.words.length}</span></button>`).join('')}</nav>`;
  }
  const thumb = sort === 'az' && groups.length > 3 && allWords(lib).length >= 12;
  html += `<div class="${thumb ? 'with-thumb' : ''}">` + groups.map((g, i) => `<section class="pad wgroup" aria-labelledby="wg-${i}">${groupHead(lib, g, i, sort)}
      <div class="wlist">${g.words.map((w) => entry(lib, w, sort)).join('')}</div></section>`).join('') + '</div>';
  if (thumb) {
    html += `<nav class="thumb" aria-label="Jump to a letter">${groups.map((g, i) =>
      `<button data-act="wjump" data-id="wg-${i}" aria-label="${g.letter === '#' ? 'Other' : g.letter}">${g.letter.toLowerCase()}</button>`).join('')}</nav>`;
  }
  return html;
}

function groupHead(lib, g, i, sort) {
  if (sort === 'az') return `<h2 class="letter" id="wg-${i}">${esc(g.title)}</h2>`;
  if (sort === 'newest') return `<h2 class="visually-hidden" id="wg-${i}">Newest first</h2>`;
  const count = `<span class="hint">${words(g.words.length)}</span>`;
  if (sort === 'book') {
    const b = g.bookId && lib.books[g.bookId];
    return `<div class="section-head mt"><h2 class="wg-title" id="wg-${i}">${b ? spineMark(lib, b) : ''}${esc(g.title)}</h2>${count}</div>`;
  }
  return `<div class="section-head mt"><h2 class="wg-title" id="wg-${i}">${esc(g.title)}</h2>${g.category
    ? `<span><button class="link small quiet" data-act="rename-cat" data-id="${esc(g.category)}">rename</button></span>` : count}</div>`;
}

function entry(lib, w, sort) {
  const f = firstSense(w);
  const seen = w.sightings.filter((s) => lib.books[s.bookId]);
  const b = seen.length ? lib.books[seen[0].bookId] : null;
  const bits = [];
  if (sort !== 'book' && b) bits.push(`${spineMark(lib, b)}${esc(b.title)}${seen.length > 1 ? ` +${seen.length - 1}` : ''}`);
  if (sort !== 'category' && w.category) bits.push(`<span class="cat">${esc(w.category)}</span>`);
  if (sort === 'newest' && w.addedAt) bits.push(esc(fmtShortYear(dateOf(new Date(w.addedAt)), yearOf(dateOf()))));
  return `<button class="wentry" data-act="open-word" data-id="${esc(w.id)}">
    <span class="hl"><span class="w">${esc(w.word)}</span>${w.phonetic ? `<span class="ipa">${esc(w.phonetic)}</span>` : ''}${f ? `<span class="pos">${esc(posShort(f.pos))}</span>` : ''}</span>
    <span class="def">${f ? esc(f.def) : '<i>No meaning saved yet.</i>'}</span>
    ${bits.length ? `<span class="meta">${bits.join(' <span class="dot" aria-hidden="true">·</span> ')}</span>` : ''}
  </button>`;
}

export function mount(main, ctx) {
  const input = main.querySelector('#wb-q');
  if (!input) return;
  const box = main.querySelector('[data-results]');
  input.addEventListener('input', () => { ctx.ui.wordQuery = input.value; box.innerHTML = results(ctx); });
  main.querySelector('[data-wsearch]').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    const kept = findWord(ctx.lib, q);
    if (kept) wordSheet(ctx, kept.id); else lookupSheet(ctx, { word: q });
  });
}

export const actions = {
  wsort(id, ctx) { ctx.ui.wordSort = id; ctx.render(); },
  'open-word'(id, ctx) { wordSheet(ctx, id); },
  'lookup-q'(id, ctx) { lookupSheet(ctx, { word: ctx.ui.wordQuery || '' }); },
  'rename-cat'(id, ctx) { renameCategorySheet(ctx, id); },
  wjump(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  },
};
