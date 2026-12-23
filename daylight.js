// Evening and night colours. Through the evening the page warms and dims while the lettering stays dark,
// then it turns dark with light lettering, so it can be read at every moment in between.
import { nightLevel, minuteOfDay } from './logic.js';

const DUSK_COLOURS = {
  tv: { bg: ['#f7f5f1', '#cfbda1'], card: ['#ffffff', '#e6d8c0'], line: ['#d9d2c6', '#b3a084'], muted: ['#524d45', '#372f24'] },
  phone: { bg: ['#f7f5f1', '#cfbda1'], card: ['#ffffff', '#e6d8c0'], line: ['#e7e2d9', '#b3a084'], muted: ['#6f6a61', '#372f24'] },
};
const NIGHT_COLOURS = { bg: ['#25232e', '#0c0e14'], card: ['#32303d', '#171a23'], line: ['#4b485a', '#2a2e3a'], ink: ['#f4f0e7', '#d6d1c6'], muted: ['#c4beb2', '#97928a'] };
const NIGHT_FIXED = { 'accent-soft': '#1f3d34', warn: '#f0c06a', 'warn-soft': '#443414', danger: '#ff918c' };
const TURNS_DARK = 0.6;
const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

export function applyDaylight(now = new Date()) {
  const root = document.documentElement;
  const level = nightLevel(minuteOfDay(now));
  const night = level >= TURNS_DARK;
  const set = night ? NIGHT_COLOURS : DUSK_COLOURS[root.classList.contains('tv') ? 'tv' : 'phone'];
  const k = night ? (level - TURNS_DARK) / (1 - TURNS_DARK) : level / TURNS_DARK;
  for (const name of Object.keys({ ...NIGHT_COLOURS, ...NIGHT_FIXED })) {
    let value = '';
    if (level > 0 && set[name]) value = mix(set[name][0], set[name][1], k);
    else if (night) value = NIGHT_FIXED[name] || '';
    if (value) root.style.setProperty('--' + name, value);
    else root.style.removeProperty('--' + name);
  }
  root.classList.toggle('night', night);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', level > 0 ? mix(set.bg[0], set.bg[1], k) : '#f7f5f1');
}
