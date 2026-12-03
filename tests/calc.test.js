import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calc.js';
import { emptyLibrary } from '../js/store.js';
import { words } from '../js/words.js';

function lib(books = [], log = [], settings = {}) {
  const l = emptyLibrary();
  for (const b of books) l.books[b.id] = { tags: [], currentPage: 0, addedAt: 0, rating: 0, ...b };
  log.forEach((e, i) => { l.log['l' + i] = { id: 'l' + i, ...e }; });
  l.listOrder = books.filter((b) => b.status === 'list').map((b) => b.id);
  Object.assign(l.settings, settings);
  return l;
}

test('STRATEGY §5.2 worked example: 4 books, 1,280 pages, January', () => {
  const books = [
    { id: 'a', pages: 300, status: 'reading', currentPage: 300 - 0 },
    { id: 'b', pages: 320, status: 'list' },
    { id: 'c', pages: 330, status: 'list' },
    { id: 'd', pages: 330, status: 'list' },
  ];
  books[0].currentPage = 300; // 300 pages read by 10 January
  books[0].pages = 300;
  const l = lib(books);
  l.books.a.status = 'finished';
  const g = c.goalProgress(l, { start: '2027-01-01', end: '2027-01-31', bookIds: ['a', 'b', 'c', 'd'] }, '2027-01-10');
  assert.equal(g.total, 1280);
  assert.equal(g.done, 300);
  assert.equal(Math.round(g.planned * 10) / 10, 41.3);
  assert.equal(Math.round(g.every * 10) / 10, 7.8);
  assert.equal(Math.round(g.expected), 372);
  assert.equal(Math.round(-g.delta), 72);
  assert.equal(Math.round(-g.deltaDays * 10) / 10, 1.7);
  assert.equal(g.daysLeft, 22);
  assert.equal(Math.round(g.needed * 10) / 10, 44.5);
  assert.equal(g.state, 'behind');
});

test('goal states: upcoming, done, missed, level', () => {
  const l = lib([{ id: 'x', pages: 100, status: 'list' }]);
  const g = { start: '2026-12-01', end: '2026-12-10', bookIds: ['x'] };
  assert.equal(c.goalProgress(l, g, '2026-11-29').state, 'upcoming');
  assert.equal(c.goalProgress(l, g, '2026-12-01').state, 'level');
  assert.equal(c.goalProgress(l, g, '2026-12-11').state, 'missed');
  l.books.x.status = 'finished';
  assert.equal(c.goalProgress(l, g, '2026-12-05').state, 'done');
});

test('pace compares with targets up to yesterday and honours overrides', () => {
  const log = [
    { date: '2026-11-01', bookId: 'a', pages: 30 },
    { date: '2026-11-02', bookId: 'a', pages: 50 },
    { date: '2026-11-03', bookId: 'a', pages: 5 },
  ];
  const l = lib([{ id: 'a', pages: 500, status: 'reading' }], log, { dailyTarget: 30, targetOverrides: { '2026-11-02': 0 } });
  const p = c.pace(l, '2026-11-03', 'month');
  assert.equal(p.read, 85);
  assert.equal(p.expected, 30); // 1 Nov 30 + 2 Nov 0 (override)
  assert.equal(p.delta, 55);
  assert.equal(p.state, 'ahead');
  const first = c.pace(l, '2026-11-01', 'month');
  assert.equal(first.expected, 0); // mornings start level
  assert.equal(first.state, 'ahead');
});

test('streaks: days on schedule', () => {
  const t30 = { dailyTarget: 30, targetOverrides: {} };
  const m = new Map([['2026-11-26', 10], ['2026-11-27', 30], ['2026-11-28', 35]]);
  assert.equal(c.currentStreak(m, '2026-11-29', t30), 2); // 26th fell short; nothing yet today: counts to yesterday
  m.set('2026-11-29', 25); // five in hand from the 28th covers the gap
  assert.equal(c.currentStreak(m, '2026-11-29', t30), 3);
  assert.equal(c.longestStreak(m, '2026-11-20', '2026-11-29', t30), 3);
  m.set('2026-11-29', 20); // still behind today: the run stands until the day is over
  assert.equal(c.currentStreak(m, '2026-11-29', t30), 2);
  assert.equal(c.currentStreak(m, '2026-11-30', t30), 0, 'the 29th ended behind');
});

test('finishByTargets walks day targets, skipping zero days', () => {
  const s = { dailyTarget: 30, targetOverrides: { '2026-12-24': 0, '2026-12-25': 0 } };
  assert.equal(c.finishByTargets(s, 60, '2026-12-23'), '2026-12-26');
  assert.equal(c.finishByTargets(s, 0, '2026-12-23'), '2026-12-23');
  assert.equal(c.finishByTargets({ dailyTarget: 0, targetOverrides: {} }, 10, '2026-12-23'), null);
});

