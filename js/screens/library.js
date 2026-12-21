// Library: your shelves, read left to right (finished, reading, list). STRATEGY §8.5.
// Breadth = pages; finished books wrap onto as many shelves as needed; tap a spine to select it.
import { esc } from '../ui.js';
import { yearOf, fmtShort, fmtShortYear, fmtCompact } from '../dates.js';
import { finishedBooks, readingBooks, listBooks, listForecast, pagesDone, daysToFinish } from '../calc.js';
import { spine, plank, wrapRows, spineSpace, shelfWidth, stars, emptyShelf, cover } from '../parts.js';
import { words, num } from '../words.js';

export const title = () => 'Library';

export function render(ctx) {
  const { lib, today, ui } = ctx;
  const year = yearOf(today);
  const finished = finishedBooks(lib);
  const thisYear = finished.filter((b) => yearOf(b.finishedAt) === year);
  const older = finished.filter((b) => yearOf(b.finishedAt) < year);
  const reading = readingBooks(lib);
  const list = listBooks(lib);
  const width = shelfWidth();
  if (ui.selected && !lib.books[ui.selected]) ui.selected = null;

  if (!finished.length && !reading.length && !list.length) {
    return `
    <header class="head">
      <div class="label">Library</div>
      <h1 class="h1">Empty shelves</h1>
      <div class="sub">Books you add stand here, finished on the left, your list on the right.</div>
    </header>
    <div class="shelf">${emptyShelf(96)}</div>
    <div class="pad mt-l links">
      <button class="link" data-act="add-book">Add a book</button>
      <span class="dot" aria-hidden="true">·</span>
      <button class="link quiet" data-act="load-sample">Try it with sample books</button>
    </div>`;
  }

  const pagesThisYear = thisYear.reduce((s, b) => s + b.pages, 0);
  let html = `
  <header class="head">
    <div class="row" style="align-items:center"><h1 class="h1" style="margin:0">Your shelves</h1><button class="btn small" data-act="add-book">+ Add</button></div>
    <div class="row" style="align-items:center;margin-top:8px">
      <div class="hint" style="font-size:14px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${thisYear.length} this year · ${num(pagesThisYear)} pp</div>
      <nav class="shelf-links" aria-label="More of your books"><a class="pill" href="#/pile">The pile</a><a class="pill" href="#/words">Words</a></nav>
    </div>
  </header>`;

  // finished this year (wraps across shelves)
  html += `<section class="shelf" aria-label="Finished in ${year}">
    <div class="shelf-label"><span class="sc">finished · ${year}</span><span class="hint">Taller, better loved</span></div>
    ${thisYear.length ? shelves(ctx, thisYear, width) : emptyShelf(60, 'Books you finish this year stand here.')}
  </section>`;

  if (older.length) {
    if (ui.showOlder) {
      const years = [...new Set(older.map((b) => yearOf(b.finishedAt)))].sort((a, b) => b - a);
      for (const y of years) {
        const bs = older.filter((b) => yearOf(b.finishedAt) === y);
        html += `<section class="shelf" aria-label="Finished in ${y}">
          <div class="shelf-label"><span class="sc">finished · ${y}</span><span class="hint">${bs.length} books · ${num(bs.reduce((s, b) => s + b.pages, 0))} pp</span></div>
          ${shelves(ctx, bs, width)}
        </section>`;
      }
      html += `<div class="pad" style="text-align:right;margin-top:4px"><button class="link small quiet" data-act="older">Hide earlier years</button></div>`;
    } else {
      html += `<div class="pad" style="text-align:right;margin-top:2px"><button class="link small quiet" data-act="older">${older.length} earlier ${older.length === 1 ? 'book' : 'books'} ›</button></div>`;
    }
  }

  // reading | bookend | list
  const fc = listForecast(lib, today);
  const items = [...reading.map((b) => ({ b })), { bookend: true }, ...list.map((b, i) => ({ b, n: i + 1 }))];
  const rows = wrapRows(items, width, (it) => (it.bookend ? 26 : spineSpace(it.b)));
  const row = (r) => `<div class="shelf-row" style="height:146px">${r.map((it) => it.bookend
    ? '<div class="bookend" aria-hidden="true"></div>'
    : spine(lib, it.b, { selected: ui.selected === it.b.id, foot: it.n ? String(it.n) : undefined })).join('')}</div>${plank()}`;
  const listPages = list.reduce((s, b) => s + b.pages, 0);
  html += `<section class="shelf" aria-label="Reading and your list">
    <div class="shelf-label">
      <span class="sc">reading</span>
      <span class="sc">then your list</span>
    </div>
    ${rows.map(row).join('<div class="shelf-gap"></div>')}
    <div style="padding:8px 8px 0 8px" class="hint">
      ${reading.length ? `<div>${reading.map((b) => `${esc(b.title)} ${Math.round((pagesDone(b) / b.pages) * 100)}%`).join(' · ')}</div>` : '<div>Nothing on the go: start a book from your list.</div>'}
      ${list.length ? `<div>Your list: ${list.length} ${list.length === 1 ? 'book' : 'books'}, ${num(listPages)} pages${fc.finishAll ? `, done by ${esc(fmtShortYear(fc.finishAll, yearOf(today)))}` : ''}.</div>` : '<div>Your list is empty.</div>'}
    </div>
  </section>`;

  html += details(ctx, fc);
  return html;
}

