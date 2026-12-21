// Small DOM helpers: building elements, sheets, toasts, confirmations.
import { icon } from './icons.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const $ = (root, sel) => root.querySelector(sel);
export const $$ = (root, sel) => [...root.querySelectorAll(sel)];

export function bytes(n) {
  if (!n) return '0 MB';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function when(ts) {
  if (!ts) return 'Never';
  const d = new Date(ts);
  const now = new Date();
  const day = 86400000;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (ts >= startToday) return `Today, ${time}`;
  if (ts >= startToday - day) return `Yesterday, ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function speedText(r) {
  return `${Number(r.toFixed(2))}×`;
}

/* ---------- Toasts ---------- */

export function toast(message, { action, onAction, timeout = 4000, tone } = {}) {
  // An open sheet sits in the top layer, so the toast goes inside it.
  const container = document.querySelector('dialog[open]:not(.closing)') || document.body;
  let toastHost = container.querySelector(':scope > .toasts');
  if (!toastHost) {
    toastHost = h('<div class="toasts" role="status" aria-live="polite"></div>');
    container.append(toastHost);
  }
  const el = h(`<div class="toast ${tone ? `toast-${tone}` : ''}"><span>${esc(message)}</span>${action ? `<button class="toast-action">${esc(action)}</button>` : ''}</div>`);
  toastHost.append(el);
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  };
  if (action) {
    el.querySelector('.toast-action').addEventListener('click', () => { onAction && onAction(); close(); });
  }
  setTimeout(close, timeout);
  return close;
}

/* ---------- Sheets ---------- */

// A sheet slides up from the bottom on phones and sits centred on wide screens.
export function sheet({ title, body, wide = false, onClose, className = '' }) {
  const dlg = h(`<dialog class="sheet ${wide ? 'sheet-wide' : ''} ${className}">
    <div class="sheet-head"><h2 class="sheet-title">${esc(title)}</h2>
    <button class="icon-btn sheet-close" aria-label="Close">${icon('x')}</button></div>
    <div class="sheet-body"></div></dialog>`);
  const content = dlg.querySelector('.sheet-body');
  if (typeof body === 'string') content.innerHTML = body;
  else if (body) content.append(body);
  document.body.append(dlg);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    dlg.classList.add('closing');
    setTimeout(() => { dlg.close(); dlg.remove(); }, 160);
    onClose && onClose();
  };
  dlg.querySelector('.sheet-close').addEventListener('click', close);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.showModal();
  return { el: dlg, body: content, close };
}

export function confirmSheet({ title, message, confirm = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    let answered = false;
    const body = h(`<div class="confirm"><p class="confirm-msg">${esc(message)}</p>
      <div class="row-btns"><button class="btn" data-a="no">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-a="yes">${esc(confirm)}</button></div></div>`);
    const s = sheet({ title, body, onClose: () => { if (!answered) resolve(false); } });
    body.querySelector('[data-a=no]').addEventListener('click', () => { answered = true; resolve(false); s.close(); });
    body.querySelector('[data-a=yes]').addEventListener('click', () => { answered = true; resolve(true); s.close(); });
  });
}

export function promptSheet({ title, label, value = '', confirm = 'Save' }) {
  return new Promise((resolve) => {
    let answered = false;
    const body = h(`<form class="confirm"><label class="field"><span class="field-label">${esc(label)}</span>
      <input class="input" name="v" value="${esc(value)}" maxlength="80" autocomplete="off" required></label>
      <div class="row-btns"><button type="button" class="btn" data-a="no">Cancel</button>
      <button class="btn btn-primary" type="submit">${esc(confirm)}</button></div></form>`);
    const s = sheet({ title, body, onClose: () => { if (!answered) resolve(null); } });
    const input = body.querySelector('input');
    setTimeout(() => { input.focus(); input.select(); }, 50);
    body.querySelector('[data-a=no]').addEventListener('click', () => { answered = true; resolve(null); s.close(); });
    body.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      answered = true;
      resolve(v);
      s.close();
    });
  });
}

// A menu of actions in a sheet.
export function menuSheet(title, items) {
  const body = h('<div class="menu-list"></div>');
  const s = sheet({ title, body });
  for (const it of items) {
    if (!it) continue;
    const b = h(`<button class="menu-item ${it.danger ? 'danger' : ''}">${icon(it.icon)}<span>${esc(it.label)}</span>${it.hint ? `<span class="menu-hint">${esc(it.hint)}</span>` : ''}</button>`);
    b.addEventListener('click', () => { s.close(); setTimeout(() => it.run(), 170); });
    body.append(b);
  }
  return s;
}

/* ---------- Controls ---------- */

export function switchRow({ label, hint, checked, onChange }) {
  const id = 'sw' + Math.random().toString(36).slice(2, 8);
  const el = h(`<div class="set-row"><label class="set-label" for="${id}">${esc(label)}${hint ? `<span class="set-hint">${esc(hint)}</span>` : ''}</label>
    <input type="checkbox" role="switch" class="switch" id="${id}" ${checked ? 'checked' : ''}></div>`);
  el.querySelector('input').addEventListener('change', (e) => onChange(e.target.checked));
  return el;
}

export function segRow({ label, hint, options, value, onChange }) {
  const el = h(`<div class="set-row set-row-stack"><div class="set-label">${esc(label)}${hint ? `<span class="set-hint">${esc(hint)}</span>` : ''}</div>
    <div class="seg" role="radiogroup" aria-label="${esc(label)}"></div></div>`);
  const seg = el.querySelector('.seg');
  for (const [v, text] of options) {
    const b = h(`<button type="button" role="radio" class="seg-btn" aria-checked="${String(v) === String(value)}">${esc(text)}</button>`);
    b.addEventListener('click', () => {
      for (const x of seg.children) x.setAttribute('aria-checked', 'false');
      b.setAttribute('aria-checked', 'true');
      onChange(v);
    });
    seg.append(b);
  }
  return el;
}

export function sliderRow({ label, hint, min, max, step, value, format, onChange, onInput }) {
  const id = 'sl' + Math.random().toString(36).slice(2, 8);
  const el = h(`<div class="set-row set-row-stack"><div class="set-line"><label class="set-label" for="${id}">${esc(label)}${hint ? `<span class="set-hint">${esc(hint)}</span>` : ''}</label>
    <output class="set-value">${esc(format(value))}</output></div>
    <input type="range" class="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`);
  const input = el.querySelector('input');
  const out = el.querySelector('output');
  const paint = () => {
    const p = ((input.value - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${p}%`);
  };
  paint();
  input.addEventListener('input', () => { out.textContent = format(Number(input.value)); paint(); onInput && onInput(Number(input.value)); });
  input.addEventListener('change', () => onChange && onChange(Number(input.value)));
  return el;
}

export function paintRange(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
}
