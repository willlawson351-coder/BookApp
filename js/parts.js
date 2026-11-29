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

/** Each book keeps one look for life: which bands it has, whether it carries a label panel. */
export function spineStyle(book) {
  return hash(book.id + book.title) % 3; // 0 gilt lines · 1 cloth bands · 2 label panel
}

export function surname(author) {
  const parts = String(author || '').trim().split(/\s+/);
  return parts.length ? parts[parts.length - 1] : '';
}

/** Panel/fill tone that always raises title contrast (see fillTone). */
function panelTone(col) {
  return col.ink.toUpperCase() === '#FFFFFF' ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.34)';
}

/**
 * A standing spine as a button. opts: { selected, act, foot, extraClass, height }
 * Breadth = pages; the look (bands, label panel, author at the foot) is decoration only.
 */
export function spine(lib, book, opts = {}) {
  const w = spineWidth(book.pages);
  const col = genreColor(lib, genreOf(book));
  const fs = w >= 40 ? 15 : w >= 22 ? 12 : w >= 15 ? 11 : 10;
  let h = opts.height || spineHeight(book);
  if (!opts.height && book.status !== 'finished') {
    // height only means something for finished books (rating), so others grow to fit their title
    const t = book.title.replace(/:.*$/, '').trim();
    const twoLines = w >= fs * 2 + 6 && t.includes(' ');
    const need = Math.round((Math.min(t.length, twoLines ? 48 : 28) * fs * 0.5) / (twoLines ? 1.8 : 1) + 34);
    h = Math.max(h, Math.min(136, need));
  }
  const pct = book.status === 'reading' ? Math.round((pagesDone(book) / book.pages) * 100) : null;
  const foot = opts.foot !== undefined ? opts.foot : pct !== null ? `${pct}%` : '';
  const label = `${book.title}${book.author ? ', ' + book.author : ''}. ${book.pages} pages${pct !== null ? `, ${pct}% read` : ''}${book.status === 'finished' && book.rating ? `, ${book.rating} stars` : ''}`;
  const look = spineStyle(book);
  const full = book.title.replace(/:.*$/, '').trim();
  const canTwo = w >= fs * 2 + 6 && full.includes(' ');
  // a spine with room for two lines keeps the whole title (up to ~48 characters)
  const title = canTwo && full.length > 28 ? (full.length > 48 ? full.slice(0, 46).trim() + '…' : full) : shortTitle(book.title);
  // rough length of the title set vertically (Times averages about half an em per character)
  let titleLen = title.length * fs * 0.5;
  const room = h - 11 - (foot ? 20 : 8);
  let lines = [title];
  let tfs = fs;
  if (titleLen > room) {
    // a wide spine sets a long title on two lines, split at the space nearest the middle
    const words = title.split(' ');
    if (words.length > 1 && w >= fs * 2 + 6) {
      let best = 1, bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
        if (diff < bestDiff) { best = i; bestDiff = diff; }
      }
      lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
    }
    const longest = Math.max(...lines.map((l) => l.length));
    // then the type steps down (to 9px at the smallest) before anything gets an ellipsis
    tfs = Math.max(9, Math.min(fs, Math.floor(room / (longest * 0.5))));
    titleLen = longest * tfs * 0.5;
  }
  const sur = surname(book.author);
  const authorLen = sur.length * 9 * 0.68 + 6;
  // the author's name only goes at the foot when the title still fits whole above it
  const author = !foot && w >= 24 && lines.length === 1 && sur && titleLen + authorLen + 30 <= h ? sur : '';
  const titleBottom = foot ? 20 : author ? Math.round(authorLen + 12) : 8;
  let deco = '';
  if (look === 0) deco = '<span class="gilt top"></span><span class="gilt bottom"></span>';
  if (look === 1) deco = '<span class="cloth top"></span>' + (foot ? '' : '<span class="cloth bottom"></span>');
  if (look === 2) {
    deco = '<span class="gilt top"></span>';
    const areaTop = 11, areaBottom = h - titleBottom;
    if (w >= 20 && titleLen + 14 < areaBottom - areaTop) { // a label panel framing a title that fits inside it
      const mid = (areaTop + areaBottom) / 2;
      deco += `<span class="panel" style="top:${Math.round(mid - titleLen / 2 - 7)}px;height:${Math.round(titleLen + 14)}px;background:${panelTone(col)}"></span>`;
    }
  }
  return `<button class="spine look-${look}${foot ? ' has-foot' : ''} ${opts.extraClass || ''}" data-act="${opts.act || 'select'}" data-id="${esc(book.id)}"
    aria-pressed="${opts.selected ? 'true' : 'false'}" aria-label="${esc(label)}"
    style="width:${w}px;height:${h}px;background-color:${col.bg};color:${col.ink}">
    ${pct !== null ? `<span class="fill" style="height:${pct}%;background:${fillTone(col)}"></span>` : ''}
    ${deco}
    <span class="title" style="font-size:${tfs}px;line-height:${lines.length > 1 ? Math.floor((w - 4) / 2) : w}px;bottom:${titleBottom}px${lines.length > 1 ? ';padding:0 2px' : ''}">${lines.map(esc).join('<br>')}</span>
    ${author ? `<span class="author" style="line-height:${w}px;height:${Math.round(authorLen)}px">${esc(author)}</span>` : ''}
    ${foot ? `<span class="foot">${esc(foot)}</span>` : ''}
    ${opts.selected ? '<span class="ribbon"></span>' : ''}
  </button>`;
}

