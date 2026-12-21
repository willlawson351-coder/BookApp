# BookApp — Strategy

> The plan for the book-tracking app. Read this before building anything, and update it
> when a decision changes. Section numbers are referenced from commits and code comments
> (e.g. "see STRATEGY §5.2").

**Status:** v1.2 — 13 Dec 2026 · **the app is built** (see README) · design in §8.4–8.13 · milestones in §9

---

## 1. What this app is for

A personal reading tracker, used mostly on a phone, that answers four questions at a glance:

1. **Am I on pace?** How many pages a day am I reading, and am I ahead of or behind what I planned?
2. **What am I reading next?** An ordered "up next" list that is quick to rearrange.
3. **Can I hit this goal?** e.g. "these 4 books in January": how many pages a day, and how often must I finish a book?
4. **What have I been reading?** Analytics by genre, pages per day, books per month, etc.

Page counts drive everything. Every book carries its page count clearly, and goals, pace and
forecasts are all computed in pages.

### Non-goals (for now)
- Social features, sharing, reviews for other people
- A book catalogue/recommendation engine
- Native iOS/Android apps (a home-screen web app covers this; see §7)

---

## 2. Features

### 2.1 MVP (version 1)

| # | Feature | What it does |
|---|---------|--------------|
| F1 | **Book records** | Title, author, **pages** (prominent on every card), genre **tags** (several per book), status, dates started/finished, current page, rating, notes, cover. |
| F2 | **Statuses** | *List* (books to read) → *Reading* → *Finished*. Also *Abandoned* (kept for stats, excluded from goals). |
| F3 | **Ordered reading list** | The List is an explicit order. Reorder by **dragging a grip handle**, with no arrow buttons on the rows. "Move to top" / "Move to bottom" live in the book's detail sheet. Each row shows pages, a running page total, and an **estimated finish date** at your daily target (§5.4). |
| F4 | **Log reading** | From a book: "I'm now on page ___" or "+ ___ pages", for today by default (date can be changed for catch-up). Finishing a book logs the remaining pages and asks for a rating. |
| F5 | **Pages-per-day tracker** | A daily page target: one number for every day, plus **per-day overrides** (e.g. 60 on a train day, 0 on Christmas Day). Home shows today's pages vs target, the streak, and month-to-date **ahead/behind** (§5.1). |
| F6 | **Goals** | Pick books + a date range ("Jan 1–31"). The app shows total pages, **pages/day needed**, **a book every N days**, and live **ahead/behind** plus a projected finish date (§5.2). |
| F7 | **Analytics** | Period toggle (Last 30 days / This year / All time / a specific year). Stat tiles + charts: by genre, pages per day, books per month, weekday pattern (§6). |
| F8 | **Basic account & sync** | Email + password sign-in so the same library opens on any device. Works fully offline/without an account; sync is optional (§7.3). |
| F9 | **Backup** | Export/import the whole library as a JSON file. Doesn't depend on the account working. |
| F10 | **Look up a book** | Search by title or ISBN (Open Library, free, no key) to fill author, page count and cover. Open Library's subjects are mapped to **suggested tags**, which you accept or ignore; you can always add your own tags. |
| F11 | **Add past reads** | Add a book you've already finished with start/finish dates; its pages are spread across those days so pages-per-day stats aren't distorted (§5.5). |
| F12 | **Dictionary** | Look up a word, keep it with the book you met it in and a category of your own, and browse your word book a to z, by book, by category or newest (§8.13). |

### 2.2 Later (version 2+ candidates)
- Yearly targets ("40 books in 2027", "15,000 pages in 2027") with the same ahead/behind treatment
- Goal templates: "next N books from the list by date X"
- Reading sessions with time → reading speed (pages/hour)
- Import from Goodreads/StoryGraph CSV
- Series tracking, re-reads, formats (print/ebook/audio — audio would need minutes, not pages)
- Reminders/notifications

---

## 3. Screens (phone-first)

Bottom tab bar with five tabs. On a wide screen the same tabs move to a top bar, as in the reference design.

