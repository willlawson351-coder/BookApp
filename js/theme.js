// The look: Warm wall, Forest library, or match the phone's light/dark setting.
// Kept on this device only (it isn't synced): each phone or computer can have its own.
const KEY = 'bookapp-theme';
const COLORS = { warm: '#EAE0CD', forest: '#1F2D25' };
const dark = globalThis.matchMedia ? globalThis.matchMedia('(prefers-color-scheme: dark)') : null;

export const THEMES = [['warm', 'Warm wall'], ['forest', 'Forest library'], ['auto', 'Match my phone']];

export function getTheme() {
  try { const t = localStorage.getItem(KEY); return t === 'forest' || t === 'auto' ? t : 'warm'; } catch { return 'warm'; }
}

/** The look in use now: 'auto' follows the phone. */
export function effectiveTheme(t = getTheme()) {
  return t === 'auto' ? (dark && dark.matches ? 'forest' : 'warm') : t;
}

export function applyTheme() {
  const eff = effectiveTheme();
  document.documentElement.dataset.theme = eff;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', COLORS[eff]);
}

export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch { /* private mode: applies for this visit only */ }
  applyTheme();
}

if (dark && dark.addEventListener) dark.addEventListener('change', () => { if (getTheme() === 'auto') applyTheme(); });
