// The pile: your list as books lying flat. Top is next; thickness = pages. Hold and drag to reorder.
import { esc, toast } from '../ui.js';
import { yearOf, fmtShortYear, fmtCompact } from '../dates.js';
import { listBooks, listForecast } from '../calc.js';
import { flatBook, plank } from '../parts.js';
import { Words, words, num } from '../words.js';

export const title = () => 'Your list';

function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

export function render(ctx) {
  const { lib, today, ui, route } = ctx;
  const list = listBooks(lib);
  const lift = route.query.lift || ui.lift;
  const liftBook = lift && lib.books[lift] && lib.books[lift].status === 'list' ? lib.books[lift] : null;
  const fc = listForecast(lib, today);
  const maxW = Math.min(window.innerWidth || 390, 480) - 32 - 32 - 112;

  const head = `
  <header class="head">
    <div class="row"><a class="label" href="#/library" style="text-decoration:none">‹ Library</a><button class="link small" data-act="add-to-list">+ Add</button></div>
    <h1 class="h1">The pile</h1>
    <div class="sub">Your list. Top of the pile is next; thicker books, more pages.</div>
  </header>`;

  if (!list.length) {
    return head + `<div class="pile"><div style="height:40px"></div><div class="pile-table">${plank()}</div></div>
      <p class="pad prose mt">Nothing on your list. <button class="link" data-act="add-to-list">Add a book</button> and it lands here.</p>`;
  }

  const items = list.map((b, i) => {
    const w = Math.round(maxW - (hash(b.id) % 34));
    const th = Math.max(24, Math.min(68, Math.round(b.pages / 7.6)));
    const f = fc.byId[b.id];
    const lifted = liftBook && liftBook.id === b.id;
    return `<div class="pile-item${lifted ? ' lifted' : ''}${th < 38 ? ' thin' : ''}" data-id="${esc(b.id)}" data-index="${i}" style="height:${th}px">
      <span class="n" aria-hidden="true">${i + 1}</span>
      <div style="margin-left:${hash(b.id + 'x') % 10}px">${flatBook(lib, b, {
        width: w, thickness: th, act: 'open-book',
        extraAttrs: `aria-roledescription="draggable book" aria-describedby="pile-help" data-pos="${i + 1}"`,
        label: b.title,
      })}</div>
      <span class="meta"><span class="p">${num(b.pages)} pp</span><br><span class="d">${f && f.finish ? `${th < 38 ? '' : 'by '}${esc(fmtCompact(f.finish, yearOf(today)))}` : ''}</span></span>
    </div>`;
  }).join('');

  const total = list.reduce((s, b) => s + b.pages, 0);
  const target = lib.settings.dailyTarget;
  return head + `
  <div class="pile" id="pile">${items}<div class="pile-table">${plank()}</div></div>
  <p class="pad prose mt">${esc(Words(list.length))} ${list.length === 1 ? 'book' : 'books'}, <span class="good">${num(total)} pages</span>.${
    fc.finishAll && target ? ` At ${esc(words(target))} a day the pile is gone by <span class="good">${esc(fmtShortYear(fc.finishAll, yearOf(today)))}</span>.` : ''}</p>
  <p class="pad hint mt-s" id="pile-help">${liftBook
    ? `${esc(liftBook.title)} is lifted: hold it and drag it up or down the pile.`
    : 'Hold a book and drag it up or down. With a keyboard, focus a book and use the arrow keys.'}</p>`;
}

export const actions = {
  'add-to-list'(id, ctx) { import('../sheets.js').then((s) => s.addSheet(ctx, { status: 'list' })); },
};