| Tab | Contents |
|-----|----------|
| **Today** | Today's pages vs target (big serif number) · streak · "This month" pace card (ahead/behind) · active goals with their ahead/behind · currently-reading cards with progress bars and a **Log** button |
| **Library** | Segmented toggle, left to right: *Finished* / *Reading* / *List*. The List is the drag-to-reorder ordered list with forecasts. Finished is sorted by finish date. **+ Add book** button. |
| **Goals** | Active, upcoming and past goals. Create a goal: name, date presets (this month / next month / custom), tick books from Reading + Up next (in list order), with a live preview of pages/day needed. |
| **Stats** | Period toggle in one row at the top · stat-tile grid · charts (§6) |
| **Me** | Account (sign in/out, sync status) · settings (daily page target, week start) · export/import |

Book detail/edit and "log pages" open as bottom sheets (thumb-reachable on a phone).

---

## 4. Data model

The library is one JSON document, stored on the device and (if signed in) synced.

```text
Library
  books[]      { id, title, author, pages, tags[], status, currentPage,
                 addedAt, startedAt, finishedAt, rating (0–5, halves?), notes,
                 coverUrl, isbn, updatedAt }
  upNextOrder  [bookId, …]           // the ordered reading list
  log[]        { id, date (YYYY-MM-DD), bookId, pages, updatedAt }
  goals[]      { id, name, start, end, bookIds[], updatedAt }
  words[]      { id, word, phonetic, meanings [{ pos, defs[] }], category,
                 sightings [{ bookId, page, date }], addedAt, updatedAt }   // §8.13
  settings     { dailyTarget, targetOverrides { [date]: pages },
                 weekStartsOn, updatedAt }
  deleted      { [id]: deletedAt }   // tombstones, so deletions sync
```

- **The log is the source of truth for "pages read on a day".** Progress on a book changes
  `currentPage` *and* appends a log entry with the difference. Corrections may be negative.
- Dates are stored as local calendar dates (`YYYY-MM-DD`), not timestamps, so "today" never
  shifts with time zones.
- Every record has `updatedAt`, which makes merging two devices' copies possible (§7.3).

---

## 5. Calculations

All "ahead/behind" figures compare against what you should have read **by the end of
yesterday**. Today is a day still in progress, so you start each morning on track, and
anything you read today puts you ahead. "Days left" includes today.

### 5.1 Daily target pace (Today tab)
- `read` = pages logged from the 1st of the month to today
- `expected` = sum of each completed day's target this month (days before today), where a
  day's target is its override if set, otherwise `dailyTarget`
- `ahead/behind` = `read − expected` pages, also shown as days: `÷ dailyTarget`

### 5.2 Goal pace
For a goal with books *B*, start *S*, end *E*, on day *T*:

| Figure | Formula |
|---|---|
| Total pages | Σ pages of B |
| Done | Σ per book: finished → pages; otherwise currentPage |
| Remaining | Total − Done |
| Total days | E − S + 1 |
| Completed days | clamp(T − S, 0, Total days) |
| Expected so far | Total × Completed days ÷ Total days |
| **Ahead / behind** | Done − Expected (pages), and ÷ planned pace (days) |
| Planned pace | Total ÷ Total days (pages/day) |
| **Needed from now** | Remaining ÷ days left (incl. today) |
| **A book every…** | Total days ÷ number of books |
| Actual pace | pages logged on B since S ÷ days elapsed |
| Projected finish | T + Remaining ÷ Actual pace |

**Worked example:** 4 books totalling 1,280 pages, 1–31 January.
Planned pace = 1,280 ÷ 31 = **41.3 pages/day**, **a book every 7.8 days**.
On 10 January you've read 300 pages. Expected through 9 Jan = 1,280 × 9 ÷ 31 = 372,
so you're **72 pages behind (≈1.7 days)**. To finish on time you now need
980 ÷ 22 = **44.5 pages/day**.

Goal states: *Upcoming* (before S), *On track* (within ±½ day), *Ahead*, *Behind*,
*Done* (remaining = 0), *Missed* (after E with pages left).

### 5.3 Pages-per-day analytics
- Average per day over a period = pages logged ÷ days in the period (up to today)
- Average per *reading* day = pages ÷ days with > 0 pages
- Streak = days you read on and that end on schedule (§8.9–8.11), ending today (or yesterday, while today is still short); a missed day covered by a spare log holds the run

### 5.4 Reading-list forecast
Walk the list in order: currently-reading books' remaining pages first, then each Up next
book, keeping a running total. Then walk forward day by day from today, subtracting each day's
target (overrides included), until the running total is covered. That day is book *n*'s
estimated finish.

### 5.5 Past reads
When a finished book is added with start and finish dates, its pages are split evenly across
those days as log entries (whole numbers, remainder on the last days). With only a finish
date, all pages go on that day.

