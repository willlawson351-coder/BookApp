// Bottom sheets: log pages, rate, book details/edit, add a book (with look-up), goals, day targets, import.
import { esc, toast, openSheet, closeSheet, renderSheet, confirmSheet } from './ui.js';
import {
  readingBooks, listBooks, pagesDone, pagesByDate, dayTarget, goalProgress, genreOf, daysToFinish, listForecast,
  streakInfo, scheduleDays, pagesByDateBook, genreColor,
} from './calc.js';
import { addDays, startOfMonth, endOfMonth, fmtShort, fmtShortYear, fmtLong, yearOf, isValidDate, diffDays } from './dates.js';
import { searchBooks, suggestTags } from './lookup.js';
import { sampleLibrary } from './sample.js';
import { normalise } from './store.js';
import { stars, cover, stove, heat } from './parts.js';
import { words, Words, num } from './words.js';
import { bookWordsBlock, mountBookWords } from './wordsheets.js';

const starButtons = (value, act = 'star') => `<div class="stars" role="group" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) =>
  `<button type="button" class="star" data-${act}="${n}" aria-pressed="${n <= value}" aria-label="${n} ${n === 1 ? 'star' : 'stars'}">${n <= value ? '★' : '☆'}</button>`).join('')}</div>`;

function allTags(lib) {
  const s = new Set();
  for (const b of Object.values(lib.books)) for (const t of b.tags) s.add(t);
  return [...s].sort((a, b) => a.localeCompare(b));
}

function on(el, sel, ev, fn) {
  el.querySelectorAll(sel).forEach((n) => n.addEventListener(ev, fn));
}

