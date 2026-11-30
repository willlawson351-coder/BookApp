// Pure calculations (STRATEGY §5, §6). No DOM, no storage: everything takes the library and a date.
import {
  addDays, diffDays, range, startOfMonth, endOfMonth, startOfWeek, startOfYear, endOfYear,
  weekday, yearOf, monthIndex, daysInMonth,
} from './dates.js';

// ---------- genre colours (validated palette from the analytics canvas, STRATEGY §8.5) ----------
export const GENRE_COLORS = [
  { bg: '#245C92', ink: '#FFFFFF' },
  { bg: '#4E9C68', ink: '#1E1A15' },
  { bg: '#A5452F', ink: '#FFFFFF' },
  { bg: '#76509A', ink: '#FFFFFF' },
  { bg: '#C2962E', ink: '#1E1A15' },
  { bg: '#A85476', ink: '#FFFFFF' },
];
export const OTHER_COLOR = { bg: '#6B6153', ink: '#FFFFFF' };

export function genreOf(book) {
  return (book.tags && book.tags[0]) || 'Untagged';
}

/** Colour for a genre: a fixed slot assigned the first time the genre is seen (colour follows the entity). */
export function genreColor(lib, genre) {
  const slot = lib.settings.tagColors ? lib.settings.tagColors[genre] : undefined;
  return slot === undefined || slot === null ? OTHER_COLOR : GENRE_COLORS[slot] || OTHER_COLOR;
}

/** Give every first-tag genre a colour slot if one is free. Returns a new tagColors map. */
export function assignGenreColors(books, tagColors = {}) {
  const map = { ...tagColors };
  const used = new Set(Object.values(map));
  const counts = {};
  for (const b of books) {
    const g = genreOf(b);
    if (g === 'Untagged') continue;
    counts[g] = (counts[g] || 0) + 1;
  }
  const order = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  for (const g of order) {
    if (map[g] !== undefined) continue;
    let slot = 0;
    while (used.has(slot) && slot < GENRE_COLORS.length) slot++;
    if (slot >= GENRE_COLORS.length) break; // eighth genre onwards shares "other"
    map[g] = slot;
    used.add(slot);
  }
  return map;
}

// ---------- books ----------
export function liveBooks(lib) {
  return Object.values(lib.books);
}

export function pagesDone(book) {
  if (book.status === 'finished') return book.pages;
  return Math.max(0, Math.min(book.pages, book.currentPage || 0));
}

export function readingBooks(lib) {
  return liveBooks(lib)
    .filter((b) => b.status === 'reading')
    .sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || '') || a.addedAt - b.addedAt);
}

export function listBooks(lib) {
  return lib.listOrder.map((id) => lib.books[id]).filter((b) => b && b.status === 'list');
}

export function finishedBooks(lib) {
  return liveBooks(lib)
    .filter((b) => b.status === 'finished' && b.finishedAt)
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt) || a.addedAt - b.addedAt);
}

// ---------- targets ----------
export function dayTarget(settings, date) {
  const o = settings.targetOverrides ? settings.targetOverrides[date] : undefined;
  return o === undefined || o === null ? settings.dailyTarget : o;
}

export function sumTargets(settings, from, to) {
  let s = 0;
  for (const d of range(from, to)) s += dayTarget(settings, d);
  return s;
}

// ---------- the reading log ----------
/** Map of date -> pages read that day. */
/**
 * Map of date -> pages read that day. Pages from past reads (spread over the days you read them) are
 * estimates: they count in totals and averages, but with { actual: true } they're left out, which is
 * what streaks, reading days, best day and "pages today" use.
 */
export function pagesByDate(lib, { actual = false } = {}) {
  const m = new Map();
  for (const e of Object.values(lib.log)) {
    if (actual && e.est) continue;
    m.set(e.date, (m.get(e.date) || 0) + e.pages);
  }
  return m;
}

/** Map of date -> { bookId: pages } */
export function pagesByDateBook(lib) {
  const m = new Map();
  for (const e of Object.values(lib.log)) {
    if (!m.has(e.date)) m.set(e.date, {});
    const day = m.get(e.date);
    day[e.bookId] = (day[e.bookId] || 0) + e.pages;
  }
  return m;
}

export function pagesBetween(byDate, from, to) {
  let s = 0;
  for (const [d, p] of byDate) if (d >= from && d <= to) s += p;
  return s;
}

/**
 * A day off is a day whose target you've set to zero (STRATEGY §8.8). Unread days off don't break a
 * streak and don't add to it; a page read on a day off still counts.
 */
function isDayOff(settings, d) {
  return !!settings && dayTarget(settings, d) === 0;
}

