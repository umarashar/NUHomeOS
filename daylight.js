// The colours follow the sun. By day the lettering is dark; from Maghrib to sunrise it is light.
// In between, everything drifts a little at a time: dimmer towards sunset and sunrise, deepest at midnight.
// The one moment the lettering turns over is softened by dissolving the whole screen from one to the other.
import { minuteOfDay, todayStr } from './logic.js';
import { timesFor } from './solat.js';
import { paintGlow } from './glow.js';

// By day: [high day, at sunrise and sunset]
export const DAY_COLOURS = {
  bg: ['#f8f3ec', '#e3d8d2'], card: ['#fffdfa', '#ded2cb'], field: ['#ffffff', '#ece3dd'], line: ['#e9ded2', '#c0ada3'], ink: ['#2b1d19', '#1f1512'], muted: ['#665349', '#46352e'],
  accent: ['#0f6b68', '#0d5a58'], link: ['#0f6b68', '#0a4a48'], 'accent-soft': ['#fbe7da', '#e0cbc0'], side: ['#f5e6da', '#d9cbc4'],
  warn: ['#8a4b00', '#6d3a00'], 'warn-soft': ['#f3ead2', '#e5cd98'], danger: ['#a8322d', '#8d231f'], 'hol-soft': ['#f8e6e3', '#e6c3bc'],
  blue: ['#dee6f1', '#c3cbd9'], rose: ['#f4e4ea', '#e0c3ba'], green: ['#e1ede3', '#c6ccb8'], lavender: ['#e9e5f4', '#d2c4c6'], teal: ['#cde6e3', '#b4ccc2'], peach: ['#f4e6db', '#e3c4ac'], olive: ['#e8ebd2', '#cfcaa6'], sand: ['#eee3cb', '#dbc39a'],
};
// From sunset to sunrise: [just after and just before, the middle of the night]
export const NIGHT_COLOURS = {
  bg: ['#332c2b', '#191412'], card: ['#433a38', '#292221'], field: ['#4e4441', '#342c2a'], line: ['#6a5b55', '#453a36'], ink: ['#f8f4ee', '#ece6de'], muted: ['#ded4cc', '#c2b4aa'],
  accent: ['#167a73', '#12655f'], link: ['#a9e5dd', '#7bcfc5'], 'accent-soft': ['#483c39', '#322927'], side: ['#3a3230', '#221c1a'],
  warn: ['#f2c879', '#eabd6b'], 'warn-soft': ['#544322', '#3d3117'], danger: ['#ffaaa5', '#ff938d'], 'hol-soft': ['#553135', '#3f2327'],
  blue: ['#344457', '#263341'], rose: ['#543440', '#3f2730'], green: ['#354b3b', '#27382c'], lavender: ['#443c5b', '#322c44'], teal: ['#2f514e', '#233d3b'], peach: ['#573f2f', '#412f23'], olive: ['#484c2d', '#363920'], sand: ['#574a2f', '#423823'],
};
// The soft patches of colour and the dinner card. Coral and teal all day; only their strength moves.
// Eight digits are a colour and how solid it is.
const GLOW_NAMES = ['glow-warm', 'glow-soft', 'glow-cool', 'edge', 'shade', 'din1', 'din2', 'din3'];
const look = (...v) => Object.fromEntries(GLOW_NAMES.map((name, i) => [name, v[i]]));
const DIM = look('#cf8f7ac4', '#d3a090d6', '#6aa29ca1', '#ffffffb3', '#5e382c24', '#a25a45', '#8a4a43', '#69404b');
const MORNING = look('#eea480a1', '#efc0a6c4', '#6cc3bab3', '#ffffffd9', '#5e382c1c', '#ac614a', '#975249', '#764751');
const NOON = look('#eea4808f', '#efc0a6b3', '#70c2b9bc', '#ffffffd9', '#5e382c1c', '#ac614a', '#975249', '#764751');
const AFTERNOON = look('#ec9c7ac4', '#efbba0d6', '#78bdb496', '#ffffffd9', '#5e382c1c', '#ac614a', '#975249', '#764751');
const TWILIGHT = look('#a05c4cc4', '#7c4c49b3', '#22706e96', '#dce8ff29', '#0000004d', '#93573f', '#774746', '#573848');
const MIDNIGHT = look('#7a433996', '#563a3c8f', '#1d5c5e88', '#dce8ff21', '#00000052', '#84493a', '#673d40', '#4a2f40');

