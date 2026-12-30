// Small screen helpers shared by every part of the app.
import { t } from './i18n.js';
import { flow } from './logic.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Text people read: escaped, and broken into lines the way a person would. Short words with a hyphen stay whole.
export const say = (v) => esc(flow(v)).replace(/[\p{L}\d]+-[\p{L}\d]+/gu, (w) => (w.length <= 12 ? `<span class="nb">${w}</span>` : w));
// Short facts in a row with dots between them. When they wrap, each stays whole and no dot is left hanging.
// `alert` comes first, in red.
export const facts = (list, alert = '') => `<span class="facts"><span>${alert ? `<i class="late">${esc(alert)}</i>` : ''}${list.filter(Boolean).map((x) => `<i>${say(x)}</i>`).join('')}</span></span>`;
export const remember = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } };
export const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function closeSheet() { $('#sheet').innerHTML = ''; document.body.classList.remove('locked'); if (overlayPaint) document.body.classList.add('locked'); }
export function openSheet(title, body, head = '') {
  $('#toast').classList.remove('show');
  $('#sheet').innerHTML = `<div class="backdrop" data-act="close"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheethead">${head ? `<div class="itemhead">${head}</div>` : `<h2>${esc(title)}</h2>`}<button class="iconbtn" data-act="close" aria-label="${t('close')}">×</button></div>${body}</div>`;
  document.body.classList.add('locked');
  return $('#sheet .sheet');
}

// A full-screen page over the app (shop mode, star missions). It repaints when data changes.
let overlayPaint = null, overlayDone = null;
export function openOverlay(className, paint, done) {
  closeOverlay();
  const box = document.createElement('div');
  box.id = 'full';
  box.className = className;
  document.body.append(box);
  overlayPaint = () => { const top = box.scrollTop; paint(box); box.scrollTop = top; };
  overlayDone = done || null;
  document.body.classList.add('locked');
  overlayPaint();
  return box;
}
export const paintOverlay = () => overlayPaint?.();
export function closeOverlay() {
  const done = overlayDone;
  overlayPaint = overlayDone = null;
  $('#full')?.remove();
  if (!$('#sheet')?.innerHTML) document.body.classList.remove('locked');
  done?.();
}

export function onSubmit(root, fn) {
  $('form', root).addEventListener('submit', (e) => { e.preventDefault(); fn(e.target); });
}
// Radio buttons drawn as chips.
export const choice = (name, options, on) => `<div class="chips">${options.map(([v, label, pic]) =>
  `<label class="chip radio ${v === on ? 'on' : ''}"><input type="radio" name="${name}" value="${esc(v)}" ${v === on ? 'checked' : ''}><span>${pic ? `<i class="em">${pic}</i>` : ''}${esc(label)}</span></label>`).join('')}</div>`;
// Some screen browsers cannot style a chip from the box inside it, so the chip itself is marked.
export function syncChips(root) {
  for (const chip of root.querySelectorAll('.chip.radio')) chip.classList.toggle('on', chip.querySelector('input').checked);
}
globalThis.document?.addEventListener('change', (e) => { const chips = e.target.closest?.('.chips'); if (chips) syncChips(chips); });

let toastTimer;
export function toast(msg, undo, label = t('undo')) {
  const box = $('#toast');
  box.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${label}</button>` : ''}`;
  box.classList.add('show');
  if (undo) $('button', box).onclick = () => { box.classList.remove('show'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 4500);
}

// Destructive buttons need a second tap.
export function armed(el) {
  if (el.dataset.armed) return true;
  el.dataset.armed = '1';
  el.textContent = t('tapAgain');
  return false;
}

export function confetti(marks = ['🎉', '✨', '⭐']) {
  if (reduceMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = Array.from({ length: 36 }, (_, i) =>
    `<span style="left:${Math.random() * 100}%;animation-delay:${Math.random() * 0.5}s;animation-duration:${1.4 + Math.random()}s">${marks[i % marks.length]}</span>`).join('');
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3200);
}

// A big clock: large digits with a small am or pm after them.
export function bigClock(text) {
  const mark = text.match(/\s?([ap]\.?m\.?|PG|TGH|PTG|MLM)/i);
  if (!mark) return esc(text);
  return `${esc(text.replace(mark[0], '').trim())}<small class="ampm">${esc(mark[1].toLowerCase())}</small>`;
}