// ---------------------------------------------------------------------------
// Log pages
// ---------------------------------------------------------------------------
export function logSheet(ctx, bookId) {
  const desk = readingBooks(ctx.lib);
  const st = {
    bookId: bookId && ctx.lib.books[bookId] ? bookId : desk[0] && desk[0].id,
    mode: 'pages',
    day: 'today',
    date: ctx.today,
    value: null,
  };
  const book = () => ctx.lib.books[st.bookId];
  const defaultValue = () => {
    const b = book();
    if (!b) return 0;
    const readToday = pagesByDate(ctx.lib).get(ctx.today) || 0;
    const want = Math.max(1, dayTarget(ctx.lib.settings, ctx.today) - readToday) || 20;
    const pages = Math.min(want, b.pages - pagesDone(b));
    return st.mode === 'pages' ? pages : pagesDone(b) + pages;
  };
  const date = () => (st.day === 'today' ? ctx.today : st.day === 'yesterday' ? addDays(ctx.today, -1) : st.date);

  openSheet({
    render() {
      const lib = ctx.lib;
      const b = book();
      const deskNow = readingBooks(lib);
      if (!b) {
        const next = listBooks(lib).slice(0, 3);
        return `<h2>Log reading</h2>
          <p class="prose" style="font-size:17px">Nothing on the desk yet. Start a book first:</p>
          <div class="actions">${next.map((x) => `<button class="btn ghost wide" data-start="${esc(x.id)}">Start ${esc(x.title)}</button>`).join('')}
          <button class="btn ghost wide" data-add>Add a book</button></div>`;
      }
      if (st.value === null) st.value = defaultValue();
      const done = pagesDone(b);
      const after = st.mode === 'pages' ? done + st.value : st.value;
      const delta = Math.max(0, Math.min(b.pages, after)) - done;
      const finishes = Math.min(b.pages, after) >= b.pages;
      const choices = [...new Set([...deskNow.map((x) => x.id), b.id])].map((id) => lib.books[id]);
      return `<h2>Log reading</h2>
        ${choices.length > 1 ? `<div class="chips mt-s" role="group" aria-label="Book">${choices.map((x) =>
          `<button type="button" class="chip" data-book="${esc(x.id)}" aria-pressed="${x.id === b.id}">${esc(x.title)}</button>`).join('')}</div>`
        : `<div class="kicker">${esc(b.title)}</div>`}
        <p class="hint mt-s">On page ${done} of ${b.pages}.</p>
        <div class="words" role="group" aria-label="How to log">
          <button class="word" data-mode="pages" aria-pressed="${st.mode === 'pages'}">pages read</button>
          <button class="word" data-mode="page" aria-pressed="${st.mode === 'page'}">now on page</button>
        </div>
        <div class="stepper mt-s">
          <button class="sbtn" data-step="-10" aria-label="Ten fewer">−10</button>
          <button class="sbtn" data-step="-1" aria-label="One fewer">−1</button>
          <label class="visually-hidden" for="log-value">${st.mode === 'pages' ? 'Pages read' : 'Page you are on now'}</label>
          <input class="input" id="log-value" data-key="log-value" type="number" inputmode="numeric" min="0" max="${st.mode === 'pages' ? b.pages - done : b.pages}" value="${st.value}">
          <button class="sbtn" data-step="1" aria-label="One more">+1</button>
          <button class="sbtn" data-step="10" aria-label="Ten more">+10</button>
        </div>
        <div class="words mt-s" role="group" aria-label="When">
          <button class="word" data-day="today" aria-pressed="${st.day === 'today'}">today</button>
          <button class="word" data-day="yesterday" aria-pressed="${st.day === 'yesterday'}">yesterday</button>
          <button class="word" data-day="other" aria-pressed="${st.day === 'other'}">another day</button>
        </div>
        ${st.day === 'other' ? `<div class="field"><label for="log-date">date</label><input class="input" id="log-date" data-key="log-date" type="date" max="${ctx.today}" value="${st.date}"></div>` : ''}
        <p class="hint mt" data-preview>${delta === 0 ? 'No change.' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'page' : 'pages'} on ${esc(fmtShort(date()))}. ${finishes ? 'That finishes the book.' : `Then on page ${done + delta}.`}`}</p>
        <div class="actions"><button class="btn wide" data-save ${delta === 0 ? 'disabled' : ''}>${finishes ? 'Save and finish' : 'Save'}</button></div>`;
    },
    mount(el) {
      on(el, '[data-start]', 'click', (e) => { ctx.store.startReading(e.currentTarget.dataset.start, ctx.today); st.bookId = e.currentTarget.dataset.start; st.value = null; renderSheet(); });
      on(el, '[data-add]', 'click', () => addSheet(ctx, { status: 'reading' }));
      on(el, '[data-book]', 'click', (e) => { st.bookId = e.currentTarget.dataset.book; st.value = null; renderSheet(); });
      on(el, '[data-mode]', 'click', (e) => { st.mode = e.currentTarget.dataset.mode; st.value = null; renderSheet(); });
      on(el, '[data-day]', 'click', (e) => { st.day = e.currentTarget.dataset.day; renderSheet(); });
      on(el, '[data-step]', 'click', (e) => {
        const b = book();
        const max = st.mode === 'pages' ? b.pages - pagesDone(b) : b.pages;
        st.value = Math.max(0, Math.min(max, (Number(st.value) || 0) + Number(e.currentTarget.dataset.step)));
        renderSheet();
      });
      const inp = el.querySelector('#log-value');
      if (inp) inp.addEventListener('input', () => { st.value = Math.max(0, Math.round(Number(inp.value) || 0)); updatePreview(el); });
      const d = el.querySelector('#log-date');
      if (d) d.addEventListener('change', () => { if (isValidDate(d.value) && d.value <= ctx.today) st.date = d.value; renderSheet(); });
      on(el, '[data-save]', 'click', () => {
        const b = book();
        const when = date();
        const r = ctx.store.logReading(b.id, st.mode === 'pages' ? { pages: st.value } : { toPage: st.value }, when);
        if (r.finished) rateSheet(ctx, b.id, true);
        else { closeSheet(); toast(`Logged ${r.delta} ${Math.abs(r.delta) === 1 ? 'page' : 'pages'} of ${b.title}`); }
      });
    },
  });
  function updatePreview(el) {
    const b = book();
    const done = pagesDone(b);
    const after = st.mode === 'pages' ? done + st.value : st.value;
    const delta = Math.max(0, Math.min(b.pages, after)) - done;
    const p = el.querySelector('[data-preview]');
    if (p) p.textContent = delta === 0 ? 'No change.' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)} pages on ${fmtShort(date())}. ${Math.min(b.pages, after) >= b.pages ? 'That finishes the book.' : `Then on page ${done + delta}.`}`;
    const s = el.querySelector('[data-save]');
    if (s) s.disabled = delta === 0;
  }
}

// ---------------------------------------------------------------------------
// Rate
// ---------------------------------------------------------------------------
export function rateSheet(ctx, bookId, justFinished = false) {
  const st = { value: (ctx.lib.books[bookId] && ctx.lib.books[bookId].rating) || 0 };
  openSheet({
    render() {
      const b = ctx.lib.books[bookId];
      if (!b) return '<h2>Book not found</h2>';
      const d = daysToFinish(b);
      return `<div class="book-head">${cover(ctx.lib, b, 72)}<div class="txt">${justFinished ? '<div class="kicker">finished</div>' : ''}
        <h2>${esc(b.title)}</h2></div></div>
        <p class="hint">${justFinished ? `All ${num(b.pages)} pages${d ? `, in ${words(d)} ${d === 1 ? 'day' : 'days'}` : ''}. How was it?` : 'Taller on the shelf means better loved.'}</p>
        <div class="mt" style="display:flex;justify-content:center">${starButtons(st.value)}</div>
        <div class="actions">
          <button class="btn wide" data-save ${st.value ? '' : 'disabled'}>Save rating</button>
          <button class="btn ghost wide" data-skip>${justFinished ? 'Skip for now' : 'Cancel'}</button>
        </div>`;
    },
    mount(el) {
      on(el, '[data-star]', 'click', (e) => { st.value = Number(e.currentTarget.dataset.star); renderSheet(); });
      on(el, '[data-save]', 'click', () => {
        const b = ctx.lib.books[bookId];
        ctx.store.setRating(bookId, st.value);
        closeSheet();
        toast(justFinished ? `Finished ${b.title}, ${st.value} ${st.value === 1 ? 'star' : 'stars'}` : 'Rating saved');
      });
      on(el, '[data-skip]', 'click', () => {
        const b = ctx.lib.books[bookId];
        closeSheet();
        if (justFinished && b) toast(`Finished ${b.title}`);
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Book details and editing
// ---------------------------------------------------------------------------
export function bookSheet(ctx, bookId) {
  const st = { editing: false, form: null, newTag: '' };
  const startEdit = (b) => {
    st.editing = true;
    st.form = { title: b.title, author: b.author, pages: String(b.pages), tags: [...b.tags], notes: b.notes || '', startedAt: b.startedAt || '', finishedAt: b.finishedAt || '' };
  };
  openSheet({
    render() {
      const lib = ctx.lib;
      const b = lib.books[bookId];
      if (!b) return '<h2>That book has gone</h2><div class="actions"><button class="btn ghost wide" data-close>Close</button></div>';
      if (st.editing) return editForm(lib, b, st);
      const y = yearOf(ctx.today);
      const fc = listForecast(lib, ctx.today);
      let status;
      if (b.status === 'reading') status = `reading · page ${pagesDone(b)} of ${b.pages} · ${Math.round((pagesDone(b) / b.pages) * 100)}%`;
      else if (b.status === 'list') status = `list · number ${lib.listOrder.indexOf(b.id) + 1}${fc.byId[b.id] && fc.byId[b.id].finish ? ` · done by ${fmtShortYear(fc.byId[b.id].finish, y)}` : ''}`;
      else status = `finished · ${b.finishedAt ? fmtShortYear(b.finishedAt, y) : ''}`;
      const btn = (attr, label, ghost = true) => `<button class="btn ${ghost ? 'ghost' : ''} wide" ${attr}>${label}</button>`;
      let acts = '';
      if (b.status === 'list') acts = btn('data-start', 'Start reading', false) + btn('data-top', 'Move to top') + btn('data-pile', 'Reorder in the pile');
      if (b.status === 'reading') acts = btn('data-log', 'Log pages', false) + btn('data-finish', 'Finished it') + btn('data-back', 'Back to my list');
      if (b.status === 'finished') acts = btn('data-again', 'Read it again (to my list)');
      const d = daysToFinish(b);
      return `<div class="book-head">${cover(lib, b, 92)}<div class="txt">
        <div class="kicker">${esc(status)}</div>
        <h2>${esc(b.title)}</h2>
        <div class="muted">${esc([b.author, `${num(b.pages)} pages`].filter(Boolean).join(' · '))}</div></div></div>
        ${b.tags.length ? `<div class="chips mt-s">${b.tags.map((t) => `<span class="chip" style="display:inline-flex;align-items:center">${esc(t)}</span>`).join('')}</div>` : ''}
        ${b.status === 'finished' ? `<div class="mt">${starButtons(b.rating || 0)}</div>
          <p class="hint">${b.startedAt ? `Started ${esc(fmtShortYear(b.startedAt, y))}. ` : ''}${d ? `Read in ${words(d)} ${d === 1 ? 'day' : 'days'}.` : ''}</p>` : ''}
        ${b.status === 'reading' && b.startedAt ? `<p class="hint mt-s">Started ${esc(fmtShortYear(b.startedAt, y))}.</p>` : ''}
        ${b.notes ? `<p class="prose mt" style="font-size:17px;white-space:pre-line">${esc(b.notes)}</p>` : ''}
        ${bookWordsBlock(lib, b)}
        <div class="actions">${acts}</div>
        <div class="links mt">
          <button class="link small" data-edit>Edit details</button><span class="dot" aria-hidden="true">·</span>
          <button class="link small danger" data-delete>Delete</button>
        </div>`;
    },
    mount(el) {
      const b = ctx.lib.books[bookId];
      on(el, '[data-close]', 'click', () => closeSheet());
      if (!b) return;
      if (!st.editing) mountBookWords(el, ctx, b.id);
      on(el, '[data-star]', 'click', (e) => { ctx.store.setRating(b.id, Number(e.currentTarget.dataset.star)); toast('Rating saved'); });
      on(el, '[data-start]', 'click', () => { ctx.store.startReading(b.id, ctx.today); closeSheet(); toast(`Started ${b.title}`); });
      on(el, '[data-top]', 'click', () => { ctx.store.moveInList(b.id, 0); closeSheet(); toast(`${b.title} is next`); });
      on(el, '[data-pile]', 'click', () => { closeSheet(); ctx.ui.lift = b.id; ctx.go(`#/pile?lift=${encodeURIComponent(b.id)}`); });
      on(el, '[data-log]', 'click', () => logSheet(ctx, b.id));
      on(el, '[data-finish]', 'click', () => { ctx.store.finishBook(b.id, ctx.today); rateSheet(ctx, b.id, true); });
      on(el, '[data-back]', 'click', () => { ctx.store.toList(b.id, 'top'); closeSheet(); toast(`${b.title} is back at the top of your list`); });
      on(el, '[data-again]', 'click', () => {
        // a re-read is a new copy, so the finished one keeps its place in your history
        const id = ctx.store.addBook({ title: b.title, author: b.author, pages: b.pages, tags: b.tags, status: 'list', position: 'top', coverUrl: b.coverUrl, isbn: b.isbn });
        closeSheet(); toast(`${b.title} is at the top of your list`);
        ctx.ui.selected = id;
      });
      on(el, '[data-edit]', 'click', () => { startEdit(ctx.lib.books[bookId]); renderSheet(); });
      on(el, '[data-delete]', 'click', async () => {
        const ok = await confirmSheet({ title: `Delete ${b.title}?`, body: 'Its pages come out of your stats too. This cannot be undone.', yes: 'Delete book', danger: true });
        if (ok) {
          const snap = ctx.store.snapshot();
          ctx.store.deleteBook(b.id);
          if (ctx.ui.selected === b.id) ctx.ui.selected = null;
          toast(`${b.title} deleted`, { action: 'Undo', onAction: () => { ctx.store.restore(snap); toast(`${b.title} is back`); } });
        }
      });
      // edit mode
      const f = st.form;
      if (!st.editing || !f) return;
      for (const k of ['title', 'author', 'pages', 'notes', 'startedAt', 'finishedAt']) {
        const inp = el.querySelector(`[data-key="ed-${k}"]`);
        if (inp) inp.addEventListener('input', () => { f[k] = inp.value; });
      }
      on(el, '[data-tag]', 'click', (e) => {
        const t = e.currentTarget.dataset.tag;
        f.tags = f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t];
        renderSheet();
      });
      const nt = el.querySelector('[data-key="ed-newtag"]');
      const addTag = () => { const t = (nt.value || '').trim(); if (t && !f.tags.includes(t)) f.tags.push(t); st.newTag = ''; renderSheet(); };
      if (nt) {
        nt.addEventListener('input', () => { st.newTag = nt.value; });
        nt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });
      }
      on(el, '[data-addtag]', 'click', addTag);
      on(el, '[data-cancel]', 'click', () => { st.editing = false; renderSheet(); });
      on(el, '[data-save]', 'click', () => {
        const err = el.querySelector('[data-err]');
        const pages = Math.round(Number(f.pages));
        if (!f.title.trim()) { err.textContent = 'A book needs a title.'; err.hidden = false; return; }
        if (!(pages >= 1)) { err.textContent = 'Pages must be a number above zero.'; err.hidden = false; return; }
        const patch = { title: f.title, author: f.author, pages, tags: f.tags, notes: f.notes };
        if (isValidDate(f.startedAt)) patch.startedAt = f.startedAt; else if (!f.startedAt) patch.startedAt = null;
        if (b.status === 'finished' && isValidDate(f.finishedAt)) patch.finishedAt = f.finishedAt;
        if (patch.startedAt && patch.finishedAt && patch.startedAt > patch.finishedAt) { err.textContent = 'The start date is after the finish date.'; err.hidden = false; return; }
        ctx.store.updateBook(b.id, patch);
        st.editing = false;
        renderSheet();
        toast('Saved');
      });
    },
  });
}

function tagPicker(lib, selected, suggested = [], keyPrefix = 'ed') {
  const tags = [...new Set([...suggested, ...selected, ...allTags(lib)])];
  return `<div class="field"><span class="label-text">tags · the first one sets the spine colour</span>
    <div class="chips">${tags.map((t) => `<button type="button" class="chip${suggested.includes(t) && !selected.includes(t) ? ' suggest' : ''}" data-tag="${esc(t)}" aria-pressed="${selected.includes(t)}">${selected.includes(t) ? '✓ ' : ''}${esc(t)}</button>`).join('')}</div>
    <div class="cols-3 mt-s"><label class="visually-hidden" for="${keyPrefix}-newtag">New tag</label><input class="input" id="${keyPrefix}-newtag" data-key="${keyPrefix}-newtag" placeholder="New tag, e.g. Book club">
    <button type="button" class="btn ghost" data-addtag>Add tag</button></div></div>`;
}

function editForm(lib, b, st) {
  const f = st.form;
  return `<h2>Edit book</h2>
    <div class="field"><label for="ed-title">title</label><input class="input" id="ed-title" data-key="ed-title" value="${esc(f.title)}"></div>
    <div class="cols-3"><div class="field"><label for="ed-author">author</label><input class="input" id="ed-author" data-key="ed-author" value="${esc(f.author)}"></div>
    <div class="field"><label for="ed-pages">pages</label><input class="input" id="ed-pages" data-key="ed-pages" type="number" inputmode="numeric" min="1" value="${esc(f.pages)}"></div></div>
    ${tagPicker(lib, f.tags)}
    ${b.status !== 'list' ? `<div class="cols"><div class="field"><label for="ed-startedAt">started</label><input class="input" id="ed-startedAt" data-key="ed-startedAt" type="date" value="${esc(f.startedAt)}"></div>
      ${b.status === 'finished' ? `<div class="field"><label for="ed-finishedAt">finished</label><input class="input" id="ed-finishedAt" data-key="ed-finishedAt" type="date" value="${esc(f.finishedAt)}"></div>` : '<div></div>'}</div>` : ''}
    <div class="field"><label for="ed-notes">notes</label><textarea class="textarea" id="ed-notes" data-key="ed-notes">${esc(f.notes)}</textarea></div>
    <div class="error" data-err hidden></div>
    <div class="actions"><button class="btn wide" data-save>Save changes</button><button class="btn ghost wide" data-cancel>Cancel</button></div>`;
}

// ---------------------------------------------------------------------------
// Add a book (with Open Library look-up)
// ---------------------------------------------------------------------------
export function addSheet(ctx, preset = {}) {
  const st = {
    query: '', loading: false, error: '', results: null, picked: -1,
    title: '', author: '', pages: '', tags: [], suggested: [], coverUrl: '', isbn: '',
    status: preset.status || 'list', position: 'bottom', currentPage: '', startedAt: ctx.today, finishedAt: ctx.today, pastStart: '', rating: 0,
    error2: '',
  };
  let controller = null;
  async function lookup() {
    if (!st.query.trim()) return;
    if (controller) controller.abort();
    controller = new AbortController();
    st.loading = true; st.error = ''; st.results = null; renderSheet();
    try {
      st.results = await searchBooks(st.query, { signal: controller.signal });
      if (!st.results.length) st.error = 'Nothing found. Try the title and author, or fill in the details below.';
    } catch (e) {
      if (e.name === 'AbortError') return;
      st.error = navigator.onLine ? 'The look-up didn’t answer. Fill in the details below instead.' : 'You’re offline. Fill in the details below; you can add a cover later.';
    }
    st.loading = false;
    renderSheet();
  }
  openSheet({
    render() {
      const lib = ctx.lib;
      return `<h2>Add a book</h2>
        <div class="field"><label for="q">look up by title or ISBN</label>
          <div class="cols-3"><input class="input" id="q" data-key="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="e.g. Piranesi" value="${esc(st.query)}">
          <button type="button" class="btn ghost" data-lookup ${st.loading ? 'disabled' : ''}>${st.loading ? 'Looking…' : 'Look up'}</button></div></div>
        ${st.error ? `<p class="error">${esc(st.error)}</p>` : ''}
        ${st.results && st.results.length ? `<div>${st.results.map((r, i) => `<button type="button" class="result" data-pick="${i}" aria-pressed="${st.picked === i}">
          ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span style="width:36px;height:54px;background:var(--wall-deep);flex-shrink:0"></span>'}
          <span style="flex:1;min-width:0"><span class="t" style="display:block">${esc(r.title)}</span><span class="a">${esc([r.author, r.year].filter(Boolean).join(' · '))}</span></span>
          <span style="flex-shrink:0;font-size:15px">${r.pages ? `${num(r.pages)} pp` : '? pp'}</span></button>`).join('')}</div>` : ''}
        <div class="field"><label for="a-title">title</label><input class="input" id="a-title" data-key="a-title" value="${esc(st.title)}" required></div>
        <div class="cols-3"><div class="field"><label for="a-author">author</label><input class="input" id="a-author" data-key="a-author" value="${esc(st.author)}"></div>
        <div class="field"><label for="a-pages">pages</label><input class="input" id="a-pages" data-key="a-pages" type="number" inputmode="numeric" min="1" value="${esc(st.pages)}" required></div></div>
        ${tagPicker(lib, st.tags, st.suggested, 'a')}
        <div class="field"><span class="label-text">add it to</span>
          <div class="words" role="group" aria-label="Add it to">
            <button type="button" class="word" data-status="list" aria-pressed="${st.status === 'list'}">my list</button>
            <button type="button" class="word" data-status="reading" aria-pressed="${st.status === 'reading'}">reading now</button>
            <button type="button" class="word" data-status="finished" aria-pressed="${st.status === 'finished'}">already read</button>
          </div></div>
        ${st.status === 'list' ? `<div class="words" role="group" aria-label="Where on the list">
            <button type="button" class="word" data-pos="top" aria-pressed="${st.position === 'top'}">top of the pile</button>
            <button type="button" class="word" data-pos="bottom" aria-pressed="${st.position === 'bottom'}">bottom</button></div>` : ''}
        ${st.status === 'reading' ? `<div class="cols"><div class="field"><label for="a-cur">on page</label><input class="input" id="a-cur" data-key="a-currentPage" type="number" inputmode="numeric" min="0" value="${esc(st.currentPage)}" placeholder="0"></div>
            <div class="field"><label for="a-start">started</label><input class="input" id="a-start" data-key="a-startedAt" type="date" max="${ctx.today}" value="${esc(st.startedAt)}"></div></div>` : ''}
        ${st.status === 'finished' ? `<div class="cols"><div class="field"><label for="a-ps">started (optional)</label><input class="input" id="a-ps" data-key="a-pastStart" type="date" max="${ctx.today}" value="${esc(st.pastStart)}"></div>
            <div class="field"><label for="a-fin">finished</label><input class="input" id="a-fin" data-key="a-finishedAt" type="date" max="${ctx.today}" value="${esc(st.finishedAt)}"></div></div>
            <p class="hint">With a start date, its pages are spread over the days you read it, so pages-a-day stays honest.</p>
            <div class="field"><span class="label-text">rating</span>${starButtons(st.rating)}</div>` : ''}
        <div class="error" data-err ${st.error2 ? '' : 'hidden'}>${esc(st.error2)}</div>
        <div class="actions"><button class="btn wide" data-save>${st.status === 'list' ? 'Add to my list' : st.status === 'reading' ? 'Start reading' : 'Add to finished'}</button></div>`;
    },
    mount(el) {
      const bind = (key, prop, fn) => {
        const inp = el.querySelector(`[data-key="${key}"]`);
        if (inp) inp.addEventListener('input', () => { st[prop] = inp.value; if (fn) fn(inp); });
      };
      bind('q', 'query');
      bind('a-title', 'title'); bind('a-author', 'author'); bind('a-pages', 'pages');
      bind('a-currentPage', 'currentPage'); bind('a-startedAt', 'startedAt'); bind('a-pastStart', 'pastStart'); bind('a-finishedAt', 'finishedAt');
      bind('a-newtag', 'newTag');
      const q = el.querySelector('[data-key="q"]');
      if (q) q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookup(); } });
      on(el, '[data-lookup]', 'click', lookup);
      on(el, '[data-pick]', 'click', (e) => {
        const r = st.results[Number(e.currentTarget.dataset.pick)];
        st.picked = Number(e.currentTarget.dataset.pick);
        st.title = r.title; st.author = r.author; if (r.pages) st.pages = String(r.pages);
        st.coverUrl = r.coverUrl; st.isbn = r.isbn;
        st.suggested = r.tags;
        if (!st.tags.length) st.tags = r.tags.slice(0, 2);
        renderSheet();
      });
      on(el, '[data-tag]', 'click', (e) => {
        const t = e.currentTarget.dataset.tag;
        st.tags = st.tags.includes(t) ? st.tags.filter((x) => x !== t) : [...st.tags, t];
        renderSheet();
      });
      const nt = el.querySelector('[data-key="a-newtag"]');
      const addTag = () => { const t = (st.newTag || '').trim(); if (t && !st.tags.includes(t)) st.tags.push(t); st.newTag = ''; renderSheet(); };
      if (nt) nt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });
      on(el, '[data-addtag]', 'click', addTag);
      on(el, '[data-status]', 'click', (e) => { st.status = e.currentTarget.dataset.status; renderSheet(); });
      on(el, '[data-pos]', 'click', (e) => { st.position = e.currentTarget.dataset.pos; renderSheet(); });
      on(el, '[data-star]', 'click', (e) => { st.rating = Number(e.currentTarget.dataset.star); renderSheet(); });
      on(el, '[data-save]', 'click', () => {
        const pages = Math.round(Number(st.pages));
        const fail = (m) => { st.error2 = m; renderSheet(); };
        if (!st.title.trim()) return fail('A book needs a title.');
        if (!(pages >= 1)) return fail('How many pages? Pages drive everything here.');
        if (st.status === 'finished' && !isValidDate(st.finishedAt)) return fail('When did you finish it?');
        if (st.status === 'finished' && st.pastStart && st.pastStart > st.finishedAt) return fail('The start date is after the finish date.');
        if (st.status === 'reading' && Number(st.currentPage) > pages) return fail('That page is past the end of the book.');
        const id = ctx.store.addBook({
          title: st.title, author: st.author, pages, tags: st.tags, status: st.status, position: st.position,
          coverUrl: st.coverUrl, isbn: st.isbn,
          currentPage: st.status === 'reading' ? Number(st.currentPage) || 0 : 0,
          startedAt: st.status === 'reading' ? st.startedAt : st.status === 'finished' ? (st.pastStart || null) : null,
          finishedAt: st.finishedAt, rating: st.rating,
        });
        closeSheet();
        ctx.ui.selected = id;
        toast(st.status === 'list' ? `${st.title} is on your list` : st.status === 'reading' ? `Started ${st.title}` : `${st.title} is on the shelf`);
      });
    },
    onClose() { if (controller) controller.abort(); },
  });
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------
export function goalSheet(ctx, goalId) {
  const existing = goalId && ctx.lib.goals[goalId];
  const t = ctx.today;
  const nextMonthStart = addDays(endOfMonth(t), 1);
  const presets = {
    'this-month': ['the rest of this month', t, endOfMonth(t)],
    'next-month': ['next month', nextMonthStart, endOfMonth(nextMonthStart)],
    'three-months': ['three months', t, addDays(t, 89)],
  };
  const st = existing
    ? { name: existing.name, preset: 'custom', start: existing.start, end: existing.end, picked: new Set(existing.bookIds), err: '' }
    : { name: '', preset: 'next-month', start: presets['next-month'][1], end: presets['next-month'][2], picked: new Set(), err: '' };
  openSheet({
    render() {
      const lib = ctx.lib;
      const candidates = [...readingBooks(lib), ...listBooks(lib)];
      for (const id of st.picked) if (lib.books[id] && !candidates.includes(lib.books[id])) candidates.push(lib.books[id]);
      const ids = [...st.picked].filter((id) => lib.books[id]);
      const valid = isValidDate(st.start) && isValidDate(st.end) && st.start <= st.end;
      const prog = valid && ids.length ? goalProgress(lib, { start: st.start, end: st.end, bookIds: ids }, t) : null;
      const target = lib.settings.dailyTarget;
      let preview = '<p class="hint">Tick some books to see the pace.</p>';
      if (prog) {
        const fromDay = t > st.start ? t : st.start;
        const daysAvail = Math.max(1, diffDays(fromDay, st.end) + 1);
        const perDay = prog.remaining / daysAvail;
        preview = `<div class="cols"><div><div class="sc">pages a day</div><div class="big">${num(Math.ceil(perDay))}</div>
            <div class="hint">${num(prog.remaining)} pages over ${daysAvail} ${daysAvail === 1 ? 'day' : 'days'}</div></div>
          <div><div class="sc">a book every</div><div class="big">${(prog.totalDays / ids.length).toFixed(1)} days</div>
            <div class="hint">${ids.length} ${ids.length === 1 ? 'book' : 'books'} in ${prog.totalDays} days</div></div></div>
          <p class="prose mt-s" style="font-size:16px">${target ? (perDay > target ? `That's <span class="behind">${words(Math.ceil(perDay - target))} a day more</span> than your usual ${words(target)}.` : `That fits inside your usual <span class="ahead">${words(target)} a day</span>.`) : ''}</p>`;
      }
      return `<h2>${existing ? 'Edit goal' : 'New goal'}</h2>
        <div class="field"><label for="g-name">name</label><input class="input" id="g-name" data-key="g-name" placeholder="e.g. January: four books" value="${esc(st.name)}"></div>
        <div class="field"><span class="label-text">when</span>
          <div class="words" role="group" aria-label="When">
            ${Object.entries(presets).map(([k, [l]]) => `<button type="button" class="word" data-preset="${k}" aria-pressed="${st.preset === k}">${esc(l)}</button>`).join('')}
            <button type="button" class="word" data-preset="custom" aria-pressed="${st.preset === 'custom'}">pick dates</button>
          </div></div>
        ${st.preset === 'custom' ? `<div class="cols"><div class="field"><label for="g-start">from</label><input class="input" id="g-start" data-key="g-start" type="date" value="${esc(st.start)}"></div>
          <div class="field"><label for="g-end">to</label><input class="input" id="g-end" data-key="g-end" type="date" value="${esc(st.end)}"></div></div>`
        : `<p class="hint">${esc(fmtLong(st.start))} to ${esc(fmtLong(st.end))}</p>`}
        <div class="field"><span class="label-text">books, in your list order</span>
          <div>${candidates.length ? candidates.map((b) => `<label class="check"><input type="checkbox" data-pick="${esc(b.id)}" ${st.picked.has(b.id) ? 'checked' : ''}>
            <span>${esc(b.title)}${b.status === 'reading' ? ' <span class="hint">(reading)</span>' : b.status === 'finished' ? ' <span class="hint">(finished)</span>' : ''}</span><span class="pp">${num(b.pages)} pp</span></label>`).join('')
            : '<p class="hint">Your list is empty. Add some books first.</p>'}</div></div>
        <div class="preview">${valid ? preview : '<p class="error">The end date must be on or after the start date.</p>'}</div>
        <div class="error" ${st.err ? '' : 'hidden'}>${esc(st.err)}</div>
        <div class="actions"><button class="btn wide" data-save>${existing ? 'Save goal' : 'Create goal'}</button>
          ${existing ? '<button class="btn ghost wide" data-delete style="color:var(--rust);border-color:var(--rust)">Delete goal</button>' : ''}</div>`;
    },
    mount(el) {
      const name = el.querySelector('[data-key="g-name"]');
      if (name) name.addEventListener('input', () => { st.name = name.value; });
      on(el, '[data-preset]', 'click', (e) => {
        const k = e.currentTarget.dataset.preset;
        st.preset = k;
        if (presets[k]) { st.start = presets[k][1]; st.end = presets[k][2]; }
        renderSheet();
      });
      for (const k of ['start', 'end']) {
        const inp = el.querySelector(`[data-key="g-${k}"]`);
        if (inp) inp.addEventListener('change', () => { st[k] = inp.value; renderSheet(); });
      }
      on(el, '[data-pick]', 'change', (e) => {
        const id = e.currentTarget.dataset.pick;
        if (e.currentTarget.checked) st.picked.add(id); else st.picked.delete(id);
        renderSheet();
      });
      on(el, '[data-save]', 'click', () => {
        const ids = [...st.picked].filter((id) => ctx.lib.books[id]);
        const fail = (m) => { st.err = m; renderSheet(); };
        if (!isValidDate(st.start) || !isValidDate(st.end) || st.start > st.end) return fail('Check the dates.');
        if (!ids.length) return fail('Pick at least one book.');
        const total = ids.reduce((s, id) => s + ctx.lib.books[id].pages, 0);
        const fallback = `${Words(ids.length)} ${ids.length === 1 ? 'book' : 'books'} by ${fmtShort(st.end)}`;
        const id = ctx.store.saveGoal({ id: existing && existing.id, name: st.name || fallback, start: st.start, end: st.end, bookIds: ids });
        closeSheet();
        toast(existing ? 'Goal saved' : `Goal set: ${num(total)} pages`);
        ctx.go(`#/goals/${encodeURIComponent(id)}`);
      });
      on(el, '[data-delete]', 'click', async () => {
        if (await confirmSheet({ title: `Delete ${existing.name}?`, body: 'The books stay in your library.', yes: 'Delete goal', danger: true })) {
          const snap = ctx.store.snapshot();
          ctx.store.deleteGoal(existing.id);
          toast('Goal deleted', { action: 'Undo', onAction: () => { ctx.store.restore(snap); ctx.go(`#/goals/${encodeURIComponent(existing.id)}`); } });
          ctx.go('#/goals');
        }
      });
    },
  });
}

