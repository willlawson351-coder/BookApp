// Sample library for trying the app: about two years of believable reading, simulated day by day
// so every number (pages per day, streaks, finish dates, goals) agrees with every other.
import { addDays, yearOf, weekday, range, toUTC } from './dates.js';
import { emptyLibrary, normalise } from './store.js';
import { assignGenreColors } from './calc.js';

const POOL = [
  ['Klara and the Sun', 'Kazuo Ishiguro', 303, ['Literary fiction', 'Sci-fi']],
  ['Sapiens', 'Yuval Noah Harari', 443, ['History', 'Non-fiction']],
  ['The Midnight Library', 'Matt Haig', 288, ['Literary fiction']],
  ['The Remains of the Day', 'Kazuo Ishiguro', 258, ['Literary fiction', 'Classic']],
  ['Educated', 'Tara Westover', 334, ['Memoir']],
  ['Dune', 'Frank Herbert', 617, ['Sci-fi', 'Classic']],
  ['Gone Girl', 'Gillian Flynn', 422, ['Crime']],
  ['The Secret History', 'Donna Tartt', 559, ['Literary fiction']],
  ['The Road', 'Cormac McCarthy', 287, ['Literary fiction']],
  ['A Gentleman in Moscow', 'Amor Towles', 462, ['Literary fiction']],
  ['The Hobbit', 'J.R.R. Tolkien', 310, ['Fantasy', 'Classic']],
  ['Never Let Me Go', 'Kazuo Ishiguro', 288, ['Literary fiction', 'Sci-fi']],
  ['Wolf Hall', 'Hilary Mantel', 653, ['Literary fiction', 'History']],
  ['The Song of Achilles', 'Madeline Miller', 378, ['Fantasy']],
  ['SPQR', 'Mary Beard', 608, ['History']],
  ['Circe', 'Madeline Miller', 393, ['Fantasy']],
  ['Pachinko', 'Min Jin Lee', 490, ['Literary fiction']],
  ['H is for Hawk', 'Helen Macdonald', 300, ['Memoir', 'Nature']],
  ['The Left Hand of Darkness', 'Ursula K. Le Guin', 304, ['Sci-fi', 'Classic']],
  ['The Thursday Murder Club', 'Richard Osman', 382, ['Crime']],
  ['The Body', 'Bill Bryson', 450, ['History', 'Science']],
  ['Station Eleven', 'Emily St. John Mandel', 333, ['Sci-fi']],
  ['Stoner', 'John Williams', 288, ['Literary fiction', 'Classic']],
  ['Rebecca', 'Daphne du Maurier', 410, ['Crime', 'Classic']],
  ['Hamnet', "Maggie O'Farrell", 372, ['Literary fiction', 'History']],
  ['The Fifth Season', 'N.K. Jemisin', 468, ['Fantasy']],
  ['Normal People', 'Sally Rooney', 273, ['Literary fiction']],
  ['Leviathan Wakes', 'James S.A. Corey', 561, ['Sci-fi']],
  ['The Name of the Rose', 'Umberto Eco', 536, ['Crime', 'Classic']],
  ['Exhalation', 'Ted Chiang', 350, ['Sci-fi']],
  ['Kindred', 'Octavia E. Butler', 287, ['Sci-fi', 'Classic']],
  ['Gilead', 'Marilynne Robinson', 247, ['Literary fiction']],
  ['Shuggie Bain', 'Douglas Stuart', 430, ['Literary fiction']],
  ['The Guns of August', 'Barbara W. Tuchman', 606, ['History']],
  ['Anxious People', 'Fredrik Backman', 341, ['Literary fiction']],
  ['Big Sky', 'Kate Atkinson', 365, ['Crime']],
  ['Hyperion', 'Dan Simmons', 482, ['Sci-fi']],
  ['A Wizard of Earthsea', 'Ursula K. Le Guin', 183, ['Fantasy', 'Classic']],
  ['The Spy Who Came in from the Cold', 'John le Carré', 240, ['Crime', 'Classic']],
  ['Persuasion', 'Jane Austen', 249, ['Classic', 'Literary fiction']],
  ['The Silk Roads', 'Peter Frankopan', 636, ['History']],
  ['Bewilderment', 'Richard Powers', 278, ['Literary fiction']],
  ['The Dry', 'Jane Harper', 343, ['Crime']],
  ['Children of Time', 'Adrian Tchaikovsky', 600, ['Sci-fi']],
  ['Small Things Like These', 'Claire Keegan', 116, ['Literary fiction']],
  ['The Bee Sting', 'Paul Murray', 643, ['Literary fiction']],
  ['When Breath Becomes Air', 'Paul Kalanithi', 228, ['Memoir']],
  ['Mythos', 'Stephen Fry', 416, ['Fantasy']],
  ['Prophet Song', 'Paul Lynch', 309, ['Literary fiction']],
  ['The Overstory', 'Richard Powers', 502, ['Literary fiction', 'Nature']],
  ['Middlemarch', 'George Eliot', 880, ['Classic', 'Literary fiction']],
  ['Tomorrow, and Tomorrow, and Tomorrow', 'Gabrielle Zevin', 416, ['Literary fiction']],
  ['The Wager', 'David Grann', 352, ['History']],
  ['Piranesi', 'Susanna Clarke', 272, ['Fantasy']],
  ['Braiding Sweetgrass', 'Robin Wall Kimmerer', 408, ['Nature', 'Science']],
  ['Project Hail Mary', 'Andy Weir', 476, ['Sci-fi']],
  ['Babel', 'R.F. Kuang', 545, ['Fantasy']],
  ['The Wind-Up Bird Chronicle', 'Haruki Murakami', 607, ['Literary fiction']],
];

