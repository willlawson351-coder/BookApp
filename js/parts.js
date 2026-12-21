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
// The streak stove (STRATEGY §8.12)
// ---------------------------------------------------------------------------
// ---------- heat: 0 at day 0, 1 from about 120 days; logarithmic, so early days move it most ----------
/** How hot the stove burns after `d` days on schedule: 0 to 1, fastest early, full at about four months. */
export const heat = (d) => Math.max(0, Math.min(1, Math.log(1 + d) / Math.log(121)));
const RAMP = [[0, '#7A3019'], [0.25, '#A5452F'], [0.5, '#C9672A'], [0.75, '#E9A23B'], [1, '#FFE6A8']];
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function ramp(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [t0, c0] = RAMP[i - 1], [t1, c1] = RAMP[i];
      const k = (t - t0) / (t1 - t0);
      const a = hex(c0), b = hex(c1);
      return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join('');
    }
  }
  return RAMP[RAMP.length - 1][1];
}
let stoveN = 0;
const FLAME_OUT = 'M38 6 C 50 22, 56 34, 50 50 C 46 56, 30 56, 26 50 C 20 36, 28 22, 38 6 Z';
const FLAME_MID = 'M38 18 C 46 28, 49 38, 45 49 C 42 54, 34 54, 31 49 C 27 38, 31 28, 38 18 Z';
const FLAME_IN = 'M38 32 C 42 38, 43 44, 40 50 C 38 52, 36 52, 35 50 C 33 44, 34 38, 38 32 Z';

/** A small woodpile seen end-on: up to three logs, empty places dashed. */
export function woodpile(n, x, y, s = 1) {
  const spots = [[0, 0], [11, 0], [5.5, -9.5]];
  return `<g transform="translate(${x} ${y}) scale(${s})">${spots.map(([px, py], i) => i < n
    ? `<circle cx="${px + 5}" cy="${py - 5}" r="5.2" fill="#5E4029"/><circle cx="${px + 5}" cy="${py - 5}" r="4" fill="#C9A27A"/><circle cx="${px + 5}" cy="${py - 5}" r="2.4" fill="none" stroke="#A47E58" stroke-width="0.8"/><circle cx="${px + 5}" cy="${py - 5}" r="0.8" fill="#8A6240"/>`
    : `<circle cx="${px + 5}" cy="${py - 5}" r="4.8" fill="none" stroke="#A89A85" stroke-width="0.9" stroke-dasharray="2 1.6"/>`).join('')}</g>`;
}

/**
 * The streak stove (STRATEGY §8.12). state: lit | waiting | out | none. `days` sets the heat: the colour warms on
 * a smooth curve and details arrive one at a time (embers, more flame, sparks, a kettle, steam, a glowing flue and
 * top), so no two neighbouring days look the same. `logs`: spare logs (0–3), stacked end-on beside it.
 */
