// Evening and night colours. Through the evening the page warms and dims while the lettering stays dark,
// then it turns dark with light lettering, so it can be read at every moment in between.
import { nightLevel, minuteOfDay } from './logic.js';

// [daytime, just before it turns dark]
export const DUSK_COLOURS = {
  bg: ['#ffffff', '#ead9bd'], card: ['#f4f4f7', '#dfcdae'], field: ['#ffffff', '#f1e4cc'], line: ['#e2e2e8', '#c2ac86'], ink: ['#1d1d1f', '#1d1d1f'], muted: ['#5c5c64', '#453c2c'],
  accent: ['#355d78', '#2c5069'], link: ['#355d78', '#24465d'], 'accent-soft': ['#e6edf2', '#d5cdb6'], side: ['#e6edf2', '#dccaa9'],
  warn: ['#8a4b00', '#6d3a00'], 'warn-soft': ['#f3ead2', '#e5cd98'], danger: ['#a8322d', '#8d231f'], 'hol-soft': ['#f8e6e3', '#e8c4a8'],
  blue: ['#dee6f1', '#ccc8b8'], rose: ['#f4e4ea', '#e5c5ae'], green: ['#e1ede3', '#ccd0ab'], lavender: ['#e9e5f4', '#d6c6bb'], teal: ['#cde6e3', '#b9ccb4'], peach: ['#f4e6db', '#e6c7a1'], olive: ['#e8ebd2', '#d3cd9c'], sand: ['#eee3cb', '#dec590'],
};
// [just after it turns dark, full night]
export const NIGHT_COLOURS = {
  bg: ['#25232e', '#121117'], card: ['#33313e', '#201f28'], field: ['#3d3a49', '#2a2934'], line: ['#4e4b5c', '#363441'], ink: ['#f6f1e7', '#ece6da'], muted: ['#cbc5b9', '#b5afa4'],
  accent: ['#4b7592', '#3c637e'], link: ['#a8cde4', '#93bdd6'], 'accent-soft': ['#33424f', '#24323d'], side: ['#2b3640', '#1b242c'],
  warn: ['#f2c879', '#eabd6b'], 'warn-soft': ['#544322', '#3d3117'], danger: ['#ffa39e', '#ff938d'], 'hol-soft': ['#553135', '#3f2327'],
  blue: ['#344457', '#263341'], rose: ['#543440', '#3f2730'], green: ['#354b3b', '#27382c'], lavender: ['#443c5b', '#322c44'], teal: ['#2f514e', '#233d3b'], peach: ['#573f2f', '#412f23'], olive: ['#484c2d', '#363920'], sand: ['#574a2f', '#423823'],
};
export const TURNS_DARK = 0.6;
export const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

// Every colour at one moment, from 0 (day) to 1 (night).
export function coloursAt(level) {
  const night = level >= TURNS_DARK;
  const k = night ? (level - TURNS_DARK) / (1 - TURNS_DARK) : level / TURNS_DARK;
  const from = night ? NIGHT_COLOURS : DUSK_COLOURS;
  return { night, set: Object.fromEntries(Object.entries(from).map(([name, [a, b]]) => [name, mix(a, b, k)])) };
}

export function applyDaylight(now = new Date()) {
  const root = document.documentElement;
  const { night, set } = coloursAt(nightLevel(minuteOfDay(now)));
  for (const [name, value] of Object.entries(set)) root.style.setProperty('--' + name, value);
  root.classList.toggle('night', night);
  root.style.background = ''; // the stylesheet has it from here
  root.style.colorScheme = '';
  try { localStorage.setItem('homeos-bg', JSON.stringify([set.bg, night])); } catch { /* storage is off */ }
  if (!root.classList.contains('settled')) setTimeout(() => root.classList.add('settled'), 1500);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', set.bg);
}
