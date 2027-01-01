// Kitchen timers for the Family screen. They live on the device that started them, and ring while the app is open on it.
import { t, locale } from './i18n.js';
import { lineIcon } from './pictures.js';
import { $, esc, openSheet, closeSheet, remember, recall } from './ui.js';
import { point } from './swipe.js';

const KEY = 'homeos-timers';
const PRESETS = [3, 5, 10, 15, 30, 60];
const QUICK = [1, 5, 10, 30]; // one tap on the Timers page
const load = () => { try { return JSON.parse(recall(KEY) || '[]').filter((x) => x.ends > 0); } catch { return []; } };
const save = (list) => remember(KEY, list.length ? JSON.stringify(list) : null);
export const clockOf = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0');
};
const nameOf = (x) => x.name || t('minutes', { n: x.mins });

let sound = null, beat = 0;
// a browser only makes a noise if it was first allowed to by a tap, so this is set up when a timer starts
function wake() {
  try { sound ||= new (window.AudioContext || window.webkitAudioContext)(); sound.resume(); } catch { sound = null; }
}
function beep() {
  if (!sound) return;
  for (let i = 0; i < 3; i++) {
    const at = sound.currentTime + i * 0.25, o = sound.createOscillator(), g = sound.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.25, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    o.connect(g).connect(sound.destination);
    o.start(at);
    o.stop(at + 0.2);
  }
}

function start(mins, name) {
  wake();
  save([...load(), { id: Date.now().toString(36), mins, name, ends: Date.now() + mins * 60000 }]);
  paint();
}
const stop = (id) => { save(load().filter((x) => x.id !== id)); paint(); };

function newTimer() {
  const s = openSheet(t('timerNew'), `<form class="stack timers">
    <label>${t('timerFor')}<input name="name" maxlength="40" autocomplete="off" autocapitalize="sentences"></label>
    <div class="chips">${PRESETS.map((n) => `<button type="button" class="chip add" data-mins="${n}">${t('minutes', { n })}</button>`).join('')}</div>
    <label>${t('timerOther')}<input name="mins" inputmode="numeric" maxlength="3"></label>
    <button class="btn primary">${t('timerStart')}</button></form>`);
  const form = $('form', s);
  const go = (mins) => {
    if (!(mins > 0)) return;
    const name = form.elements.name.value.trim();
    closeSheet();
    start(Math.min(mins, 999), name);
  };
  s.querySelectorAll('[data-mins]').forEach((b) => { b.onclick = () => go(Number(b.dataset.mins)); });
  form.onsubmit = (e) => { e.preventDefault(); go(parseInt(form.elements.mins.value, 10)); };
}

// The Timers page: every timer counting down, and a plus button for another.
export function timersPage(box) {
  const list = load().sort((a, b) => a.ends - b.ends);
  const clock = (ms) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit' }).format(ms);
  const html = `<div class="wallhead"><h1>${t('timers')}</h1></div>
    <div class="timerquick">${QUICK.map((n) => `<button type="button" data-quick="${n}">${t('minutes', { n })}</button>`).join('')}</div>
    <div class="timerlist" data-keep>${list.map((x) => `<div class="timerrow" data-timer="${esc(x.id)}">
      <button type="button" class="timerdel">${lineIcon('Rubbish bin')}<span>${t('remove')}</span></button>
      <div class="timercard"><span class="words"><b>${esc(nameOf(x))}</b><small>${esc(t('timerEnds', { time: clock(x.ends) }))}</small></span>
        <b class="tleft" data-ends="${x.ends}"></b><span class="tbar"><i data-ends="${x.ends}" data-total="${x.mins * 60000}"></i></span></div></div>`).join('')
    || `<p class="card muted">${t('timerNone')}</p>`}</div>
    <button type="button" class="timerplus" aria-label="${t('timerNew')}">＋</button>
    <p class="muted small">${t('timerHint')}</p>`;
  // drawn again only when the list itself changes, so a row that was swiped open stays open
  if (box.lastHtml !== html) { box.innerHTML = html; box.lastHtml = html; }
  tick(box);
}
function tick(box) {
  box.querySelectorAll('.tleft').forEach((el) => {
    const ms = el.dataset.ends - Date.now();
    el.textContent = ms > 0 ? clockOf(ms) : t('timerDone');
  });
  box.querySelectorAll('.tbar i').forEach((el) => { el.style.width = Math.max(0, Math.min(100, ((el.dataset.ends - Date.now()) / el.dataset.total) * 100)) + '%'; });
}

