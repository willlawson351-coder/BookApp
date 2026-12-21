// Me: account and sync, daily target with day-by-day overrides, week start, backup.
import { THEMES, getTheme, setTheme } from '../theme.js';
import { esc, toast, confirmSheet } from '../ui.js';
import { yearOf, monthName, daysInMonth, weekday, addDays, fmtLong } from '../dates.js';
import { dayTarget } from '../calc.js';
import { words, num } from '../words.js';
import { daySheet, importSheet } from '../sheets.js';

export const title = () => 'Me';

export function render(ctx) {
  const { lib, today, ui } = ctx;
  const s = lib.settings;
  const sync = ctx.sync;
  const nBooks = Object.keys(lib.books).length;

  // ---- account ----
  let account;
  if (!sync || !sync.configured) {
    account = `<p class="prose" style="font-size:17px">Your books are saved on this device.</p>
      <p class="hint">Syncing between devices needs a free Supabase project. The README in the code explains the ten-minute set-up; once it's done, sign in here.</p>`;
  } else if (sync.user) {
    account = `<div class="row"><span style="font-size:18px">${esc(sync.user.email || 'Signed in')}</span><button class="link small quiet" data-act="sign-out">Sign out</button></div>
      <p class="hint">${esc(sync.statusText())}</p>
      <div class="links mt-s"><button class="link small" data-act="sync-now">Sync now</button></div>`;
  } else {
    account = `<p class="hint">Sign in to keep your library in step across your phone and other devices. Works offline; changes sync when you're back online.</p>
      <form data-form="auth" class="mt-s" novalidate>
        <div class="field"><label for="auth-email">email</label><input class="input" id="auth-email" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="auth-pass">password</label><input class="input" id="auth-pass" name="password" type="password" autocomplete="current-password" minlength="6" required></div>
        <div class="error" data-auth-error hidden></div>
        <div class="links mt">
          <button class="btn" type="submit" name="mode" value="in">Sign in</button>
          <button class="btn ghost" type="submit" name="mode" value="up">Create account</button>
        </div>
      </form>
      ${sync.message ? `<p class="hint mt-s">${esc(sync.message)}</p>` : ''}`;
  }

  // ---- calendar ----
  const base = ui.calMonth || today.slice(0, 7);
  const [cy, cm] = base.split('-').map(Number);
  const first = `${base}-01`;
  const offset = (weekday(first) - s.weekStartsOn + 7) % 7;
  const n = daysInMonth(cy, cm);
  const heads = (s.weekStartsOn === 1 ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    .map((h) => `<span class="h" aria-hidden="true">${h}</span>`).join('');
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span></span>';
  let monthTotal = 0;
  for (let d = 1; d <= n; d++) {
    const ds = `${base}-${String(d).padStart(2, '0')}`;
    const t = dayTarget(s, ds);
    monthTotal += t;
    const over = s.targetOverrides[ds] !== undefined;
    cells += `<button class="${over ? 'over' : ''}${ds === today ? ' today' : ''}${ds < today ? ' past' : ''}" data-act="day-target" data-id="${ds}"
      aria-label="${esc(`${fmtLong(ds)}: ${t} pages${over ? ', customised' : ''}`)}"><span class="d">${d}</span><span class="t">${t}</span></button>`;
  }
  const prev = addDays(first, -1).slice(0, 7), next = addDays(`${base}-${String(n).padStart(2, '0')}`, 1).slice(0, 7);

  return `
  <header class="head">
    <div class="label">Me</div>
    <h1 class="h1">Settings</h1>
    <div class="sub">${nBooks ? `${num(nBooks)} ${nBooks === 1 ? 'book' : 'books'} in your library` : 'An empty library, for now'}</div>
  </header>

  <section class="pad mt"><div class="sc section-label">account</div>
    <div class="mt-s">${account}</div></section>

  <section class="pad mt-l"><div class="sc section-label">daily target</div>
    <p class="hint mt-s">Your usual pages a day. Change single days in the calendar below: a long train journey, a holiday, a day off.</p>
    <div class="stepper mt-s">
      <button class="sbtn" data-act="target" data-id="-5" aria-label="Five fewer pages">−5</button>
      <label class="visually-hidden" for="target-input">Pages a day</label>
      <input class="input" id="target-input" data-key="target" type="number" inputmode="numeric" min="0" max="2000" value="${s.dailyTarget}">
      <button class="sbtn" data-act="target" data-id="5" aria-label="Five more pages">+5</button>
    </div>
    <p class="hint mt-s" style="text-align:center">${s.dailyTarget ? `${esc(words(s.dailyTarget))} pages a day` : 'no daily target'}</p>
    <div class="diary"><span class="ribbon" aria-hidden="true"></span>
    <div class="row">
      <button class="cal-nav" data-act="cal" data-id="${prev}" aria-label="Previous month">‹</button>
      <span class="it" style="font-size:20px">${esc(monthName(cm - 1))} ${cy}</span>
      <button class="cal-nav" data-act="cal" data-id="${next}" aria-label="Next month">›</button>
    </div>
    <div class="hint" style="text-align:center">${num(monthTotal)} pages planned · tap a day to change it</div>
    <div class="cal mt-s">${heads}${cells}</div></div>
  </section>

  <section class="pad mt-l"><div class="sc section-label">week starts on</div>
    <div class="words mt-s" role="group" aria-label="Week starts on">
      <button class="word" data-act="week-start" data-id="1" aria-pressed="${s.weekStartsOn === 1}">monday</button>
      <button class="word" data-act="week-start" data-id="0" aria-pressed="${s.weekStartsOn === 0}">sunday</button>
    </div></section>

  <section class="pad mt-l"><div class="sc section-label">look</div>
    <div class="words mt-s" role="group" aria-label="Look">${THEMES.map(([k, l]) =>
      `<button class="word" data-act="theme" data-id="${k}" aria-pressed="${k === getTheme()}">${l}</button>`).join('')}</div>
    <p class="hint mt-s">${getTheme() === 'auto' ? 'Forest library when your phone is in dark mode, the warm wall otherwise. ' : ''}Set on this device only.</p></section>

  <section class="pad mt-l"><div class="sc section-label">backup</div>
    <p class="hint mt-s">A copy of your whole library as a file. It doesn't need the account.</p>
    <div class="links mt-s">
      <button class="link" data-act="export">Export a backup</button><span class="dot" aria-hidden="true">·</span>
      <button class="link" data-act="import">Import a backup</button>
    </div>
    <input type="file" accept="application/json,.json" data-import-file hidden>
  </section>

  <section class="pad mt-l"><div class="sc section-label">library</div>
    <div class="links mt-s">
      ${nBooks ? '' : '<button class="link" data-act="load-sample">Load sample books</button><span class="dot" aria-hidden="true">·</span>'}
      <button class="link danger small" data-act="clear-all">Remove everything</button>
    </div>
    <p class="hint mt">BookApp · works offline · ${navigator.onLine ? 'online' : 'offline now'}</p>
  </section>`;
}

export function mount(root, ctx) {
  const input = root.querySelector('#target-input');
  if (input) {
    input.addEventListener('change', () => {
      const v = Number(input.value);
      if (Number.isFinite(v) && v >= 0) ctx.store.setDailyTarget(v);
    });
  }
  const form = root.querySelector('form[data-form="auth"]');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = e.submitter && e.submitter.value === 'up' ? 'up' : 'in';
      const email = form.email.value.trim();
      const password = form.password.value;
      const err = form.querySelector('[data-auth-error]');
      err.hidden = true;
      if (!email || !password || password.length < 6) {
        err.textContent = 'Enter an email and a password of at least six characters.';
        err.hidden = false;
        return;
      }
      [...form.querySelectorAll('button')].forEach((b) => { b.disabled = true; });
      try {
        const msg = mode === 'up' ? await ctx.sync.signUp(email, password) : await ctx.sync.signIn(email, password);
        if (msg) toast(msg);
      } catch (ex) {
        err.textContent = ex.message || 'That didn’t work. Check your details and connection.';
        err.hidden = false;
      } finally {
        [...form.querySelectorAll('button')].forEach((b) => { b.disabled = false; });
        ctx.render();
      }
    });
  }
  const file = root.querySelector('[data-import-file]');
  if (file) {
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const text = await f.text();
      file.value = '';
      importSheet(ctx, text, f.name);
    });
  }
}

