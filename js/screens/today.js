// Today: the month on a shelf (STRATEGY §8.4, option C).
import { esc } from '../ui.js';
import { fmtLong, fmtDay, fmtShort, range, startOfMonth, endOfMonth, monthName, monthIndex } from '../dates.js';
import {
  pace, pagesByDate, pagesByDateBook, dayTarget, readingBooks, genreColor, genreOf, goalProgress, streakInfo, pagesDone,
} from '../calc.js';
import { flatBook, plank, emptyShelf, stove } from '../parts.js';
import { words, Words, num } from '../words.js';

export const title = () => 'Today';

const PERIOD_NAME = { week: 'this week', month: 'this month', year: 'this year' };

export function render(ctx) {
  const { lib, today, ui } = ctx;
  const hasBooks = Object.keys(lib.books).length > 0;
  if (!hasBooks) return empty(today);

  const byDate = pagesByDate(lib);
  // "pages today" means pages you logged today, not a past read spread across dates
  const read = pagesByDate(lib, { actual: true }).get(today) || 0;
  const target = dayTarget(lib.settings, today);
  const streak = streakInfo(lib, today);
  const left = Math.max(0, target - read);

  const headline = read === 0 ? 'Not a page yet' : `${Words(read)} ${read === 1 ? 'page' : 'pages'}`;
  let sub;
  if (target === 0) sub = read ? 'on a day off' : 'a day off today';
  else if (read === 0) sub = `today, of ${words(target)}`;
  else if (left === 0) sub = `today: ${words(target)} done`;
  else sub = `so far today, of ${words(target)}`;
  return `
  <header class="head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
    <div style="min-width:0">
      <div class="label">${esc(fmtLong(today))}</div>
      <h1 class="h1">${esc(headline)}</h1>
      <div class="sub">${esc(sub)}</div>
    </div>
    ${fireButton(streak)}
  </header>
  ${monthShelf(ctx, byDate)}
  ${paceBlock(ctx)}
  ${deskBlock(ctx)}
  ${goalLine(ctx)}
  <div class="pad mt-l"><button class="btn wide" data-act="log">Log today's pages</button></div>
  <div class="pad mt-s" style="text-align:center"><button class="link tap" data-act="lookup">Look up a word</button></div>`;
}

/** The streak stove by the headline, with the run's number beside it. Tap it for the streak page. */
function fireButton(s) {
  if (s.state === 'none') return '';
  const n = s.current;
  const pp = (k) => `${k} ${k === 1 ? 'page' : 'pages'}`;
  let label;
  if (s.state === 'out') label = `Streak: the fire is out. Read ${pp(s.needToday)} today to light it again.`;
  else {
    label = `Streak: ${n} ${n === 1 ? 'day' : 'days'} on schedule, ${s.spareLogs} spare ${s.spareLogs === 1 ? 'log' : 'logs'}`;
    if (s.state === 'waiting') label += `; ${pp(s.needToday)} more today keep it going`;
    else if (!s.readToday && s.targetToday > 0) label += '; a spare log is keeping it in today';
  }
  const caption = s.state === 'out' ? '<i>out</i>' : `<b>${n}</b><span class="sc">${n === 1 ? 'day' : 'days'}</span>`;
  return `<button class="streak-btn" data-act="streak" aria-label="${esc(label)}">
    ${stove(n, { state: s.state, pile: false, size: 0.6 })}
    <span class="n">${caption}</span>
  </button>`;
}

function empty() {
  return `
  <header class="head">
    <div class="label">Today</div>
    <h1 class="h1">An empty desk</h1>
    <div class="sub">Add the book you're reading, or the ones you mean to read.</div>
  </header>
  <div class="shelf">${emptyShelf(70)}</div>
  <div class="pad mt-l links">
    <button class="link" data-act="add-book">Add a book</button>
    <span class="dot" aria-hidden="true">·</span>
    <button class="link quiet" data-act="load-sample">Try it with sample books</button>
  </div>
  <p class="pad prose mt" style="font-size:17px">Each day of the month becomes a volume on a shelf here: the taller it stands, the more you read.</p>`;
}

