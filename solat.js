// Prayer times for home. The official JAKIM times come from the sender on Cloudflare (it keeps a copy);
// until they arrive, or if they cannot be reached, the times are worked out here from the sun, for our own coordinates.
export const HOME = [3.1, 101.6]; // the district only: this code is public
// 0 Subuh, 1 Syuruk (sunrise, not a prayer), 2 Zohor, 3 Asar, 4 Maghrib, 5 Isyak
export const NAMES = ['Subuh', 'Syuruk', 'Zohor', 'Asar', 'Maghrib', 'Isyak'];
export const FIVE = [0, 2, 3, 4, 5];
// How many minutes JAKIM's published times sit after the bare sum, checked against a month of them.
const MARGIN = [1, -1.5, 2.4, 1.1, 2.1, 2.3];

const rad = Math.PI / 180;
function sun(jd) {
  const d = jd - 2451545, g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad / 15;
  return [Math.asin(Math.sin(e) * Math.sin(l)), ((((q / 15 - ra + 12) % 24) + 24) % 24) - 12];
}
// Minutes after midnight in Malaysia for each of the six, on one day.
export function calculated(day) {
  const midnight = Date.parse(day + 'T00:00:00+08:00') / 1000, lat = HOME[0] * rad;
  const at = (angle, side) => {
    let h = 12;
    for (let i = 0; i < 4; i++) {
      const [dec, eq] = sun((midnight + h * 3600) / 86400 + 2440587.5);
      const noon = 20 - HOME[1] / 15 - eq;
      h = side ? noon + (side * Math.acos((Math.sin(angle(dec)) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec)))) / rad / 15 : noon;
    }
    return h * 60;
  };
  const below = (x) => () => -x * rad;
  return [at(below(18), -1), at(below(0.833), -1), at(below(0), 0), at((dec) => Math.atan(1 / (1 + Math.tan(Math.abs(lat - dec)))), 1), at(below(0.833), 1), at(below(18), 1)]
    .map((v, i) => Math.round(v + MARGIN[i]));
}
const usable = (list) => Array.isArray(list) && list.length === 6 && list.every((v) => Number.isInteger(v) && v > 0 && v < 1440);
// The day's times, and where they came from.
export function timesFor(saved, day) {
  const list = saved?.days?.[day];
  return usable(list) ? { times: list, zone: saved.zone || '', official: true } : { times: calculated(day), zone: '', official: false };
}
// The next prayer: { i, at, tomorrow }. After Isyak it is tomorrow's Subuh.
export function nextPrayer(saved, today, tomorrow, minute) {
  const { times } = timesFor(saved, today);
  const i = FIVE.find((k) => times[k] > minute);
  return i === undefined ? { i: 0, at: timesFor(saved, tomorrow).times[0], tomorrow: true } : { i, at: times[i], tomorrow: false };
}
