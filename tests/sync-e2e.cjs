// Two-device sync check with a stand-in for Supabase: node tests/sync-e2e.cjs
// Proves that edits on two devices merge, deletions carry across, and offline changes sync later.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = path.join(ROOT, p === '/' ? 'index.html' : p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, () => resolve(server));
  });
}

// The "cloud": one row per user, held here in Node.
const cloud = new Map();

const MOCK_SUPABASE = `
window.supabase = { createClient() {
  const listeners = [];
  const load = () => { try { return JSON.parse(localStorage.getItem('mock-session')); } catch { return null; } };
  const emit = (s) => listeners.forEach((cb) => cb(s ? 'SIGNED_IN' : 'SIGNED_OUT', s));
  return {
    auth: {
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      async getSession() { return { data: { session: load() } }; },
      async signInWithPassword({ email }) { const s = { user: { id: 'user-' + email, email } }; localStorage.setItem('mock-session', JSON.stringify(s)); emit(s); return { data: { session: s }, error: null }; },
      async signUp({ email }) { const s = { user: { id: 'user-' + email, email } }; localStorage.setItem('mock-session', JSON.stringify(s)); emit(s); return { data: { session: s }, error: null }; },
      async signOut() { localStorage.removeItem('mock-session'); emit(null); return { error: null }; },
    },
    from() {
      let uid = null;
      const q = {
        select() { return q; },
        eq(_c, v) { uid = v; return q; },
        async maybeSingle() { if (!navigator.onLine) return { data: null, error: { message: 'offline' } }; return { data: await window.__cloudGet(uid), error: null }; },
        async upsert(row) { if (!navigator.onLine) return { error: { message: 'offline' } }; await window.__cloudPut(row); return { error: null }; },
      };
      return q;
    },
  };
} };`;

let failures = 0;
const check = (c, m) => { if (c) console.log('  ok  ' + m); else { failures++; console.log('  FAIL ' + m); } };

async function device(browser, base, name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL = 'https://example.supabase.co'; export const SUPABASE_ANON_KEY = 'test';" }));
  await context.route('**/vendor/supabase.js', (r) => r.fulfill({ contentType: 'text/javascript', body: MOCK_SUPABASE }));
  await context.exposeFunction('__cloudGet', (uid) => (cloud.has(uid) ? JSON.parse(JSON.stringify(cloud.get(uid))) : null));
  await context.exposeFunction('__cloudPut', (row) => { cloud.set(row.user_id, { data: row.data, updated_at: row.updated_at }); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  // keep the service worker out of it so the routes above always apply
  await context.addInitScript(() => { Object.defineProperty(navigator, 'serviceWorker', { value: undefined }); });
  await page.goto(base + '#/me');
  return { context, page, errors };
}

async function signIn(page) {
  await page.goto(page.url().split('#')[0] + '#/me');
  await page.getByLabel('email').fill('reader@example.com');
  await page.getByLabel('password').fill('secret123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
}

async function addBook(page, title, pages) {
  await page.goto(page.url().split('#')[0] + '#/library');
  await page.locator('[data-act="add-book"]').first().click();
  const sheet = page.locator('.sheet.open');
  await sheet.getByLabel('title', { exact: true }).fill(title);
  await sheet.getByLabel('pages', { exact: true }).fill(String(pages));
  await sheet.getByRole('button', { name: 'Add to my list' }).click();
  await page.waitForTimeout(100);
}

const books = (page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('bookapp:library:v1') || '{"books":{}}').books).map((b) => b.title).sort());
const syncNow = async (page) => {
  await page.goto(page.url().split('#')[0] + '#/me');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await page.waitForTimeout(300);
};

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const phone = await device(browser, base, 'phone');
  const laptop = await device(browser, base, 'laptop');

  console.log('Sign in on both devices');
  await addBook(phone.page, 'Piranesi', 272);
  await signIn(phone.page);
  await phone.page.waitForTimeout(400);
  check(cloud.size === 1, 'the phone uploads its library on sign-in');
  await signIn(laptop.page);
  await laptop.page.waitForTimeout(400);
  check(JSON.stringify(await books(laptop.page)) === JSON.stringify(['Piranesi']), 'the laptop downloads it');

  console.log('Edits on both sides merge');
  await addBook(laptop.page, 'Babel', 545);
  await laptop.page.waitForTimeout(1900); // auto-push after a change
  await addBook(phone.page, 'The Wager', 352);
  await phone.page.waitForTimeout(1900);
  await syncNow(laptop.page);
  const want = JSON.stringify(['Babel', 'Piranesi', 'The Wager']);
  check(JSON.stringify(await books(phone.page)) === want, 'the phone has all three');
  check(JSON.stringify(await books(laptop.page)) === want, 'the laptop has all three');

  console.log('Deleting on one device removes it everywhere');
  await laptop.page.goto(base + '#/library');
  const babel = laptop.page.locator('.spine', { hasText: 'Babel' });
  if ((await babel.getAttribute('aria-pressed')) !== 'true') await babel.click(); // a just-added book is already selected
  await laptop.page.getByRole('button', { name: 'Details' }).click();
  await laptop.page.locator('.sheet.open').getByRole('button', { name: 'Delete' }).click();
  await laptop.page.locator('.sheet.open').getByRole('button', { name: 'Delete book' }).click();
  await laptop.page.waitForTimeout(1900);
  await syncNow(phone.page);
  check(!(await books(phone.page)).includes('Babel'), 'the phone loses the deleted book too');

  console.log('Offline changes sync later');
  await phone.context.setOffline(true);
  await addBook(phone.page, 'Circe', 393);
  await phone.page.waitForTimeout(1900);
  check(!JSON.stringify(cloud.get('user-reader@example.com').data).includes('Circe'), 'nothing uploads while offline');
  await phone.context.setOffline(false);
  await phone.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await phone.page.waitForTimeout(500);
  check(JSON.stringify(cloud.get('user-reader@example.com').data).includes('Circe'), 'it uploads once back online');
  await syncNow(laptop.page);
  check((await books(laptop.page)).includes('Circe'), 'and reaches the laptop');

  console.log('Sign out keeps the books on the device');
  await laptop.page.goto(base + '#/me');
  await laptop.page.getByRole('button', { name: 'Sign out' }).click();
  await laptop.page.getByRole('button', { name: 'Sign in' }).waitFor();
  check((await books(laptop.page)).length === 3, 'books stay after signing out');

  const errors = [...phone.errors, ...laptop.errors];
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll sync checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