/** Days in a row with reading, ending today (or yesterday if nothing is logged yet today). */
export function currentStreak(byDate, today, settings = null) {
  let d = (byDate.get(today) || 0) > 0 ? today : addDays(today, -1);
  let n = 0;
  for (let guard = 0; guard < 4000; guard++) {
    if ((byDate.get(d) || 0) > 0) n++;
    else if (!isDayOff(settings, d)) break;
    d = addDays(d, -1);
  }
  return n;
}

export function longestStreak(byDate, from, to, settings = null) {
  return longestRun(byDate, from, to, settings).days;
}

/** The longest run of reading days between two dates: { days, from, to }. */
export function longestRun(byDate, from, to, settings = null) {
  let best = { days: 0, from: null, to: null };
  let run = 0, start = null;
  for (const d of range(from, to)) {
    if ((byDate.get(d) || 0) > 0) {
      if (!run) start = d;
      run++;
      if (run > best.days) best = { days: run, from: start, to: d };
    } else if (!isDayOff(settings, d)) run = 0;
  }
  return best;
}

export const STREAK_MILESTONES = [7, 14, 30, 50, 100, 200, 365, 500, 1000];

/**
 * Everything the campfire needs. state:
 *  'lit'     read today (or today is a day off and the run is alive)
 *  'waiting' the run is alive but today's pages aren't in yet
 *  'out'     the run has ended
 *  'none'    nothing has ever been read
 * tier: 0 kindling (1–6 days) · 1 fire (7–29) · 2 bonfire (30+)
 */
export function streakInfo(lib, today) {
  const byDate = pagesByDate(lib, { actual: true });
  const settings = lib.settings;
  const readToday = (byDate.get(today) || 0) > 0;
  const current = currentStreak(byDate, today, settings);
  const dates = [...byDate.keys()].filter((d) => byDate.get(d) > 0).sort();
  let state;
  if (!dates.length) state = 'none';
  else if (readToday) state = 'lit';
  else if (current > 0) state = isDayOff(settings, today) ? 'lit' : 'waiting';
  else state = 'out';
  // the first reading day of the current run
  let since = null;
  if (current > 0) {
    let d = readToday ? today : addDays(today, -1);
    for (let guard = 0; guard < 4000; guard++) {
      if ((byDate.get(d) || 0) > 0) since = d;
      else if (!isDayOff(settings, d)) break;
      d = addDays(d, -1);
    }
  }
  const best = dates.length ? longestRun(byDate, dates[0], today, settings) : { days: 0, from: null, to: null };
  const next = STREAK_MILESTONES.find((m) => m > current) || null;
  const yearFrom = startOfYear(today);
  const readingDaysThisYear = dates.filter((d) => d >= yearFrom && d <= today).length;
  return {
    state, current, since, best, readingDaysThisYear,
    tier: current >= 30 ? 2 : current >= 7 ? 1 : 0,
    nextMilestone: next, toNext: next ? next - current : null,
    lastRead: dates.length ? dates[dates.length - 1] : null,
  };
}

/** Average pages a day over the last `days` days, today included. */
export function recentPace(byDate, today, days = 14) {
  return pagesBetween(byDate, addDays(today, -(days - 1)), today) / days;
}

// ---------- pace against the daily target (STRATEGY §5.1) ----------
export function periodStart(period, today, weekStartsOn = 1) {
  if (period === 'week') return startOfWeek(today, weekStartsOn);
  if (period === 'year') return startOfYear(today);
  return startOfMonth(today);
}

/**
 * Ahead/behind compares pages read (today included) with the target for the days
 * that are already over (up to yesterday), so every morning starts level.
 */
export function pace(lib, today, period = 'month') {
  const byDate = pagesByDate(lib);
  const from = periodStart(period, today, lib.settings.weekStartsOn);
  const yesterday = addDays(today, -1);
  const read = pagesBetween(byDate, from, today);
  const expected = from <= yesterday ? sumTargets(lib.settings, from, yesterday) : 0;
  const delta = read - expected;
  const perDay = lib.settings.dailyTarget || 1;
  const deltaDays = delta / perDay;
  const state = Math.abs(deltaDays) <= 0.5 ? 'level' : delta > 0 ? 'ahead' : 'behind';
  const todayRead = byDate.get(today) || 0;
  const todayTarget = dayTarget(lib.settings, today);
  // pages tomorrow needs so that, by the end of tomorrow, you're level (assuming nothing more today)
  const tomorrowToLevel = Math.max(0, Math.ceil(expected + todayTarget + dayTarget(lib.settings, addDays(today, 1)) - read));
  return { period, from, read, expected, delta, deltaDays, state, todayRead, todayTarget, tomorrowToLevel };
}

