// BookApp entry point: store, router, rendering and the actions every screen shares.
import { createStore } from './store.js';
import { applyTheme } from './theme.js';
import { today as todayFn } from './dates.js';
import { toast, openSheet, renderSheet, sheetIsOpen, closeSheet } from './ui.js';
import * as todayScreen from './screens/today.js';
import * as libraryScreen from './screens/library.js';
import * as pileScreen from './screens/pile.js';
import * as goalsScreen from './screens/goals.js';
import * as statsScreen from './screens/stats.js';
import * as meScreen from './screens/me.js';
import * as wordbookScreen from './screens/wordbook.js';
import * as sheets from './sheets.js';
import * as wordsheets from './wordsheets.js';
import { initSync } from './sync.js';

const SCREENS = {
  today: todayScreen, library: libraryScreen, pile: pileScreen,
  goals: goalsScreen, stats: statsScreen, me: meScreen, words: wordbookScreen,
};
const TAB_OF = { today: 'today', library: 'library', pile: 'library', words: 'library', goals: 'goals', stats: 'stats', me: 'me' };

applyTheme();
const store = createStore();
const main = document.getElementById('main');

// UI state that isn't part of the library (selection, toggles). Survives re-renders, not reloads.
const ui = {
  selected: null,        // library: the tapped spine
  showOlder: false,      // library: earlier years
  pacePeriod: 'month',   // today: week | month | year
  dayPicked: null,       // today: a tapped day on the month shelf
  statsYear: null,       // stats: year shown (null = this year), or 'all'
  genreMetric: 'books',  // stats/genres: books | pages
  shelfPicked: null,     // stats/shelf: tapped spine
  calMonth: null,        // me: month shown in the calendar
  lift: null,            // pile: book to lift on arrival
  wordSort: 'az',        // words: az | book | category | newest
  wordQuery: '',         // words: the search box
};

export const ctx = {
  store, ui,
  get lib() { return store.get(); },
  get today() { return todayFn(); },
  route: { name: 'today', params: [], query: {} },
  go(hash) { if (location.hash === hash) render(); else location.hash = hash; },
  render: () => render(),
  sync: null,
};

function parseRoute() {
  const h = (location.hash || '#/today').replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const name = SCREENS[parts[0]] ? parts[0] : 'today';
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { name, params: parts.slice(1).map(decodeURIComponent), query };
}

let lastRouteKey = '';
function render() {
  const route = parseRoute();
  ctx.route = route;
  const screen = SCREENS[route.name];
  const key = location.hash;
  const newPage = key !== lastRouteKey;
  lastRouteKey = key;
  const y = window.scrollY;
  try {
    main.innerHTML = screen.render(ctx);
    if (screen.mount) screen.mount(main, ctx);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="empty"><div class="h1">Something went wrong</div>
      <p class="prose">This page couldn't be drawn. Your books are safe on this device. <a href="#/today">Back to Today</a>.</p>
      <p class="hint">${String(err && err.message || err).replace(/[<>&]/g, '')}</p></div>`;
  }
  document.querySelectorAll('nav.tabs a').forEach((a) => {
    if (a.dataset.tab === TAB_OF[route.name]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${screen.title ? screen.title(ctx) : 'BookApp'} · BookApp`;
  if (newPage) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); } else window.scrollTo(0, y);
}

// ---------------------------------------------------------------------------
// Actions shared by every screen: data-act="name" data-id="…" on any element.
// ---------------------------------------------------------------------------
const actions = {
  'select'(id) {
    ui.selected = ui.selected === id ? null : id;
    render();
    // bring the selected book's details into view if they're below the fold
    const d = ui.selected && document.querySelector('[data-details]');
    if (d && d.getBoundingClientRect().bottom > window.innerHeight - 70) d.scrollIntoView({ block: 'end', behavior: 'smooth' });
  },
  'open-book'(id) { sheets.bookSheet(ctx, id); },
  'log'(id) { sheets.logSheet(ctx, id || null); },
  'add-book'() { sheets.addSheet(ctx); },
  'lookup'(id) { wordsheets.lookupSheet(ctx, { bookId: id || undefined }); },
  'open-word'(id) { wordsheets.wordSheet(ctx, id); },
  'rate'(id) { sheets.rateSheet(ctx, id); },
  'finish'(id) {
    const b = store.get().books[id];
    if (!b) return;
    store.finishBook(id, ctx.today);
    sheets.rateSheet(ctx, id, true);
  },
  'start'(id) {
    const b = store.get().books[id];
    if (!b) return;
    store.startReading(id, ctx.today);
    toast(`Started ${b.title}`);
  },
  'to-top'(id) { store.moveInList(id, 0); toast('Moved to the top of your list'); },
  'to-pile'(id) { ui.lift = id; ctx.go('#/pile' + (id ? `?lift=${encodeURIComponent(id)}` : '')); },
  'new-goal'() { sheets.goalSheet(ctx, null); },
  'edit-goal'(id) { sheets.goalSheet(ctx, id); },
  'load-sample'() { sheets.loadSample(ctx); },
};

function dispatch(el, e) {
  const act = el.dataset.act;
  const screen = SCREENS[ctx.route.name];
  const fn = (screen.actions && screen.actions[act]) || actions[act];
  if (!fn) return false;
  e.preventDefault();
  fn(el.dataset.id, ctx, el, e);
  return true;
}

main.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && main.contains(el)) dispatch(el, e);
});

// ---------------------------------------------------------------------------
store.subscribe(() => {
  render();
  if (sheetIsOpen()) renderSheet();
});
window.addEventListener('hashchange', () => { if (sheetIsOpen()) closeSheet(); render(); });
let rz;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(render, 150); });
// a new day while the app was open in the background
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();

try { ctx.sync = initSync(store, { onStatus: () => { if (ctx.route.name === 'me') render(); } }); } catch (e) { console.warn('Sync unavailable', e); }

if (navigator.serviceWorker && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker failed', e));
}

export { openSheet, toast };
