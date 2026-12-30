// The family screen when nobody is using it: family photos by day, the same photos dimmed behind the clock at night, and Guest Mode.
// Each photo is fetched once and kept on the screen itself, so it works offline and uses very little of the free allowance.
import { t, locale } from './i18n.js';
import { $, esc, say } from './ui.js';
import * as L from './logic.js';
import { strip, nextLine, subuhLine } from './prayers.js';
import { hold, startHelp } from './ping.js';
import { fmtHours } from './calendar.js';
import { eventPic } from './pictures.js';
import { startFilm, stopFilm } from './film.js';

const STORE = 'family-photos';
const place = (id) => new URL('./family-photo/' + encodeURIComponent(id), location.href).href;
const shelf = async () => { try { return await caches.open(STORE); } catch { return null; } };
const made = new Map(); // photo id -> address in this page, only the last few kept
export async function photoUrl(app, id) {
  if (made.has(id)) return made.get(id);
  const box = await shelf();
  let blob = null;
  const kept = await box?.match(place(id)).catch(() => null);
  if (kept) blob = await kept.blob();
  else {
    const doc = await app.getDoc('photoFiles', id);
    if (!String(doc?.img).startsWith('data:image/')) return '';
    blob = toBlob(doc.img);
    await box?.put(place(id), new Response(blob)).catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  made.set(id, url);
  while (made.size > 6) { const [first, old] = made.entries().next().value; made.delete(first); URL.revokeObjectURL(old); }
  return url;
}
function toBlob(data) {
  const [head, body] = data.split(','), raw = atob(body), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(5).split(';')[0] });
}
// photos taken out of the frame leave this screen too
export async function tidyPhotos(photos) {
  const box = await shelf();
  if (!box) return;
  const keep = new Set(photos.map((p) => place(p.id)));
  for (const req of await box.keys()) if (!keep.has(req.url)) await box.delete(req);
}
export const forgetPhotos = () => { made.clear(); return globalThis.caches ? caches.delete(STORE).catch(() => {}) : null; };

