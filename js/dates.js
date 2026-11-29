// Local calendar dates as 'YYYY-MM-DD' strings (STRATEGY §4): "today" never shifts with time zones.
// All arithmetic happens in UTC on the date parts, so DST changes can't skew it.

const DAY = 86400000;

export function toUTC(d) {
  const [y, m, dd] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, dd);
}

export function fromUTC(t) {
  return new Date(t).toISOString().slice(0, 10);
}

/** Today's local date. `now` can be injected for tests. */
export function today(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(d, n) {
  return fromUTC(toUTC(d) + n * DAY);
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / DAY);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d) {
  return new Date(toUTC(d)).getUTCDay();
}

export function startOfWeek(d, weekStartsOn = 1) {
  const wd = weekday(d);
  const back = (wd - weekStartsOn + 7) % 7;
  return addDays(d, -back);
}

export function startOfMonth(d) {
  return d.slice(0, 8) + '01';
}

export function daysInMonth(year, month1) {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function endOfMonth(d) {
  const [y, m] = d.split('-').map(Number);
  return `${d.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

export function startOfYear(d) {
  return d.slice(0, 4) + '-01-01';
}

export function endOfYear(d) {
  return d.slice(0, 4) + '-12-31';
}

export function yearOf(d) {
  return Number(d.slice(0, 4));
}

export function monthIndex(d) {
  return Number(d.slice(5, 7)) - 1;
}

/** Inclusive list of dates from a to b. */
export function range(a, b) {
  const out = [];
  if (!a || !b || a > b) return out;
  let t = toUTC(a);
  const end = toUTC(b);
  while (t <= end) {
    out.push(fromUTC(t));
    t += DAY;
  }
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const monthName = (i) => MONTHS[i];
export const monthShort = (i) => MONTHS[i].slice(0, 3);
export const weekdayName = (i) => WEEKDAYS[i];
export const weekdayShort = (i) => WEEKDAYS[i].slice(0, 3);

/** "29 Nov" */
// Dates use non-breaking spaces so "1 Feb" never splits across lines.
const NB = '\u00a0';

export function fmtShort(d) {
  return `${Number(d.slice(8, 10))}${NB}${monthShort(monthIndex(d))}`;
}

/** "29 Nov 2025" when not in `refYear`, otherwise "29 Nov" */
export function fmtShortYear(d, refYear) {
  return yearOf(d) === refYear ? fmtShort(d) : `${fmtShort(d)}${NB}${yearOf(d)}`;
}

/** "4 Feb" this year, "4 Feb ’27" otherwise: short enough for a margin. */
export function fmtCompact(d, refYear) {
  return yearOf(d) === refYear ? fmtShort(d) : `${fmtShort(d)}${NB}’${String(yearOf(d)).slice(2)}`;
}

/** "Sunday 29 November" */
export function fmtLong(d) {
  return `${weekdayName(weekday(d))} ${Number(d.slice(8, 10))}${NB}${monthName(monthIndex(d))}`;
}

/** "Sun 29 Nov" */
export function fmtDay(d) {
  return `${weekdayShort(weekday(d))} ${fmtShort(d)}`;
}

export function isValidDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return fromUTC(toUTC(d)) === d;
}
