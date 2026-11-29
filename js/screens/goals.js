// Goals: a goal's books on their own shelf, a bookend with the due date, and where you are
// against where you should be (STRATEGY §5.2, §8.4).
import { esc } from '../ui.js';
import { fmtShort, fmtShortYear, yearOf, diffDays } from '../dates.js';
import { goalProgress, genreColor, genreOf } from '../calc.js';
import { spine, plank, wrapRows, spineSpace, shelfWidth, emptyShelf } from '../parts.js';
import { words, Words, num } from '../words.js';

export const title = () => 'Goals';

function order(lib, today) {
  const rank = (g) => (g.start <= today && today <= g.end ? 0 : g.start > today ? 1 : 2);
  return Object.values(lib.goals).sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.end.localeCompare(a.end) : a.start.localeCompare(b.start)));
}

export function render(ctx) {
  const { lib, today, route } = ctx;
  const goals = order(lib, today);
  if (!goals.length) {
    return `
    <header class="head">
      <div class="label">Goals</div>
      <h1 class="h1">No goals yet</h1>
      <div class="sub">Pick some books and a finish date; the app works out the pace.</div>
    </header>
    <div class="shelf">${emptyShelf(76)}</div>
    <p class="pad prose mt">"These four books in January" becomes pages a day, a book every so many days, and a line showing whether you're ahead.</p>
    <div class="pad mt"><button class="link" data-act="new-goal">+ New goal</button></div>`;
  }
  const focus = goals.find((g) => g.id === route.params[0]) || goals[0];
  const p = goalProgress(lib, focus, today);
  const y = yearOf(today);
  const active = goals.filter((g) => g.start <= today && today <= g.end).length;

  const bookNames = p.books.map((b) => b.title);
  const subBooks = bookNames.length <= 2 ? bookNames.join(' and ') : `${Words(bookNames.length)} books`;
  let html = `
  <header class="head">
    <div class="label">Goals · ${active} active</div>
    <h1 class="h1">${esc(keepDates(focus.name))}</h1>
    <div class="sub">${esc(subBooks || 'No books yet')} · ${esc(fmtShortYear(focus.start, y))} to ${esc(fmtShortYear(focus.end, y))}</div>
  </header>`;

  // goal shelf with a bookend + due date
  const width = shelfWidth() - 110;
  const rows = wrapRows(p.books, width, spineSpace);
  const dueText = p.state === 'upcoming' ? `starts in ${words(diffDays(today, focus.start))} ${diffDays(today, focus.start) === 1 ? 'day' : 'days'}`
    : p.daysLeft ? `${words(p.daysLeft)} ${p.daysLeft === 1 ? 'day' : 'days'} left` : 'finished';
  html += `<section class="shelf" aria-label="The goal shelf">
    <div class="shelf-label"><span class="sc">the goal shelf</span><span class="hint">${num(p.total)} pp · ${num(p.done)} read</span></div>
    ${(rows.length ? rows : [[]]).map((r, i) => `<div class="shelf-row" style="height:140px">
      ${r.map((b) => spine(lib, b, { act: 'open-book' })).join('')}
      ${i === rows.length - 1 || !rows.length ? `<div class="bookend" aria-hidden="true"></div>
      <div style="padding-left:8px;padding-bottom:6px;align-self:flex-end;flex-shrink:0">
        <div class="sc muted" style="font-size:14px">due</div>
        <div class="num-big">${esc(fmtShort(focus.end))}</div>
        <div class="hint">${esc(dueText)}</div>
      </div>` : ''}
    </div>${plank()}`).join('<div class="shelf-gap"></div>')}
  </section>`;

  // you vs should be here
  if (p.total) {
    const showShould = p.state !== 'upcoming' && p.state !== 'done';
    html += `<div class="pad mt" style="position:relative;height:64px" role="img" aria-label="${esc(`${num(p.done)} of ${num(p.total)} pages read; the plan says ${num(p.expected)} by now`)}">
      <div style="position:absolute;left:24px;right:24px;top:26px;height:1px;background:var(--ink)"></div>
      <div style="position:absolute;left:24px;top:24px;height:5px;width:calc((100% - 48px) * ${(p.donePct / 100).toFixed(4)});background:var(--green)"></div>
      ${showShould ? `<div style="position:absolute;top:16px;width:2px;height:22px;background:var(--rust);left:calc(24px + (100% - 48px) * ${(p.expectedPct / 100).toFixed(4)})"></div>
      <div class="hint" style="position:absolute;top:-4px;left:calc(24px + (100% - 48px) * ${(p.expectedPct / 100).toFixed(4)});transform:translateX(${edgeShift(p.expectedPct, 30)});white-space:nowrap;color:var(--rust)">should be here</div>` : ''}
      ${p.donePct > 16 || p.state === 'upcoming' ? `<div class="hint" style="position:absolute;top:38px;left:24px">${esc(fmtShort(focus.start))}</div>` : ''}
      ${p.state === 'upcoming' ? '' : `<div class="hint" style="position:absolute;top:38px;left:calc(24px + (100% - 48px) * ${(p.donePct / 100).toFixed(4)});transform:translateX(${edgeShift(p.donePct, 8)});color:var(--green)">you</div>`}
      <div class="hint" style="position:absolute;top:38px;right:24px">${esc(fmtShort(focus.end))}</div>
    </div>`;
  }

  html += `<p class="pad prose mt">${sentence(p, ctx)}</p>`;
  html += `<div class="pad mt-s links">
    <button class="link small" data-act="edit-goal" data-id="${esc(focus.id)}">Edit goal</button>
    <span class="dot" aria-hidden="true">·</span>
    <button class="link small danger" data-act="delete-goal" data-id="${esc(focus.id)}">Delete</button>
  </div>`;

  // other goals as little shelves
  const others = goals.filter((g) => g.id !== focus.id);
  html += `<hr class="rule"><div class="pad mt-s row"><span class="sc" style="font-size:15px">${others.length ? 'other goals' : 'more goals'}</span><button class="link small" data-act="new-goal">+ New goal</button></div>`;
  for (const g of others) {
    const q = goalProgress(lib, g, today);
    const mini = q.books.slice(0, 6).map((b) => `<span class="mini-spine" style="width:${Math.max(7, Math.round(b.pages / 40))}px;height:${30 + (b.pages % 14)}px;background-color:${spineColor(lib, b)}"></span>`).join('');
    let s;
    if (q.state === 'done') s = 'done · every book finished';
    else if (q.state === 'upcoming') s = `starts ${fmtShortYear(g.start, y)} · ${num(q.total)} pp · ${num(Math.ceil(q.planned))} a day · a book every ${q.every.toFixed(1)} days`;
    else if (q.state === 'missed') s = `ended ${fmtShortYear(g.end, y)} · ${num(q.remaining)} pages short`;
    else s = `${q.state === 'level' ? 'on plan' : `${num(Math.abs(Math.round(q.delta)))} ${q.state}`} · ${num(Math.ceil(q.needed))} a day to ${fmtShort(g.end)}`;
    html += `<a href="#/goals/${encodeURIComponent(g.id)}" style="display:flex;gap:14px;align-items:flex-end;padding:12px 24px 0 24px;text-decoration:none;color:inherit">
      <span style="width:64px;flex-shrink:0;border-bottom:3px solid var(--plank);height:46px;display:flex;align-items:flex-end;overflow:hidden" aria-hidden="true">${mini}</span>
      <span style="flex:1"><span class="it" style="font-size:19px;display:block">${esc(keepDates(g.name))}</span><span class="muted" style="font-size:14px">${esc(s)}</span></span>
    </a>`;
  }
  return html;
}

