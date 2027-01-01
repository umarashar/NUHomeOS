// Kitchen timers. They live on the device that started them, and ring while the app is open on it.
import { t } from './i18n.js';
import { $, esc, openSheet, remember, recall } from './ui.js';

const KEY = 'homeos-timers';
const PRESETS = [3, 5, 10, 15, 30, 60];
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

const rows = () => load().sort((a, b) => a.ends - b.ends).map((x) => `<li class="row"><span class="main"><span class="title">${esc(nameOf(x))}</span></span>
  <b class="tleft" data-ends="${x.ends}">${clockOf(x.ends - Date.now())}</b><button type="button" class="btn" data-stop="${esc(x.id)}">${t('timerStop')}</button></li>`).join('');

export function openTimers() {
  const s = openSheet(t('timers'), `<div class="stack timers"><ul class="card list" id="running"></ul>
    <form class="stack"><label>${t('timerFor')}<input name="name" maxlength="40" autocomplete="off" autocapitalize="sentences"></label>
    <div class="chips">${PRESETS.map((n) => `<button type="button" class="chip add" data-mins="${n}">${t('minutes', { n })}</button>`).join('')}</div>
    <label>${t('timerOther')}<input name="mins" inputmode="numeric" maxlength="3"></label>
    <button class="btn primary">${t('timerStart')}</button></form>
    <p class="muted small">${t('timerHint')}</p></div>`);
  const form = $('form', s);
  const go = (mins) => { if (mins > 0) { start(Math.min(mins, 999), form.elements.name.value.trim()); form.reset(); } };
  s.querySelectorAll('[data-mins]').forEach((b) => { b.onclick = () => go(Number(b.dataset.mins)); });
  form.onsubmit = (e) => { e.preventDefault(); go(parseInt(form.elements.mins.value, 10)); };
  paint();
}

// The pill showing the soonest timer on every page, the list in the sheet, and the ringing page.
function paint() {
  const list = load().sort((a, b) => a.ends - b.ends);
  const running = $('#running');
  if (running) {
    const html = rows();
    if (running.dataset.ids !== list.map((x) => x.id).join()) {
      running.dataset.ids = list.map((x) => x.id).join();
      running.innerHTML = html;
      running.querySelectorAll('[data-stop]').forEach((b) => { b.onclick = () => stop(b.dataset.stop); });
    }
    running.hidden = !list.length;
    running.querySelectorAll('[data-ends]').forEach((el) => { el.textContent = clockOf(el.dataset.ends - Date.now()); });
  }
  const next = list.find((x) => x.ends > Date.now()), done = list.filter((x) => x.ends <= Date.now());
  let pill = $('#timerpill');
  if (!next) pill?.remove();
  else {
    if (!pill) {
      pill = Object.assign(document.createElement('button'), { id: 'timerpill', type: 'button', onclick: openTimers });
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

export function initTimers() {
  // anything that finished more than an hour ago, while the app was closed, is old news
  save(load().filter((x) => x.ends > Date.now() - 3600000));
  setInterval(paint, 1000);
  paint();
}
