import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../js/dates.js';

test('addDays and diffDays cross months, years and leap days', () => {
  assert.equal(d.addDays('2026-11-29', 3), '2026-12-02');
  assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(d.diffDays('2026-01-01', '2026-01-31'), 30);
  assert.equal(d.diffDays('2026-03-28', '2026-03-30'), 2); // across the UK clock change
});

test('weekday, week and month boundaries', () => {
  assert.equal(d.weekday('2026-11-29'), 0); // Sunday
  assert.equal(d.startOfWeek('2026-11-29', 1), '2026-11-23');
  assert.equal(d.startOfWeek('2026-11-29', 0), '2026-11-29');
  assert.equal(d.endOfMonth('2026-02-10'), '2026-02-28');
  assert.equal(d.endOfMonth('2028-02-10'), '2028-02-29');
  assert.equal(d.range('2026-11-28', '2026-12-01').length, 4);
  assert.deepEqual(d.range('2026-12-01', '2026-11-28'), []);
});

test('formatting and validation', () => {
  assert.equal(d.fmtLong('2026-11-29'), 'Sunday 29\u00a0November');
  assert.equal(d.fmtShort('2026-01-05'), '5\u00a0Jan');
  assert.equal(d.fmtShortYear('2025-01-05', 2026), '5\u00a0Jan\u00a02025');
  assert.ok(d.isValidDate('2026-02-28'));
  assert.ok(!d.isValidDate('2026-02-30'));
  assert.ok(!d.isValidDate('29/11/2026'));
  assert.equal(d.today(new Date(2026, 10, 29, 23, 59)), '2026-11-29');
});