function monthShelf(ctx, byDate) {
  const { lib, today, ui } = ctx;
  const from = startOfMonth(today), to = endOfMonth(today);
  const days = range(from, to);
  const perBook = pagesByDateBook(lib);
  const targetDefault = lib.settings.dailyTarget;
  const maxV = Math.max(targetDefault * 1.7, ...days.map((d) => byDate.get(d) || 0), ...days.map((d) => dayTarget(lib.settings, d)), 1);
  const H = 150;
  const k = H / maxV;
  const total = days.filter((d) => d <= today).reduce((s, d) => s + (byDate.get(d) || 0), 0);
  const picked = ui.dayPicked && ui.dayPicked >= from && ui.dayPicked <= to ? ui.dayPicked : null;
  const vols = days.map((d) => {
    const p = byDate.get(d) || 0;
    const t = dayTarget(lib.settings, d);
    const sel = picked === d ? 'true' : 'false';
    let label = `${fmtDay(d)}: ${p} pages`;
    if (d > today) {
      label = `${fmtDay(d)}: target ${t}`;
      return `<button class="vol outline" data-act="day" data-id="${d}" aria-pressed="${sel}" aria-label="${esc(label)}" style="height:${Math.max(4, Math.round(t * k))}px"></button>`;
    }
    if (d === today) {
      const fillPct = t ? Math.min(100, (p / t) * 100) : p ? 100 : 0;
      const h = Math.max(Math.round(t * k), Math.round(p * k), 6);
      return `<button class="vol" data-act="day" data-id="${d}" aria-pressed="${sel}" aria-label="${esc(`Today: ${p} of ${t} pages`)}"
        style="height:${h}px;background:linear-gradient(to top, var(--ochre) 0 ${Math.round((Math.min(p, Math.max(t, p)) / (h / k)) * 100)}%, transparent 0);border:1px solid var(--ochre);box-shadow:none"></button>`;
    }
    if (!p) return `<button class="vol stub" data-act="day" data-id="${d}" aria-pressed="${sel}" aria-label="${esc(`${fmtDay(d)}: no reading`)}" style="height:3px;background:var(--dash);box-shadow:none"></button>`;
    const day = perBook.get(d) || {};
    const topBook = Object.keys(day).sort((a, b) => day[b] - day[a])[0];
    const col = topBook && lib.books[topBook] ? genreColor(lib, genreOf(lib.books[topBook])) : { bg: '#6B6153' };
    const vh = Math.max(4, Math.round(p * k));
    return `<button class="vol${vh >= 18 ? ' book' : ''}" data-act="day" data-id="${d}" aria-pressed="${sel}" aria-label="${esc(label)}" style="height:${vh}px;background-color:${col.bg}"></button>`;
  }).join('');

  let readout;
  if (picked) {
    const p = byDate.get(picked) || 0;
    const day = perBook.get(picked) || {};
    const names = Object.keys(day).filter((id) => day[id] > 0 && lib.books[id]).map((id) => `${lib.books[id].title} ${day[id]}`);
    const t = dayTarget(lib.settings, picked);
    readout = picked > today
      ? `${fmtDay(picked)}: target ${t} pages`
      : `${fmtDay(picked)}: ${p} ${p === 1 ? 'page' : 'pages'}${names.length ? ' · ' + names.join(' · ') : ''}`;
  } else {
    readout = targetDefault ? `taller than the line beat ${words(targetDefault)}` : 'no daily target set';
  }

  return `
  <section class="shelf" aria-label="${esc(monthName(monthIndex(today)))}, a volume a day">
    <div class="shelf-label"><span class="sc">${esc(monthName(monthIndex(today)).toLowerCase())}, a volume a day</span><span class="hint">${num(total)} pp</span></div>
    <div class="shelf-row" style="height:${H + 8}px;position:relative;gap:2px">
      ${targetDefault ? `<div class="target-line" style="bottom:${Math.round(targetDefault * k)}px"></div>` : ''}
      ${vols}
    </div>
    ${plank()}
    <div class="shelf-foot">
      <span>1 ${esc(monthName(monthIndex(today)).slice(0, 3))}</span><span style="text-align:center">${esc(readout)}</span><span>${days.length} ${esc(monthName(monthIndex(today)).slice(0, 3))}</span>
    </div>
  </section>`;
}

