// The dictionary's sheets (STRATEGY §8.13): look a word up and keep it, one word's page, rename a category.
import { esc, toast, openSheet, closeSheet, renderSheet, confirmSheet } from './ui.js';
import { readingBooks, finishedBooks, listBooks, pagesDone, genreColor, genreOf } from './calc.js';
import { fmtShortYear, yearOf, today as dateOf } from './dates.js';
import {
  lookupWord, cleanWord, findWord, categoryChoices, matchCategory, categories, wordsOfBook, firstSense, posShort,
} from './dictionary.js';
import { words as numWords } from './words.js';

const CREDIT = 'Definitions from Wiktionary, via the Free Dictionary API.';

function on(el, sel, ev, fn) {
  el.querySelectorAll(sel).forEach((n) => n.addEventListener(ev, fn));
}

/** A thin spine in the book's genre colour, as on the shelves. */
export function spineMark(lib, book) {
  return `<span class="spine-mark" aria-hidden="true" style="background-color:${genreColor(lib, genreOf(book)).bg}"></span>`;
}

function meaningsHtml(meanings, max = 3) {
  return meanings.map((m) => `<div class="sense">
      <div class="sc pos">${esc(m.pos)}</div>
      ${m.defs.length > 1 ? `<ol>${m.defs.slice(0, max).map((d) => `<li>${esc(d)}</li>`).join('')}</ol>` : `<p>${esc(m.defs[0])}</p>`}
    </div>`).join('');
}

/** Category chips: yours, starters (dashed) while you have few, and "+ new". */
function categoryPicker(lib, selected, st, keyPrefix) {
  const { mine, starters } = categoryChoices(lib, selected);
  const chip = (c, suggest = false) => `<button type="button" class="chip${suggest ? ' suggest' : ''}" data-cat="${esc(c)}" aria-pressed="${!!selected && c.toLowerCase() === selected.toLowerCase()}">${esc(c)}</button>`;
  return `<div class="chips" role="group" aria-label="Category">${mine.map((c) => chip(c)).join('')}${starters.map((c) => chip(c, true)).join('')}
      ${st.addingCat ? '' : '<button type="button" class="chip" data-newcat aria-expanded="false"><span aria-hidden="true">+ </span>new</button>'}</div>
    ${st.addingCat ? `<div class="cols-3 mt-s"><label class="visually-hidden" for="${keyPrefix}-newcat">New category</label>
      <input class="input" id="${keyPrefix}-newcat" data-key="${keyPrefix}-newcat" maxlength="40" placeholder="e.g. the sea" value="${esc(st.newCat)}">
      <button type="button" class="btn ghost" data-addcat>Add</button></div>` : ''}`;
}

/** Wire up categoryPicker. pick(name) is called with the chosen category ('' to clear). */
function mountCategoryPicker(el, ctx, st, keyPrefix, current, pick) {
  on(el, '[data-cat]', 'click', (e) => {
    const c = e.currentTarget.dataset.cat;
    pick(current() && current().toLowerCase() === c.toLowerCase() ? '' : matchCategory(ctx.lib, c));
  });
  on(el, '[data-newcat]', 'click', () => { st.addingCat = true; renderSheet(); const i = el.querySelector(`[data-key="${keyPrefix}-newcat"]`); if (i) i.focus(); });
  const inp = el.querySelector(`[data-key="${keyPrefix}-newcat"]`);
  const add = () => {
    const name = matchCategory(ctx.lib, st.newCat);
    st.addingCat = false;
    st.newCat = '';
    if (name) pick(name); else renderSheet();
  };
  if (inp) {
    inp.addEventListener('input', () => { st.newCat = inp.value; });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  }
  on(el, '[data-addcat]', 'click', add);
}

/** Books to offer for a sighting: the desk first, then the rest (finished most recent first, then the list). */
function bookOptions(lib) {
  return [...readingBooks(lib), ...finishedBooks(lib).reverse(), ...listBooks(lib)];
}

