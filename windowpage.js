// The page by the window, before the app: the light in it follows the real time of day, and two soft toys sit in it.
// It lies over the app while the app loads underneath. Whatever goes wrong here, it steps aside and the app is there.
// The picture itself is in windowscene.js, which is only fetched when this page is going to be shown.
import { t, locale } from './i18n.js';
import { remember, recall, reduceMotion } from './ui.js';
import { minuteOfDay, todayStr, TZ } from './logic.js';
import { sunFor, tintBar } from './daylight.js';

export const windowOn = () => recall('homeos-window') !== 'off';
// Back within five minutes of last having the app open: straight in, without the page.
const AWAY = 300000;
export const stillHere = () => remember('homeos-window-left', String(Date.now()));
// `stumbled`: the last time it was opened it never got going, so this once the app opens without it
export const windowDue = ({ on, left, now, stumbled }) => on && !stumbled && !(now >= left && now - left < AWAY);
export const greetKey = (hour) => (hour >= 5 && hour < 12 ? 'winMorning' : hour >= 12 && hour < 14 ? 'winNoon' : hour >= 14 && hour < 18.5 ? 'winAfternoon' : 'winEvening');

export function shouldOpenWindow() {
  const stumbled = recall('homeos-window-try') === '1';
  if (stumbled) remember('homeos-window-try', null);
  return windowDue({ on: windowOn(), left: Number(recall('homeos-window-left')) || 0, now: Date.now(), stumbled });
}

const rgb = (hex) => (/^#[0-9a-f]{6}/i.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : [0.97, 0.95, 0.93]);
let page = null; // { box, stop, scene, leaving }

export const windowOpen = () => !!page;
export function closeWindow() {
  if (!page) return;
  const { box, stop } = page;
  page = null;
  tintBar();
  remember('homeos-window-try', null);
  document.querySelector('#app')?.removeAttribute('inert');
  box.classList.add('away');
  setTimeout(() => { stop.abort(); box.remove(); }, 400);
}

// `play`: opened from Settings to show it off, so the sun can be moved by hand and a line says so
export async function openWindow({ play = false } = {}) {
  if (page) return;
  const box = document.createElement('div'), stop = new AbortController(), calm = reduceMotion();
  const mine = page = { box, stop, scene: null, leaving: false };
  box.id = 'windowpage';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'NUHomeOS');
  box.innerHTML = `<canvas aria-hidden="true"></canvas><i class="fade"></i><div class="words"><div><h1></h1><p><span class="day"></span>, <span class="at"></span></p></div>
    <div><button type="button"></button>${play ? '<p class="how"></p>' : ''}</div></div>`;
  const $ = (sel) => box.querySelector(sel);
  const now = new Date(), began = performance.now(), start = minuteOfDay(now) / 60 + now.getSeconds() / 3600;
  const hour = () => (start + (performance.now() - began) / 3600000) % 24;
  const sun = sunFor(todayStr(now)), day = [sun.rise / 60, sun.set / 60];
  const clock = new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
  let minute = -1;
  const words = (h) => {
    const m = Math.floor(h * 60 + 0.01) % 1440;
    if (m === minute) return;
    minute = m;
    $('h1').textContent = t(greetKey(h));
    $('.at').textContent = clock.format(new Date(m * 60000));
    box.classList.toggle('dusk', h < day[0] - 0.05 || h > day[1] - 0.25);
  };
  words(hour());
  $('.day').textContent = new Intl.DateTimeFormat(locale(), { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  $('button').textContent = t('winOpen');
  if (play) $('.how').textContent = t('winHow');
  const closeMine = () => { if (page === mine) closeWindow(); };
  $('button').onclick = () => {
    if (mine.leaving) return;
    mine.leaving = true;
    box.classList.add('leaving');
    if (!mine.scene || calm) return closeMine();
    mine.scene.leave(closeMine);
    setTimeout(() => { if (page === mine) tintBar(); }, 700); // as the curtain turns into the app's own colour
    setTimeout(closeMine, 2200); // the curtain is never what keeps anyone out
  };
  // the app underneath must not take these for a pull to reload or a swipe between pages
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) box.addEventListener(type, (e) => { e.stopPropagation(); if (type === 'touchmove' && e.cancelable) e.preventDefault(); }, { passive: false });
  document.querySelector('#app')?.setAttribute('inert', '');
  document.body.append(box);
  stillHere();
  remember('homeos-window-try', '1');
  try {
    const { createScene } = await import('./windowscene.js');
    if (page !== mine) return;
    const paper = rgb(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    const kept = Number(recall('homeos-window-sharp'));
    mine.scene = await createScene($('canvas'), {
      hour, day, paper, calm, play, signal: stop.signal, seen: words, failed: closeMine,
      // the picture melts into the phone's bar above it: the same colour in both
      top: (rgb) => { if (page !== mine || mine.leaving) return; const c = '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join(''); box.style.setProperty('--wall', c); tintBar(c, true); },
      sharp: Math.min(devicePixelRatio || 1, kept >= 0.6 && kept <= 2 ? kept : 1.6),
      touched: () => $('.how')?.classList.add('gone'),
      slower: (q) => remember('homeos-window-sharp', String(q)),
    });
    if (page !== mine) return;
    $('canvas').classList.add('on');
    setTimeout(() => { if (page === mine) remember('homeos-window-try', null); }, 3000);
  } catch (err) {
    if (page !== mine) return; // closed while it was still getting ready
    console.error('window', err);
    closeMine();
  }
}