// ---------------------------------------------------------------------------
// One day's target (from the calendar on Me)
// ---------------------------------------------------------------------------
export function daySheet(ctx, date) {
  const s = ctx.lib.settings;
  const st = { value: String(dayTarget(s, date)) };
  openSheet({
    render() {
      const settings = ctx.lib.settings;
      const over = settings.targetOverrides[date] !== undefined;
      return `<div class="kicker">${over ? 'customised' : 'your usual target'}</div>
        <h2>${esc(fmtLong(date))}</h2>
        <div class="chips mt-s">${[0, 15, 30, 45, 60, 90].map((n) => `<button type="button" class="chip" data-quick="${n}" aria-pressed="${String(n) === st.value}">${n === 0 ? 'a day off' : n}</button>`).join('')}</div>
        <div class="field"><label for="day-v">pages that day</label><input class="input" id="day-v" data-key="day-v" type="number" inputmode="numeric" min="0" value="${esc(st.value)}"></div>
        <div class="actions"><button class="btn wide" data-save>Save</button>
        ${over ? `<button class="btn ghost wide" data-reset>Back to the usual ${settings.dailyTarget}</button>` : ''}</div>`;
    },
    mount(el) {
      const inp = el.querySelector('[data-key="day-v"]');
      inp.addEventListener('input', () => { st.value = inp.value; });
      on(el, '[data-quick]', 'click', (e) => { st.value = e.currentTarget.dataset.quick; renderSheet(); });
      on(el, '[data-save]', 'click', () => {
        const v = Math.round(Number(st.value));
        if (!(v >= 0)) return;
        if (v === ctx.lib.settings.dailyTarget) ctx.store.setOverride(date, null); else ctx.store.setOverride(date, v);
        closeSheet();
        toast(`${fmtShort(date)}: ${v === 0 ? 'a day off' : `${v} pages`}`);
      });
      on(el, '[data-reset]', 'click', () => { ctx.store.setOverride(date, null); closeSheet(); toast(`${fmtShort(date)}: back to the usual`); });
    },
  });
}

