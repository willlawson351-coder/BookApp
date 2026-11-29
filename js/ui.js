// Small UI helpers: escaping, toast, bottom sheets.

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastEl, toastTimer;
/** A short message; with { action, onAction } it carries a button (e.g. Undo) and stays a little longer. */
export function toast(msg, { action, onAction } = {}) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.toggle('has-action', !!action);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action;
    b.addEventListener('click', () => { toastEl.classList.remove('show'); clearTimeout(toastTimer); onAction(); });
    toastEl.appendChild(b);
  }
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), action ? 6000 : 2800);
}

// ---------------------------------------------------------------------------
// Bottom sheets. A sheet is { render(): html, mount?(el), onClose?() }.
// Only one is open at a time; opening another replaces it.
// ---------------------------------------------------------------------------
let current = null;
let scrim, panel, lastFocus;

function ensure() {
  if (panel) return;
  scrim = document.createElement('button');
  scrim.className = 'scrim';
  scrim.type = 'button';
  scrim.setAttribute('aria-label', 'Close');
  scrim.tabIndex = -1;
  scrim.hidden = true;
  scrim.addEventListener('click', () => closeSheet());
  panel = document.createElement('div');
  panel.className = 'sheet';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.hidden = true;
  document.body.append(scrim, panel);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) closeSheet();
  });
}

export function openSheet(sheet) {
  ensure();
  const replacing = !!current;
  if (current && current.onClose) current.onClose();
  current = sheet;
  if (!replacing) lastFocus = document.activeElement;
  scrim.hidden = false;
  panel.hidden = false;
  renderSheet();
  requestAnimationFrame(() => {
    scrim.classList.add('open');
    panel.classList.add('open');
  });
  const first = panel.querySelector('[autofocus]') || panel.querySelector('h2');
  if (first) { if (first.tagName === 'H2') first.tabIndex = -1; first.focus({ preventScroll: true }); }
}

export function renderSheet() {
  if (!current) return;
  const scroll = panel.scrollTop;
  const active = document.activeElement;
  const activeKey = active && panel.contains(active) ? active.getAttribute('data-key') : null;
  const caret = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  panel.innerHTML = '<div class="grab" aria-hidden="true"></div>' + current.render();
  const h = panel.querySelector('h2');
  if (h) { h.id = 'sheet-title'; panel.setAttribute('aria-labelledby', 'sheet-title'); }
  if (current.mount) current.mount(panel);
  panel.scrollTop = scroll;
  if (activeKey) {
    const el = panel.querySelector(`[data-key="${activeKey}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret && 'setSelectionRange' in el) { try { el.setSelectionRange(caret[0], caret[1]); } catch { /* not a text field */ } }
    }
  }
}

export function closeSheet() {
  if (!current) return;
  const s = current;
  current = null;
  if (s.onClose) s.onClose();
  scrim.classList.remove('open');
  panel.classList.remove('open');
  setTimeout(() => {
    if (current) return;
    scrim.hidden = true;
    panel.hidden = true;
    panel.innerHTML = '';
  }, 210);
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
}

export function sheetIsOpen() {
  return !!current;
}

/** A yes/no question in a sheet. Resolves true/false. */
export function confirmSheet({ title, body = '', yes = 'Yes', no = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet({
      render: () => `
        <h2>${esc(title)}</h2>
        ${body ? `<p class="prose muted" style="font-size:17px">${esc(body)}</p>` : ''}
        <div class="actions">
          <button class="btn wide" data-yes style="${danger ? 'background:var(--rust);border-color:var(--rust)' : ''}">${esc(yes)}</button>
          <button class="btn ghost wide" data-no>${esc(no)}</button>
        </div>`,
      mount(el) {
        el.querySelector('[data-yes]').onclick = () => { answered = true; closeSheet(); resolve(true); };
        el.querySelector('[data-no]').onclick = () => { answered = true; closeSheet(); resolve(false); };
      },
      onClose() { if (!answered) resolve(false); },
    });
  });
}
