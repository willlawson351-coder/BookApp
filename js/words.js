// Numbers as words for headlines ("Eighteen pages"), the book-page voice of the design (STRATEGY §8.4).

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Whole numbers 0–999 as words; anything else falls back to digits with separators. */
export function words(n) {
  n = Math.round(n);
  if (n < 0) return 'minus ' + words(-n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) {
    const rest = n % 100;
    return ONES[Math.floor(n / 100)] + ' hundred' + (rest ? ' and ' + words(rest) : '');
  }
  return num(n);
}

export function Words(n) {
  const w = words(n);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** 1234 -> "1,234" */
export function num(n) {
  return Math.round(n).toLocaleString('en-GB');
}

export function plural(n, one, many) {
  return `${n === 1 ? one : (many || one + 's')}`;
}