export function stove(days, { state = 'lit', logs = 0, size = 1, pile = true } = {}) {
  const u = `st${++stoveN}`;
  const h = state === 'lit' ? heat(days) : state === 'waiting' ? 0.08 : 0;
  const W = pile ? 112 : 84;
  const w = Math.round(W * size), H = Math.round(120 * size);
  const out = state === 'out' || state === 'none';
  const iron = out ? ['#3B3631', '#57504A'] : ['#2E2520', '#4B3E34'];
  const fire = ramp(h), hot = ramp(Math.min(1, h + 0.25)), deep = ramp(Math.max(0, h - 0.3));
  const k = 0.32 + 0.38 * h; // flame size inside the door
  let inner = '';
  if (state === 'lit') {
    inner = `<circle cx="42" cy="70" r="${18 + 10 * h}" fill="url(#g${u})" class="st-glow"/>
      <g transform="translate(42 76) scale(${k.toFixed(3)}) translate(-38 -52)">
        <path class="st-flame" d="${FLAME_OUT}" fill="${deep}"/>
        <path class="st-flame2" d="${FLAME_MID}" fill="${fire}"/>
        <path class="st-flame" d="${FLAME_IN}" fill="${hot}"/>
      </g>`;
  } else if (state === 'waiting') {
    inner = `<circle cx="42" cy="74" r="12" fill="url(#g${u})" class="st-glow"/>
      <circle class="st-glow" cx="36" cy="74" r="1.6" fill="#E58A3A"/><circle class="st-glow" cx="43" cy="73" r="2" fill="#F2B24A"/><circle class="st-glow" cx="48" cy="75" r="1.4" fill="#E58A3A"/>`;
  }
  // details that arrive one by one as the run grows, so neighbouring days look different
  const lit = state === 'lit';
  const d = lit ? days : 0;
  const tongue = (x, sc) => `<g transform="translate(${x} 77) scale(${(k * sc).toFixed(3)}) translate(-38 -52)"><path class="st-flame2" d="${FLAME_MID}" fill="${fire}"/><path class="st-flame" d="${FLAME_IN}" fill="${hot}"/></g>`;
  const tongues = (d >= 4 ? tongue(35, 0.55) : '') + (d >= 10 ? tongue(49, 0.6) : '');
  const nEmbers = lit ? Math.min(7, Math.floor((d + 1) / 2)) : state === 'waiting' ? 2 : 0;
  const embers = `<rect x="29" y="83.6" width="26" height="2.8" rx="1" fill="#1A1310"/>${Array.from({ length: nEmbers }, (_, i) => `<circle class="st-glow" cx="${31 + i * 3.6}" cy="85" r="0.95" fill="${ramp(Math.min(1, h + 0.25))}"/>`).join('')}`;
  const nSparks = d >= 90 ? 3 : d >= 40 ? 2 : d >= 14 ? 1 : 0;
  const sparks = [[40, -11, 'st-spark'], [45, -15, 'st-spark2'], [38, -19, 'st-spark']].slice(0, nSparks).map(([x, y, c]) => `<circle class="${c}" cx="${x}" cy="${y}" r="1.1" fill="${hot}"/>`).join('');
  const kettle = d >= 21 ? `<path d="M15 26 L9.5 21 L11 20.2 L16.5 24.2 Z" fill="#9A5A2E"/>
    <path d="M14 30.5 C 13 24, 16 20.5, 21 20.5 C 26 20.5, 29 24, 28 30.5 Z" fill="#B26B3A"/>
    <path d="M16.5 27 C 16.5 24, 18 22.5, 20 22" fill="none" stroke="#E2B07A" stroke-width="1" stroke-linecap="round" opacity="0.8"/>
    <path d="M17 20.6 C 17 15.5, 25 15.5, 25 20.6" fill="none" stroke="#5E4029" stroke-width="1.3"/>
    <circle cx="21" cy="19.6" r="1.4" fill="#5E4029"/>
    ${d >= 30 ? `<path class="st-smoke" d="M9.5 19 C 7 15, 11 12, 8.5 7" fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.2" stroke-linecap="round"/>` : ''}
    ${d >= 60 ? `<path class="st-smoke2" d="M11.5 18 C 14 14, 10 11, 12.5 6" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="1" stroke-linecap="round"/>` : ''}` : '';
  const flueHot = lit ? Math.max(0, (h - 0.72) * 1.8).toFixed(2) : 0;
  const rimHot = d >= 100 ? `<rect x="8" y="30" width="68" height="7" rx="2" fill="none" stroke="${fire}" stroke-opacity="0.7" stroke-width="1"/>` : '';
  const logsIn = `<rect x="29" y="73" width="26" height="5" rx="2.5" fill="${out ? '#4A433C' : '#3A2A1E'}" transform="rotate(-8 42 75)"/><rect x="29" y="73" width="26" height="5" rx="2.5" fill="${out ? '#55504A' : '#4A3426'}" transform="rotate(8 42 75)"/>`;
  const smoke = state === 'out' ? `<path class="st-smoke" d="M42 0 C 38 -6, 46 -11, 41 -18 C 37 -24, 45 -27, 42 -34" fill="none" stroke="#A89A85" stroke-width="1.4" stroke-linecap="round"/>
      <path class="st-smoke2" d="M45 -2 C 49 -8, 42 -12, 47 -18" fill="none" stroke="#B8AC96" stroke-width="1.2" stroke-linecap="round"/>` : '';
  const aura = state === 'lit' ? `<circle cx="42" cy="66" r="${26 + 26 * h}" fill="url(#a${u})" opacity="${(0.25 + 0.6 * h).toFixed(2)}"/>` : '';
  const warm = state === 'lit' ? (0.04 + 0.42 * h * h).toFixed(2) : 0;
  return `<svg class="stove" width="${w}" height="${H}" viewBox="0 -24 ${W} 120" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="g${u}" cx="0.5" cy="0.6" r="0.5"><stop offset="0" stop-color="${hot}" stop-opacity="0.95"/><stop offset="1" stop-color="${fire}" stop-opacity="0"/></radialGradient>
      <radialGradient id="a${u}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${ramp(Math.min(1, h + 0.15))}" stop-opacity="0.55"/><stop offset="1" stop-color="${fire}" stop-opacity="0"/></radialGradient>
      <linearGradient id="i${u}" x1="0" x2="1"><stop offset="0" stop-color="${iron[0]}"/><stop offset="0.45" stop-color="${iron[1]}"/><stop offset="1" stop-color="${iron[0]}"/></linearGradient>
      <radialGradient id="w${u}" cx="0.5" cy="0.62" r="0.62"><stop offset="0" stop-color="${fire}" stop-opacity="${warm}"/><stop offset="1" stop-color="${fire}" stop-opacity="0"/></radialGradient>
      <clipPath id="c${u}"><path d="M27 78 V58 A15 9 0 0 1 57 58 V78 Z"/></clipPath>
    </defs>
    ${aura}
    ${smoke}
    <rect x="35" y="-8" width="14" height="40" fill="url(#i${u})"/>
    <rect x="35" y="-8" width="14" height="40" fill="${fire}" opacity="${flueHot}"/>
    ${sparks}
    <rect x="32" y="22" width="20" height="5" rx="1" fill="${iron[0]}"/>
    <rect x="16" y="86" width="6" height="6" fill="${iron[0]}"/><rect x="62" y="86" width="6" height="6" fill="${iron[0]}"/>
    <rect x="8" y="30" width="68" height="7" rx="2" fill="${iron[0]}"/>
    <rect x="12" y="35" width="60" height="53" rx="7" fill="url(#i${u})"/>
    <rect x="12" y="35" width="60" height="53" rx="7" fill="url(#w${u})"/>
    <rect x="22" y="45" width="40" height="37" rx="3" fill="${iron[0]}" stroke="${state === 'lit' ? ramp(h) : '#5A4A3E'}" stroke-opacity="${state === 'lit' ? (0.35 + 0.6 * h).toFixed(2) : 1}" stroke-width="1.2"/>
    <path d="M27 78 V58 A15 9 0 0 1 57 58 V78 Z" fill="${out ? '#2A2622' : '#1A1310'}"/>
    <g clip-path="url(#c${u})">${logsIn}${inner}${lit ? tongues : ''}</g>
    ${embers}${kettle}${rimHot}
    <path d="M27 78 V58 A15 9 0 0 1 57 58 V78 Z" fill="none" stroke="#6B5A4B" stroke-width="1.2"/>
    <path d="M30 60 L34 56" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="58" cy="64" r="2.2" fill="#B9822F"/>
    <rect x="18" y="38.5" width="48" height="2" rx="1" fill="${iron[1]}" opacity="0.6"/>
    <rect x="2" y="92" width="${pile ? 108 : 80}" height="5" rx="1" style="fill:var(--hearth, #A89A85)"/>
    ${pile ? woodpile(logs, 82, 91.5, 1.05) : ''}
  </svg>`;
}