// The pill showing the soonest timer on the other pages, the Timers page itself, and the ringing page.
function paint() {
  const list = load().sort((a, b) => a.ends - b.ends);
  const box = $('#page.pg-timers');
  if (box) timersPage(box);
  const next = list.find((x) => x.ends > Date.now()), done = list.filter((x) => x.ends <= Date.now());
  let pill = $('#timerpill');
  if (!next || box) pill?.remove();
  else {
    if (!pill) {
      pill = Object.assign(document.createElement('button'), { id: 'timerpill', type: 'button', onclick: () => $('#side [data-id="timers"]')?.click() });
      document.body.append(pill);
    }
    pill.textContent = '⏱ ' + clockOf(next.ends - Date.now());
  }
  let ring = $('#timerring');
  if (!done.length) { ring?.remove(); return; }
  const ids = done.map((x) => x.id).join();
  if (ring?.dataset.ids !== ids) {
    ring?.remove();
    ring = Object.assign(document.createElement('div'), { id: 'timerring' });
    ring.dataset.ids = ids;
    ring.setAttribute('role', 'alertdialog');
    ring.innerHTML = `<div><span class="pic">⏰</span><h2>${t('timerDone')}</h2><p>${done.map((x) => esc(nameOf(x))).join('<br>')}</p><button type="button" class="btn primary">${t('timerStop')}</button></div>`;
    ring.querySelector('button').onclick = () => { save(load().filter((x) => !ids.split(',').includes(x.id))); paint(); };
    document.body.append(ring);
  }
  // rings for five minutes at most, so a screen left alone falls quiet
  if (Date.now() - done.at(-1).ends < 300000 && beat++ % 2 === 0) beep();
}

// Swipe a timer to the left for Delete.
const OPEN = 140;
function swipes() {
  let drag = null;
  const place = (card, x, eased) => { card.style.transition = eased ? 'transform 0.2s ease-out' : 'none'; card.style.transform = x ? `translateX(${x}px)` : ''; card.dataset.x = x; };
  document.addEventListener('pointerdown', (e) => {
    const row = e.target.closest?.('.timerrow');
    document.querySelectorAll('.timerrow .timercard').forEach((c) => { if (!row?.contains(c)) place(c, 0, true); });
    const card = e.target.closest?.('.timercard');
    drag = card ? { card, from: point(e), base: Number(card.dataset.x) || 0, on: false } : null;
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = point(e), dx = p.x - drag.from.x;
    if (!drag.on) {
      if (Math.abs(p.y - drag.from.y) > 10 && Math.abs(p.y - drag.from.y) > Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 10) return;
      drag.on = true;
    }
    drag.x = Math.max(-OPEN - 30, Math.min(0, drag.base + dx));
    place(drag.card, drag.x);
  });
  const end = () => {
    if (drag?.on) place(drag.card, drag.x < -OPEN / 2 ? -OPEN : 0, true);
    drag = null;
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.timerplus')) return newTimer();
    const quick = e.target.closest?.('[data-quick]');
    if (quick) { wake(); return start(Number(quick.dataset.quick), ''); }
    const del = e.target.closest?.('.timerdel');
    if (del) stop(del.closest('.timerrow').dataset.timer);
  });
}

export function initTimers() {
  swipes();
  // anything that finished more than an hour ago, while the app was closed, is old news
  save(load().filter((x) => x.ends > Date.now() - 3600000));
  setInterval(paint, 1000);
  paint();
}
