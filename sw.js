// Offline support: keep the app's own files cached so it opens with no connection.
// Same-origin files: served from the cache straight away and refreshed in the background.
// Everything else (book look-ups, covers, sync) goes to the network as normal.
const VERSION = 'bookapp-v13';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/calc.js', 'js/config.js', 'js/dates.js', 'js/lookup.js', 'js/parts.js', 'js/sample.js',
  'js/sheets.js', 'js/store.js', 'js/sync.js', 'js/ui.js', 'js/words.js', 'js/dictionary.js', 'js/wordsheets.js',
  'js/screens/today.js', 'js/screens/library.js', 'js/screens/pile.js', 'js/screens/goals.js',
  'js/screens/stats.js', 'js/screens/me.js', 'js/screens/wordbook.js', 'js/theme.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/supabase.js',
  'vendor/fonts/Newsreader-normal-latin.woff2', 'vendor/fonts/Newsreader-normal-latin-ext.woff2',
  'vendor/fonts/Newsreader-italic-latin.woff2', 'vendor/fonts/Newsreader-italic-latin-ext.woff2',
  'vendor/fonts/DMSans-normal-latin.woff2', 'vendor/fonts/DMSans-normal-latin-ext.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const key = req.mode === 'navigate' ? 'index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
      const fresh = fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fresh;
    }),
  );
});