function sightingFor(lib, bookId, date) {
  const b = lib.books[bookId];
  if (!b) return null;
  return { bookId, page: b.status === 'reading' && pagesDone(b) ? pagesDone(b) : null, date };
}

// ---------------------------------------------------------------------------
// Look up a word (and keep it)
// ---------------------------------------------------------------------------
export function lookupSheet(ctx, { word = '', bookId } = {}) {
  const desk = readingBooks(ctx.lib);
  const st = {
    q: word,
    status: 'idle', // idle | loading | found | missing | error
    result: null,
    asked: '',
    bookId: bookId && ctx.lib.books[bookId] ? bookId : desk[0] ? desk[0].id : '',
    category: null, // null until chosen: then the kept word's category stays as it is
    addingCat: false,
    newCat: '',
    token: 0,
  };

  async function run() {
    const w = cleanWord(st.q);
    if (!w) { st.status = 'idle'; st.asked = ''; st.result = null; st.badInput = !!String(st.q).trim(); renderSheet(); return; }
    st.badInput = false;
    const token = ++st.token;
    st.status = 'loading';
    st.asked = w;
    st.result = null;
    renderSheet();
    try {
      const r = await lookupWord(w);
      if (token !== st.token) return;
      st.result = r;
      st.status = r ? 'found' : 'missing';
    } catch {
      if (token !== st.token) return;
      st.status = 'error';
    }
    renderSheet();
  }

  openSheet({
    render() {
      const lib = ctx.lib;
      const kept = st.asked ? findWord(lib, st.asked) : null;
      const category = st.category !== null ? st.category : kept ? kept.category : '';
      let body = '';
      if (st.badInput) body = '<p class="hint mt">Type a word: letters, with spaces, hyphens or apostrophes if it needs them.</p>';
      if (st.status === 'loading') body = `<p class="hint mt" role="status">Looking up “${esc(st.asked)}”…</p>`;
      if (st.status === 'error') body = `<p class="error mt" role="status">Couldn't reach the dictionary just now.</p><p class="hint">You can still keep “${esc(st.asked)}” and add its meaning later.</p>`;
      if (st.status === 'missing') body = `<p class="hint mt" role="status">No entry for “${esc(st.asked)}” in the dictionary. You can still keep it.</p>`;
      if (st.status === 'found') {
        const r = st.result;
        body = `<div class="definition" role="status">
          <div class="headword"><span class="hw">${esc(r.word)}</span>${r.phonetic ? `<span class="ipa">${esc(r.phonetic)}</span>` : ''}</div>
          ${meaningsHtml(r.meanings, 2)}
        </div>`;
      }
      if (kept) {
        const seen = kept.sightings.filter((s) => lib.books[s.bookId]).map((s) => lib.books[s.bookId].title);
        body += `<p class="hint mt-s">Already in your word book${seen.length ? `, met in ${esc(seen.join(', '))}` : ''}. <button type="button" class="link small" data-open="${esc(kept.id)}">Open it</button></p>`;
      }
      let keep = '';
      if (['found', 'missing', 'error'].includes(st.status)) {
        const books = bookOptions(lib);
        const chipIds = [...new Set([...desk.map((b) => b.id), st.bookId].filter((id) => id && lib.books[id]))];
        const others = books.filter((b) => !chipIds.includes(b.id));
        keep = `
        <div class="field"><span class="label-text" id="lk-book-label">keep it with</span>
          <div class="chips" role="group" aria-labelledby="lk-book-label">
            ${chipIds.map((id) => `<button type="button" class="chip" data-book="${esc(id)}" aria-pressed="${st.bookId === id}">${spineMark(lib, lib.books[id])}${esc(lib.books[id].title)}</button>`).join('')}
            <button type="button" class="chip" data-book="" aria-pressed="${!st.bookId}">no book</button>
          </div>
          ${others.length ? `<label class="visually-hidden" for="lk-other">Another book</label>
            <select class="input mt-s" id="lk-other" data-key="lk-other"><option value="">another book…</option>${others.map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join('')}</select>` : ''}
        </div>
        <div class="field"><span class="label-text">file it under</span>${categoryPicker(lib, category, st, 'lk')}</div>
        <div class="actions">
          <button class="btn wide" data-keep>${kept ? 'Save to your word book' : 'Keep this word'}</button>
          <button class="btn ghost wide" data-done>Done</button>
        </div>
        <p class="hint mt-s" style="text-align:center">${st.status === 'found' ? CREDIT : 'Kept words are saved with your library and work offline.'}</p>`;
      }
      return `<h2 class="kicker sheet-kicker">look up a word</h2>
        <form class="lookup-form" data-form role="search">
          <label class="visually-hidden" for="lk-q">Word</label>
          <input class="input" id="lk-q" data-key="lk-q" type="search" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" maxlength="60" value="${esc(st.q)}" ${st.status === 'idle' ? 'autofocus' : ''}>
          <button class="btn ghost" type="submit">Look up</button>
        </form>
        ${body}${keep}`;
    },
    mount(el) {
      const q = el.querySelector('#lk-q');
      q.addEventListener('input', () => { st.q = q.value; });
      el.querySelector('[data-form]').addEventListener('submit', (e) => { e.preventDefault(); q.blur(); run(); });
      on(el, '[data-open]', 'click', (e) => wordSheet(ctx, e.currentTarget.dataset.open));
      on(el, '[data-book]', 'click', (e) => { st.bookId = e.currentTarget.dataset.book; renderSheet(); });
      const other = el.querySelector('#lk-other');
      if (other) other.addEventListener('change', () => { if (other.value) { st.bookId = other.value; renderSheet(); } });
      const kept = () => (st.asked ? findWord(ctx.lib, st.asked) : null);
      mountCategoryPicker(el, ctx, st, 'lk', () => (st.category !== null ? st.category : kept() ? kept().category : ''), (c) => { st.category = c; renderSheet(); });
      on(el, '[data-done]', 'click', () => closeSheet());
      on(el, '[data-keep]', 'click', () => {
        const lib = ctx.lib;
        const r = st.status === 'found' ? st.result : null;
        const input = { word: r ? r.word : st.asked, ...(r ? { meanings: r.meanings, phonetic: r.phonetic } : {}) };
        if (st.category !== null || !kept()) input.category = st.category || '';
        const s = st.bookId ? sightingFor(lib, st.bookId, ctx.today) : null;
        if (s) Object.assign(input, s);
        const id = ctx.store.keepWord(input);
        if (!id) return;
        const w = ctx.lib.words[id];
        closeSheet();
        const book = s && lib.books[s.bookId];
        toast(`Kept “${w.word}”${book ? ` with ${book.title}` : ''}`, { action: 'Open', onAction: () => wordSheet(ctx, id) });
      });
      if (st.q && st.status === 'idle' && !st.badInput && !st.asked) run();
    },
  });
}

