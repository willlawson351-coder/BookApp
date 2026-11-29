// The shelf world's building blocks (STRATEGY §8.4–8.5): spines, planks, flat books.
// Rules: breadth = pages (one scale everywhere); finished books: taller = better loved;
// reading books fill up from the bottom; spine colour = genre.
import { esc } from './ui.js';
import { genreColor, genreOf, pagesDone } from './calc.js';

export const PAGES_PER_PX = 16;

export function spineWidth(pages) {
  return Math.max(12, Math.round(pages / PAGES_PER_PX));
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Finished: taller = better loved. Others: a natural-looking height that never changes. */
export function spineHeight(book) {
  if (book.status === 'finished') return book.rating ? 88 + book.rating * 7 : 106;
  return 104 + (hash(book.id) % 24);
}

/** Space a spine takes on a shelf (for wrapping rows). */
export function spineSpace(book) {
  return spineWidth(book.pages) + 2;
}

export function shortTitle(t) {
  const s = t.replace(/:.*$/, '');
  return s.length > 28 ? s.slice(0, 26).trim() + '…' : s;
}

/**
 * A standing spine as a button. opts: { selected, act, foot, extraClass }
 */
export function spine(lib, book, opts = {}) {
  const w = spineWidth(book.pages);
  const h = opts.height || spineHeight(book);
  const col = genreColor(lib, genreOf(book));
  const fs = w >= 40 ? 15 : w >= 22 ? 12 : w >= 15 ? 11 : 10;
  const pct = book.status === 'reading' ? Math.round((pagesDone(book) / book.pages) * 100) : null;
  const foot = opts.foot !== undefined ? opts.foot : pct !== null ? `${pct}%` : '';
  const label = `${book.title}${book.author ? ', ' + book.author : ''}. ${book.pages} pages${pct !== null ? `, ${pct}% read` : ''}${book.status === 'finished' && book.rating ? `, ${book.rating} stars` : ''}`;
  return `<button class="spine${foot ? ' has-foot' : ''} ${opts.extraClass || ''}" data-act="${opts.act || 'select'}" data-id="${esc(book.id)}"
    aria-pressed="${opts.selected ? 'true' : 'false'}" aria-label="${esc(label)}"
    style="width:${w}px;height:${h}px;background:${col.bg};color:${col.ink}">
    <span class="band"></span>
    ${pct !== null ? `<span class="fill" style="height:${pct}%;background:${fillTone(col)}"></span>` : ''}
    <span class="title" style="font-size:${fs}px;line-height:${w}px">${esc(shortTitle(book.title))}</span>
    ${foot ? `<span class="foot">${esc(foot)}</span>` : ''}
    ${opts.selected ? '<span class="ribbon"></span>' : ''}
  </button>`;
}

/** The read part of a book: darker under white titles, lighter under dark ones, so text only gets clearer. */
export function fillTone(col) {
  return col.ink.toUpperCase() === '#FFFFFF' ? 'rgba(0,0,0,0.24)' : 'rgba(255,255,255,0.32)';
}

export function plank() {
  return '<div class="plank"></div><div class="plank-front"></div>';
}

/** Lay items into rows no wider than `width` (each item knows its own space). */
export function wrapRows(items, width, spaceOf) {
  const rows = [];
  let row = [], used = 0;
  for (const it of items) {
    const s = spaceOf(it);
    if (row.length && used + s > width) { rows.push(row); row = []; used = 0; }
    row.push(it);
    used += s;
  }
  if (row.length) rows.push(row);
  return rows;
}

/** Usable shelf width on this screen. */
export function shelfWidth() {
  const w = Math.min(window.innerWidth || 390, 480);
  return Math.max(260, w - 52);
}

/** A book lying flat: thickness = pages, fill = progress (left to right). */
export function flatBook(lib, book, { width, thickness, label, act = 'open-book', extraAttrs = '' } = {}) {
  const col = genreColor(lib, genreOf(book));
  const th = thickness || Math.max(24, Math.min(64, Math.round(book.pages / 9)));
  const pct = book.status === 'reading' ? Math.round((pagesDone(book) / book.pages) * 100) : 0;
  const fs = Math.max(14, Math.min(19, Math.round(th / 2.6)));
  return `<button class="flat" data-act="${act}" data-id="${esc(book.id)}" ${extraAttrs}
      aria-label="${esc(`${book.title}, ${book.pages} pages${pct ? `, ${pct}% read` : ''}`)}"
      style="width:${width}px;height:${th}px">
    <span class="cover" style="background:${col.bg};color:${col.ink}">
      ${pct ? `<span class="read" style="width:${pct}%;background:${fillTone(col)}"></span>` : ''}
      <span style="font-size:${fs}px">${esc(label || book.title)}</span>
    </span>
    <span class="edge"></span>
  </button>`;
}

export function stars(r) {
  let s = '';
  for (let i = 1; i <= 5; i++) s += i <= r ? '★' : '☆';
  return s;
}