function shelves(ctx, books, width) {
  const { lib, ui } = ctx;
  const rows = wrapRows(books, width, spineSpace);
  // the last shelf ends with a bookend when there's room for one
  return rows.map((r, i) => {
    const used = r.reduce((s, b) => s + spineSpace(b), 0);
    const end = i === rows.length - 1 && used + 26 <= width ? '<div class="bookend right" aria-hidden="true"></div>' : '';
    return `<div class="shelf-row" style="height:128px">${r.map((b) => spine(lib, b, { selected: ui.selected === b.id })).join('')}${end}</div>${plank()}`;
  })
    .join('<div class="shelf-gap"></div>');
}

function details(ctx, fc) {
  const { lib, ui, today } = ctx;
  const b = ui.selected && lib.books[ui.selected];
  if (!b) return `<p class="pad hint mt" style="font-size:14px">Tap a spine to see the book.</p>`;
  const y = yearOf(today);
  let kicker, line, acts;
  const link = (act, label, cls = '') => `<button class="link ${cls}" data-act="${act}" data-id="${esc(b.id)}">${label}</button>`;
  const dot = '';
  if (b.status === 'reading') {
    const pct = Math.round((pagesDone(b) / b.pages) * 100);
    const f = fc.byId[b.id];
    kicker = `reading · ${pct}%`;
    line = `page ${pagesDone(b)} of ${b.pages} · ${b.pages - pagesDone(b)} to go${f && f.finish ? ` · done by ${fmtShortYear(f.finish, y)}` : ''}`;
    acts = [link('log', 'Log pages'), link('finish', 'Finished it'), link('open-book', 'Details', 'quiet')];
  } else if (b.status === 'list') {
    const i = lib.listOrder.indexOf(b.id);
    const f = fc.byId[b.id];
    kicker = `list · number ${i + 1}`;
    line = `${i === 0 ? 'next up' : `after ${lib.books[lib.listOrder[i - 1]]?.title || ''}`}${f && f.finish ? ` · done by ${fmtShortYear(f.finish, y)}` : ''}`;
    acts = [link('start', 'Start reading'), link('to-pile', 'Reorder in the pile'), link('open-book', 'Details', 'quiet')];
  } else {
    const d = daysToFinish(b);
    kicker = `finished · ${fmtShortYear(b.finishedAt, y)}`;
    line = `${b.rating ? stars(b.rating) : 'not rated yet'}${d ? ` · read in ${words(d)} ${d === 1 ? 'day' : 'days'}` : ''}`;
    acts = [link('rate', b.rating ? 'Change rating' : 'Rate it'), link('open-book', 'Details', 'quiet')];
  }
  return `
  <section class="mt" aria-live="polite" data-details style="scroll-margin-bottom:84px;margin-left:16px;margin-right:16px">
    <div class="card">
      <div class="book-head" style="align-items:center">
        ${cover(lib, b, 56)}
        <div class="txt">
          <div class="sc">${esc(kicker)}</div>
          <div class="row"><span class="h2" style="font-style:normal;font-size:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.title)}</span><span class="hint" style="flex-shrink:0">${num(b.pages)} pp</span></div>
          <div class="hint" style="font-size:13px">${esc([b.author, line].filter(Boolean).join(' · '))}</div>
        </div>
      </div>
      <div class="links mt-s">${acts.join(dot)}</div>
    </div>
  </section>`;
}

export const actions = {
  older(id, ctx) { ctx.ui.showOlder = !ctx.ui.showOlder; ctx.render(); },
};