/** Centre a label on its mark, but keep it on screen near either end of the line. */
function edgeShift(pct, margin) {
  if (pct < margin) return '0';
  if (pct > 100 - margin) return '-100%';
  return '-50%';
}

/** Keep "1 Feb" together in goal names typed or saved before dates were unbreakable. */
function keepDates(text) {
  return String(text).replace(/(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/g, '$1\u00a0$2');
}

function spineColor(lib, b) {
  return genreColor(lib, genreOf(b)).bg;
}

function sentence(p, ctx) {
  const target = ctx.lib.settings.dailyTarget;
  const abs = Math.abs(Math.round(p.delta));
  const days = Math.abs(p.deltaDays);
  const dw = days < 0.75 ? 'about half a day' : days < 1.5 ? 'about a day' : `about ${words(Math.round(days))} days`;
  const y = yearOf(ctx.today);
  if (!p.books.length) return 'No books in this goal yet. <button class="link" data-act="edit-goal" data-id="' + esc(ctx.route.params[0] || '') + '">Add some</button>.';
  if (p.state === 'done') return `<span class="ahead">Done.</span> Every book on this shelf is finished.`;
  if (p.state === 'upcoming') {
    const cmp = target ? (p.planned > target ? ` That's ${words(Math.round(p.planned - target))} a day more than your usual ${words(target)}.` : ` That fits inside your usual ${words(target)} a day.`) : '';
    return `${Words(Math.ceil(p.planned))} pages a day will do it, a book every ${p.every.toFixed(1)} days.${cmp}`;
  }
  if (p.state === 'missed') return `<span class="behind">${Words(p.remaining)} pages short</span> when it ended. Edit the dates to carry it on.`;
  const head = p.state === 'level' ? `<span class="ahead">On plan.</span>`
    : p.state === 'ahead' ? `<span class="ahead">${esc(Words(abs))} pages ahead</span>, ${dw}.`
      : `<span class="behind">${esc(Words(abs))} pages behind</span>, ${dw}.`;
  const need = ` ${Words(Math.ceil(p.needed))} a day from here finishes on time`;
  const proj = p.projected ? `; at your recent ${words(Math.round(p.recent))} a day you'd finish on ${esc(fmtShortYear(p.projected, y))}.` : '.';
  return head + need + proj;
}

export const actions = {
  async 'delete-goal'(id, ctx) {
    const { confirmSheet, toast } = await import('../ui.js');
    const g = ctx.lib.goals[id];
    if (!g) return;
    if (await confirmSheet({ title: `Delete ${g.name}?`, body: 'The books stay in your library; only the goal goes.', yes: 'Delete goal', danger: true })) {
      const snap = ctx.store.snapshot();
      ctx.store.deleteGoal(id);
      toast('Goal deleted', { action: 'Undo', onAction: () => { ctx.store.restore(snap); ctx.go(`#/goals/${encodeURIComponent(id)}`); } });
      ctx.go('#/goals');
    }
  },
};