// ---------------------------------------------------------------------------
// Import a backup
// ---------------------------------------------------------------------------
export function importSheet(ctx, text, fileName) {
  let parsed = null, err = '';
  try {
    const raw = JSON.parse(text);
    parsed = normalise(raw && raw.library ? raw.library : raw);
    if (!Object.keys(parsed.books).length) err = 'That file has no books in it.';
  } catch {
    err = 'That isn’t a BookApp backup (it couldn’t be read as JSON).';
  }
  openSheet({
    render() {
      if (err) return `<h2>Import a backup</h2><p class="error">${esc(err)}</p><div class="actions"><button class="btn ghost wide" data-close>Close</button></div>`;
      const n = Object.keys(parsed.books).length;
      return `<h2>Import a backup</h2>
        <p class="prose" style="font-size:17px"><span class="it">${esc(fileName)}</span> holds ${num(n)} ${n === 1 ? 'book' : 'books'} and ${num(Object.keys(parsed.log).length)} days of logged reading.</p>
        <div class="actions">
          <button class="btn wide" data-merge>Merge with this library</button>
          <p class="hint" style="margin:0">Keeps everything here and adds anything missing. Where both have the same book, the newer edit wins.</p>
          <button class="btn ghost wide" data-replace>Replace this library</button>
          <button class="btn ghost wide" data-close style="border-color:transparent">Cancel</button>
        </div>`;
    },
    mount(el) {
      on(el, '[data-close]', 'click', () => closeSheet());
      on(el, '[data-merge]', 'click', () => {
        const r = ctx.store.importJSON(text, 'merge');
        closeSheet();
        toast(r.added > 0 ? `Merged: ${r.added} ${r.added === 1 ? 'book' : 'books'} added` : 'Merged: nothing new');
      });
      on(el, '[data-replace]', 'click', async () => {
        if (await confirmSheet({ title: 'Replace your library?', body: 'Everything here is swapped for the backup.', yes: 'Replace', danger: true })) {
          const r = ctx.store.importJSON(text, 'replace');
          toast(`Library replaced: ${r.books} books`);
        }
      });
    },
  });
}

