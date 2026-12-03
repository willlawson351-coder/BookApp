// Stats: "Year in numbers" as a contents page, with five chapters: Pace, Rhythm, Genres,
// The shelf and Reading year. From the user's Bookshelf-style analytics canvas (STRATEGY §8.5).
import { esc } from '../ui.js';
import {
  yearOf, fmtShort, fmtShortYear, fmtDay, range, monthShort, monthName, weekday, weekdayShort, diffDays, addDays,
} from '../dates.js';
import {
  yearsWithData, summary, sameTimeLastYear, monthly, runningTotal, sumTargets, pagesByDate, pagesByDateBook,
  weekdayAverages, byGenre, finishedIn, finishedBooks, genreColor, genreOf, dominantGenre, currentStreak,
  longestStreak, daysToFinish, timeline, listForecast, pagesDone, GENRE_COLORS, OTHER_COLOR,
} from '../calc.js';
import { spine, plank, wrapRows, spineSpace, shelfWidth, stars, flatBook } from '../parts.js';
import { words, Words, num } from '../words.js';

const CHAPTERS = [
  ['pace', 'Pace'], ['rhythm', 'Rhythm'], ['genres', 'Genres'], ['shelf', 'The shelf'], ['year', 'Reading year'],
];

export const title = (ctx) => {
  const c = CHAPTERS.find((x) => x[0] === ctx.route.params[0]);
  return c ? `Stats: ${c[1]}` : 'Stats';
};

function period(ctx, allowAll) {
  const y = yearOf(ctx.today);
  let p = ctx.ui.statsYear ?? y;
  if (p === 'all' && !allowAll) p = y;
  if (p === 'all') {
    const ys = yearsWithData(ctx.lib, ctx.today);
    const first = Math.min(...ys);
    return { key: 'all', label: 'all time', from: `${first}-01-01`, to: ctx.today, year: null, current: false };
  }
  return { key: p, label: String(p), from: `${p}-01-01`, to: `${p}-12-31`, year: p, current: p === y };
}

function switcher(ctx, per, allowAll) {
  const ys = yearsWithData(ctx.lib, ctx.today).slice(0, 3);
  const opts = ys.map((y) => [y, String(y)]);
  if (allowAll) opts.push(['all', 'all time']);
  return `<div class="words" role="group" aria-label="Period">${opts.map(([k, l]) =>
    `<button class="word" data-act="stats-year" data-id="${k}" aria-pressed="${String(per.key) === String(k)}">${esc(l)}</button>`).join('')}</div>`;
}

/** Key for spine colours. Genres without a colour slot of their own share one "other" entry. */
function legend(lib, genres) {
  const own = genres.filter((g) => lib.settings.tagColors[g] !== undefined);
  const others = genres.filter((g) => lib.settings.tagColors[g] === undefined);
  const items = own.map((g) => [genreColor(lib, g).bg, g]);
  if (others.length) items.push([OTHER_COLOR.bg, others.length === 1 ? others[0] : `other (${others.join(', ').toLowerCase()})`]);
  return `<div class="legend">${items.map(([bg, label]) => `<span><span class="sw" style="background:${bg}"></span>${esc(label)}</span>`).join('')}</div>`;
}

function emptyState() {
  return `<header class="head"><div class="label">Stats</div><h1 class="h1">Nothing to count yet</h1>
    <div class="sub">Log some pages or finish a book and this fills up.</div></header>
    <div class="pad mt links"><button class="link" data-act="add-book">Add a book</button><span class="dot" aria-hidden="true">·</span>
    <button class="link quiet" data-act="load-sample">Try it with sample books</button></div>`;
}

export function render(ctx) {
  if (!Object.keys(ctx.lib.books).length && !Object.keys(ctx.lib.log).length) return emptyState();
  const ch = ctx.route.params[0];
  if (ch === 'pace') return pace(ctx);
  if (ch === 'rhythm') return rhythm(ctx);
  if (ch === 'genres') return genres(ctx);
  if (ch === 'shelf') return shelf(ctx);
  if (ch === 'year') return readingYear(ctx);
  return contents(ctx);
}

function chapterHead(ctx, per, label, h1, sub, allowAll) {
  return `<header class="head">
    <div class="row"><a class="label" href="#/stats" style="text-decoration:none">‹ Contents</a><span class="label">${esc(label)}</span></div>
    <h1 class="h1">${esc(h1)}</h1>
    ${sub ? `<div class="sub">${sub}</div>` : ''}
  </header>
  <div class="pad mt-s">${switcher(ctx, per, allowAll)}</div>`;
}