---

## 6. Analytics (Stats tab)

**Stat tiles** (2 columns on a phone, 3 on wider screens): pages read · books finished ·
avg pages/day · avg per reading day · best day · current streak · avg book length ·
avg days to finish · avg rating.

**Charts:**
1. **Pages by month vs target**: the reference-design treatment. A light grey track at
   the monthly target height, with a teal fill for pages actually read. The value sits above
   each bar. (For "Last 30 days" the same chart shows days instead of months.)
2. **By genre (tag)**: horizontal bars, sorted largest first. Toggle between *books finished*
   and *pages read*. Average rating shown beside each tag. A book with two tags counts in both.
3. **Books finished per month**: simple columns.
4. **Reading by weekday**: average pages for each weekday.

Chart rules (from the data-viz method we're following): a single accent colour, so no rainbow
of genres; thin bars with rounded tops; tap a bar for a tooltip; no dual axes; values as text,
not colour alone; colours checked for contrast in light *and* dark mode.

---

## 7. Technical approach

### 7.1 Stack
- **Plain HTML, CSS and JavaScript modules: no build step.** Easy to read, edit and host.
- Libraries copied into the repo (`vendor/`), so the app doesn't depend on a CDN:
  SortableJS (touch drag-to-reorder) and supabase-js (accounts/sync).
- Calculations in their own module with **unit tests** (Node's built-in test runner), so
  the maths in §5 is verified, not eyeballed.

### 7.2 Phone app behaviour (PWA)
- Web app manifest + icons → "Add to Home Screen" on iPhone and Android, full-screen, own icon
- Service worker → opens and works offline; changes sync when back online
- Respects safe areas (notch/home bar), 44px+ tap targets, bottom sheets

### 7.3 Account & sync: "really basic"
**Recommendation: Supabase** (free tier: hosted Postgres + email/password login).
- One table: `libraries (user_id, data jsonb, updated_at)`, locked down so each user can
  only read and write their own row (row-level security).
- The device keeps working from its local copy. When signed in, it pulls on open/focus and
  pushes a few seconds after any change.
- **Merging, not overwriting:** if two devices both changed things, records are merged
  by id, and the newer `updatedAt` wins per record. Deletions are carried by tombstones. So
  logging pages on your phone and adding a book on your laptop doesn't lose either change.
- Setup you'd do once (~10 min): create a free Supabase project, run one SQL file, and paste
  the project URL + public key into `js/config.js`. Step-by-step guide will be in the README.

*Alternatives considered:* Firebase (similar effort, Google account); a custom server
(more to host and maintain); a sync code/passphrase with no login (simpler, but weaker
security and easy to lose).

### 7.4 Hosting
**GitHub Pages** from this repo: free, HTTPS (needed for PWA). URL would be
`https://<username>.github.io/BookApp/`.

---

## 8. Design direction

Based on the reference screenshot (the charter-tracking app), **minus the dark navy band**.
> **Superseded 29 Nov 2026:** Sage felt "a bit off" and "a little plasticky". We're now exploring
> **darker, warmer, autumnal directions (oak, forest, brass)**; see §8.2. The Sage tokens below are
> kept for reference only.

**Previously chosen palette: Sage (option A), a shade darker** (picked 29 Nov 2026 from three light greens).
A sage-green band sits at the top of each screen, on a pale sage background, with deep-green accents.

| Token | Value | Used for |
|---|---|---|
| `band` | `#C7DAC3` | Header band at the top of each screen |
| `bg` | `#EEF3EC` | Page background |
| `surface` | `#FFFFFF` | Cards, tiles, sheets |
| `ink` | `#18201A` | Main text, selected toggle fill |
| `muted` / `bandMuted` | `#55605A` / `#3D4E40` | Labels and secondary text (on page / on band) |
| `line` | `#D9E1D6` | Hairline dividers |
| `accent` | `#245A38` | Bars, progress, primary buttons, "ahead" |
| `accentSoft` | `#DDE9DA` | Tags, highlighted days |
| `track` / `bandTrack` | `#DCE4D8` / `#A9C3A5` | Grey-green tracks behind bars |
| `warn` / `warnSoft` | `#A3421A` / `#F6E4DA` | "Behind", delete (always with words) |

| Element | Treatment |
|---|---|
| Background | Sage band at the top of each screen over a pale sage page (tokens above); no dark navy band |
| Cards / tiles | White, hairline dividers between tiles, very soft shadow |
| Headings & big numbers | **Times New Roman** (your choice). It's already installed on iPhones, Macs and Windows, so there's nothing to download; Georgia is the fallback |
| Labels | Small uppercase sans with wide letter-spacing (e.g. "PAGES TODAY") |
| Body | Clean sans (*Inter*) |
| Ink | Near-black charcoal (≈ `#1C1F24`), not navy |
| Accent | Deep green `#245A38` for bars, progress and primary buttons |
| Tracks | Light grey (≈ `#E6E8EC`) behind progress bars and chart columns |
| Warnings / "behind" | Rust orange text (≈ `#B4471B`), always with words, never colour alone |
| Toggles | Rectangular outlined buttons; the selected one is filled (ink background, white text) |
| Dark mode | Follows the phone's setting; charcoal (not navy) surfaces, the same greens stepped lighter |

Exact colours are to be confirmed against contrast checks during the build.

### 8.14 The shelf world, cleaned up (21 Dec 2026)

Picked from the aesthetics canvas (row 7): keep everything that makes it a bookshelf (the warm wall
`#EAE0CD`, oak planks, real-book spines with gilt lines, cloth bands and label panels, the cast-iron stove),
and borrow the *Birch* mock-up's tidiness for everything around the books. The earlier Birch rows went too far
from the app: too light a background, books that didn't look like books, and a stove that didn't fit.

- **Type.** Newsreader (with italics) for headlines, titles, prose and numbers; DM Sans for labels, hints and
  controls. Both are vendored in `vendor/fonts` (SIL Open Font Licence) and cached by the service worker, so the
  app still opens offline. Times New Roman and small caps are gone.
- **Labels** are quiet sans in sentence case ("December, a volume a day", "On the desk"), not small caps.
- **Toggles** are segmented controls: a `#DDD1B9` track with the chosen option on paper.
- **Nav** is five sans words with an ochre dot under the current tab, over a light rule.
- **Buttons** are deep green `#2F4A36` with rounded corners (14px); links are green sans words, not underlined
  italics.
- **Today:** the date alone as the label; pace as one big italic line ("51 pages ahead", rust when behind) with a
  sub-line and the Week/Month/Year switch; each goal as a little shelf (finished books stand in their colours,
  the rest are dashed gaps, then a bookend); a full-width "Log today's pages" button.
- **Library:** a filled "+ Add" button; "The pile" and "Words" as small pills under the title; the selected book
  shows on the one paper card (radius 16) in the app.
- **Streak page:** a heat track from *Warming* to *White hot* under the stove.
- **Look (added the same day):** Me → Look offers *Warm wall*, *Forest library* (a dark green wall `#1F2D25`,
  cream type `#EEE6D2`, brass `#D6B062` for buttons and links) or *Match my phone* (forest in dark mode). It's
  kept per device, not synced. Colours that were written into the screens now come from CSS variables, so a
  new scheme only needs a block of variables in `css/app.css`.
- **Icon:** the streak stove, lit, on the forest wall (picked from seven options). The maskable icon keeps the
  stove inside Android's safe circle; the splash screen uses the forest green.

### 8.13 The dictionary (13 Dec 2026)
Chosen from the canvas page *A built-in dictionary, without a sixth tab* (option A: the tab bar stays at five).
- **Look up** from Today (beside "Log today's pages"), from the word book, or from any book's details. The
  definition opens in a sheet: headword, pronunciation, up to two senses per part of speech.
- **Keep it with a book:** the book on your desk is picked for you; any other book, or *no book*, can be chosen.
  A reading book records the page you're on and today's date. Keeping a word you already have adds the new
  book to it rather than a second entry, so one word can be **met in several books**.
- **A category of your own** (*file it under*): sound, light & colour, the sea, whatever suits. Six starters
  are offered (dashed) until you have four of your own; "+ new" makes one. Names match regardless of case.
  Renaming a category onto another joins them; a category can also be unfiled.
- **Your word book** opens from Library as *words ›*, next to *list ›*. Four orders: *a to z* (letter headings
  and a thumb index down the edge), *by book* (most recently met first), *by category* (a contents page with
  dotted leaders, then each category under its heading with *rename*), *newest*. The search box filters as you
  type; Enter looks the word up if it isn't kept yet.
- **One word's page:** meanings, *met in* (book, page, date; remove or add a book), *filed under* (change it),
  and *Remove from your words* with Undo.
- **Definitions** come from the Free Dictionary API (dictionaryapi.dev: free, no key, open to browsers),
  which draws on Wiktionary; the sheet credits it. The definition is stored with the word, so the word book
  works offline. If the dictionary can't be reached, or has no entry, the word can still be kept and its
  meaning fetched later from its page.
- **Sync:** words merge by id like books. The same word kept on two devices before they sync is folded into
  one on every device (the earlier record stays, sightings are joined, the newer category wins). Deleting a
  book keeps its words and removes only that sighting.
- The sample library comes with twelve words, tied to its books.

### 8.12 The stove (3 Dec 2026)
Chosen from the canvas page *Streaks: graded heat and spare logs*. The campfire becomes a **cast-iron wood stove**,
and its three fixed steps become **heat graded day by day**:
- **Heat** follows the run on a smooth curve (`heat()` in `parts.js`: fastest in the first fortnight, full at about
  four months). The fire behind the glass, the glow on the wall and the iron itself warm from ember red through
  rust and orange to pale gold.
- **Details arrive one at a time**, so neighbouring days look different: an ember in the ash lip every other day
  (up to seven), a second tongue of flame at 4 days and a third at 10, a spark from the flue at 14 (more at 40 and
  90), a copper kettle at 21 that steams from 30 (more at 60), the flue pipe warming from about 50, and the top
  glowing at 100.
- **States:** lit (including a day kept in by a spare log), waiting (embers behind the glass), out (cold iron, a
  wisp from the flue).
- **The number** sits beside the stove in Times, a size below the headline (32px), with *days* in small caps.
- **Spare logs** are drawn stacked end-on beside the stove on the streak page (dashed rings for empty places). They
  are left off the Today header, where they made the headline wrap on a phone.
- The streak page's kicker names the heat: warming up · drawing well · burning hot · roaring · white hot.

### 8.11 Spare logs (3 Dec 2026)
After looking at how other apps handle a missed day (Duolingo's streak freezes, Beeminder's capped safety buffer,
Apple's paused rings, Strava's weekly streaks), the cushion of §8.10 becomes something you can see and count:
- Every daily target's worth of pages read ahead puts a **spare log** by the fire. **You can keep three**
  (`IN_HAND_DAYS` in `calc.js`). Part of a log still counts: twenty pages ahead means today needs ten.
- A missed day burns a log: the run holds but doesn't grow. A missed day with no logs left ends it.
- Seven days at 100 a day fills the pile in two days; miss a day and two logs are left; miss a fortnight and the
  fire is out on the fourth day.
- The streak page shows *Spare logs* ("two, 12 pages towards the next"); a day kept in by a log is an ochre line
  in the fortnight.
- A decay ("discount factor") was considered and set aside: no app we found uses one, and a cover that shrinks by
  itself is hard to show or explain.
- The look that goes with it is §8.12.

### 8.10 A cushion, not a bank (3 Dec 2026)
Feedback on §8.9: "if you read 100 pages a day for a week and then miss 1 day that shouldn't impact your
streak, but if you then miss 15 days that's a different story". With no cap, that week put 490 pages in hand
and kept the fire lit, and counting, through sixteen days without a page. Changes:
- **Pages in hand are capped at a week of the daily target** (210 at 30 a day; `IN_HAND_DAYS` in `calc.js`).
  So the most any run of reading can carry you is a week of missed days.
- **A day adds to the run only if you read on it** and it ends on schedule. A missed day covered by pages in
  hand **holds** the run (like an unread day off) but doesn't add to it, so the number is days you actually
  kept up, and it doesn't count up while you're not reading.
- That example now: seven days at 100 → a 7-day run with 210 in hand; miss a day → still 7, lit; miss a week →
  still 7, the cushion used up; the 8th missed day ends it.
- On Today and the streak page, a day covered by pages in hand reads "Today is covered by pages in hand. Read a
  page to add it to the run."

### 8.9 The streak follows the schedule (3 Dec 2026)
The streak used to count days with at least one page. It now counts **days that end on schedule**, so it
says the same kind of thing as the rest of the app (pages a day, ahead or behind):
- Each day uses up that day's target; every page read goes **into hand**. A day counts while what's in hand
  is zero or more, so reading ahead carries you through a quiet day. Nothing in hand: you need the day's target.
- The first day that ends behind puts the fire out. The next run starts **with a clean slate**: no debt carried,
  so one bad week can't keep the fire out for a month. (This is why the run keeps its own schedule rather than
  the month's on Today: a month-based streak would lose banked pages on the 1st and stay out until you'd
  caught up.)
- Today is still in progress: falling short so far shows the embers and "N more pages today keep it going".
- Days off work as before (unread: pause the run; read: count). Past reads never count.
- The streak page adds **In hand** (pages ahead, and the last day they'd carry you to), fades the fortnight's
  days that fell behind, and marks unread days carried by pages in hand with an ochre line.
- *Superseded in part by §8.10: pages in hand are capped, and carried days no longer add to the run.*

### 8.8 Streaks: the campfire (chosen and built, 29 Nov 2026)
A tasteful streak symbol, with the day count set in Times beside it and no badges or confetti. Options:
**A** a candle on the desk shelf · **B** a campfire by the headline (kindling → fire at 7 days → bonfire at 30) ·
**C** a green banker's lamp on the desk whose pool of light widens with the run.
Each has three states: *lit* (read today), *waiting* (streak alive, today not logged yet: a low flame
or dim light), *out* (the run ended: smoke or the lamp off).
Tapping it opens a streak page: "Nine days running", the last fortnight, best run, reading days this year,
and the next milestone. A day counts when you log at least one page; days set to zero in the calendar are
**days off and don't break a run**.

**Chosen: B, the campfire**, beside the headline on Today with the day count under it. Built as described:
kindling (1–6 days) → a fire (7–29) → a bonfire (30+); embers while waiting for today's pages; cold logs
and smoke when the run is out. Tapping it opens the streak page. The flames flicker gently (still for anyone
who has reduced motion turned on). Stats' streak figures follow the same day-off rule.

### 8.7 Everything looks like books (v1.1, 29 Nov 2026)
Feedback: "make sure everything looks like books when it needs to". Changes:
- **Spines** are shaded to look rounded. Each book keeps one look for life: gilt lines, cloth bands, or a
  label panel sized to its title. Wide spines carry the author's surname at the foot when the title still
  fits whole.
- **Flat books** (the pile, the desk, genre piles) get headbands and rounded shading.
- **Day and month volumes** (Today, Stats, the week) are books, not bars: gilt lines at head and foot
  when tall enough. Rhythm's day spines are shaded with a gilt line.
- **The months, by genre** is a small pile of books per month (each genre a book lying flat, with its
  page block).
- **Reading year** bars are books lying along the timeline, with page edges.
- **Goal mini shelves** use proper mini spines.
- **Covers:** book details, the selected book in Library, and the "finished" moment all show the book's cover:
  the real one from the look-up, or a cloth binding in the genre colour with the title stamped in a gilt frame.
- **Bookends:** empty shelves get a pair, and the last finished shelf ends with one.
- **Me:** the target calendar is a desk-diary page with a ribbon.
- **Undo** after deleting a book or goal. A restored record is stamped newer than its deletion, so a delete
  that already synced can't win.

### 8.6 Built (v1.0, 29 Nov 2026)
The real app follows §8.4–8.5, with these decisions confirmed when building:
- **Spine colour = genre** (a book's first tag), using the validated six-colour palette from the analytics
  canvas (`#245C92 #4E9C68 #A5452F #76509A #C2962E #A85476`). A genre keeps its colour once given one; the
  seventh genre onwards shares a muted "other" brown.
- **Taller = better loved** for finished books (height from the rating; unrated books stand mid-height).
  List and reading books get a fixed natural-looking height.
- The read part of a spine darkens under white titles and lightens under dark ones, so titles always pass
  contrast checks.
- **Ways into the pile:** "list ›" above the reading/list shelf, and "Reorder in the pile" on any list
  book (arrives with that book lifted). The pile reorders by hold-and-drag (touch), drag (mouse) or arrow keys.
- **Stats** opens on *Year in numbers* laid out as a contents page; chapters: Pace, Rhythm, Genres, The shelf,
  Reading year. Periods: the last three years with data, plus all time where it makes sense.
- Today's pace sentence has week / month / year words under it (month by default).
- Muted text uses `#5F5547` on the wall for contrast; every screen and sheet passes an axe audit.

### 8.5 Library v2 and the Stats direction (29 Nov 2026)
**Library v2 (decided):**
- **Breadth = pages**, at one scale across the app.
- Finished books **wrap onto as many shelves as needed**, which is the workaround that keeps breadth = pages for a big year.
- Spine **height is free**, not data (yet).
- **Tap a spine to select it.** It lifts, a ribbon drops, and its details and actions show underneath as plain text with link-style actions, not a panel.
- Reading books **fill up from the bottom** as you read, with the % at the foot.
- A slim oak bookend separates reading from the list.
- Navigation is five evenly spaced small-caps words.

**Stats source:** the user's separate canvas *"BookApp: 10 reading analytics mock-ups"*, page *Bookshelf style*, has six screens:
- *Pace*: the year as a running page total against target, a volume a month, a pace sentence.
- *Rhythm*: the year on twelve shelves (a spine a day), weekday averages, streaks.
- *Genres*: the pile by genre with ratings, and months by genre.
- *Shelf*: every book finished, in order. Wider is longer and **taller is better loved**. Tap a spine for its card, plus length against days-to-finish.
- *Reading year*: each book as a bar from start to finish, with the List continuing dashed into the future.
- *Year in numbers*: a contents page of key figures compared with last year.

To reconcile when building:
1. One dataset (that canvas uses 34 books and a target of 40/day; these mock-ups use 23 and 30).
2. Spine colour = genre (first tag) everywhere, with a validated categorical palette.
3. Possibly height = rating for finished books app-wide.
4. Long screens: Stats opens on *Year in numbers* as a contents page, and each chapter is its own page.

### 8.4 Decision: the Shelf world (29 Nov 2026)
**Kept:** *The Shelf*. The **Library** opens onto books standing on oak shelves, read left to right
(finished → reading → list), and **the List is the pile** (books lying flat, top = next,
thickness = pages, drag to reorder). Both were described as "a big leap forward".

**Direction:** frame the whole app in this world (at least Today and Library): a warm wall
`#EAE0CD`, oak planks `#8A6240`/`#5E4029`, spines in forest `#2F4A36`, oak `#6B4A32`, slate green
`#3E5654`, moss `#5C7A4A`, rust `#8E3F22`, ochre `#B9822F`, plum `#5A3A3A` and cream `#D9CCB1`. Ink is
`#2A2119` and muted text `#76695A`. Type is Times New Roman with italics, small-caps section names, and
nav as small-caps words. No panels, tiles or coloured header bands. Each screen must read as **one
coherent whole** that fits the phone screen.

**Today: chosen C, *the month on a shelf*.** Headline "Eighteen pages, so far today, of thirty".
Each day of the month is a volume whose height is the pages read, with a dashed line at the target; today
fills in ochre and future days are outlines. Then a pace sentence, the current books lying flat as in the
pile, and "Log today's pages".

**Goals (v6 draft):** the active goal's books on their own shelf with a bookend and due date, a timeline
showing "you" against "should be here", a pace sentence, and other goals as little shelves.
**Stats (v6 draft):** period words (30 days · 2026 · all time), a headline sentence, months as volumes
against a target line, tags as clusters of spines (count = books) with a legend, and three key numbers.

The five Today options that were considered (mock-ups v5), all in the shelf world:
A *The desk* (reading books standing on the shelf + next three from the list) ·
B *The bookmark* (one tall spine, a ribbon that runs to thirty pages) ·
C *The month on a shelf* (each day a volume, height = pages, dashed line = target) ·
D *The week on a shelf* (seven labelled volumes) ·
E *The open book* (today and November printed on the open pages of the current book).

### 8.3 Layout concepts (mock-ups v4): leaving the panel frame
**Feedback (29 Nov 2026):** the panels and the frame borrowed from the yacht app (coloured header
band, a card overlapping it, a grid of number tiles) are the problem, not only the colours. v4
drops that frame entirely and tries three layouts that come from books themselves:

1. **The Book Page**: editorial, like a printed page. No boxes; numbers sit in sentences ("sixteen pages
   behind"), rules and a ❦ ornament divide sections, and the nav is words in small caps. The List is a
   table of contents with dotted leaders to page counts.
2. **The Shelf**: the Library as spines on oak shelves, read left to right (finished → reading → list),
   with spine width set by page count and reading books filling up as you go. The List is a pile of
   books lying flat: top is next, thickness = pages, drag to reorder.
3. **The Reading Journal**: dark and diary-like. Each day is a ruled entry, with a month calendar heat map
   (ochre = more pages) and a whole-year view with thin-line monthly charts instead of bars in boxes.

All three use darker greens, oak, ochre and rust. Two static screens each; the chosen one becomes the
full clickable prototype.

### 8.2 Warm directions (mock-ups v3)
Research into reading apps and current palettes found that the best-regarded reading apps (e.g. Literal)
look clean but personal. Warm palettes pair deep pine/forest or espresso with cream, moss and ochre,
on paper-like off-white surfaces with one deep accent, no gradients, and subtle grain for a material feel.

To stop it looking plasticky: paper grain overlay, sharp 2–3px corners, **no drop shadows**,
hairline rules, cream "paper" surfaces instead of pure white, and Times New Roman (with italics).

| Option | Header band | Page | Accent | Feel |
|---|---|---|---|---|
| **A Woodland** | Forest green `#2E4433` | Cream `#F4EEE2` | Forest `#3D5C42` + ochre `#D49B42` | Walk in autumn woods |
| **B Oak & Parchment** | Dark oak `#4A3326` | Parchment `#EFE6D6` | Moss `#4E6B3D` + amber `#C98B3C` | Old library desk |
| **C Reading Room** (dark) | Near-black green `#101611` | Deep green `#18201B` | Brass `#C9973F` | Library at night |

### 8.1 Mock-ups
Before any app code: static, phone-sized mock-ups of the key screens (Today, Books/Up next,
Goal detail, Stats) filled with realistic sample data, shown in **2–3 light-green palette
variants** side by side. You pick a direction, and the chosen colours, fonts and spacing then
become the design tokens used in M1.

**Mock-ups v1 (29 Nov 2026):** https://claude.ai/artifact/UGUcHGc47oPe9XcNfuW5zk is a clickable
design canvas, private to the owner. It holds three palettes of the same prototype: A Sage, B Mint,
C Pistachio. The sample data sets "today" to 29 Nov 2026.

**Mock-ups v2 (29 Nov 2026), same link:** a single full-screen prototype in darker Sage, with every
control working. That covers sign-in/out, log → finish → rate, editing/deleting books, adding
past reads, editing/deleting goals, week start, export/import and per-day targets.

---

## 9. Build plan (milestones)

Each milestone is committed and pushed separately, and this doc is updated as decisions change.

| M | Scope | Done when |
|---|---|---|
| **M0** | This strategy doc | Agreed (open questions answered) |
| **M0.5** | Mock-ups (§8.1–8.4) | Shelf world: Library, List and Today chosen; Goals and Stats drafts under review; next is a full clickable prototype |
| **M1** ✅ | Skeleton: PWA shell, tabs, shelf design system, local storage, export/import | Installs to home screen; empty states look right on a phone |
| **M2** ✅ | Books: add/edit/delete, statuses, look-up, the pile with drag + forecasts, log pages, finish flow | Can run a real reading list end to end |
| **M3** ✅ | Pace: daily target with overrides, Today, ahead/behind, streak | Numbers match §5 unit tests |
| **M4** ✅ | Goals: create/edit, pace, projections, states | Worked example in §5.2 reproduced exactly (unit test) |
| **M5** ✅ | Stats: contents + five chapters | Every chapter renders on a phone-sized screen; axe audit clean |
| **M6** ✅ (needs your Supabase project) | Account & sync, merge logic, setup guide | Two browsers stay in sync, including offline edits (tested against a stand-in server) |
| **M7** ⏳ | Deploy to GitHub Pages | Turn on Pages (README); live URL works on your phone |

Testing throughout: unit tests for the calculations and merging, plus automated phone-sized
browser screenshots of each screen.

---

## 10. Open questions (need your call)

1. ~~**Header colour.**~~ *Answered: light green (not navy). Exact shades to be decided in the mock-ups (§8.1).*
2. ~~**Accounts.**~~ *Answered: yes, a free Supabase account is fine.*
3. ~~**Genres.**~~ *Answered: tags you add yourself, several per book, with the app suggesting
   tags from the book look-up.*
4. **Ratings.** Out of 5 stars, and are half stars allowed?
5. **Goal progress.** If a book in a goal was already half-read before the goal started,
   should those earlier pages count toward the goal? (Default: yes, the goal is "finish
   these books".)
6. ~~**Daily target.**~~ *Answered: one number for every day, with day-by-day customisation.*
7. **Ahead/behind period on Today.** Month-to-date (default), week-to-date, or year-to-date?