// A few kept words (STRATEGY §8.13): the definitions are short ones written for the sample.
const SAMPLE_WORDS = [
  ['susurrus', '/sjuːˈsʌɹəs/', 'noun', 'A soft whispering or rustling sound.', 'sound'],
  ['palimpsest', '/ˈpælɪmpsɛst/', 'noun', 'A page written over an earlier, scraped-off text; anything that still shows traces of what it was before.', 'writing'],
  ['crepuscular', '/kɹɪˈpʌskjʊlə/', 'adjective', 'Of or like twilight; active at dusk.', 'light & colour'],
  ['lambent', '/ˈlæmbənt/', 'adjective', 'Glowing or flickering softly, as a flame does.', 'light & colour'],
  ['liminal', '/ˈlɪmɪnəl/', 'adjective', 'At, or on both sides of, a threshold; in between.', 'ideas'],
  ['petrichor', '/ˈpɛtɹɪkɔː/', 'noun', 'The earthy smell that comes when rain falls on dry ground.', 'weather & land'],
  ['sonorous', '/ˈsɒnəɹəs/', 'adjective', 'Deep, full and ringing in sound.', 'sound'],
  ['ephemeral', '/ɪˈfɛməɹəl/', 'adjective', 'Lasting only a very short time.', 'time & change'],
  ['verdant', '/ˈvɜːdənt/', 'adjective', 'Green with growing plants.', 'weather & land'],
  ['obdurate', '/ˈɒbdjʊɹət/', 'adjective', 'Stubbornly refusing to change your mind.', 'people'],
  ['lacuna', '/ləˈkjuːnə/', 'noun', 'A gap or missing part, as in a manuscript or an argument.', 'writing'],
  ['quotidian', '/kwəʊˈtɪdɪən/', 'adjective', 'Ordinary; happening every day.', ''],
];