// ---------------------------------------------------------------------------
export async function loadSample(ctx) {
  if (Object.keys(ctx.lib.books).length) {
    const ok = await confirmSheet({ title: 'Swap in the sample books?', body: 'This replaces the books on this device with about two years of sample reading.', yes: 'Use sample books', danger: true });
    if (!ok) return;
  }
  ctx.store.replaceAll(sampleLibrary(ctx.today));
  toast('Sample books loaded. Remove them any time from Me.');
}

export { suggestTags, genreOf, stars, Words };

// ---------------------------------------------------------------------------
// Your streak (tap the stove on Today). STRATEGY §8.8–8.12.
// ---------------------------------------------------------------------------
const MILESTONE_NAMES = { 7: 'a week', 14: 'a fortnight', 30: 'a month', 50: 'fifty days', 100: 'a hundred days', 200: 'two hundred days', 365: 'a year', 500: 'five hundred days', 1000: 'a thousand days' };

export function streakSheet(ctx) {
  openSheet({
    render() {
      const lib = ctx.lib, t = ctx.today, y = yearOf(t);
      const st = streakInfo(lib, t);
      const byDate = pagesByDate(lib, { actual: true });
      const perBook = pagesByDateBook(lib);
      const sched = new Map(scheduleDays(byDate, t, lib.settings).map((x) => [x.date, x]));
      const n = st.current;
      const pp = (k) => `${words(k)} ${k === 1 ? 'page' : 'pages'}`;
      let h, sub;
      if (st.state === 'out' || st.state === 'none') {
        h = 'The fire is out';
        sub = st.lastRun
          ? `Your last run was ${words(st.lastRun.days)} ${st.lastRun.days === 1 ? 'day' : 'days'}, ending ${fmtShortYear(st.lastRun.to, y)}. Read ${pp(st.needToday)} today to light it again.`
          : `Read ${pp(st.needToday)} today to light it.`;
      } else {
        h = `${Words(n)} ${n === 1 ? 'day' : 'days'} running`;
        if (st.state === 'waiting') sub = `The embers are waiting: ${pp(st.needToday)} more today keep it going.`;
        else if (!st.readToday && st.targetToday > 0) sub = 'A spare log is keeping it in today. Read a page to add today to the run.';
        else sub = n === 1 ? 'It starts here.' : `On schedule since ${fmtLong(st.since)}.`;
      }
      // the last fortnight, as little books (faded: the day finished behind)
      const days = [];
      for (let i = 13; i >= 0; i--) days.push(addDays(t, -i));
      const maxP = Math.max(1, ...days.map((d) => byDate.get(d) || 0));
      const strip = days.map((d) => {
        const p = byDate.get(d) || 0;
        const rec = sched.get(d);
        const behind = rec && rec.behind && d !== t;
        if (p > 0) {
          const day = perBook.get(d) || {};
          const top = Object.keys(day).sort((a, b) => day[b] - day[a])[0];
          const col = top && lib.books[top] ? genreColor(lib, genreOf(lib.books[top])).bg : '#6B6153';
          const tip = `${fmtShort(d)}: ${p} ${p === 1 ? 'page' : 'pages'}${behind ? ', fell behind' : ''}`;
          return `<span${behind ? ' class="behind"' : ''} title="${esc(tip)}" style="height:${Math.max(10, Math.round((p / maxP) * 42))}px;background-color:${col};box-shadow:inset -1px 0 0 rgba(0,0,0,0.2)"></span>`;
        }
        if (dayTarget(lib.settings, d) === 0) return `<span class="off" title="${esc(`${fmtShort(d)}: a day off`)}"></span>`;
        if (d === t) return `<span class="today-empty" title="Today: nothing yet"></span>`;
        if (rec && !rec.behind && rec.run > 0) return `<span class="carried" title="${esc(`${fmtShort(d)}: no reading, a spare log kept it in`)}"></span>`;
        return `<span class="miss" title="${esc(`${fmtShort(d)}: no reading`)}"></span>`;
      }).join('');
      const best = st.best.days
        ? `${st.best.days} ${st.best.days === 1 ? 'day' : 'days'} · ${fmtShortYear(st.best.from, y)} – ${fmtShortYear(st.best.to, y)}`
        : '—';
      const next = st.nextMilestone && st.state !== 'out'
        ? `${MILESTONE_NAMES[st.nextMilestone] || `${st.nextMilestone} days`}, in ${st.toNext} ${st.toNext === 1 ? 'day' : 'days'}`
        : st.state === 'out' ? 'a week, from your next day on schedule' : '—';
      const logWords = ['none', 'one', 'two', 'three'];
      const logs = st.state === 'lit' || st.state === 'waiting'
        ? st.spareLogs >= 3
          ? 'three: the pile is full'
          : `${logWords[st.spareLogs]}${st.logPages > 0 ? `, ${st.logPages} ${st.logPages === 1 ? 'page' : 'pages'} towards the next` : ''}`
        : null;
      const hh = heat(n);
      const stage = st.state === 'waiting' ? 'embers'
        : st.state !== 'lit' ? 'cold iron'
        : hh < 0.3 ? 'warming up' : hh < 0.55 ? 'drawing well' : hh < 0.75 ? 'burning hot' : hh < 0.95 ? 'roaring' : 'white hot';
      return `<div class="book-head" style="align-items:center">
          ${stove(n, { state: st.state, logs: st.spareLogs, size: 1 })}
          <div class="txt"><div class="kicker">your streak · ${esc(stage)}</div><h2>${esc(h)}</h2><div class="sub" style="font-size:16px">${esc(sub)}</div></div>
        </div>
        ${st.state === 'lit' || st.state === 'waiting' ? `<div class="heat mt" role="img" aria-label="${esc(`How hot the stove is: ${stage}`)}"><span style="width:${Math.max(4, Math.round(hh * 100))}%"></span></div>
        <div class="row hint" style="margin-top:6px"><span>Warming</span><span>Burning well</span><span>White hot</span></div>` : ''}
        <div class="mt"><span class="sc">the last fortnight, a volume a day</span></div>
        <div class="streak-strip" role="img" aria-label="Reading over the last fourteen days, with the days that fell behind faded">${strip}</div>
        <div style="height:6px;background:var(--plank)"></div>
        <div class="hint" style="margin-top:6px">Faded: fell behind that day. Dashed: a day off, which pauses the run without ending it.</div>
        <div style="margin-top:16px;border-top:1px solid var(--rule-strong)">
          ${logs ? `<div class="leader"><span class="t" style="font-size:18px">Spare logs</span><span class="fill"></span><span class="v" style="font-size:17px">${esc(logs)}</span></div>` : ''}
          <div class="leader"><span class="t" style="font-size:18px">Best run</span><span class="fill"></span><span class="v" style="font-size:17px">${esc(best)}</span></div>
          <div class="leader"><span class="t" style="font-size:18px">This year</span><span class="fill"></span><span class="v" style="font-size:17px">${st.readingDaysThisYear} reading ${st.readingDaysThisYear === 1 ? 'day' : 'days'}</span></div>
          <div class="leader"><span class="t" style="font-size:18px">Next milestone</span><span class="fill"></span><span class="v" style="font-size:17px">${esc(next)}</span></div>
        </div>
        <p class="hint mt-s" style="font-size:15px;line-height:1.45">A day counts when you read your target. Every day's worth of pages you read ahead puts a spare log by the stove, and you can keep three. A day you miss burns a log: the run holds, but doesn't grow. Miss a day with no logs left and the fire goes out; it lights again, with a clean slate, on the next day you read your target. The stove burns a little hotter with every day of the run. Days you set to zero in your calendar are days off: they don't break a run.</p>
        <div class="actions">
          ${st.state === 'waiting' || st.state === 'out' ? '<button class="btn wide" data-log>Log today\'s pages</button>' : ''}
          <button class="btn ghost wide" data-days-off>Set days off</button>
        </div>`;
    },
    mount(el) {
      on(el, '[data-log]', 'click', () => logSheet(ctx));
      on(el, '[data-days-off]', 'click', () => { closeSheet(); ctx.go('#/me'); });
    },
  });
}