export const actions = {
  target(id, ctx) { ctx.store.setDailyTarget(Math.max(0, ctx.lib.settings.dailyTarget + Number(id))); },
  cal(id, ctx) { ctx.ui.calMonth = id; ctx.render(); },
  'day-target'(id, ctx) { daySheet(ctx, id); },
  'week-start'(id, ctx) { ctx.store.setWeekStart(Number(id)); },
  theme(id, ctx) { setTheme(id); ctx.render(); },
  export(id, ctx) {
    const blob = new Blob([ctx.store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bookapp-backup-${ctx.today}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Backup saved');
  },
  import(id, ctx, el) {
    const f = el.closest('main').querySelector('[data-import-file]');
    if (f) f.click();
  },
  async 'clear-all'(id, ctx) {
    const ok = await confirmSheet({
      title: 'Remove everything?',
      body: 'Every book, page logged and goal on this device goes. Export a backup first if you might want it back. If you are signed in, it is removed from your other devices too.',
      yes: 'Remove everything', danger: true,
    });
    if (ok) { ctx.store.clearAll(); toast('Library cleared'); }
  },
  async 'sign-out'(id, ctx) { await ctx.sync.signOut(); toast('Signed out. Your books stay on this device.'); ctx.render(); },
  async 'sync-now'(id, ctx) {
    try { await ctx.sync.syncNow(); toast('Synced'); } catch (e) { toast(e.message || 'Could not sync'); }
    ctx.render();
  },
};