// ---------------------------------------------------------------------------
// Contents: the year in numbers
// ---------------------------------------------------------------------------
function contents(ctx) {
  const { lib, today } = ctx;
  const per = period(ctx, true);
  const s = summary(lib, per.from, per.to, today);
  const nBooks = s.books.length;
  const label = per.key === 'all' ? 'Stats · all time' : per.current ? `Stats · ${per.year} so far` : `Stats · ${per.year}`;
  let html = `<header class="head">
    <div class="label">${esc(label)}</div>
    <h1 class="h1">${esc(Words(nBooks))} ${nBooks === 1 ? 'book' : 'books'}</h1>
    <div class="sub">and ${num(s.pages)} pages</div>
  </header>
  <div class="pad mt-s">${switcher(ctx, per, true)}</div>`;

  if (per.current) {
    const last = sameTimeLastYear(lib, today);
    if (last.pages > 0) {
      const db = nBooks - last.books.length;
      const pct = last.pages ? Math.round(((s.pages - last.pages) / last.pages) * 100) : 0;
      const bookPart = db === 0 ? 'as many books as' : `<em class="good">${words(Math.abs(db))} ${db > 0 ? 'more' : 'fewer'} ${Math.abs(db) === 1 ? 'book' : 'books'}</em> than`;
      const pagePart = pct === 0 ? 'the same number of pages' : `<em class="good">${Math.abs(pct)}% ${pct > 0 ? 'more' : 'fewer'} pages</em>`;
      html += `<p class="pad prose mt-s">That's ${bookPart} at this point last year, and ${pagePart}.</p>`;
    }
  }

  // a volume a month (or a year)
  const vols = per.key === 'all'
    ? yearsWithData(lib, today).slice().reverse().map((y) => ({ label: String(y), pages: summary(lib, `${y}-01-01`, `${y}-12-31`, today).pages, future: false, genre: dominantGenre(lib, `${y}-01-01`, `${y}-12-31`) }))
    : monthly(lib, per.year, today).map((m) => ({ label: monthShort(m.month).charAt(0), pages: m.pages, future: m.future, genre: dominantGenre(lib, m.from, m.to) }));
  html += volumes(ctx, vols, per.key === 'all' ? 'a volume a year' : 'a volume a month', 90);

  // contents
  const g = byGenre(s.books);
  const fc = listForecast(lib, today);
  const byDate = pagesByDate(lib, { actual: true });
  const rows = [
    ['pace', 'Pace', `${s.perDay.toFixed(1)} a day`],
    ['rhythm', 'Rhythm', per.current ? `${words(currentStreak(byDate, today, lib.settings))}-day streak` : `best run ${s.longestStreak} days`],
    ['genres', 'Genres', g.length ? `mostly ${g[0].genre.toLowerCase()}` : '—'],
    ['shelf', 'The shelf', `${nBooks} ${nBooks === 1 ? 'book' : 'books'}`],
    ['year', 'Reading year', per.current && fc.finishAll ? `list done by ${fmtShortYear(fc.finishAll, yearOf(today))}` : `${nBooks} books`],
  ];
  html += `<section class="pad mt-l"><div class="sc" style="font-size:15px;border-bottom:1px solid var(--ink);padding-bottom:4px">contents</div>
    ${rows.map(([k, t, v], i) => `<a class="leader" href="#/stats/${k}"><span class="sc muted" style="width:22px;font-size:15px">${['i', 'ii', 'iii', 'iv', 'v'][i]}</span><span class="t">${esc(t)}</span><span class="fill"></span><span class="v" style="font-size:16px">${esc(v)}</span></a>`).join('')}
  </section>`;

  // the numbers
  const items = [
    ['Pages a day', s.perDay.toFixed(1)],
    per.current ? ['Days on schedule', String(currentStreak(byDate, today, lib.settings))] : null,
    ['Best run', `${s.longestStreak} ${s.longestStreak === 1 ? 'day' : 'days'}`],
    ['Average rating', s.avgRating ? `${s.avgRating.toFixed(1)} ★` : '—'],
    ['Longest book', s.longest ? `${s.longest.title}, ${num(s.longest.pages)}` : '—'],
    ['Fastest read', s.fastest ? `${s.fastest.title}, ${daysToFinish(s.fastest)} ${daysToFinish(s.fastest) === 1 ? 'day' : 'days'}` : '—'],
    ['Biggest day', s.bestDay ? `${fmtShortYear(s.bestDay.date, yearOf(today))}, ${s.bestDay.pages} pp` : '—'],
  ].filter(Boolean);
  html += `<section class="pad mt"><div class="sc" style="font-size:15px;border-bottom:1px solid var(--ink);padding-bottom:4px">in numbers</div>
    ${items.map(([t, v]) => `<div class="leader"><span class="t" style="font-size:18px">${esc(t)}</span><span class="fill"></span><span class="v" style="font-size:17px;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v)}</span></div>`).join('')}
  </section>`;
  if (per.current) {
    const last = summary(lib, `${per.year - 1}-01-01`, `${per.year - 1}-12-31`, today);
    if (last.avgRating && s.avgRating) {
      const d = s.avgRating - last.avgRating;
      const how = Math.abs(d) < 0.05 ? 'level with' : d > 0 ? 'up on' : 'down a touch on';
      html += `<p class="pad hint mt-s">Average rating is ${how} last year's ${last.avgRating.toFixed(1)}.</p>`;
    }
  }
  return html;
}