test('list forecast counts reading books first, then the list in order', () => {
  const l = lib([
    { id: 'r', pages: 100, status: 'reading', currentPage: 40 },
    { id: 'p', pages: 30, status: 'list' },
    { id: 'q', pages: 60, status: 'list' },
  ], [], { dailyTarget: 30 });
  const f = c.listForecast(l, '2026-11-29');
  assert.equal(f.byId.r.cumulative, 60);
  assert.equal(f.byId.p.cumulative, 90);
  assert.equal(f.byId.q.cumulative, 150);
  assert.equal(f.byId.r.finish, '2026-11-30');
  assert.equal(f.byId.q.finish, '2026-12-03');
});

test('spreadPages keeps every page and puts the remainder last', () => {
  const s = c.spreadPages(100, '2026-11-01', '2026-11-03');
  assert.deepEqual(s.map((x) => x.pages), [33, 33, 34]);
  assert.equal(s.reduce((a, b) => a + b.pages, 0), 100);
  assert.deepEqual(c.spreadPages(50, null, '2026-11-03'), [{ date: '2026-11-03', pages: 50 }]);
  assert.equal(c.spreadPages(2, '2026-11-01', '2026-11-05').reduce((a, b) => a + b.pages, 0), 2);
});

test('genre colours are stable and capped at six slots', () => {
  const books = ['A', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map((t, i) => ({ id: 'b' + i, tags: [t] }));
  const m = c.assignGenreColors(books, {});
  assert.equal(m.A, 0);
  assert.equal(Object.keys(m).length, 6);
  const again = c.assignGenreColors([...books, { id: 'z', tags: ['H'] }, { id: 'y', tags: ['H'] }, { id: 'w', tags: ['H'] }], m);
  assert.equal(again.A, 0); // colour follows the genre, not its rank
  assert.equal(again.H, undefined);
});

test('summary and by-genre', () => {
  const l = lib([
    { id: 'a', pages: 300, status: 'finished', finishedAt: '2026-03-01', startedAt: '2026-02-20', rating: 4, tags: ['Sci-fi'] },
    { id: 'b', pages: 100, status: 'finished', finishedAt: '2026-04-01', startedAt: '2026-03-30', rating: 5, tags: ['Sci-fi', 'Classic'] },
    { id: 'c', pages: 200, status: 'finished', finishedAt: '2025-04-01', rating: 3, tags: ['Crime'] },
  ], [{ date: '2026-03-01', bookId: 'a', pages: 40 }, { date: '2026-03-02', bookId: 'a', pages: 0 }]);
  const s = c.summary(l, '2026-01-01', '2026-12-31', '2026-11-29');
  assert.equal(s.books.length, 2);
  assert.equal(s.pages, 40);
  assert.equal(s.avgRating, 4.5);
  assert.equal(s.avgDays, (10 + 3) / 2);
  assert.equal(s.fastest.id, 'b');
  const g = c.byGenre(s.books);
  assert.equal(g[0].genre, 'Sci-fi');
  assert.equal(g[0].books, 2);
});

test('words for headlines', () => {
  assert.equal(words(18), 'eighteen');
  assert.equal(words(34), 'thirty-four');
  assert.equal(words(880), 'eight hundred and eighty');
  assert.equal(words(1234), '1,234');
});

test('streaks: lit, waiting, out, and days off bridge a run', () => {
  const book = { id: 'a', pages: 900, status: 'reading', currentPage: 0 };
  const day = (date, pages) => ({ date, bookId: 'a', pages });
  // on target 25, 26, 27 Nov; 28 Nov set as a day off; today is 29 Nov
  const l = lib([book], [day('2026-11-25', 30), day('2026-11-26', 30), day('2026-11-27', 30)], { dailyTarget: 30, targetOverrides: { '2026-11-28': 0 } });
  let s = c.streakInfo(l, '2026-11-29');
  assert.equal(s.state, 'waiting');
  assert.equal(s.current, 3, 'the day off bridges the run');
  assert.equal(s.since, '2026-11-25');
  assert.equal(s.needToday, 30);
  l.log.x = { id: 'x', ...day('2026-11-29', 5) };
  s = c.streakInfo(l, '2026-11-29');
  assert.equal(s.state, 'waiting', 'five pages is not yet on schedule');
  assert.equal(s.needToday, 25);
  l.log.x.pages = 30;
  s = c.streakInfo(l, '2026-11-29');
  assert.equal(s.state, 'lit');
  assert.equal(s.current, 4);
  assert.equal(s.nextMilestone, 7);
  assert.equal(s.toNext, 3);
  assert.equal(s.tier, 0);
  // without the day off, the gap breaks it
  l.settings.targetOverrides = {};
  s = c.streakInfo(l, '2026-11-29');
  assert.equal(s.current, 1);
  assert.equal(s.best.days, 3);
  assert.equal(s.best.from, '2026-11-25');
  // two days later with nothing read: out
  s = c.streakInfo(l, '2026-12-01');
  assert.equal(s.state, 'out');
  assert.equal(s.current, 0);
  assert.deepEqual(s.lastRun, { days: 1, to: '2026-11-29' });
  assert.equal(s.needToday, 30);
  assert.equal(c.streakInfo(lib([book]), '2026-11-29').state, 'none');
});

test('streaks: pages in hand carry you; falling behind starts afresh', () => {
  const book = { id: 'a', pages: 900, status: 'reading', currentPage: 0 };
  const day = (date, pages) => ({ date, bookId: 'a', pages });
  const l = lib([book], [day('2026-12-01', 100)], { dailyTarget: 30 });
  // 100 on the 1st: 70 in hand, enough for the 2nd and 3rd (and 10 over)
  let s = c.streakInfo(l, '2026-12-01');
  assert.equal(s.inHand, 70);
  assert.equal(s.safeUntil, '2026-12-03');
  s = c.streakInfo(l, '2026-12-03');
  assert.equal(s.state, 'lit', 'carried by pages in hand, with nothing read today');
  assert.equal(s.readToday, false);
  assert.equal(s.current, 1, 'carried days hold the run without adding to it');
  assert.equal(s.inHand, 10);
  s = c.streakInfo(l, '2026-12-04');
  assert.equal(s.state, 'waiting');
  assert.equal(s.needToday, 20, 'ten still in hand');
  // the 4th ends behind: out, and the 5th starts with nothing owed
  s = c.streakInfo(l, '2026-12-05');
  assert.equal(s.state, 'out');
  assert.equal(s.needToday, 30);
  l.log.y = { id: 'y', ...day('2026-12-05', 30) };
  l.log.w = { id: 'w', ...day('2026-12-06', 30) };
  s = c.streakInfo(l, '2026-12-06');
  assert.equal(s.state, 'lit');
  assert.equal(s.current, 2);
  assert.equal(s.since, '2026-12-05');
  assert.equal(s.best.days, 2);
  // a day off with no run doesn't light anything; a page on it does
  const off = lib([book], [day('2026-12-01', 5)], { dailyTarget: 30, targetOverrides: { '2026-12-02': 0 } });
  assert.equal(c.streakInfo(off, '2026-12-02').state, 'out');
  assert.equal(c.streakInfo(off, '2026-12-02').needToday, 1);
  off.log.z = { id: 'z', ...day('2026-12-02', 1) };
  assert.equal(c.streakInfo(off, '2026-12-02').state, 'lit');
});

test('streaks: spare logs carry a missed day or two, but not a missed fortnight', () => {
  const book = { id: 'a', pages: 9000, status: 'reading', currentPage: 0 };
  const log = [];
  for (let i = 1; i <= 7; i++) log.push({ date: `2026-11-0${i}`, bookId: 'a', pages: 100 });
  const l = lib([book], log, { dailyTarget: 30 });
  let s = c.streakInfo(l, '2026-11-07');
  assert.equal(s.current, 7);
  assert.equal(s.inHand, 90, '490 ahead, but the pile holds three logs');
  assert.equal(s.spareLogs, 3);
  assert.equal(s.logPages, 0);
  assert.equal(s.safeUntil, '2026-11-10');
  s = c.streakInfo(l, '2026-11-08');
  assert.equal(s.state, 'lit', 'one missed day burns a log and changes nothing else');
  assert.equal(s.current, 7);
  assert.equal(s.spareLogs, 2);
  s = c.streakInfo(l, '2026-11-10');
  assert.equal(s.state, 'lit', 'three logs carry three days');
  assert.equal(s.spareLogs, 0);
  s = c.streakInfo(l, '2026-11-11');
  assert.equal(s.state, 'waiting');
  assert.equal(s.needToday, 30);
  s = c.streakInfo(l, '2026-11-22');
  assert.equal(s.state, 'out', 'fifteen missed days put it out');
  assert.deepEqual(s.lastRun, { days: 7, to: '2026-11-07' });
  // part of a log
  const p = lib([book], [{ date: '2026-11-01', bookId: 'a', pages: 75 }], { dailyTarget: 30 });
  s = c.streakInfo(p, '2026-11-01');
  assert.equal(s.spareLogs, 1);
  assert.equal(s.logPages, 15);
});

test('streak tiers: kindling, fire, bonfire', () => {
  const book = { id: 'a', pages: 9000, status: 'reading', currentPage: 0 };
  const log = [];
  for (let i = 0; i < 40; i++) log.push({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, bookId: 'a', pages: 30 });
  const l = lib([book], log.filter((e) => /^2026-10-(0[1-9]|[12]\d|3[01])$/.test(e.date)));
  const s = c.streakInfo(l, '2026-10-31');
  assert.equal(s.current, 31);
  assert.equal(s.tier, 2);
  assert.equal(c.streakInfo(l, '2026-10-31').readingDaysThisYear, 31);
});
