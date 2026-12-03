import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, merge, normalise, emptyLibrary } from '../js/store.js';
import { sampleLibrary } from '../js/sample.js';
import * as c from '../js/calc.js';

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function mkStore(day = '2026-11-29') {
  let t = 1000;
  return createStore({ storage: memory(), now: () => ++t, today: () => day });
}

test('add, read, finish: log entries match pages', () => {
  const s = mkStore();
  const id = s.addBook({ title: 'Piranesi', pages: 272, tags: ['Fantasy'] });
  assert.deepEqual(s.get().listOrder, [id]);
  s.startReading(id);
  assert.equal(s.get().listOrder.length, 0);
  let r = s.logReading(id, { pages: 100 });
  assert.equal(r.delta, 100);
  r = s.logReading(id, { toPage: 90 }); // correction
  assert.equal(r.delta, -10);
  r = s.logReading(id, { pages: 500 }); // capped at the end of the book
  assert.equal(r.finished, true);
  const lib = s.get();
  const total = Object.values(lib.log).reduce((a, e) => a + e.pages, 0);
  assert.equal(total, 272);
  assert.equal(lib.books[id].status, 'finished');
  assert.equal(lib.books[id].finishedAt, '2026-11-29');
});

test('past reads are spread over their dates', () => {
  const s = mkStore();
  const id = s.addBook({ title: 'Old', pages: 300, status: 'finished', startedAt: '2026-01-01', finishedAt: '2026-01-10', rating: 4 });
  const logs = Object.values(s.get().log).filter((e) => e.bookId === id);
  assert.equal(logs.length, 10);
  assert.equal(logs.reduce((a, e) => a + e.pages, 0), 300);
});

test('list moves and deletion clean up goals and log', () => {
  const s = mkStore();
  const a = s.addBook({ title: 'A', pages: 10 });
  const b = s.addBook({ title: 'B', pages: 10 });
  const c2 = s.addBook({ title: 'C', pages: 10 });
  s.moveInList(c2, 0);
  assert.deepEqual(s.get().listOrder, [c2, a, b]);
  s.toList(a, 'bottom');
  assert.deepEqual(s.get().listOrder, [c2, b, a]);
  const g = s.saveGoal({ name: 'G', start: '2026-12-01', end: '2026-12-31', bookIds: [a, b] });
  s.logReading(b, { pages: 3 });
  s.deleteBook(b);
  const lib = s.get();
  assert.deepEqual(lib.goals[g].bookIds, [a]);
  assert.equal(Object.values(lib.log).length, 0);
  assert.ok(lib.deleted[b]);
});

test('merge keeps edits from both devices and respects deletions', () => {
  const phone = mkStore();
  const x = phone.addBook({ title: 'Shared', pages: 100 });
  const base = JSON.parse(phone.exportJSON()).library;
  const laptop = createStore({ storage: memory(), now: (() => { let t = 5000; return () => ++t; })(), today: () => '2026-11-29' });
  laptop.importJSON(JSON.stringify(base), 'replace');
  phone.logReading(x, { pages: 20 });
  const y = laptop.addBook({ title: 'Laptop only', pages: 50 });
  const m = merge(phone.get(), laptop.get());
  assert.ok(m.books[x] && m.books[y]);
  assert.equal(Object.values(m.log).reduce((a, e) => a + e.pages, 0), 20);
  // delete on one side wins over an older copy on the other
  laptop.deleteBook(x);
  const m2 = merge(phone.get(), laptop.get());
  assert.equal(m2.books[x], undefined);
  assert.equal(Object.values(m2.log).length, 0);
});

test('import merge and replace; normalise repairs bad data', () => {
  const s = mkStore();
  s.addBook({ title: 'Mine', pages: 10 });
  const other = emptyLibrary();
  other.books.z = { id: 'z', title: 'Theirs', pages: '120', status: 'weird', tags: 'x' };
  const r = s.importJSON(JSON.stringify({ library: other }), 'merge');
  assert.equal(r.books, 2);
  assert.equal(s.get().books.z.status, 'list');
  assert.equal(s.get().books.z.pages, 120);
  assert.ok(s.get().listOrder.includes('z'));
  s.importJSON(JSON.stringify(other), 'replace');
  assert.equal(Object.keys(s.get().books).length, 1);
  assert.throws(() => s.importJSON('not json'));
  const n = normalise({ books: { q: { title: 'Q', pages: 5, status: 'finished', finishedAt: 'bad' } }, log: { e: { date: 'nope', pages: 3 } } });
  assert.equal(n.books.q.finishedAt, null);
  assert.equal(Object.keys(n.log).length, 0);
});