/* ---------- the show ---------- */
let touched = Date.now(), showing = '', timer = 0, bag = [], last = '', turn = 0, tapped = 0, side = 0;
export const saverOn = () => showing;
export const touch = () => { touched = Date.now(); };
export const startNow = () => { touched = 0; };
// every photo once, in a new order each time round
function pick(photos) {
  const ids = photos.map((p) => p.id);
  bag = bag.filter((id) => ids.includes(id));
  if (!bag.length) {
    bag = [...ids];
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag.length > 1 && bag[0] === last) bag.push(bag.shift());
  }
  last = bag.shift();
  return photos.find((p) => p.id === last);
}
// A second upright photo to stand beside the first: one still waiting its turn if there is one.
function partner(photos, first) {
  const upright = photos.filter((p) => p.wide === false && p.id !== first.id);
  const waiting = bag.find((id) => upright.some((p) => p.id === id));
  if (!waiting) return upright[Math.floor(Math.random() * upright.length)];
  bag.splice(bag.indexOf(waiting), 1);
  return upright.find((p) => p.id === waiting);
}
// the photo, loaded and ready to draw
async function ready(app, photo) {
  const url = await photoUrl(app, photo.id).catch((err) => { console.error('photo', err); return ''; });
  if (!url) return null;
  const img = new Image();
  img.src = url;
  await (img.decode ? img.decode() : new Promise((ok) => { img.onload = ok; })).catch(() => {});
  return { url, img };
}
async function change(app) {
  clearTimeout(timer);
  if (!showing) return;
  // with the photo frame set to Never, the night screen stays a plain clock unless Photos was tapped
  if (showing === 'night' && !app.house().frameAfter && touched) return;
  const mine = ++turn, wait = Math.max(5, app.house().frameEvery) * 1000;
  const photo = app.S.photos.length ? pick(app.S.photos) : null;
  if (photo) {
    const one = await ready(app, photo);
    if (mine !== turn || !$('#saver')) return;
    if (one) {
      const room = $('#saver'), wall = room.offsetWidth / room.offsetHeight, shape = one.img.naturalWidth / one.img.naturalHeight || wall;
      // two upright photos share a wide screen
      const other = photo.wide === false && wall > 1.3 ? partner(app.S.photos, photo) : null;
      const two = other ? await ready(app, other) : null;
      if (mine !== turn || !$('#saver')) return;
      const layers = document.querySelectorAll('#saver .shot');
      const next = layers[side = 1 - side], prev = layers[1 - side];
      if (two) {
        next.innerHTML = [one, two].map((p, i) => {
          const cut = p.img.naturalWidth / p.img.naturalHeight / (wall / 2) || 1;
          // a very tall one is shown whole, so that nobody loses their head
          return `<i class="shown ${i ? 'right' : 'left'} ${Math.min(cut, 1 / cut) < 0.74 ? 'whole' : ''}" style="background-image:url(${esc(p.url)})"></i>`;
        }).join('');
      } else {
        // filling the screen is nicer, unless it would cut off more than about a quarter
        const whole = Math.min(wall / shape, shape / wall) < 0.74;
        next.innerHTML = `${whole ? `<i class="blurred" style="background-image:url(${esc(String(photo.thumb || '').startsWith('data:image/') ? photo.thumb : one.url)})"></i>` : ''}<i class="shown ${whole ? 'whole' : ''}" style="background-image:url(${esc(one.url)})"></i>`;
      }
      next.classList.add('in'); prev.classList.remove('in');
    }
  }
  timer = setTimeout(() => change(app), app.S.photos.length > 1 ? wait : 60000);
}
const clockNow = () => new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(new Date()).replace(/\s?[ap]\.?m\.?|\s?(PG|TGH|PTG|MLM)/i, '');
// Each digit has its own blank strip on the left. Pull the clock back by it, so its edge lines up with the words below.
const BEARING = { 1: 0.075, 2: 0.03, 3: 0.015, 4: 0.015, 5: 0.045, 6: 0.03, 7: 0.03, 8: 0.015, 9: 0.015 };
const edge = (time) => `style="margin-left:-${BEARING[time[0]] || 0}em"`;
function words(app) {
  const S = app.S, date = esc(app.fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' }));
  if (showing === 'night') {
    return `<div class="nightclock"><b ${edge(clockNow())}>${esc(clockNow())}</b><span>${esc(subuhLine(app))}</span></div>`;
  }
  const soon = showing === 'guest' ? null : L.upcoming(S.events, S.today, L.minuteOfDay(new Date()), { days: 1, most: 1 })[0];
  const right = showing === 'guest' ? strip(app, 'onphoto')
    : `<div class="lines">${soon ? `<p><i class="em">${eventPic(soon.e.title)}</i>${say((soon.day === S.today ? '' : t('tomorrow') + ': ') + soon.e.title)}${soon.hours ? ', ' + esc(fmtHours(soon.e).split(' – ')[0].replace(/ /g, '\u00a0')) : ''}</p>` : ''}<p><i class="em">🕌</i>${esc(nextLine(app))}</p></div>`;
  if (showing === 'day' && !app.house().frameInfo) return '';
  return `<div class="shade"></div><div class="over"><div><b class="photoclock" ${edge(clockNow())}>${esc(clockNow())}</b><p class="photodate">${date}</p></div>${right}</div>`;
}
function guestPanel(app) {
  return Date.now() - tapped < 12000 ? `<div class="guestpanel"><p><b>${t('guestOn')}</b></p><button class="btn holdbtn" id="gend">${t('holdGuestEnd')}</button><button class="btn holdbtn sosbtn" id="ghelp"><i class="em">🆘</i>${t('helpHold')}</button></div>` : '';
}
function close() {
  clearTimeout(timer); turn++;
  showing = '';
  stopFilm();
  $('#saver')?.remove();
  document.documentElement.classList.remove('saving');
}
// Called every few seconds and after each touch: decides what the screen should be showing.
export function saverTick(app, busy) {
  const cfg = app.house(), minute = L.minuteOfDay(new Date()), idle = (Date.now() - touched) / 60000;
  const night = L.isNight(cfg, minute);
  let want = '';
  if (!busy) {
    if (app.tonight().guest) want = night && idle >= 120 ? 'night' : 'guest';
    else if (night && idle >= 2) want = 'night';
    else if (cfg.frameAfter && app.S.photos.length && idle >= cfg.frameAfter) want = 'day';
  }
  if (!want) { if (showing) close(); return; }
  let box = $('#saver');
  if (!box || showing !== want) {
    box?.remove();
    showing = want;
    box = document.createElement('div');
    box.id = 'saver';
    box.className = want;
    box.innerHTML = '<div class="shot"></div><div class="shot"></div><div class="info"></div>';
    document.body.append(box);
    document.documentElement.classList.add('saving');
    side = 0;
    change(app);
    // guest mode keeps its buttons as they are
    if (app.isScreen() && want !== 'guest') startFilm(box); else stopFilm();
  }
  const info = $('.info', box), html = words(app) + (want === 'guest' ? guestPanel(app) : '');
  if (info.lastHtml !== html) {
    info.innerHTML = html; info.lastHtml = html;
    hold($('#gend', info), 1500, () => { tapped = 0; app.setTonight({ guest: false }); });
    hold($('#ghelp', info), 2000, () => { tapped = 0; startHelp(app); });
  }
}
// The first touch only wakes the screen; it never presses what was underneath.
document.addEventListener('click', (e) => {
  if (!showing || !e.target.closest?.('#saver')) return;
  e.stopPropagation(); e.preventDefault();
}, true);
export function wake(app) {
  touched = Date.now();
  if (showing === 'guest') { tapped = Date.now(); saverTick(app, false); setTimeout(() => showing === 'guest' && saverTick(app, false), 12500); } else if (showing) setTimeout(() => { close(); app.repaint(); }, 350);
}