function addSampleWords(lib, today, now) {
  const desk = Object.values(lib.books).filter((b) => b.status === 'reading');
  const done = Object.values(lib.books).filter((b) => b.status === 'finished').sort((a, b) => (b.finishedAt || '').localeCompare(a.finishedAt || ''));
  SAMPLE_WORDS.forEach(([word, phonetic, pos, def, category], i) => {
    // the first three come from the books on the desk, the rest from recent finished books
    const b = i < 3 && desk.length ? desk[i % desk.length] : done[(i * 2) % Math.max(1, done.length)];
    const id = 'sampleword' + i.toString(36);
    let sighting = null;
    if (b && b.status === 'reading') sighting = { bookId: b.id, page: Math.max(1, b.currentPage - i * 23), date: addDays(today, -i * 3) };
    else if (b) sighting = { bookId: b.id, page: Math.round(b.pages * (0.3 + (i % 5) / 10)), date: b.finishedAt ? addDays(b.finishedAt, -2) : today };
    lib.words[id] = {
      id, word, phonetic, meanings: [{ pos, defs: [def] }], category,
      // kept on the day it was met (midday), so "newest" and "since" read true
      sightings: sighting ? [sighting] : [], addedAt: sighting && sighting.date ? toUTC(sighting.date) + 12 * 3600000 + i : now - 500000 + i * 1000, updatedAt: now,
    };
  });
  // one word met in two books
  if (done[1] && lib.words.sampleword1) lib.words.sampleword1.sightings.push({ bookId: done[1].id, page: 88, date: done[1].finishedAt ? addDays(done[1].finishedAt, -5) : today });
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Build the sample library as of `today` (two years ending today). */
export function sampleLibrary(today, now = Date.now()) {
  const rand = rng(20261129);
  const lib = emptyLibrary();
  const start = `${yearOf(today) - 1}-05-01`;
  const parallelFrom = addDays(today, -21);
  const LIST = ['Piranesi', 'The Wager', 'Middlemarch', 'Braiding Sweetgrass', 'Project Hail Mary', 'Tomorrow, and Tomorrow, and Tomorrow', 'Babel'];
  const pool = POOL.filter((p) => !LIST.includes(p[0]));
  const listTail = LIST.map((t) => POOL.find((p) => p[0] === t));
  let n = 0;
  const mk = (p) => {
    const id = 'sample' + (n++).toString(36).padStart(3, '0');
    lib.books[id] = {
      id, title: p[0], author: p[1], pages: p[2], tags: p[3], status: 'list', currentPage: 0,
      addedAt: now - 1000000 + n, startedAt: null, finishedAt: null, rating: 0, notes: '', coverUrl: '', isbn: '', updatedAt: now,
    };
    return lib.books[id];
  };
  const queue = pool.map(mk);
  const active = [];
  const next = (date) => {
    const b = queue.shift();
    if (!b) return null;
    b.status = 'reading';
    b.startedAt = date;
    active.push(b);
    return b;
  };
  let logN = 0;
  next(start);
  for (const d of range(start, today)) {
    if (d === parallelFrom && active.length < 2) next(d);
    const wd = weekday(d);
    const weekend = wd === 0 || wd === 6;
    let pages = rand() < 0.1 ? 0 : Math.round((weekend ? 50 : 28) * (0.55 + rand() * 0.9));
    if (d === today) pages = 18;
    if (!active.length) break;
    // in the last three weeks, alternate between the two books on the desk
    const order = active.length > 1 && Number(d.slice(8)) % 2 ? [active[1], active[0]] : [...active];
    let left = pages;
    for (const b of order) {
      if (!left) break;
      const take = Math.min(left, b.pages - b.currentPage);
      if (take <= 0) continue;
      b.currentPage += take;
      left -= take;
      const id = 'samplelog' + (logN++).toString(36);
      lib.log[id] = { id, date: d, bookId: b.id, pages: take, updatedAt: now };
      if (b.currentPage >= b.pages) {
        b.status = 'finished';
        b.finishedAt = d;
        b.rating = rand() < 0.15 ? 3 : rand() < 0.55 ? 4 : 5;
        active.splice(active.indexOf(b), 1);
        if (d < today) next(addDays(d, 1));
        if (d >= parallelFrom && active.length < 2 && d < today) next(addDays(d, 1));
      }
    }
  }
  // books the simulation never reached are dropped; the list is the chosen seven
  for (const b of queue) delete lib.books[b.id];
  for (const p of listTail) lib.listOrder.push(mk(p).id);
  lib.listOrderUpdatedAt = now;
  const first = Object.values(lib.books).find((b) => b.title === 'Middlemarch');
  if (first && first.status === 'reading') first.notes = 'Book club pick.';
  // a goal for this month, built from what is on the desk plus the top of the list
  const desk = Object.values(lib.books).filter((b) => b.status === 'reading').map((b) => b.id);
  const gid = 'samplegoal1';
  lib.goals[gid] = {
    id: gid, name: 'Before the holidays', start: addDays(today, -14), end: addDays(today, 21),
    bookIds: [...desk, ...lib.listOrder.slice(0, 1)], updatedAt: now,
  };
  addSampleWords(lib, today, now);
  lib.settings = {
    ...lib.settings, dailyTarget: 30, updatedAt: now,
    targetOverrides: { [`${yearOf(today)}-12-25`]: 0, [`${yearOf(today)}-12-26`]: 0 },
  };
  lib.settings.tagColors = assignGenreColors(Object.values(lib.books), {});
  lib.updatedAt = now;
  return normalise(lib);
}