// ---------------------------------------------------------------------------
// One word: its meaning, the books you met it in, its category
// ---------------------------------------------------------------------------
export function wordSheet(ctx, wordId) {
  const st = { adding: false, addingCat: false, newCat: '', fetching: false, fetchError: false };
  openSheet({
    render() {
      const lib = ctx.lib;
      const w = lib.words[wordId];
      if (!w) return '<h2>That word has gone</h2><div class="actions"><button class="btn ghost wide" data-done>Close</button></div>';
      const y = yearOf(ctx.today);
      const seen = w.sightings.filter((s) => lib.books[s.bookId]);
      const others = bookOptions(lib).filter((b) => !seen.some((s) => s.bookId === b.id));
      const kept = w.addedAt ? dateOf(new Date(w.addedAt)) : '';
      return `<div class="kicker">in your word book${kept ? ` · kept ${esc(fmtShortYear(kept, y))}` : ''}</div>
        <div class="headword"><h2 class="hw">${esc(w.word)}</h2>${w.phonetic ? `<span class="ipa">${esc(w.phonetic)}</span>` : ''}</div>
        ${w.meanings.length ? meaningsHtml(w.meanings, 3) : `<p class="hint mt-s">No meaning saved yet.</p>
          <div class="links"><button type="button" class="link small" data-fetch ${st.fetching ? 'disabled' : ''}>${st.fetching ? 'Looking it up…' : 'Look it up now'}</button></div>
          ${st.fetchError ? '<p class="error" role="status">Still no meaning: the dictionary has no entry, or can\'t be reached.</p>' : ''}`}

        <div class="section-head mt"><span class="sc">met in</span><span class="hint">${seen.length ? `${numWords(seen.length)} ${seen.length === 1 ? 'book' : 'books'}` : 'no book yet'}</span></div>
        ${seen.map((s) => {
          const b = lib.books[s.bookId];
          const meta = [s.page ? `p. ${s.page}` : '', s.date ? fmtShortYear(s.date, y) : ''].filter(Boolean).join(' · ');
          return `<div class="met">${spineMark(lib, b)}<span class="t">${esc(b.title)}</span><span class="m">${esc(meta)}</span>
            <button type="button" class="x" data-unsee="${esc(b.id)}" aria-label="Not from ${esc(b.title)}">×</button></div>`;
        }).join('')}
        ${others.length ? (st.adding
          ? `<div class="cols-3 mt-s"><label class="visually-hidden" for="wd-add">Book</label><select class="input" id="wd-add" data-key="wd-add">${others.map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join('')}</select>
            <button type="button" class="btn ghost" data-addbook>Add</button></div>`
          : '<div class="links mt-s"><button type="button" class="link small" data-adding>Met it in another book</button></div>') : ''}

        <div class="field"><span class="label-text">filed under</span>${categoryPicker(lib, w.category, st, 'wd')}</div>
        <div class="actions"><button class="btn wide" data-done>Done</button></div>
        <div class="links mt" style="justify-content:center"><button type="button" class="link small danger" data-remove>Remove from your words</button></div>`;
    },
    mount(el) {
      on(el, '[data-done]', 'click', () => closeSheet());
      const w = ctx.lib.words[wordId];
      if (!w) return;
      on(el, '[data-unsee]', 'click', (e) => ctx.store.removeSighting(wordId, e.currentTarget.dataset.unsee));
      on(el, '[data-adding]', 'click', () => { st.adding = true; renderSheet(); const s = el.querySelector('#wd-add'); if (s) s.focus(); });
      on(el, '[data-addbook]', 'click', () => {
        const id = el.querySelector('#wd-add').value;
        st.adding = false;
        const s = sightingFor(ctx.lib, id, ctx.today);
        if (s) ctx.store.addSighting(wordId, s);
      });
      mountCategoryPicker(el, ctx, st, 'wd', () => (ctx.lib.words[wordId] || {}).category || '', (c) => ctx.store.setWordCategory(wordId, c));
      on(el, '[data-fetch]', 'click', async () => {
        st.fetching = true; st.fetchError = false; renderSheet();
        let r = null;
        try { r = await lookupWord(w.word); } catch { r = null; }
        st.fetching = false;
        if (r) ctx.store.setMeaning(wordId, r); else { st.fetchError = true; renderSheet(); }
      });
      on(el, '[data-remove]', 'click', () => {
        const snap = ctx.store.snapshot();
        const text = w.word;
        ctx.store.deleteWord(wordId);
        closeSheet();
        toast(`Removed “${text}”`, { action: 'Undo', onAction: () => { ctx.store.restore(snap); toast(`“${text}” is back`); } });
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Rename a category (renaming onto another joins the two)
// ---------------------------------------------------------------------------
export function renameCategorySheet(ctx, name) {
  const st = { value: name };
  openSheet({
    render() {
      const lib = ctx.lib;
      const cats = categories(lib);
      const cur = cats.find((c) => c.name === name);
      if (!cur) return '<h2>That category has gone</h2><div class="actions"><button class="btn ghost wide" data-cancel>Close</button></div>';
      const target = matchCategory(lib, st.value);
      const joins = target && target.toLowerCase() !== name.toLowerCase() && cats.some((c) => c.name === target);
      return `<h2>Rename “${esc(name)}”</h2>
        <p class="hint">${numWords(cur.count)} ${cur.count === 1 ? 'word is' : 'words are'} filed under it.</p>
        <div class="field"><label for="rc-name">new name</label><input class="input" id="rc-name" data-key="rc-name" maxlength="40" value="${esc(st.value)}" autofocus></div>
        <p class="hint mt-s" data-join>${joins ? `That joins it with “${esc(target)}”.` : ''}</p>
        <div class="actions"><button class="btn wide" data-save>${joins ? 'Join them' : 'Rename'}</button><button class="btn ghost wide" data-cancel>Cancel</button></div>
        <div class="links mt" style="justify-content:center"><button type="button" class="link small quiet" data-unfile>Unfile its words instead</button></div>`;
    },
    mount(el) {
      on(el, '[data-cancel]', 'click', () => closeSheet());
      const inp = el.querySelector('#rc-name');
      if (inp) inp.addEventListener('input', () => {
        st.value = inp.value;
        const target = matchCategory(ctx.lib, st.value);
        const joins = target && target.toLowerCase() !== name.toLowerCase() && categories(ctx.lib).some((c) => c.name === target);
        el.querySelector('[data-join]').textContent = joins ? `That joins it with “${target}”.` : '';
        el.querySelector('[data-save]').textContent = joins ? 'Join them' : 'Rename';
      });
      if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-save]').click(); } });
      on(el, '[data-save]', 'click', () => {
        const to = matchCategory(ctx.lib, st.value);
        if (!to) { inp.focus(); return; }
        closeSheet();
        if (to !== name) { ctx.store.renameCategory(name, to); toast(`Now “${to}”`); }
      });
      on(el, '[data-unfile]', 'click', async () => {
        const ok = await confirmSheet({ title: `Unfile “${name}”?`, body: 'Its words stay in your word book, under “not filed yet”.', yes: 'Unfile them' });
        if (ok) { ctx.store.renameCategory(name, ''); toast(`“${name}” is gone; its words are not filed yet`); }
      });
    },
  });
}

// ---------------------------------------------------------------------------
// In a book's details: the words you kept from it
// ---------------------------------------------------------------------------
export function bookWordsBlock(lib, b) {
  const ws = wordsOfBook(lib, b.id);
  if (!ws.length && b.status !== 'reading') return '';
  return `<div class="section-head mt"><span class="sc">words from this book</span><span class="hint">${ws.length ? numWords(ws.length) : 'none yet'}</span></div>
    ${ws.map((w) => {
      const f = firstSense(w);
      return `<button type="button" class="word-row" data-word="${esc(w.id)}"><span class="w">${esc(w.word)}</span>${f ? `<span class="d">${esc(posShort(f.pos))} ${esc(f.def)}</span>` : ''}</button>`;
    }).join('')}
    <div class="links mt-s"><button type="button" class="link small" data-wlookup>Look up a word</button>${ws.length ? '<span class="dot" aria-hidden="true">·</span><button type="button" class="link small" data-allwords>All your words ›</button>' : ''}</div>`;
}

export function mountBookWords(el, ctx, bookId) {
  on(el, '[data-word]', 'click', (e) => wordSheet(ctx, e.currentTarget.dataset.word));
  on(el, '[data-wlookup]', 'click', () => lookupSheet(ctx, { bookId }));
  on(el, '[data-allwords]', 'click', () => { closeSheet(); ctx.go('#/words'); });
}