function volumes(ctx, vols, label, H = 120, { target = null, values = false } = {}) {
  const { lib } = ctx;
  const max = Math.max(1, ...vols.map((v) => v.pages), target || 0);
  const k = H / max;
  return `<section class="shelf" aria-label="${esc(label)}">
    <div class="shelf-label"><span class="sc">${esc(label)}</span><span class="hint">pages</span></div>
    <div class="shelf-row" style="height:${H + 6}px;gap:4px;position:relative">
      ${target ? `<div class="target-line" style="bottom:${Math.round(target * k)}px"></div>` : ''}
      ${vols.map((v) => {
        if (v.future) return `<div class="vol outline" style="height:${Math.round((target || max * 0.6) * k)}px" aria-hidden="true"></div>`;
        const c = v.genre ? genreColor(lib, v.genre) : { bg: '#3A3129', ink: '#F3ECDF' };
        const vh = Math.max(3, Math.round(v.pages * k));
        return `<div class="vol${vh >= 18 ? ' book' : ''}" title="${esc(`${v.full || v.label}: ${num(v.pages)} pages`)}" style="height:${vh}px;background-color:${c.bg};color:${c.ink}">${values && v.pages ? `<span class="vt">${num(v.pages)}</span>` : ''}</div>`;
      }).join('')}
    </div>
    ${plank()}
    <div class="axis-row" style="gap:4px">${vols.map((v) => `<span>${esc(v.label)}</span>`).join('')}</div>
  </section>`;
}

