// Book look-up via Open Library (free, no key). STRATEGY F10.
// Subjects are noisy, so they are mapped onto a short list of suggested tags the user can accept.

const BASE = 'https://openlibrary.org';

const TAG_RULES = [
  ['Sci-fi', /science fiction|sci-fi|space opera|dystopia|cyberpunk|time travel/i],
  ['Fantasy', /fantasy|magic|dragons|wizards|mytholog/i],
  ['Crime', /crime|mystery|detective|thriller|murder|suspense|police/i],
  ['Romance', /romance|love stories/i],
  ['Horror', /horror|ghost stories/i],
  ['History', /\bhistory\b|historical(?! fiction)|world war|ancient/i],
  ['Historical fiction', /historical fiction/i],
  ['Memoir', /memoir|autobiograph|biography/i],
  ['Science', /\bscience\b(?! fiction)|physics|biology|evolution|astronomy|mathematics/i],
  ['Nature', /nature|natural history|ecology|environment|birds|trees|plants/i],
  ['Philosophy', /philosophy|ethics/i],
  ['Psychology', /psychology|cognitive|behavior|behaviour/i],
  ['Poetry', /poetry|poems/i],
  ['Classic', /classic literature|classics/i],
  ['Young adult', /young adult|juvenile fiction/i],
  ['Self-help', /self-help|personal development|habits|success/i],
];

export function suggestTags(subjects = []) {
  const text = subjects.slice(0, 40).join(' | ');
  const out = TAG_RULES.filter(([, re]) => re.test(text)).map(([t]) => t);
  const fiction = /\bfiction\b/i.test(text);
  if (fiction && !out.some((t) => ['Sci-fi', 'Fantasy', 'Crime', 'Romance', 'Horror', 'Historical fiction', 'Young adult'].includes(t))) out.unshift('Literary fiction');
  if (!fiction && !out.length && subjects.length) out.push('Non-fiction');
  return [...new Set(out)].slice(0, 4);
}

export function isIsbn(q) {
  const d = q.replace(/[\s-]/g, '');
  return /^(97[89]\d{10}|\d{9}[\dXx])$/.test(d) ? d.toUpperCase() : null;
}

export function parseSearch(json) {
  const docs = (json && json.docs) || [];
  return docs.slice(0, 6).map((d) => ({
    title: d.title || '',
    author: (d.author_name && d.author_name[0]) || '',
    year: d.first_publish_year || '',
    pages: d.number_of_pages_median || null,
    isbn: (d.isbn && d.isbn[0]) || '',
    coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
    thumb: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-S.jpg` : '',
    tags: suggestTags(d.subject || []),
  })).filter((r) => r.title);
}

export async function searchBooks(query, { fetchFn = globalThis.fetch, signal } = {}) {
  const q = query.trim();
  if (!q) return [];
  const isbn = isIsbn(q);
  const fields = 'title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i,subject';
  const url = isbn
    ? `${BASE}/search.json?isbn=${encodeURIComponent(isbn)}&fields=${fields}&limit=6`
    : `${BASE}/search.json?q=${encodeURIComponent(q)}&fields=${fields}&limit=6`;
  const res = await fetchFn(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Open Library replied ${res.status}`);
  return parseSearch(await res.json());
}