function paceBlock(ctx) {
  const { lib, today, ui } = ctx;
  if (!lib.settings.dailyTarget) return '';
  const p = pace(lib, today, ui.pacePeriod);
  const name = PERIOD_NAME[p.period];
  const abs = Math.abs(Math.round(p.delta));
  const days = Math.abs(p.deltaDays);
  const dayWords = days < 0.75 ? 'about half a day' : days < 1.5 ? 'about a day' : `about ${words(Math.round(days))} days`;
  const pg = abs === 1 ? 'page' : 'pages';
  let big, line;
  if (p.state === 'level') {
    big = 'Level';
    line = `${name}: ${num(p.read)} pages against ${num(p.expected)}`;
  } else if (p.state === 'ahead') {
    big = `${num(abs)} ${pg} ahead`;
    line = `${name}, ${dayWords} in hand`;
  } else {
    big = `${num(abs)} ${pg} behind`;
    line = `${name}, ${dayWords}. A few extra pages over the next days make it up.`;
  }
  const opts = ['week', 'month', 'year'].map((k) =>
    `<button class="word" data-act="pace" data-id="${k}" aria-pressed="${k === p.period}">${k}</button>`).join('');
  return `
  <section class="pad mt pace">
    <span class="big${p.state === 'behind' ? ' behind' : ''}">${esc(big)}</span>
    <div class="pace-row">
      <p>${esc(line.charAt(0).toUpperCase() + line.slice(1))}</p>
      <div class="words" role="group" aria-label="Pace for">${opts}</div>
    </div>
  </section>`;
}

function deskBlock(ctx) {
  const { lib } = ctx;
  const desk = readingBooks(lib);
  if (!desk.length) {
    return `<section class="pad mt-l"><div class="sc">on the desk</div>
      <p class="hint mt-s">Nothing on the desk. <button class="link small" data-act="go-list">Start one from your list</button></p></section>`;
  }
  const w = Math.min(window.innerWidth || 390, 480) - 60;
  return `
  <section class="mt-l">
    <div class="pad row"><span class="sc">on the desk</span><span class="hint">Tap a book for more</span></div>
    <div class="desk">
      ${desk.map((b, i) => flatBook(lib, b, {
        width: Math.round(w - (i % 2) * 22),
        thickness: Math.max(26, Math.min(48, Math.round(b.pages / 16))),
        label: `${b.title} · p. ${pagesDone(b)} of ${b.pages}`,
      })).join('')}
    </div>
    <div style="margin:0 16px">${plank()}</div>
  </section>`;
}

function goalLine(ctx) {
  const { lib, today } = ctx;
  const active = Object.values(lib.goals).filter((g) => g.start <= today && today <= g.end);
  if (!active.length) return '';
  const lines = active.map((g) => {
    const p = goalProgress(lib, g, today);
    const finished = p.books.filter((b) => b.status === 'finished').length;
    let s;
    if (!p.books.length) s = 'No books in it yet';
    else if (p.state === 'done') s = 'All finished';
    else if (p.state === 'level') s = `On plan · ${num(Math.ceil(p.needed))} a day`;
    else s = `<span class="${p.state === 'behind' ? 'behind' : ''}">${num(Math.abs(Math.round(p.delta)))} pp ${p.state}</span> · ${num(Math.ceil(p.needed))} a day`;
    const head = p.books.length ? `${finished} of ${p.books.length} · by ${esc(fmtShort(g.end))} · ` : '';
    return `<a class="goal-line" href="#/goals/${encodeURIComponent(g.id)}">${miniShelf(lib, p.books)}<span style="flex:1;min-width:0"><span class="g-name">${esc(g.name)}</span><span class="g-state">${head}${p.books.length ? s : esc(s)}</span></span></a>`;
  }).join('');
  return `<section class="pad mt-l"><div class="sc">${active.length > 1 ? 'goals' : 'goal'}</div><div class="mt-s">${lines}</div></section>`;
}

/** A goal's books as a little shelf: finished ones stand in their colours, the rest are dashed gaps. */
function miniShelf(lib, books) {
  const shown = books.slice(0, 8);
  const vols = shown.map((b) => {
    const h = 30 + Math.min(14, Math.round(b.pages / 45));
    const w = Math.max(11, Math.min(16, Math.round(b.pages / 32)));
    return b.status === 'finished'
      ? `<span style="height:${h}px;width:${w}px;background-color:${genreColor(lib, genreOf(b)).bg}"></span>`
      : `<span class="gap" style="height:${h}px;width:${w}px"></span>`;
  }).join('');
  const more = books.length > shown.length ? `<span class="more">+${books.length - shown.length}</span>` : '';
  return `<span class="mini-shelf" aria-hidden="true">${vols || '<span class="gap" style="height:36px"></span>'}${more}<span class="end"></span></span>`;
}

export const actions = {
  streak(id, ctx) { import('../sheets.js').then((m) => m.streakSheet(ctx)); },
  pace(id, ctx) { ctx.ui.pacePeriod = id; ctx.render(); },
  day(id, ctx) { ctx.ui.dayPicked = ctx.ui.dayPicked === id ? null : id; ctx.render(); },
  'go-list'(id, ctx) { ctx.go('#/library'); },
};