export const mix = (a, b, k) => '#' + Array.from({ length: (a.length - 1) / 2 }, (_, i) => i * 2 + 1).map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const blend = (a, b, k) => Object.fromEntries(Object.keys(a).map((name) => [name, mix(a[name], b[name], k)]));
// Where a moment falls in a list of [minute, ...values]: the two neighbours and how far between them.
function between(stops, at) {
  let i = 0;
  while (i < stops.length - 2 && at >= stops[i + 1][0]) i++;
  const [a, b] = [stops[i], stops[i + 1]];
  return [a, b, Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0])))];
}

// Every colour at one minute of the day, for a day whose sun rises and sets at these minutes.
export function coloursAt(minute, { rise, set }) {
  const night = minute < rise || minute >= set;
  const pairs = night ? NIGHT_COLOURS : DAY_COLOURS;
  const into = night ? (minute - set + 1440) % 1440 : minute - rise;
  const long = night ? 1440 - set + rise : set - rise;
  // how far towards the second colour of each pair, and which glows
  const stops = night
    ? [[0, 0, TWILIGHT], [75, 0.5, blend(TWILIGHT, MIDNIGHT, 0.5)], [180, 0.85, MIDNIGHT], [long / 2, 1, MIDNIGHT], [long - 180, 0.85, MIDNIGHT], [long - 75, 0.5, blend(TWILIGHT, MIDNIGHT, 0.5)], [long, 0, TWILIGHT]]
    : [[0, 1, DIM], [60, 0.4, blend(DIM, MORNING, 0.6)], [150, 0, MORNING], [long / 2, 0, NOON], [long - 180, 0, AFTERNOON], [long - 75, 0.4, blend(AFTERNOON, DIM, 0.4)], [long, 1, DIM]];
  const [a, b, k] = between(stops, into);
  const level = a[1] + (b[1] - a[1]) * k;
  const set_ = Object.fromEntries(Object.entries(pairs).map(([name, [from, to]]) => [name, mix(from, to, level)]));
  return { night, set: { ...set_, ...blend(a[2], b[2], k) } };
}

// Sunrise and Maghrib for the day: the official times if the phone has them, else worked out from the sun.
export function sunFor(day) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('homeos-solat')); } catch { /* none kept */ }
  const { times } = timesFor(saved, day);
  return { rise: times[1], set: times[4] };
}

let painted = '';
// The phone's own bar, above the page. Older iPhones take its colour from theme-color. From iOS 26 it is read off whatever
// solid thing is fixed along the top, and only when one comes or goes: so a thin strip is put there, again for each new colour.
// `hold`: another page lies over the app (the window page), and its colour stays until tintBar() gives the bar back.
let held = '', strip = null, barWas = '', appBar = '';
export function tintBar(colour = '', hold = false) {
  held = hold ? colour : '';
  const now = held || colour || appBar;
  if (!now || now === barWas) return;
  barWas = now;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', now);
  if (!('standalone' in navigator)) return; // only iPhones and iPads have it, and only they need the strip
  strip?.remove();
  const mine = strip = document.createElement('div');
  mine.setAttribute('aria-hidden', 'true');
  mine.style.cssText = `position:fixed;top:0;left:0;right:0;height:16px;z-index:300;background:${now}`;
  document.body?.append(mine);
  if (!held) requestAnimationFrame(() => requestAnimationFrame(() => mine.remove()));
}
export function applyDaylight(now = new Date()) {
  const root = document.documentElement;
  const { night, set } = coloursAt(minuteOfDay(now), sunFor(todayStr(now)));
  const tv = root.classList.contains('tv');
  if (!tv) paintGlow(set);
  // the same colours again: setting them would only make the phone redraw the whole page
  const key = JSON.stringify([night, tv, set]);
  if (key === painted && root.classList.contains('settled')) return;
  painted = key;
  const paint = () => {
    for (const [name, value] of Object.entries(set)) root.style.setProperty('--' + name, value);
    root.classList.toggle('night', night);
    root.style.background = ''; // the stylesheet has it from here
    root.style.colorScheme = '';
  };
  const turning = root.classList.contains('settled') && root.classList.contains('night') !== night;
  if (turning && document.startViewTransition && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(paint);
  else paint();
  try { localStorage.setItem('homeos-bg', JSON.stringify([set.bg, night])); } catch { /* storage is off */ }
  if (!root.classList.contains('settled')) setTimeout(() => root.classList.add('settled'), 1500);
  appBar = set.bg;
  if (tv) document.querySelector('meta[name=theme-color]')?.setAttribute('content', set.bg);
  else if (!held) tintBar();
}
