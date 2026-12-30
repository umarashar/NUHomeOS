// Prayer times on every screen, and the azan on the family screen.
import { t, locale } from './i18n.js';
import { $, esc, remember, recall, openSheet, bigClock } from './ui.js';
import * as L from './logic.js';
import { FIVE, NAMES, timesFor, nextPrayer } from './solat.js';
import { chime, soundReady, playRecording } from './ping.js';

let saved = null;
try { saved = JSON.parse(recall('homeos-solat')); } catch { /* worked out here instead */ }
const clock = (min, ampm = false) => {
  const s = new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(Date.UTC(2000, 0, 1, 0, min)));
  return ampm ? s.replace(/ /g, '\u00a0') : s.replace(/\s?[ap]\.?m\.?|\s?(PG|TGH|PTG|MLM)/i, '');
};
const nowMinute = () => L.minuteOfDay(new Date());
export const next = (app) => nextPrayer(saved, app.S.today, L.addDays(app.S.today, 1), nowMinute());
export const timeOf = (app, i, day = app.S.today) => timesFor(saved, day).times[i];
export const nextLine = (app) => { const n = next(app); return `${NAMES[n.i]}, ${clock(n.at, true)}`; };
export const subuhLine = (app) => { const day = nowMinute() < 720 ? app.S.today : L.addDays(app.S.today, 1); return `${NAMES[0]}, ${clock(timeOf(app, 0, day), true)}`; };

// The official times, asked for when the saved ones are about to run out, at most every few hours.
let asked = 0;
export async function refreshTimes(app) {
  const url = app.senderUrl();
  if (!url || Date.now() - asked < 3 * 3600000) return;
  if (saved?.days?.[L.addDays(app.S.today, 5)] && Date.now() - (saved.at || 0) < 24 * 3600000) return;
  asked = Date.now();
  try {
    const res = await fetch(url + '/prayers');
    const data = await res.json();
    if (!data?.days?.[app.S.today]) return; // an older sender, or nothing yet
    saved = { zone: data.zone, days: data.days, at: Date.now() };
    remember('homeos-solat', JSON.stringify(saved));
    app.repaint();
  } catch { asked = Date.now() - 2.5 * 3600000; /* try again in half an hour */ }
}

// The five, side by side, with the next one marked.
export function strip(app, cls = '') {
  const { times } = timesFor(saved, app.S.today), n = next(app);
  return `<button class="prayers ${cls}" data-act="prayers" aria-label="${t('prayerTimes')}">${FIVE.map((i) => `<span class="${!n.tomorrow && n.i === i ? 'on' : ''}"><small>${NAMES[i]}</small><b>${bigClock(clock(times[i], true))}</b></span>`).join('')}</button>`;
}
export function prayersSheet(app) {
  const day = timesFor(saved, app.S.today), n = next(app);
  const wait = n.at - nowMinute() + (n.tomorrow ? 1440 : 0);
  const away = wait >= 60 ? t('inHours', { h: Math.floor(wait / 60), m: wait % 60 }) : t('inMinutes', { n: wait });
  openSheet(t('prayerTimes'), `<div class="card p-blue nextpray"><span class="pic">🕌</span><span class="words"><small>${esc(L.cap(away))}</small><b>${esc(NAMES[n.i])}, ${esc(clock(n.at, true))}</b></span></div>
    <ul class="card list">${NAMES.map((name, i) => `<li class="row praytime ${i === 1 ? 'muted' : ''}"><span class="main">${name}</span><b>${esc(clock(day.times[i], true))}</b></li>`).join('')}</ul>
    <p class="muted small">${esc(day.official ? t('jakimTimes', { zone: day.zone }) : t('ownTimes'))}</p>
    ${app.isScreen() ? `<button class="btn wide" data-act="testAzan"><i class="em">🔊</i>${t('testAzan')}</button>` : app.isAdmin() ? `<button class="btn wide" data-act="house">${t('azanSettings')}</button>` : ''}`);
}

/* ---------- the azan, on the family screen only ---------- */
// azan.mp3 sits beside the app. If there is also an azan-subuh.mp3, it is used at Subuh. Without a file, a soft chime plays.
let player = null, playing = '', hush = null, round = 0;
const files = {};
let missed = '';
async function load(name) {
  if (files[name] !== undefined) return files[name];
  try {
    const res = await fetch('./' + name);
    const type = res.headers.get('content-type') || '';
    if (!res.ok || type.includes('html')) { missed = `${name}: ${res.status}`; return ''; }
    files[name] = URL.createObjectURL(await res.blob());
  } catch (err) { missed = `${name}: ${err.name}`; return ''; } // offline: look again next time
  return files[name];
}
export const azanOn = () => !!playing;
export function stopAzan() {
  if (player) { player.pause(); player.onended = null; }
  hush?.(); hush = null; round++;
  playing = '';
  $('#azan')?.remove();
}
async function start(i, at) {
  if (playing) return;
  playing = NAMES[i];
  const mine = ++round;
  const bar = document.createElement('button');
  bar.id = 'azan';
  bar.innerHTML = `<span class="pic">🕌</span><span class="words"><b>${NAMES[i]}, ${esc(clock(at, true))}</b><small>${t('tapStop')}</small></span>`;
  bar.onclick = stopAzan;
  document.body.append(bar);
  const subuh = i === 0 && await load('azan-subuh.mp3');
  const name = subuh ? 'azan-subuh.mp3' : 'azan.mp3', copy = subuh || await load(name);
  if (mine !== round) return; // stopped while it was loading
  const quiet = (why) => { $('small', bar).textContent = t('azanFail', { why }); chime([523, 659, 784, 659, 523]); setTimeout(() => { if (playing) stopAzan(); }, 60000); };
  if (!copy) return quiet(missed);
  const file = './' + name;
  player = player || new Audio();
  player.onended = stopAzan;
  // The file itself first: some screens cannot play a copy held in memory. The copy still serves with no internet.
  let why = '';
  for (const src of [file, copy]) {
    player.src = src;
    try { await player.play(); return; } catch (err) { console.error('azan', err); why = err.name; }
    if (mine !== round) return;
  }
  try {
    const stop = await playRecording(file, stopAzan);
    if (mine !== round) stop(); else hush = stop;
  } catch (err) { console.error('azan', err); if (mine === round) quiet(`${why}, ${err.name}: ${err.message || ''}`.slice(0, 90)); }
}
export const testAzan = (app) => { stopAzan(); const n = next(app); start(n.i, n.at); };
// Looked at every few seconds. It only ever starts within two minutes of the time, so a screen that was asleep stays quiet.
export function azanTick(app) {
  const minute = nowMinute(), { times } = timesFor(saved, app.S.today);
  const k = FIVE.findIndex((i) => minute >= times[i] && minute - times[i] < 2);
  if (k < 0) return;
  const key = app.S.today + '_' + k;
  if (recall('homeos-azan') === key) return;
  remember('homeos-azan', key);
  if (app.house().azan[k] === false || app.tonight().mute) return;
  start(FIVE[k], times[FIVE[k]]);
}
// get the file ready early, so it starts on time
export const warmAzan = () => { load('azan.mp3'); load('azan-subuh.mp3'); };
export const needsTouch = () => !soundReady();