// ---------------------------------------------------------------------------
// Drag to reorder (long-press on touch, drag on mouse), plus arrow keys.
// ---------------------------------------------------------------------------
export function mount(root, ctx) {
  const pile = root.querySelector('#pile');
  if (!pile) return;
  const items = () => [...pile.querySelectorAll('.pile-item')];
  let drag = null, press = null, suppressClick = false;

  const lifted = pile.querySelector('.pile-item.lifted');
  if (lifted) setTimeout(() => lifted.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);

  function begin(item, pageY, pointerId) {
    const all = items();
    const rects = all.map((el) => { const r = el.getBoundingClientRect(); return { top: r.top + window.scrollY, h: r.height }; });
    const from = all.indexOf(item);
    drag = { item, all, rects, from, to: from, startY: pageY, pointerId };
    item.classList.add('dragging');
    item.classList.remove('lifted');
    document.body.classList.add('dragging-pile');
    all.forEach((el) => { if (el !== item) el.classList.add('shifting'); });
    if (navigator.vibrate) navigator.vibrate(8);
  }

  function moveTo(pageY) {
    const { item, all, rects, from } = drag;
    const dy = pageY - drag.startY;
    item.style.transform = `translateY(${dy}px)`;
    const mid = rects[from].top + rects[from].h / 2 + dy;
    let to = from;
    for (let i = 0; i < rects.length; i++) {
      const c = rects[i].top + rects[i].h / 2;
      if (i < from && mid < c) { to = Math.min(to, i); }
      if (i > from && mid > c) { to = Math.max(to, i); }
    }
    drag.to = to;
    const h = rects[from].h;
    all.forEach((el, i) => {
      if (el === item) return;
      let s = 0;
      if (from < to && i > from && i <= to) s = -h;
      if (from > to && i >= to && i < from) s = h;
      el.style.transform = s ? `translateY(${s}px)` : '';
    });
    // keep the dragged book on screen
    const y = pageY - window.scrollY;
    if (y < 80) window.scrollBy(0, -10);
    else if (y > window.innerHeight - 110) window.scrollBy(0, 10);
  }

  function end(commit) {
    if (!drag) return;
    const { item, all, from, to } = drag;
    const id = item.dataset.id;
    drag = null;
    document.body.classList.remove('dragging-pile');
    all.forEach((el) => { el.style.transform = ''; el.classList.remove('shifting', 'dragging'); });
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 350);
    ctx.ui.lift = null;
    if (commit && to !== from) {
      const book = ctx.lib.books[id];
      if (ctx.route.query.lift) history.replaceState(null, '', '#/pile');
      ctx.store.moveInList(id, to);
      toast(`${book ? book.title : 'Book'} moved to number ${to + 1}`);
    }
  }

  pile.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('.pile-item');
    if (!item || e.button > 0) return;
    const pageY = e.clientY + window.scrollY;
    press = { item, x: e.clientX, y: e.clientY, pageY, type: e.pointerType, id: e.pointerId, timer: null };
    if (e.pointerType === 'touch') {
      press.timer = setTimeout(() => {
        if (!press) return;
        begin(press.item, press.pageY, press.id);
        try { press.item.setPointerCapture(press.id); } catch { /* fine */ }
      }, 260);
    }
  });

  pile.addEventListener('pointermove', (e) => {
    if (drag) { e.preventDefault(); moveTo(e.clientY + window.scrollY); return; }
    if (!press) return;
    const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (press.type === 'touch') {
      if (dist > 8) { clearTimeout(press.timer); press = null; } // it's a scroll
    } else if (dist > 5) {
      begin(press.item, press.pageY, press.id);
      try { press.item.setPointerCapture(press.id); } catch { /* fine */ }
      moveTo(e.clientY + window.scrollY);
    }
  });

  const finish = (commit) => () => {
    if (press) { clearTimeout(press.timer); press = null; }
    end(commit);
  };
  pile.addEventListener('pointerup', finish(true));
  pile.addEventListener('pointercancel', finish(false));
  // stop the page scrolling while a book is being dragged (needs a non-passive listener)
  pile.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false });
  pile.addEventListener('contextmenu', (e) => { if (drag || press) e.preventDefault(); });
  pile.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

  pile.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const item = e.target.closest('.pile-item');
    if (!item) return;
    e.preventDefault();
    const i = Number(item.dataset.index);
    const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
    const len = items().length;
    if (to < 0 || to >= len) return;
    const id = item.dataset.id;
    ctx.store.moveInList(id, to);
    const again = document.querySelector(`.pile-item[data-id="${CSS.escape(id)}"] .flat`);
    if (again) again.focus();
    toast(`Moved to number ${to + 1}`);
  });
}