// ---------- goals (STRATEGY §5.2) ----------
export function goalProgress(lib, goal, today) {
  const books = goal.bookIds.map((id) => lib.books[id]).filter(Boolean);
  const total = books.reduce((s, b) => s + b.pages, 0);
  const done = books.reduce((s, b) => s + pagesDone(b), 0);
  const remaining = Math.max(0, total - done);
  const totalDays = diffDays(goal.start, goal.end) + 1;
  const completedDays = Math.max(0, Math.min(totalDays, diffDays(goal.start, today)));
  const expected = totalDays > 0 ? (total * completedDays) / totalDays : 0;
  const planned = totalDays > 0 ? total / totalDays : 0;
  const delta = done - expected;
  const deltaDays = planned ? delta / planned : 0;
  const daysLeft = today > goal.end ? 0 : diffDays(today < goal.start ? goal.start : today, goal.end) + 1;
  const needed = daysLeft ? remaining / daysLeft : 0;
  const every = books.length ? totalDays / books.length : 0;
  let state;
  if (books.length && remaining === 0) state = 'done';
  else if (today < goal.start) state = 'upcoming';
  else if (today > goal.end) state = 'missed';
  else if (Math.abs(deltaDays) <= 0.5) state = 'level';
  else state = delta > 0 ? 'ahead' : 'behind';
  const byDate = pagesByDate(lib);
  const recent = recentPace(byDate, today, 14);
  const projected = remaining > 0 ? projectFinish(remaining, recent, today) : null;
  return {
    books, total, done, remaining, totalDays, completedDays, expected, planned, delta, deltaDays,
    daysLeft, needed, every, state, recent, projected,
    donePct: total ? Math.min(100, (done / total) * 100) : 0,
    expectedPct: total ? Math.min(100, (expected / total) * 100) : 0,
  };
}

/** Date the remaining pages would be done at a steady pace (null if pace is zero). */
export function projectFinish(remaining, perDay, today) {
  if (!(perDay > 0)) return null;
  return addDays(today, Math.max(0, Math.ceil(remaining / perDay) - 1));
}

/** Walk day by day using each day's target until `pages` are covered. */
export function finishByTargets(settings, pages, today) {
  if (pages <= 0) return today;
  let left = pages;
  let d = today;
  for (let i = 0; i < 5000; i++) {
    left -= dayTarget(settings, d);
    if (left <= 0) return d;
    d = addDays(d, 1);
  }
  return null; // every target is zero
}

// ---------- reading-list forecast (STRATEGY §5.4) ----------
export function listForecast(lib, today) {
  const out = {};
  let cum = 0;
  for (const b of readingBooks(lib)) {
    cum += b.pages - pagesDone(b);
    out[b.id] = { cumulative: cum, finish: finishByTargets(lib.settings, cum, today) };
  }
  for (const b of listBooks(lib)) {
    cum += b.pages;
    out[b.id] = { cumulative: cum, finish: finishByTargets(lib.settings, cum, today) };
  }
  return { byId: out, total: cum, finishAll: finishByTargets(lib.settings, cum, today) };
}

// ---------- past reads (STRATEGY §5.5) ----------
/** Split pages evenly over the days from start to end; the remainder goes on the last days. */
export function spreadPages(pages, start, end) {
  if (!start || !end || start > end) return [{ date: end || start, pages }];
  const days = range(start, end);
  const base = Math.floor(pages / days.length);
  let extra = pages - base * days.length;
  const out = [];
  for (let i = 0; i < days.length; i++) {
    const p = base + (i >= days.length - extra ? 1 : 0);
    if (p > 0) out.push({ date: days[i], pages: p });
  }
  return out;
}

// ---------- analytics (STRATEGY §6) ----------
export function yearsWithData(lib, today) {
  const ys = new Set([yearOf(today)]);
  for (const e of Object.values(lib.log)) ys.add(yearOf(e.date));
  for (const b of finishedBooks(lib)) ys.add(yearOf(b.finishedAt));
  return [...ys].sort((a, b) => b - a);
}

export function finishedIn(lib, from, to) {
  return finishedBooks(lib).filter((b) => b.finishedAt >= from && b.finishedAt <= to);
}

/** Pages per month of a year, with that month's target (12 entries). */
export function monthly(lib, year, today) {
  const byDate = pagesByDate(lib);
  const out = [];
  for (let m = 0; m < 12; m++) {
    const from = `${year}-${String(m + 1).padStart(2, '0')}-01`;
    const to = `${year}-${String(m + 1).padStart(2, '0')}-${String(daysInMonth(year, m + 1)).padStart(2, '0')}`;
    const future = from > today;
    out.push({
      month: m, from, to, future,
      current: today >= from && today <= to,
      pages: pagesBetween(byDate, from, to),
      target: sumTargets(lib.settings, from, to),
      books: finishedIn(lib, from, to).length,
    });
  }
  return out;
}