test('sample library is internally consistent', () => {
  const lib = sampleLibrary('2026-11-29', 1);
  for (const b of Object.values(lib.books)) {
    const logged = Object.values(lib.log).filter((e) => e.bookId === b.id).reduce((a, e) => a + e.pages, 0);
    assert.equal(logged, c.pagesDone(b), b.title);
  }
  assert.equal(c.readingBooks(lib).length, 2);
  assert.equal(c.listBooks(lib).length, 7);
  assert.ok(c.finishedBooks(lib).length > 30);
  assert.equal(c.pagesByDate(lib).get('2026-11-29'), 18);
});

test('settings: target, overrides, week start', () => {
  const s = mkStore();
  s.setDailyTarget(25);
  s.setOverride('2026-12-25', 0);
  s.setWeekStart(0);
  const st = s.get().settings;
  assert.equal(st.dailyTarget, 25);
  assert.equal(st.targetOverrides['2026-12-25'], 0);
  assert.equal(st.weekStartsOn, 0);
  s.setOverride('2026-12-25', null);
  assert.equal(s.get().settings.targetOverrides['2026-12-25'], undefined);
});

test('an unreadable saved library is kept aside, not overwritten', () => {
  const mem = memory();
  mem.setItem('bookapp:library:v1', '{not json');
  const s = createStore({ storage: mem, now: () => 42, today: () => '2026-11-29' });
  assert.equal(Object.keys(s.get().books).length, 0);
  s.addBook({ title: 'Fresh start', pages: 10 });
  assert.equal(mem.getItem('bookapp:library:v1:unreadable:42'), '{not json');
});

test('undo brings a deleted book back, and it survives a merge with the deleting copy', () => {
  const s = mkStore();
  const id = s.addBook({ title: 'Keep me', pages: 100 });
  s.logReading(id, { pages: 12 });
  const snap = s.snapshot();
  s.deleteBook(id);
  const afterDelete = JSON.parse(s.exportJSON()).library; // what another device may have synced
  s.restore(snap);
  assert.equal(s.get().books[id].title, 'Keep me');
  assert.equal(Object.values(s.get().log).reduce((a, e) => a + e.pages, 0), 12);
  const m = merge(s.get(), afterDelete);
  assert.ok(m.books[id], 'restored book outlives the old deletion');
  assert.ok(Object.values(m.log).length === 1);
});

test('past reads are estimates: they count in totals but never light a streak', () => {
  const s = mkStore('2026-11-30');
  const id = s.addBook({ title: 'Anna Karenina', pages: 864, status: 'finished', startedAt: '2026-08-15', finishedAt: '2026-11-30', rating: 5 });
  const lib = s.get();
  const logs = Object.values(lib.log).filter((e) => e.bookId === id);
  assert.ok(logs.length > 100 && logs.every((e) => e.est), 'spread entries are marked as estimates');
  assert.equal(c.pagesByDate(lib).get('2026-11-30') > 0, true, 'totals still include them');
  assert.equal(c.pagesByDate(lib, { actual: true }).size, 0);
  const st = c.streakInfo(lib, '2026-11-30');
  assert.equal(st.current, 0);
  assert.equal(st.state, 'none', 'no fire until a page is actually logged');
  assert.equal(c.summary(lib, '2026-01-01', '2026-12-31', '2026-11-30').readingDays, 0);
});

test('past reads saved before the fix are recognised as estimates', () => {
  const s = mkStore('2026-11-30');
  const id = s.addBook({ title: 'Anna Karenina', pages: 864, status: 'finished', startedAt: '2026-08-15', finishedAt: '2026-11-30' });
  const raw = JSON.parse(s.exportJSON()).library;
  for (const e of Object.values(raw.log)) delete e.est; // as an older version saved it
  const real = createStore({ storage: memory(), now: (() => { let t = 9000; return () => (t += 1000); })(), today: () => '2026-11-30' });
  const b2 = real.addBook({ title: 'Read daily', pages: 300 });
  real.logReading(b2, { pages: 30 }, '2026-11-28');
  real.logReading(b2, { pages: 31 }, '2026-11-29');
  real.logReading(b2, { pages: 30 }, '2026-11-30');
  const mine = JSON.parse(real.exportJSON()).library;
  const merged = merge(raw, mine);
  assert.ok(Object.values(merged.log).filter((e) => e.bookId === id).every((e) => e.est), 'old spread entries get marked');
  assert.ok(Object.values(merged.log).filter((e) => e.bookId === b2).every((e) => !e.est), 'real daily logging is left alone');
  assert.equal(c.streakInfo(merged, '2026-11-30').current, 3);
});
