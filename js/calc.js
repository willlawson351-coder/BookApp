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
 * Spare logs (STRATEGY §8.11): every daily target's worth of pages read ahead puts a log by the fire, and
 * you can keep this many. Pages in hand are capped at this many days of your daily target.
 */
export const IN_HAND_DAYS = 3;

/**
 * The streak is a run of days on schedule (STRATEGY §8.9, §8.10). Each day uses up that day's target and
 * every page read goes into hand, up to three days of your daily target (the spare logs), so reading ahead carries you through
 * quiet days. A day you read on and end on schedule adds to the run; an unread day covered by pages in
 * hand (or an unread day off) holds the run without adding to it. The run ends on the first day that
 * finishes behind; the next starts afresh, with nothing in hand and nothing owed. A page read on a day
 * off still counts. Walks every day from the first page logged to `to` and returns one record a day:
 *   { date, pages, target, inHand (pages ahead at the end of the day), run (days in the run so far),
 *     counts (the day added to the run), behind (the day finished behind) }
 * The last day, if it is `today`, is still in progress: being behind there means "not yet", not "out".
 */
export function scheduleDays(byDate, to, settings = null) {
  let first = null;
  for (const [d, p] of byDate) if (p > 0 && (!first || d < first)) first = d;
  const days = [];
  if (!first || first > to) return days;
  const cap = settings && settings.dailyTarget > 0 ? IN_HAND_DAYS * settings.dailyTarget : Infinity;
  let run = 0, inHand = 0;
  for (const d of range(first, to)) {
    const pages = Math.max(0, byDate.get(d) || 0);
    const target = settings ? dayTarget(settings, d) : 0;
    let counts = false, behind = false;
    if (run === 0 && pages === 0 && target === 0) {
      // an unread day off: nothing to start a run with
    } else {
      inHand += pages - target;
      if (inHand < 0) { behind = true; run = 0; inHand = 0; }
      else {
        inHand = Math.min(inHand, cap);
        if (pages > 0) { counts = true; run++; }
      }
    }
    days.push({ date: d, pages, target, inHand, run, counts, behind });
  }
  return days;
}

/** Days on schedule in a row, ending today (or yesterday, while today's pages aren't in yet). */
export function currentStreak(byDate, today, settings = null) {
  const days = scheduleDays(byDate, today, settings);
  if (!days.length) return 0;
  const last = days[days.length - 1];
  if (last.date === today && last.behind) return days.length > 1 ? days[days.length - 2].run : 0;
  return last.run;
}

export function longestStreak(byDate, from, to, settings = null) {
  return longestRun(byDate, from, to, settings).days;
}

/** The longest run of days on schedule between two dates: { days, from, to }. */
export function longestRun(byDate, from, to, settings = null) {
  return bestRun(scheduleDays(byDate, to, settings), from);
}

function bestRun(days, from) {
  let best = { days: 0, from: null, to: null };
  let run = 0, start = null;
  for (const day of days) {
    if (day.date < from) continue;
    if (day.behind) run = 0;
    else if (day.counts) {
      if (!run) start = day.date;
      run++;
      if (run > best.days) best = { days: run, from: start, to: day.date };
    }
  }
  return best;
}

export const STREAK_MILESTONES = [7, 14, 30, 50, 100, 200, 365, 500, 1000];

/**
 * Everything the campfire needs. state:
 *  'lit'     on schedule today: today's target is read, or covered by pages in hand (or it's a day off);
 *            today adds to the run once you've read a page (`readToday`)
 *  'waiting' the run is alive through yesterday, but today still needs `needToday` pages
 *  'out'     there's no run: `needToday` pages today light it again
 *  'none'    nothing has ever been read
 * tier: 0 kindling (1–6 days) · 1 fire (7–29) · 2 bonfire (30+)
 * Pages from past reads are estimates and never count (STRATEGY §5.5).
 * inHand: pages ahead of schedule now; spareLogs: whole days of target in hand (0–3), with logPages more
 * towards the next; safeUntil: the last day the run survives if you read nothing more.
 */
export function streakInfo(lib, today) {
  const byDate = pagesByDate(lib, { actual: true });
  const settings = lib.settings;
  const days = scheduleDays(byDate, today, settings);
  const dates = [...byDate.keys()].filter((d) => byDate.get(d) > 0).sort();
  const t = days.length && days[days.length - 1].date === today ? days[days.length - 1] : null;
  const prev = t ? days[days.length - 2] || null : days[days.length - 1] || null;
  const carried = prev ? prev.run : 0;
  const inHandBefore = prev ? prev.inHand : 0;
  const pagesToday = byDate.get(today) || 0;
  const targetToday = dayTarget(settings, today);

  let state;
  if (!dates.length) state = 'none';
  else if (t && !t.behind && t.run > 0) state = 'lit';
  else if (carried > 0) state = 'waiting';
  else state = 'out';
  const current = state === 'lit' ? t.run : state === 'waiting' ? carried : 0;
  const needToday = state !== 'lit'
    ? Math.max(1, Math.ceil(targetToday - pagesToday - (state === 'waiting' ? inHandBefore : 0)))
    : 0;

  // the run's first day, and the most recent run that has ended
  const end = state === 'lit' ? days.length - 1 : state === 'waiting' ? days.length - (t ? 2 : 1) : -1;
  let since = null;
  for (let i = end; i >= 0; i--) {
    if (days[i].behind) break;
    if (days[i].counts && days[i].run === 1) { since = days[i].date; break; }
  }
  let lastRun = null, lastCount = null;
  const settled = t && t.behind ? days.length - 1 : days.length; // today, while behind, is still in progress
  for (let i = 0; i < settled; i++) {
    if (days[i].behind && i > 0 && days[i - 1].run > 0) lastRun = { days: days[i - 1].run, to: lastCount };
    if (days[i].counts) lastCount = days[i].date;
  }

  // how long the pages in hand last if you read nothing more
  const inHand = state === 'lit' ? t.inHand : 0;
  let safeUntil = state === 'lit' ? today : null;
  if (state === 'lit' && settings.dailyTarget > 0) {
    let left = inHand;
    for (let d = addDays(today, 1), i = 0; i < 366; i++, d = addDays(d, 1)) {
      left -= dayTarget(settings, d);
      if (left < 0) break;
      safeUntil = d;
    }
  }

  const per = settings.dailyTarget > 0 ? settings.dailyTarget : 0;
  const spareLogs = per ? Math.min(IN_HAND_DAYS, Math.floor(inHand / per)) : 0;
  const logPages = per && spareLogs < IN_HAND_DAYS ? Math.round(inHand - spareLogs * per) : 0;

  const best = bestRun(days, days.length ? days[0].date : today);
  const next = STREAK_MILESTONES.find((m) => m > current) || null;
  const yearFrom = startOfYear(today);
  const readingDaysThisYear = dates.filter((d) => d >= yearFrom && d <= today).length;
  return {
    state, current, since, best, lastRun, readingDaysThisYear,
    readToday: pagesToday > 0, pagesToday, targetToday, needToday, inHand, spareLogs, logPages, safeUntil,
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
