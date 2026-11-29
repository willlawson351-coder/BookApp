// Account sync with Supabase (STRATEGY §7.3). The device copy is always the one the app uses;
// when signed in it pulls on open/focus/online and pushes a moment after any change.
// Two devices' copies are merged record by record (newest edit wins, deletions travel as tombstones).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { merge, sameData } from './store.js';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.supabase && window.supabase.createClient) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the sync library'));
    document.head.appendChild(s);
  });
}

export function initSync(store, { onStatus = () => {} } = {}) {
  const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
  const api = {
    configured,
    user: null,
    message: '',
    lastSynced: null,
    syncing: false,
    statusText() {
      if (!navigator.onLine) return 'Offline. Changes are saved here and will sync when you’re back online.';
      if (api.syncing) return 'Syncing…';
      if (api.message) return api.message;
      if (api.lastSynced) return `Synced at ${api.lastSynced.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
      return 'Signed in.';
    },
    async signIn() { throw new Error('Sync is not set up.'); },
    async signUp() { throw new Error('Sync is not set up.'); },
    async signOut() {},
    async syncNow() {},
  };
  if (!configured) return api;

  let client = null;
  let timer = null;
  let again = false;

  const ready = loadScript('vendor/supabase.js').then(() => {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    client.auth.onAuthStateChange((_event, session) => {
      const was = api.user && api.user.id;
      api.user = session ? session.user : null;
      onStatus();
      if (api.user && api.user.id !== was) api.syncNow().catch(() => {});
    });
    return client.auth.getSession().then(({ data }) => {
      api.user = data.session ? data.session.user : null;
      onStatus();
      if (api.user) api.syncNow().catch(() => {});
    });
  }).catch((e) => { api.message = e.message; onStatus(); });

  api.signIn = async (email, password) => {
    await ready;
    if (!client) throw new Error('Sync is unavailable right now.');
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return 'Signed in. Syncing your library…';
  };

  api.signUp = async (email, password) => {
    await ready;
    if (!client) throw new Error('Sync is unavailable right now.');
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session) {
      api.message = 'Check your email to confirm the account, then sign in.';
      onStatus();
      return api.message;
    }
    return 'Account created. Your library is syncing.';
  };

  api.signOut = async () => {
    await ready;
    if (client) await client.auth.signOut();
    api.user = null;
    api.lastSynced = null;
    onStatus();
  };

  api.syncNow = async () => {
    await ready;
    if (!client || !api.user || !navigator.onLine) return;
    if (api.syncing) { again = true; return; }
    api.syncing = true;
    api.message = '';
    onStatus();
    try {
      const { data: row, error } = await client.from('libraries').select('data, updated_at').eq('user_id', api.user.id).maybeSingle();
      if (error) throw error;
      const local = store.get();
      const merged = row && row.data ? merge(local, row.data) : local;
      if (!sameData(merged, local)) store.adopt(merged, 'sync');
      if (!row || !sameData(merged, row.data)) {
        const { error: upErr } = await client.from('libraries').upsert({ user_id: api.user.id, data: merged, updated_at: new Date().toISOString() });
        if (upErr) throw upErr;
      }
      api.lastSynced = new Date();
    } catch (e) {
      api.message = `Couldn’t sync: ${e.message || e}. Your changes are safe on this device.`;
    } finally {
      api.syncing = false;
      onStatus();
      if (again) { again = false; api.syncNow().catch(() => {}); }
    }
  };

  store.subscribe((_lib, reason) => {
    if (reason === 'sync' || !api.user) return;
    clearTimeout(timer);
    timer = setTimeout(() => api.syncNow().catch(() => {}), 1500);
  });
  window.addEventListener('online', () => api.syncNow().catch(() => {}));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) api.syncNow().catch(() => {}); });
  return api;
}