// ---------------------------------------------------------------------------
// i. Pace
// ---------------------------------------------------------------------------
function pace(ctx) {
  const { lib, today } = ctx;
  const per = period(ctx, false);
  const y = per.year;
  const run = runningTotal(lib, y, today);
  const lastDay = run.length ? run[run.length - 1].date : `${y}-01-01`;
  const read = run.length ? run[run.length - 1].total : 0;
  const expectedSoFar = per.current ? sumTargets(lib.settings, `${y}-01-01`, addDays(today, -1)) : sumTargets(lib.settings, `${y}-01-01`, `${y}-12-31`);
  const yearTarget = sumTargets(lib.settings, `${y}-01-01`, `${y}-12-31`);
  const delta = read - expectedSoFar;
  const t = lib.settings.dailyTarget || 1;
  let h1, sub;
  if (per.current) {
    h1 = Math.abs(delta / t) <= 0.5 ? 'Right on pace' : `${Words(Math.abs(Math.round(delta)))} pages ${delta > 0 ? 'ahead' : 'behind'}`;
    sub = `of ${esc(words(lib.settings.dailyTarget))} a day, for the year so far`;
  } else {
    h1 = `${num(read)} pages`;
    sub = `in ${y}, against a target of ${num(yearTarget)}`;
  }
  let html = chapterHead(ctx, per, 'i · Pace', h1, sub, false);

  // running total chart
  const W = 342, H = 210, padL = 4, padB = 24;
  const days = diffDays(`${y}-01-01`, `${y}-12-31`) + 1;
  const avg = run.length ? read / run.length : 0;
  const projEnd = per.current ? Math.round(read + avg * (diffDays(today, `${y}-12-31`))) : read;
  const maxY = Math.max(yearTarget, projEnd, read, 1) * 1.05;
  const X = (i) => padL + (i / (days - 1)) * (W - padL - 8);
  const Y = (v) => H - padB - (v / maxY) * (H - padB - 10);
  const pts = run.filter((_, i) => i % 2 === 0 || i === run.length - 1).map((r) => `${X(diffDays(`${y}-01-01`, r.date)).toFixed(1)},${Y(r.total).toFixed(1)}`).join(' ');
  let cum = 0;
  const tgtPts = range(`${y}-01-01`, `${y}-12-31`).map((d, i) => { cum += lib.settings.targetOverrides[d] ?? lib.settings.dailyTarget; return i % 7 === 0 || i === days - 1 ? `${X(i).toFixed(1)},${Y(cum).toFixed(1)}` : null; }).filter(Boolean).join(' ');
  const li = diffDays(`${y}-01-01`, lastDay);
  const months = [0, 3, 6, 9].map((m) => `<text class="axis" x="${X(diffDays(`${y}-01-01`, `${y}-${String(m + 1).padStart(2, '0')}-01`)).toFixed(1)}" y="${H - 6}">${monthShort(m)}</text>`).join('');
  html += `<section class="mt"><div class="pad row"><span class="sc" style="font-size:15px">the year, page by page</span><span class="hint">${num(read)} pp</span></div>
    <div class="chart" role="img" aria-label="${esc(`Running total of pages in ${y}: ${num(read)} read against a target of ${num(yearTarget)} for the year`)}">
    <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <polyline points="${tgtPts}" fill="none" stroke="#6B6153" stroke-width="1.5" stroke-dasharray="4 4"></polyline>
      ${per.current ? `<line x1="${X(li).toFixed(1)}" y1="${Y(read).toFixed(1)}" x2="${X(days - 1).toFixed(1)}" y2="${Y(projEnd).toFixed(1)}" stroke="#2A2119" stroke-width="1.5" stroke-dasharray="2 4"></line>` : ''}
      <polyline points="${pts}" fill="none" stroke="#2A2119" stroke-width="2.2" stroke-linejoin="round"></polyline>
      <circle cx="${X(li).toFixed(1)}" cy="${Y(read).toFixed(1)}" r="5" fill="#2A2119" stroke="#EAE0CD" stroke-width="2"></circle>
      <line x1="0" x2="${W}" y1="${H - padB}" y2="${H - padB}" stroke="#2A2119"></line>
      <text class="axis" x="${W - 2}" y="${Y(yearTarget) - 6}" text-anchor="end">target ${num(yearTarget)}</text>
      ${months}
    </svg></div>
    <div class="legend"><span><span class="sw" style="background:#2A2119"></span>read</span><span><span class="sw" style="background:transparent;border-top:2px dashed #6B6153;height:0;width:12px"></span>target, ${esc(words(lib.settings.dailyTarget))} a day</span></div>
  </section>`;
  if (per.current) {
    const inHand = delta / t;
    const tail = avg > 0 ? ` Keep this pace and you'll finish the year near ${num(Math.round(projEnd / 100) * 100)}.` : '';
    html += `<p class="pad prose mt">${Math.abs(inHand) <= 0.5 ? 'You are level with the plan.' : inHand > 0
      ? `That's about <span class="ahead">${esc(words(Math.round(inHand)))} ${Math.round(inHand) === 1 ? 'day' : 'days'}</span> in hand.`
      : `That's about <span class="behind">${esc(words(Math.round(-inHand)))} ${Math.round(-inHand) === 1 ? 'day' : 'days'}</span> to make up.`}${tail}</p>`;
  }
  const ms = monthly(lib, y, today);
  html += volumes(ctx, ms.map((m) => ({ label: monthShort(m.month).charAt(0), full: monthName(m.month), pages: m.pages, future: m.future, genre: dominantGenre(lib, m.from, m.to) })),
    `${y}, a volume a month`, 140, { target: Math.round((yearTarget / 12)), values: true });
  const done = ms.filter((m) => !m.future && m.pages);
  if (done.length) {
    const best = done.reduce((a, b) => (b.pages / (diffDays(b.from, b.to) + 1) > a.pages / (diffDays(a.from, a.to) + 1) ? b : a));
    const perDay = Math.round(best.pages / (diffDays(best.from, best.to) + 1));
    html += `<p class="pad hint mt-s">Spine colour is the genre you read most that month; the dashed line is an average month's target. ${esc(monthName(best.month))} was your best, at ${esc(words(perDay))} a day.</p>`;
  }
  return html;
}

