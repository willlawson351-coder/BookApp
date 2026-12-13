# BookApp

A phone-first reading tracker in the "shelf world" style: pages a day, how far ahead or behind you
are, your reading list as a pile you can drag into order, goals ("these four books in January"),
stats by genre, month and year, and a dictionary of the words you meet while reading.

The plan and every design decision is in **[`docs/STRATEGY.md`](docs/STRATEGY.md)**.

- Plain HTML, CSS and JavaScript modules: **no build step**.
- Works **offline** and can be **added to your phone's home screen**.
- Your library is saved on the device; an optional **account** keeps phone and laptop in step.

## Screens

| Tab | What it shows |
|---|---|
| **Today** | A wood stove for your streak of days on schedule, burning hotter day by day, with the count beside it (reading ahead earns up to three spare logs, each covering a missed day; tap it for your best run, pages in hand and the last fortnight), pages so far against today's target, the month as a shelf (a volume a day, taller = more pages), ahead/behind for the week, month or year, the books on your desk, and active goals. |
| **Library** | Your shelves, read left to right: finished (wrapping onto as many shelves as needed), reading, then your list. Breadth = pages; finished books stand taller the better you rated them; colour = genre. Tap a spine for its details. **list ›** opens the pile; **words ›** opens your word book. |
| **The pile** | Your list as books lying flat: top is next, thicker = more pages. Hold and drag to reorder (arrow keys work too). Each book shows when you'd finish it at your daily target. |
| **Your words** | A dictionary of your own: look a word up (from Today, the word book or any book's details), then keep it with the book you met it in and a category of your own. Read it a to z (with a thumb index), by book, by category (a contents page of your categories) or newest; search as you type. Tap a word for its meaning, every book you met it in, and its category. Definitions come from Wiktionary via the free [Free Dictionary API](https://dictionaryapi.dev); kept words are saved with your library, so they work offline and sync. |
| **Goals** | A goal's books on their own shelf with a bookend and due date, a line showing where you are against where you should be, the pace you need, and a projected finish. |
| **Stats** | *Year in numbers* as a contents page, with five chapters: Pace, Rhythm, Genres, The shelf and Reading year. |
| **Me** | Account, daily target with day-by-day changes (tap a day on the calendar), week start, backup export/import. |

## Run it on your computer

Any static web server works. From the project folder:

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>. ("Try it with sample books" fills it with about eighteen months of reading.)

## Put it on your phone (GitHub Pages)

1. On GitHub open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, pick **main** and **/ (root)**, and save.
3. After a minute it's live at `https://<your-username>.github.io/BookApp/`.
4. On your phone open that address. On iPhone: Safari → Share → **Add to Home Screen**. On Android: Chrome menu → **Install app**.

When you publish an update, bump `VERSION` in `sw.js` so phones fetch the new files straight away
(otherwise they pick them up on the next open).

## Turn on accounts and sync (optional, about ten minutes)

Without this, everything works on one device. With it, you sign in with an email and password
and your library merges across devices (newest edit wins, record by record; deletions carry across;
changes made offline sync when you're back online).

1. Create a free project at <https://supabase.com> (any name and region; note the database password somewhere safe).
2. In the project, open **SQL Editor → New query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and press **Run**.
   This makes one table and locks it so each person can only read and write their own library.
3. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.
4. Paste them into [`js/config.js`](js/config.js):
   ```js
   export const SUPABASE_URL = 'https://xxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJ…';
   ```
   The anon key is designed to be public; the row-level security from step 2 is what keeps libraries private.
5. Optional: in **Authentication → Providers → Email** you can turn off "Confirm email" if you don't want
   a confirmation email before the first sign-in.
6. Publish (push to `main`), open the app, go to **Me**, and **Create account**. Sign in with the same
   details on your other devices.

## Book look-up

**Add a book** searches [Open Library](https://openlibrary.org) by title or ISBN (free, no key) and fills in
the author, page count and cover, and suggests tags from the book's subjects. If you're offline or it
finds nothing, type the details in yourself.

## Checks

```bash
npm test                    # unit tests: dates, pace, goals, forecasts, merging, sample data
node tests/e2e.cjs          # phone-sized browser run through every screen (needs Playwright)
node tests/sync-e2e.cjs     # two "devices" syncing through a stand-in server (needs Playwright)
```

If Playwright isn't installed: `npm install --no-save playwright && npx playwright install chromium`.
The same checks run on every push via GitHub Actions (`.github/workflows/checks.yml`).

## Files

```
index.html, css/app.css      the page and the shelf-world design
js/app.js                    router, rendering, shared actions
js/screens/*.js              Today, Library, the pile, your words, Goals, Stats, Me
js/sheets.js                 log pages, rate, book details, add (with look-up), goals, day targets, import
js/store.js                  the library document, every change to it, merging two copies
js/calc.js                   pace, goals, forecasts, analytics (pure functions, unit-tested)
js/sync.js, js/config.js     optional Supabase sync
js/lookup.js                 Open Library search and tag suggestions
js/dictionary.js             word look-up (Free Dictionary API) and the word book's sorting and categories
js/wordsheets.js             look up and keep a word, one word's page, rename a category
js/sample.js                 the sample library
sw.js, manifest.webmanifest  offline support and home-screen install
supabase/schema.sql          the one table sync needs
vendor/supabase.js           supabase-js (MIT), loaded only when sync is configured
```