/** A pair of bookends holding up nothing yet (empty shelves). */
export function emptyShelf(height = 80, note = '') {
  return `<div class="shelf-row" style="height:${height}px;align-items:flex-end;justify-content:space-between">
    <div class="bookend" aria-hidden="true"></div>${note ? `<span class="hint" style="align-self:center;text-align:center;flex:1">${note}</span>` : ''}<div class="bookend right" aria-hidden="true"></div>
  </div>${plank()}`;
}

/**
 * A book's front cover: the real one if the look-up found it, otherwise a cloth binding
 * in the genre colour with the title stamped on. size: width in px (height is 1.5×).
 */
export function cover(lib, book, size = 92) {
  const col = genreColor(lib, genreOf(book));
  const h = Math.round(size * 1.5);
  const longest = Math.max(...shortTitle(book.title).split(/\s+/).map((x) => x.length), 4);
  const ts = Math.max(size < 70 ? 8 : 10, Math.min(Math.round(size / 6.2), Math.floor((size - 26) / (longest * 0.52))));
  const cloth = `<span class="cloth-cover" style="background-color:${col.bg};color:${col.ink}">
      <span class="frame"></span>
      <span class="ct" style="font-size:${ts}px">${esc(shortTitle(book.title))}</span>
      ${book.author && size >= 70 ? `<span class="ca">${esc(book.author)}</span>` : ''}
    </span>`;
  const img = book.coverUrl ? `<img src="${esc(book.coverUrl)}" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<span class="book-cover${size < 70 ? ' small' : ''}" style="width:${size}px;height:${h}px" aria-hidden="true">${cloth}${img}<span class="pages-edge"></span></span>`;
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
    <span class="cover look-${spineStyle(book)}" style="background-color:${col.bg};color:${col.ink}">
      ${pct ? `<span class="read" style="width:${pct}%;background:${fillTone(col)}"></span>` : ''}
      <span class="hb l"></span><span class="hb r"></span>
      <span class="tt" style="font-size:${fs}px">${esc(label || book.title)}</span>
    </span>
    <span class="edge"></span>
  </button>`;
}

export function stars(r) {
  let s = '';
  for (let i = 1; i <= 5; i++) s += i <= r ? '★' : '☆';
  return s;
}

// ---------------------------------------------------------------------------
// The streak campfire (STRATEGY §8.8). state: lit | waiting | out; tier 0 kindling · 1 fire · 2 bonfire.
// ---------------------------------------------------------------------------
let fireN = 0;
export function campfire(state = 'lit', tier = 0, size = 1) {
  const u = `cf${++fireN}`;
  const w = Math.round(76 * size), h = Math.round(68 * size);
  const out = state === 'out' || state === 'none';
  const c = out
    ? { a: '#5C5248', b: '#4E463E', up: '#655B50', end: '#9E948A' }
    : { a: '#6B4A32', b: '#5E4029', up: '#7A5638', end: '#C9A27A' };
  const back = tier === 2
    ? `<rect x="22" y="40" width="34" height="8" rx="4" fill="${c.up}" transform="rotate(-62 38 48)"/><rect x="22" y="40" width="34" height="8" rx="4" fill="${c.a}" transform="rotate(62 38 48)"/>`
    : '';
  const logs = `<rect x="10" y="52" width="56" height="9" rx="4.5" fill="${c.a}" transform="rotate(-14 38 56)"/>
    <rect x="10" y="52" width="56" height="9" rx="4.5" fill="${c.b}" transform="rotate(14 38 56)"/>
    <ellipse cx="12" cy="61" rx="3" ry="4.5" fill="${c.end}" transform="rotate(-14 38 56)"/>
    <ellipse cx="64" cy="61" rx="3" ry="4.5" fill="${c.end}" transform="rotate(14 38 56)"/>`;
  const stones = [6, 18, 58, 70].map((x) => `<ellipse cx="${x}" cy="64" rx="5" ry="3.2" fill="#B8AC96"/>`).join('');
  let fl = '';
  if (state === 'lit') {
    const s = [0.62, 0.85, 1.12][tier] || 0.62;
    fl = `<g transform="translate(38 56) scale(${s}) translate(-38 -56)">
      <circle class="cf-glow" cx="38" cy="36" r="30" fill="url(#gw${u})"/>
      <path class="cf-flame" d="M38 6 C 50 22, 56 34, 50 50 C 46 56, 30 56, 26 50 C 20 36, 28 22, 38 6 Z" fill="#A5452F"/>
      <path class="cf-flame2" d="M38 18 C 46 28, 49 38, 45 49 C 42 54, 34 54, 31 49 C 27 38, 31 28, 38 18 Z" fill="url(#fl${u})"/>
      <path class="cf-flame" d="M38 32 C 42 38, 43 44, 40 50 C 38 52, 36 52, 35 50 C 33 44, 34 38, 38 32 Z" fill="#FFF1C4"/>
      <circle class="cf-spark" cx="30" cy="14" r="1.2" fill="#F2B24A"/><circle class="cf-spark2" cx="46" cy="10" r="1" fill="#F2B24A"/>
    </g>`;
  } else if (state === 'waiting') {
    // embers: the run is alive, waiting for today's pages
    fl = `<circle class="cf-glow" cx="38" cy="52" r="22" fill="url(#gw${u})"/>
      <path class="cf-glow" d="M30 53 C 33 49, 36 50, 38 47 C 40 50, 44 49, 47 53 Z" fill="#E58A3A" opacity="0.85"/>
      <circle class="cf-glow" cx="32" cy="55" r="2.4" fill="#F2B24A"/><circle class="cf-glow" cx="41" cy="52" r="2.8" fill="#FFB347"/><circle class="cf-glow" cx="46" cy="56" r="2" fill="#F2B24A"/>`;
  } else if (state === 'out') {
    fl = `<path class="cf-smoke" d="M38 48 C 34 42, 42 36, 37 29 C 33 23, 41 19, 38 12" fill="none" stroke="#A89A85" stroke-width="1.4" stroke-linecap="round"/>
      <path class="cf-smoke2" d="M41 47 C 45 41, 38 36, 43 30" fill="none" stroke="#B8AC96" stroke-width="1.2" stroke-linecap="round"/>`;
  }
  return `<svg class="campfire" width="${w}" height="${h}" viewBox="0 0 76 68" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="fl${u}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#C9672A"/><stop offset="0.45" stop-color="#F2B24A"/><stop offset="1" stop-color="#FFF1C4"/></linearGradient>
      <radialGradient id="gw${u}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFD98A" stop-opacity="0.75"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>
    </defs>${back}${fl}${logs}${stones}</svg>`;
}