/** Running total of pages through the year, one point per day up to today (or year end). */
export function runningTotal(lib, year, today) {
  const byDate = pagesByDate(lib);
  const from = `${year}-01-01`;
  const last = today < `${year}-12-31` ? today : `${year}-12-31`;
  let t = 0;
  return range(from, last).map((d) => { t += byDate.get(d) || 0; return { date: d, total: t }; });
}

export function weekdayAverages(byDate, from, to) {
  const sum = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
  for (const d of range(from, to)) { const w = weekday(d); sum[w] += byDate.get(d) || 0; cnt[w]++; }
  return sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0));
}

/** Books and pages by genre (first tag), with average rating. Sorted by books, then pages. */
export function byGenre(books) {
  const m = {};
  for (const b of books) {
    const g = genreOf(b);
    m[g] = m[g] || { genre: g, books: 0, pages: 0, ratingSum: 0, rated: 0 };
    m[g].books++;
    m[g].pages += b.pages;
    if (b.rating) { m[g].ratingSum += b.rating; m[g].rated++; }
  }
  return Object.values(m)
    .map((x) => ({ ...x, rating: x.rated ? x.ratingSum / x.rated : null }))
    .sort((a, b) => b.books - a.books || b.pages - a.pages || a.genre.localeCompare(b.genre));
}

/** The genre read most each day/month, by pages logged. */
export function dominantGenre(lib, from, to) {
  const tally = {};
  for (const e of Object.values(lib.log)) {
    if (e.date < from || e.date > to) continue;
    const b = lib.books[e.bookId];
    if (!b) continue;
    const g = genreOf(b);
    tally[g] = (tally[g] || 0) + e.pages;
  }
  let best = null;
  for (const g of Object.keys(tally)) if (best === null || tally[g] > tally[best]) best = g;
  return best;
}

export function daysToFinish(book) {
  if (!book.startedAt || !book.finishedAt) return null;
  return diffDays(book.startedAt, book.finishedAt) + 1;
}

/** Headline numbers for a period (from..to, to clipped to today). */
export function summary(lib, from, to, today) {
  const end = to < today ? to : today;
  const pages = pagesBetween(pagesByDate(lib), from, end);
  // reading days, best day and runs only count days you actually logged
  const byDate = pagesByDate(lib, { actual: true });
  const books = finishedIn(lib, from, end);
  const days = Math.max(1, diffDays(from, end) + 1);
  let readingDays = 0, bestDay = null;
  for (const d of range(from, end)) {
    const p = byDate.get(d) || 0;
    if (p > 0) readingDays++;
    if (p > 0 && (!bestDay || p > bestDay.pages)) bestDay = { date: d, pages: p };
  }
  const rated = books.filter((b) => b.rating);
  const durations = books.map(daysToFinish).filter((x) => x);
  const longest = books.reduce((a, b) => (!a || b.pages > a.pages ? b : a), null);
  const fastest = books.reduce((a, b) => {
    const d = daysToFinish(b);
    return d && (!a || d < daysToFinish(a)) ? b : a;
  }, null);
  return {
    from, to: end, pages, books, days, readingDays, bestDay, longest, fastest,
    perDay: pages / days,
    perReadingDay: readingDays ? pages / readingDays : 0,
    avgLength: books.length ? books.reduce((s, b) => s + b.pages, 0) / books.length : 0,
    avgRating: rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null,
    avgDays: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    longestStreak: longestStreak(byDate, from, end, lib.settings),
  };
}

/** Same stretch of last year, for "five more books than at this point last year". */
export function sameTimeLastYear(lib, today) {
  const y = yearOf(today) - 1;
  const md = today.slice(4);
  const to = md === '-02-29' ? `${y}-02-28` : `${y}${md}`;
  return summary(lib, `${y}-01-01`, to, to);
}

/** Bars for the reading-year timeline: started..finished, reading..today, list forecast after. */
export function timeline(lib, year, today) {
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const rows = [];
  for (const b of finishedBooks(lib)) {
    const start = b.startedAt || b.finishedAt;
    if (b.finishedAt < from || start > to) continue;
    rows.push({ book: b, start, end: b.finishedAt, kind: 'finished' });
  }
  for (const b of readingBooks(lib)) {
    rows.push({ book: b, start: b.startedAt || today, end: today, kind: 'reading' });
  }
  if (yearOf(today) === year) {
    const fc = listForecast(lib, today);
    let prev = today;
    for (const b of listBooks(lib)) {
      const f = fc.byId[b.id];
      if (!f || !f.finish) break;
      rows.push({ book: b, start: addDays(prev, 1) > to ? to : addDays(prev, 1), end: f.finish, kind: 'list' });
      prev = f.finish;
      if (f.finish > endOfYear(today)) break;
    }
  }
  return rows;
}

export { startOfYear, endOfYear, startOfMonth, endOfMonth, monthIndex };
