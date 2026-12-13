// End-to-end check in a phone-sized browser: node tests/e2e.cjs
// Needs Playwright (preinstalled in many CI images; otherwise `npm i -D playwright`).
// Serves the app itself, mocks Open Library, and fails on any console error.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const SHOTS = process.env.SHOTS || '';

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = path.join(ROOT, p === '/' ? 'index.html' : p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, () => resolve(server));
  });
}

const OPEN_LIBRARY = {
  docs: [
    { title: 'Piranesi', author_name: ['Susanna Clarke'], first_publish_year: 2020, number_of_pages_median: 272, cover_i: 1, isbn: ['9781635575637'], subject: ['Fantasy fiction', 'Fiction', 'Labyrinths'] },
    { title: 'Piranesi (Large Print)', author_name: ['Susanna Clarke'], first_publish_year: 2021, number_of_pages_median: 400, subject: ['Fiction'] },
  ],
};

let failures = 0;
function check(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else { failures++; console.log('  FAIL ' + msg); }
}

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, acceptDownloads: true });
  await context.route('https://openlibrary.org/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OPEN_LIBRARY) }));
  await context.route('https://covers.openlibrary.org/**', (route) => route.fulfill({ status: 404, body: '' }));
  // the dictionary: a definition for most words, no entry for "qwzxv", unreachable for "offline…"
  await context.route('https://api.dictionaryapi.dev/**', (route) => {
    const word = decodeURIComponent(route.request().url().split('/').pop());
    if (word.startsWith('offline')) return route.abort('internetdisconnected');
    if (word === 'qwzxv') return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ title: 'No Definitions Found' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ word, phonetic: '/sjuːˈsʌɹəs/', meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: `A test meaning of ${word}.` }, { definition: 'A second sense.' }] }] }]) });
  });
  const page = await context.newPage();
  const errors = [];
  // a missing cover image is expected (mocked as 404); anything else is a real error
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  // a missing cover and a word the dictionary doesn't have are expected 404s
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('covers.openlibrary.org') && !r.url().includes('api.dictionaryapi.dev')) errors.push(`${r.status()} ${r.url()}`); });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
  const sheet = page.locator('.sheet.open');
  const closeToast = () => page.waitForTimeout(150);

  console.log('Empty library');
  await page.goto(base + '#/today');
  check(await page.getByRole('heading', { name: 'An empty desk' }).isVisible(), 'Today shows the empty desk');
  check(await page.getByRole('button', { name: 'Look up a word' }).isVisible(), 'the dictionary is there before any books');
  await page.getByRole('link', { name: 'Your words ›' }).click();
  check(await page.getByRole('heading', { name: 'No words yet' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'an empty word book explains itself');
  await page.goto(base + '#/library');
  check(await page.getByRole('link', { name: 'Your words ›' }).isVisible(), 'empty Library links to your words');
  await page.goto(base + '#/today');

  console.log('Add a book with the look-up');
  await page.getByRole('button', { name: 'Add a book' }).first().click();
  await sheet.getByLabel('look up by title or ISBN').fill('piranesi');
  await sheet.getByRole('button', { name: 'Look up' }).click();
  await sheet.locator('.result').first().click();
  check(await sheet.getByLabel('title', { exact: true }).inputValue() === 'Piranesi', 'look-up fills the title');
  check(await sheet.getByLabel('pages', { exact: true }).inputValue() === '272', 'look-up fills the pages');
  check(await sheet.locator('.chip[aria-pressed="true"]', { hasText: 'Fantasy' }).count() === 1, 'look-up suggests and ticks the Fantasy tag');
  await shot('e2e-add');
  await sheet.getByRole('button', { name: 'Add to my list' }).click();
  await closeToast();

  console.log('Add two more by hand');
  for (const [t, p, tag] of [['The Wager', 352, 'History'], ['Babel', 545, 'Fantasy']]) {
    await page.goto(base + '#/library');
    await page.getByRole('button', { name: '+ Add' }).click();
    await sheet.getByLabel('title', { exact: true }).fill(t);
    await sheet.getByLabel('pages', { exact: true }).fill(String(p));
    await sheet.getByLabel('New tag').fill(tag);
    await sheet.getByRole('button', { name: 'Add tag' }).click();
    await sheet.getByRole('button', { name: 'Add to my list' }).click();
    await closeToast();
  }
  check(await page.locator('.spine').count() === 3, 'three spines on the shelf');

  console.log('Library: select a spine, start reading');
  await page.locator('.spine', { hasText: 'Piranesi' }).click();
  check(await page.locator('.spine[aria-pressed="true"] .ribbon').count() === 1, 'the selected spine gets a ribbon');
  check(await page.getByRole('button', { name: 'Reorder in the pile' }).isVisible(), 'list book offers Reorder in the pile');
  await page.getByRole('button', { name: 'Start reading' }).click();
  await closeToast();
  check(await page.locator('.spine', { hasText: 'Piranesi' }).locator('.foot').innerText() === '0%', 'reading book shows 0% at its foot');

  console.log('Log pages from Today');
  await page.goto(base + '#/today');
  await page.getByRole('button', { name: "Log today's pages" }).click();
  await sheet.getByLabel('Pages read').fill('40');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await closeToast();
  check(await page.getByRole('heading', { name: 'Forty pages' }).isVisible(), 'Today headline reads "Forty pages"');
  check(await page.locator('.streak-btn .stove .st-flame').count() > 0, 'the stove is lit after reading today');
  check((await page.locator('.streak-btn .n b').innerText()) === '1', 'the number beside the stove reads 1');
  await page.locator('.streak-btn').click();
  check(await sheet.getByRole('heading', { name: 'One day running' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'tapping the fire opens the streak page');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await shot('e2e-today');

  console.log('The pile: link, lift, drag and keys');
  await page.goto(base + '#/library');
  await page.getByRole('link', { name: 'list ›' }).click();
  await page.locator('#pile').waitFor();
  check(page.url().endsWith('#/pile'), '"list ›" opens the pile');
  const order = async () => page.locator('.pile-item .cover span:last-child').allInnerTexts();
  check(JSON.stringify(await order()) === JSON.stringify(['The Wager', 'Babel']), 'pile order starts Wager, Babel');
  const items = page.locator('.pile-item');
  const a = await items.nth(1).boundingBox();
  const b = await items.nth(0).boundingBox();
  await page.mouse.move(a.x + 120, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 120, a.y + a.height / 2 - 10, { steps: 3 });
  await page.mouse.move(b.x + 120, b.y + 4, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  check(JSON.stringify(await order()) === JSON.stringify(['Babel', 'The Wager']), 'dragging Babel up puts it first');
  await page.locator('.pile-item .flat').nth(0).focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  check(JSON.stringify(await order()) === JSON.stringify(['The Wager', 'Babel']), 'arrow key moves a book down');
  await page.goto(base + '#/library');
  await page.locator('.spine', { hasText: 'Babel' }).click();
  await page.getByRole('button', { name: 'Reorder in the pile' }).click();
  check(await page.locator('.pile-item.lifted', { hasText: 'Babel' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'Reorder in the pile arrives with the book lifted');
  await shot('e2e-pile');

  console.log('Finish and rate');
  await page.goto(base + '#/library');
  await page.locator('.spine', { hasText: 'Piranesi' }).click();
  await page.getByRole('button', { name: 'Finished it' }).click();
  await sheet.getByRole('button', { name: '4 stars' }).click();
  await sheet.getByRole('button', { name: 'Save rating' }).click();
  await closeToast();
  check(await page.locator('section[aria-label^="Finished in"] .spine', { hasText: 'Piranesi' }).count() === 1, 'finished book stands on the finished shelf');

  console.log('Goals');
  await page.goto(base + '#/goals');
  await page.getByRole('button', { name: '+ New goal' }).click();
  await sheet.getByLabel('name', { exact: true }).fill('Winter reading');
  await sheet.locator('label.check', { hasText: 'The Wager' }).locator('input').check();
  await sheet.locator('label.check', { hasText: 'Babel' }).locator('input').check();
  check(await sheet.locator('.preview .big').first().isVisible(), 'goal preview shows pages a day');
  await sheet.getByRole('button', { name: 'Create goal' }).click();
  await closeToast();
  check(await page.getByRole('heading', { name: 'Winter reading' }).isVisible(), 'goal page opens on the new goal');
  check((await page.locator('.shelf .spine').count()) === 2, 'the goal shelf holds two books');
  await shot('e2e-goal');

  console.log('Stats chapters');
  for (const ch of ['', 'pace', 'rhythm', 'genres', 'shelf', 'year']) {
    await page.goto(base + '#/stats' + (ch ? '/' + ch : ''));
    check(await page.locator('h1').count() === 1 && !(await page.getByText('Something went wrong').count()), `stats ${ch || 'contents'} renders`);
  }

  console.log('Me: target, day override, backup');
  await page.goto(base + '#/me');
  await page.getByRole('button', { name: 'Five more pages' }).click();
  check(await page.locator('#target-input').inputValue() === '35', 'target goes up by five');
  await page.locator('.cal button').nth(5).click();
  await sheet.getByRole('button', { name: 'a day off' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await closeToast();
  check(await page.locator('.cal button.over').count() === 1, 'a customised day is marked');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export a backup' }).click()]);
  const file = await download.path();
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(Object.keys(backup.library.books).length === 3, 'backup holds the three books');
  await page.locator('[data-import-file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await sheet.getByRole('button', { name: 'Merge with this library' }).click();
  await closeToast();
  check(await page.getByText('3 books in your library').isVisible(), 'merging the same backup adds nothing twice');

  console.log('Persistence and offline');
  await page.reload();
  check(await page.getByText('3 books in your library').isVisible(), 'library survives a reload');
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller !== null, null, { timeout: 5000 }).catch(() => {});
  await page.reload();
  await context.setOffline(true);
  await page.goto(base + '#/library');
  check(await page.getByRole('heading', { name: 'Your shelves' }).isVisible(), 'opens offline from the service worker');
  await context.setOffline(false);

  console.log('Undo a delete');
  await page.goto(base + '#/library');
  const wager = page.locator('.spine', { hasText: 'The Wager' });
  if ((await wager.getAttribute('aria-pressed')) !== 'true') await wager.click();
  await page.getByRole('button', { name: 'Details' }).click();
  check(await sheet.locator('.book-cover').waitFor({ timeout: 3000 }).then(() => true, () => false), 'book details show a cover');
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Delete book' }).click();
  await page.waitForTimeout(250);
  check(await page.locator('.spine', { hasText: 'The Wager' }).count() === 0, 'deleting takes the book off the shelf');
  await page.locator('.toast-action').click();
  await page.waitForTimeout(150);
  check(await page.locator('.spine', { hasText: 'The Wager' }).count() === 1, 'Undo puts it back');

  console.log('Dictionary: look up and keep a word');
  await page.goto(base + '#/library');
  await page.locator('.spine', { hasText: 'Babel' }).click();
  await page.getByRole('button', { name: 'Start reading' }).click();
  await closeToast();
  await page.goto(base + '#/today');
  await page.getByRole('button', { name: 'Look up a word' }).click();
  await sheet.getByLabel('Word', { exact: true }).fill('Susurrus');
  await sheet.getByLabel('Word', { exact: true }).press('Enter');
  check(await sheet.getByText('A test meaning of susurrus.').waitFor({ timeout: 3000 }).then(() => true, () => false), 'the definition shows in the sheet');
  check(await sheet.locator('.chip[aria-pressed="true"]', { hasText: 'Babel' }).count() === 1, 'the book on the desk is picked for you');
  check(await sheet.locator('.chip.suggest', { hasText: 'sound' }).count() === 1, 'starter categories are offered');
  await sheet.locator('.chip', { hasText: 'sound' }).click();
  await shot('e2e-lookup');
  await sheet.getByRole('button', { name: 'Keep this word' }).click();
  check((await page.locator('.toast').innerText()).includes('Kept “susurrus” with Babel'), 'keeping says which book it is with');
  await closeToast();

  console.log('Dictionary: no entry, and offline');
  await page.getByRole('button', { name: 'Look up a word' }).click();
  await sheet.getByLabel('Word', { exact: true }).fill('qwzxv');
  await sheet.getByRole('button', { name: 'Look up' }).click();
  check(await sheet.getByText('No entry for “qwzxv”').waitFor({ timeout: 3000 }).then(() => true, () => false), 'a word the dictionary lacks says so');
  await sheet.getByLabel('Word', { exact: true }).fill('offlineword');
  await sheet.getByRole('button', { name: 'Look up' }).click();
  check(await sheet.getByText("Couldn't reach the dictionary").waitFor({ timeout: 3000 }).then(() => true, () => false), 'an unreachable dictionary says so');
  await sheet.getByRole('button', { name: 'no book' }).click();
  await sheet.getByRole('button', { name: 'Keep this word' }).click();
  await closeToast();

  console.log('Dictionary: the word book');
  await page.goto(base + '#/library');
  await page.getByRole('link', { name: 'words ›' }).click();
  check(await page.getByRole('heading', { name: 'Two words' }).waitFor({ timeout: 3000 }).then(() => true, () => false), '"words ›" opens the word book');
  const sus = page.locator('.wentry', { hasText: 'susurrus' });
  check((await sus.innerText()).includes('Babel') && (await sus.innerText()).includes('sound'), 'an entry shows its book and category');
  check((await page.locator('.wentry', { hasText: 'offlineword' }).innerText()).includes('No meaning saved yet'), 'a word kept offline waits for its meaning');
  await page.getByRole('button', { name: 'by category' }).click();
  check(await page.locator('.contents .leader', { hasText: 'sound' }).count() === 1 && await page.locator('.contents .leader', { hasText: 'not filed yet' }).count() === 1, 'by category opens on a contents page');
  await page.getByRole('button', { name: 'rename' }).click();
  await sheet.getByLabel('new name').fill('noises');
  await sheet.getByRole('button', { name: 'Rename' }).click();
  await closeToast();
  check(await page.getByRole('heading', { name: 'noises' }).isVisible(), 'renaming a category renames its heading');
  await page.getByRole('button', { name: 'by book' }).click();
  check(await page.getByRole('heading', { name: 'Babel' }).isVisible() && await page.getByRole('heading', { name: 'no book' }).isVisible(), 'by book groups under each book');
  await page.getByLabel('Search your words, or look up a new one').fill('sus');
  check(await page.locator('.wentry').count() === 1, 'search narrows the list as you type');
  await page.getByLabel('Search your words, or look up a new one').fill('xyz');
  check(await page.getByText('No word you\'ve kept matches “xyz”.').isVisible(), 'search with no match says so');
  await page.getByLabel('Search your words, or look up a new one').fill('');
  await shot('e2e-words');

  console.log('Dictionary: one word');
  await page.locator('.wentry', { hasText: 'offlineword' }).click();
  await sheet.getByRole('button', { name: 'Look it up now' }).click();
  check(await sheet.getByText('Still no meaning').waitFor({ timeout: 3000 }).then(() => true, () => false), 'still unreachable: the word waits for its meaning');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.locator('.wentry', { hasText: 'susurrus' }).click();
  check(await sheet.getByRole('heading', { name: 'susurrus' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'tapping a word opens its page');
  await sheet.getByRole('button', { name: 'Met it in another book' }).click();
  await sheet.getByLabel('Book').selectOption({ label: 'Piranesi' });
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  check(await sheet.locator('.met').count() === 2, 'a word can be met in two books');
  await sheet.getByRole('button', { name: 'new', exact: true }).click();
  await sheet.getByLabel('New category').fill('The Sea');
  await sheet.getByLabel('New category').press('Enter');
  check(await sheet.locator('.chip[aria-pressed="true"]', { hasText: 'The Sea' }).count() === 1, 'a new category is made and chosen');
  await shot('e2e-word');
  await sheet.getByRole('button', { name: 'Remove from your words' }).click();
  await page.waitForTimeout(250);
  check(await page.locator('.wentry', { hasText: 'susurrus' }).count() === 0, 'removing a word takes it out');
  await page.locator('.toast-action').click();
  await page.waitForTimeout(150);
  // listed by book, a word met in two books shows under each
  check(await page.locator('.wentry', { hasText: 'susurrus' }).count() === 2, 'Undo puts the word back');
  await page.reload();
  check(await page.locator('.wentry', { hasText: 'The Sea' }).count() === 1, 'words survive a reload');

  console.log('Dictionary: in a book\'s details');
  await page.goto(base + '#/library');
  await page.locator('.spine', { hasText: 'Babel' }).click();
  await page.getByRole('button', { name: 'Details' }).click();
  check(await sheet.locator('.word-row', { hasText: 'susurrus' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'a book lists the words kept from it');
  await sheet.locator('.word-row', { hasText: 'susurrus' }).click();
  check(await sheet.getByRole('heading', { name: 'susurrus' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'and opens a word from there');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  console.log('Sample books');
  await page.goto(base + '#/me');
  await page.getByRole('button', { name: 'Remove everything' }).click();
  await sheet.getByRole('button', { name: 'Remove everything' }).click();
  await page.goto(base + '#/today');
  await page.getByRole('button', { name: 'Try it with sample books' }).click();
  await closeToast();
  check(await page.locator('.vol').count() >= 28, 'Today shows a volume for each day of the month');
  for (const r of ['today', 'library', 'pile', 'words', 'goals', 'stats', 'stats/pace', 'stats/rhythm', 'stats/genres', 'stats/shelf', 'stats/year', 'me']) {
    await page.goto(base + '#/' + r);
    await page.waitForTimeout(80);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(!overflow, `${r}: nothing spills sideways`);
    await shot('sample-' + r.replace('/', '-'));
  }
  await page.goto(base + '#/words');
  for (const sort of ['by book', 'by category', 'newest', 'a to z']) {
    await page.getByRole('button', { name: sort }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(!overflow && await page.locator('.wentry').count() >= 12, `sample words ${sort}: every word listed, nothing spills sideways`);
  }

  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