// ---------------------------------------------------------------------------
// ii. Rhythm
// ---------------------------------------------------------------------------
function rhythm(ctx) {
  const { lib, today } = ctx;
  const per = period(ctx, false);
  const y = per.year;
  const byDate = pagesByDate(lib);
  const perBook = pagesByDateBook(lib);
  const end = per.current ? today : `${y}-12-31`;
  const avgs = weekdayAverages(byDate, `${y}-01-01`, end);
  const weekend = (avgs[0] + avgs[6]) / 2;
  const weekdays = (avgs[1] + avgs[2] + avgs[3] + avgs[4] + avgs[5]) / 5;
  const ratio = weekdays ? weekend / weekdays : 0;
  const h1 = ratio >= 1.8 ? 'Twice at the weekend' : ratio >= 1.3 ? 'More at the weekend' : ratio <= 0.75 ? 'A weekday reader' : 'Steady all week';
  const sub = `${esc(words(Math.round(weekend)))} pages a weekend day, ${esc(words(Math.round(weekdays)))} a weekday`;
  let html = chapterHead(ctx, per, 'ii · Rhythm', h1, sub, false);

  const rowW = Math.min(window.innerWidth || 390, 480) - 40 - 30 - 46 - 20;
  const dayW = Math.max(3, Math.floor((rowW - 30) / 31));
  const maxDay = Math.max(1, ...range(`${y}-01-01`, end).map((d) => byDate.get(d) || 0));
  const k = 40 / Math.max(maxDay, lib.settings.dailyTarget * 1.6);
  const genresSeen = new Set();
  html += `<section class="mt"><div class="pad row"><span class="sc" style="font-size:15px">the year on twelve shelves</span><span class="hint">pages</span></div>`;
  for (let m = 0; m < 12; m++) {
    const from = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    if (from > end) break;
    const days = range(from, `${y}-${String(m + 1).padStart(2, '0')}-${String(new Date(Date.UTC(y, m + 1, 0)).getUTCDate()).padStart(2, '0')}`);
    let total = 0;
    const spines = days.map((d) => {
      if (d > end) return `<span style="width:${dayW}px;flex-shrink:0"></span>`;
      const p = byDate.get(d) || 0;
      total += p;
      if (!p) return `<span title="${esc(fmtDay(d))}: day off" style="width:${dayW}px;height:3px;background:#B8AC96;flex-shrink:0"></span>`;
      const day = perBook.get(d) || {};
      const top = Object.keys(day).sort((a, b) => day[b] - day[a])[0];
      const g = top && lib.books[top] ? genreOf(lib.books[top]) : null;
      if (g) genresSeen.add(g);
      const c = g ? genreColor(lib, g) : OTHER_COLOR;
      const dh = Math.max(3, Math.round(p * k));
      return `<span class="dspine${dh >= 12 ? ' book' : ''}" title="${esc(`${fmtDay(d)}: ${p} pages`)}" style="width:${dayW}px;height:${dh}px;background-color:${c.bg};flex-shrink:0;border-radius:1px 1px 0 0"></span>`;
    }).join('');
    html += `<div style="display:flex;align-items:flex-end;gap:10px;padding:8px 20px 0 20px">
      <span class="it muted" style="width:30px;font-size:14px;flex-shrink:0">${monthShort(m)}</span>
      <span style="flex:1;min-width:0"><span style="display:flex;align-items:flex-end;gap:1px;height:42px;position:relative">
        <span style="position:absolute;left:0;right:0;bottom:${Math.round(lib.settings.dailyTarget * k)}px;border-top:1px dashed rgba(42,33,25,0.35)"></span>${spines}</span>
        <span style="display:block;height:4px;background:var(--plank)"></span></span>
      <span style="width:46px;text-align:right;font-size:14px;flex-shrink:0">${num(total)}</span>
    </div>`;
  }
  html += `<p class="pad hint mt-s">One spine a day, coloured by genre; the faint dashes mark ${esc(words(lib.settings.dailyTarget))}. A grey stub is a day off.</p>`;
  html += legend(lib, [...genresSeen]);
  html += `</section>`;

  // the week
  const ws = lib.settings.weekStartsOn;
  const order = ws === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const vols = order.map((d) => ({ label: weekdayShort(d), pages: Math.round(avgs[d]), genre: null }));
  html += volumes(ctx, vols, 'the week, average pages', 110, { target: lib.settings.dailyTarget, values: true });
  const lowDays = order.filter((d) => avgs[d] < lib.settings.dailyTarget).map((d) => weekdayShort(d));
  const actual = pagesByDate(lib, { actual: true });
  const streak = currentStreak(actual, today, lib.settings);
  const best = longestStreak(actual, `${y}-01-01`, end, lib.settings);
  html += `<p class="pad prose mt">${lowDays.length && lowDays.length < 7 ? `${esc(lowDays.join(', '))} ${lowDays.length === 1 ? 'falls' : 'fall'} short of ${esc(words(lib.settings.dailyTarget))}. ` : ''}${per.current
    ? `You're on a <span class="good">${esc(words(streak))}-day streak</span>, and your best run this year was ${esc(words(best))} days.`
    : `Your best run in ${y} was ${esc(words(best))} days.`}</p>`;
  return html;
}

// ---------------------------------------------------------------------------
// iii. Genres
// ---------------------------------------------------------------------------
function genres(ctx) {
  const { lib, today, ui } = ctx;
  const per = period(ctx, true);
  const books = finishedIn(lib, per.from, per.to);
  const g = byGenre(books);
  const metric = ui.genreMetric;
  const top = g[0];
  const h1 = top ? `Mostly ${top.genre.toLowerCase()}` : 'No books finished yet';
  const sub = top ? `${esc(words(top.books))} of your ${esc(words(books.length))} ${books.length === 1 ? 'book' : 'books'}${per.key === 'all' ? '' : ` in ${per.label}`}` : '';
  let html = chapterHead(ctx, per, 'iii · Genres', h1, sub, true);
  if (!g.length) return html;
  html += `<div class="pad"><div class="words" role="group" aria-label="Measure">${[['books', 'books'], ['pages', 'pages']].map(([k, l]) =>
    `<button class="word" data-act="genre-metric" data-id="${k}" aria-pressed="${metric === k}">${l}</button>`).join('')}</div></div>`;

  // the pile: one flat book per genre, as long as the count
  const max = Math.max(...g.map((x) => x[metric]));
  const maxW = Math.min(window.innerWidth || 390, 480) - 32 - 70;
  const pile = [...g].sort((a, b) => a[metric] - b[metric]).slice(-8);
  html += `<section class="mt"><div class="pad row"><span class="sc" style="font-size:15px">the pile</span><span class="hint">${metric} · rating</span></div>
    <div style="padding:6px 16px 0 16px">${pile.map((x) => {
      const c = genreColor(lib, x.genre);
      const w = Math.round(120 + ((maxW - 120) * x[metric]) / max);
      return `<div style="display:flex;align-items:center;gap:10px;height:34px">
        <div class="flat" style="width:${w}px;height:32px" title="${esc(x.genre)}">
          <span class="cover" style="background:${c.bg};color:${c.ink}"><span style="font-size:15px">${esc(x.genre)} · ${num(x[metric])}</span></span><span class="edge"></span></div>
        <span class="muted" style="font-size:14px;margin-left:auto">${x.rating ? `${x.rating.toFixed(1)} ★` : ''}</span></div>`;
    }).join('')}</div>
    <div style="margin:0 16px">${plank()}</div>
    <p class="pad hint mt-s">One book per genre, as long as the ${metric === 'books' ? 'number you finished' : 'pages you finished'}. Stars are your average rating. A book counts under its first tag.</p>
  </section>`;

  // the months (or years), by genre, stacked
  const buckets = per.key === 'all'
    ? yearsWithData(lib, today).slice().reverse().map((yy) => ({ label: String(yy), from: `${yy}-01-01`, to: `${yy}-12-31` }))
    : monthly(lib, per.year, today).map((m) => ({ label: monthShort(m.month).charAt(0), from: m.from, to: m.to }));
  const gOrder = g.map((x) => x.genre);
  const stacks = buckets.map((bk) => {
    const t = {};
    for (const e of Object.values(lib.log)) {
      if (e.date < bk.from || e.date > bk.to || e.pages <= 0) continue;
      const b = lib.books[e.bookId];
      if (!b) continue;
      const gg = genreOf(b);
      t[gg] = (t[gg] || 0) + e.pages;
    }
    return { ...bk, t, total: Object.values(t).reduce((a, b) => a + b, 0) };
  });
  const maxT = Math.max(1, ...stacks.map((s) => s.total));
  const H = 150;
  const seen = new Set();
  html += `<section class="shelf"><div class="shelf-label"><span class="sc">the ${per.key === 'all' ? 'years' : 'months'}, by genre</span><span class="hint">a pile a ${per.key === 'all' ? 'year' : 'month'}</span></div>
    <div class="shelf-row" style="height:${H + 4}px;gap:4px">${stacks.map((s) => {
      const keys = Object.keys(s.t).sort((a, b) => (gOrder.indexOf(a) + 99 * (gOrder.indexOf(a) < 0)) - (gOrder.indexOf(b) + 99 * (gOrder.indexOf(b) < 0)));
      keys.forEach((k) => seen.add(k));
      return `<div style="flex:1;display:flex;flex-direction:column-reverse;height:${Math.round((s.total / maxT) * H)}px;min-width:0" title="${esc(`${s.label}: ${num(s.total)} pages`)}">
        ${keys.map((k, i) => `<div class="lying" title="${esc(`${s.label} · ${k}: ${num(s.t[k])} pages`)}" style="height:${((s.t[k] / s.total) * 100).toFixed(2)}%;background-color:${genreColor(lib, k).bg};border-top:1px solid var(--wall);margin:0 ${i % 2 ? 0 : 2}px 0 ${i % 2 ? 2 : 0}px"></div>`).join('')}</div>`;
    }).join('')}</div>${plank()}
    <div class="axis-row" style="gap:4px">${stacks.map((s) => `<span>${esc(s.label)}</span>`).join('')}</div>
  </section>${legend(lib, [...seen].sort((a, b) => gOrder.indexOf(a) - gOrder.indexOf(b)))}`;

  const rated = g.filter((x) => x.rating && x.books >= 2);
  if (rated.length >= 2) {
    const hi = rated.reduce((a, b) => (b.rating > a.rating ? b : a));
    const lo = rated.reduce((a, b) => (b.rating < a.rating ? b : a));
    if (hi !== lo) html += `<p class="pad prose mt">You rate <span class="good">${esc(hi.genre.toLowerCase())}</span> highest, at ${hi.rating.toFixed(1)} stars across ${esc(words(hi.books))} books, and <span class="it">${esc(lo.genre.toLowerCase())}</span> lowest.</p>`;
  }
  return html;
}

// ---------------------------------------------------------------------------
// iv. The shelf
// ---------------------------------------------------------------------------
function shelf(ctx) {
  const { lib, today, ui } = ctx;
  const per = period(ctx, true);
  const books = finishedIn(lib, per.from, per.to);
  const width = shelfWidth();
  const rows = wrapRows(books, width, spineSpace);
  const h1 = `${Words(books.length)} ${books.length === 1 ? 'book' : 'books'}`;
  const sub = books.length ? `on ${esc(words(rows.length))} ${rows.length === 1 ? 'shelf' : 'shelves'}, in the order you finished them` : '';
  let html = chapterHead(ctx, per, 'iv · The shelf', h1, sub, true);
  if (!books.length) return html;
  const y = yearOf(today);
  html += rows.map((r) => `<section class="shelf"><div class="shelf-row" style="height:132px">${r.map((b) => spine(lib, b, { act: 'shelf-pick', selected: ui.shelfPicked === b.id })).join('')}</div>${plank()}
    <div class="hint" style="padding:5px 8px 0 8px">${esc(fmtShortYear(r[0].finishedAt, y))} – ${esc(fmtShortYear(r[r.length - 1].finishedAt, y))}</div></section>`).join('');
  html += legend(lib, [...new Set(books.map(genreOf))]);
  html += `<p class="pad hint mt-s">Wider is longer; taller is better loved. Tap a spine to read its card.</p>`;
  const b = ui.shelfPicked && lib.books[ui.shelfPicked];
  if (b) {
    const d = daysToFinish(b);
    html += `<p class="pad prose mt" aria-live="polite"><span class="it">${esc(b.title)}</span>${b.author ? `, ${esc(b.author)}` : ''}. ${esc(Words(b.pages))} pages${b.rating ? `, ${esc(words(b.rating))} ${b.rating === 1 ? 'star' : 'stars'}` : ''}, finished on ${esc(fmtShortYear(b.finishedAt, y))}${d ? ` after ${esc(words(d))} ${d === 1 ? 'day' : 'days'}` : ''}. <button class="link small" data-act="open-book" data-id="${esc(b.id)}">Details</button></p>`;
  }

  // length against time
  const pts = books.map((x) => ({ b: x, d: daysToFinish(x) })).filter((x) => x.d);
  if (pts.length >= 3) {
    const W = 342, H = 220, pl = 34, pb = 26;
    const maxD = Math.max(...pts.map((p) => p.d)) * 1.08;
    const maxP = Math.max(...pts.map((p) => p.b.pages)) * 1.08;
    const X = (d) => pl + (d / maxD) * (W - pl - 6);
    const Y = (p) => H - pb - (p / maxP) * (H - pb - 8);
    const t = lib.settings.dailyTarget || 30;
    const lineEnd = Math.min(maxD, maxP / t);
    const ticksD = [0, Math.round(maxD / 2), Math.round(maxD)];
    const ticksP = [0, Math.round(maxP / 2 / 100) * 100, Math.round(maxP / 100) * 100];
    const avgD = pts.reduce((a, p) => a + p.d, 0) / pts.length;
    const slower = pts.filter((p) => p.b.pages / p.d < t).length;
    html += `<section class="mt-l"><div class="pad row"><span class="sc" style="font-size:15px">length against time</span><span class="hint">days · pages</span></div>
      <div class="chart" role="img" aria-label="${esc(`Each finished book by days taken and pages; ${slower} of ${pts.length} took longer than ${t} a day would`)}">
      <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
        <line x1="${pl}" y1="${H - pb}" x2="${W}" y2="${H - pb}" stroke="#2A2119"></line>
        <line x1="${pl}" y1="8" x2="${pl}" y2="${H - pb}" stroke="#CBBFA6"></line>
        <line x1="${X(0)}" y1="${Y(0)}" x2="${X(lineEnd)}" y2="${Y(lineEnd * t)}" stroke="#6B6153" stroke-dasharray="4 4"></line>
        ${ticksD.map((d) => `<text class="axis" x="${X(d)}" y="${H - 8}" text-anchor="middle">${d}</text>`).join('')}
        ${ticksP.map((p) => `<text class="axis" x="${pl - 6}" y="${Y(p) + 4}" text-anchor="end">${p}</text>`).join('')}
        ${pts.map((p) => `<circle cx="${X(p.d).toFixed(1)}" cy="${Y(p.b.pages).toFixed(1)}" r="5" fill="${genreColor(lib, genreOf(p.b)).bg}" stroke="#EAE0CD" stroke-width="1.5"><title>${esc(`${p.b.title}: ${p.b.pages} pages in ${p.d} days`)}</title></circle>`).join('')}
      </svg></div>
      <p class="pad prose mt-s">A book takes you <span class="good">${esc(words(Math.round(avgD)))} days</span> on average. Dots below the dashes took longer than ${esc(words(t))} a day would.</p>
    </section>`;
  }
  return html;
}

// ---------------------------------------------------------------------------
// v. Reading year
// ---------------------------------------------------------------------------
function readingYear(ctx) {
  const { lib, today } = ctx;
  const per = period(ctx, false);
  const y = per.year;
  const rows = timeline(lib, y, today);
  const h1 = per.current ? 'A year, top to bottom' : `${y}, top to bottom`;
  const sub = per.current ? `and the weeks ahead, at ${esc(words(lib.settings.dailyTarget))} a day` : `${esc(words(rows.length))} books`;
  let html = chapterHead(ctx, per, 'v · Reading year', h1, sub, false);
  const from = `${y}-01-01`, to = `${y}-12-31`;
  const total = diffDays(from, to) + 1;
  const pct = (d) => (Math.max(0, Math.min(total, diffDays(from, d < from ? from : d > to ? to : d) + (d > to ? 1 : 0))) / total) * 100;
  const gs = new Set(rows.map((r) => genreOf(r.book)));
  html += legend(lib, [...gs]);
  html += `<div class="gantt mt">
    <div style="position:relative;height:20px;border-bottom:1px solid var(--ink)">${Array.from({ length: 12 }, (_, m) => `<span class="axis it" style="position:absolute;left:${pct(`${y}-${String(m + 1).padStart(2, '0')}-01`)}%;font-size:11px;color:var(--muted)">${monthShort(m)}</span>`).join('')}</div>
    <div style="position:relative">
      ${per.current ? `<div style="position:absolute;top:0;bottom:0;left:${pct(today)}%;border-left:1.5px solid var(--ochre);z-index:1" aria-hidden="true"></div>` : ''}
      ${rows.map((r) => {
        const c = genreColor(lib, genreOf(r.book));
        const l = pct(r.start), w = Math.max(0.8, pct(r.end) - l + 100 / total);
        const labelLeft = l + w > 62;
        const extra = r.kind === 'reading' ? ` · page ${pagesDone(r.book)} of ${r.book.pages}` : r.kind === 'list' ? ' · up next' : r.book.pages >= 600 ? ` · ${r.book.pages} pages` : '';
        return `<div class="g-row" title="${esc(`${r.book.title}: ${fmtShort(r.start)} – ${fmtShort(r.end)}`)}">
          <span class="bar ${r.kind === 'list' ? 'list' : ''}" style="left:${l}%;width:${w}%;background-color:${c.bg};color:${c.bg}"></span>
          <span class="lab" style="${labelLeft ? `right:${100 - l + 1}%` : `left:${l + w + 1}%`}">${esc(r.book.title.length > 30 ? r.book.title.slice(0, 28) + '…' : r.book.title)}<span class="muted">${esc(extra)}</span></span>
        </div>`;
      }).join('')}
    </div>
  </div>
  <p class="pad hint mt-s">Each book runs from the day you started it to the day you finished.${per.current ? ' Dashed books after today are your list, at your daily target.' : ''}</p>`;
  if (per.current) {
    const fc = listForecast(lib, today);
    if (fc.finishAll) html += `<p class="pad prose mt">At ${esc(words(lib.settings.dailyTarget))} a day, your list is done by <span class="good">${esc(fmtShortYear(fc.finishAll, y))}</span>.</p>`;
  }
  return html;
}

export const actions = {
  'stats-year'(id, ctx) { ctx.ui.statsYear = id === 'all' ? 'all' : Number(id); ctx.render(); },
  'genre-metric'(id, ctx) { ctx.ui.genreMetric = id; ctx.render(); },
  'shelf-pick'(id, ctx) { ctx.ui.shelfPicked = ctx.ui.shelfPicked === id ? null : id; ctx.render(); },
};
