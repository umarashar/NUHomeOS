// The family screen (LG Swing): pages readable across the room, with big touch targets and a menu that never moves.
// Money never appears here, because anyone in the house can see and touch it.
import { t, locale, getLang } from './i18n.js';
import { $, esc, say, remember, recall, bigClock } from './ui.js';
import * as L from './logic.js';
import { itemIcon, taskPic, eventPic, byAisle, aisleShade, AISLES, GRID } from './pictures.js';
import { countdownRow } from './countdown.js';
import { weatherChip } from './weather.js';
import { timersPage } from './timers.js';
import { paintCalendar, resetCalendar, fmtHours, fmtClock } from './calendar.js';
import { holidaysOn } from './holidays.js';
import { initial, initials, shade, shadeOf } from './people.js';
import { starsPage, resetPeriod, routineRows } from './kids.js';
import { mealsPage, resetMeals, dinnerCard, dinnerEvent, mealOn } from './meals.js';
import { strip, needsTouch } from './prayers.js';
import { bedNow, bedPage, bedChimes } from './tonight.js';
import { pingPage, helpPage, helpOn, resetPing, receive, resumeHelp } from './ping.js';

// Some screens pivot on their stand but their browser never turns the page, so the app can turn itself.
// Each tap goes: normal, turned one way, turned the other way. The screen remembers the choice.
const TURNS = ['', 'cw', 'ccw'];
function applyTurn(turn) {
  const c = document.documentElement.classList;
  c.toggle('turned', !!turn);
  c.toggle('turn-cw', turn === 'cw');
  c.toggle('turn-ccw', turn === 'ccw');
}
export function turnScreen() {
  const next = TURNS[(TURNS.indexOf(recall('homeos-turn') || '') + 1) % TURNS.length];
  remember('homeos-turn', next || null);
  applyTurn(next);
}

let page = 'home';
const MENU = [['home', '🏠', 'home'], ['calendar', '📅', 'calendar'], ['shopping', '🛒', 'shopping'], ['meals', '🍲', 'meals'], ['stars', '⭐', 'stars_'], ['ping', '👋', 'ping'], ['more', GRID, 'more']];
// used now and then, so they sit one tap further in
const MORE = [['photos', '🖼️', 'photos_'], ['timers', '⏱️', 'timers'], ['tonight', '🌙', 'tonight']];
const ACTS = { photos: 'showPhotos', tonight: 'tonight' }; // these open over the page instead of being one
export function setPage(app, next) {
  if (next === 'calendar') resetCalendar(app.S.today);
  resetPing(); resetPeriod(); resetMeals();
  page = next;
  const box = $('#page');
  if (box) { box.innerHTML = ''; box.lastHtml = ''; delete box.dataset.shown; }
  app.repaint();
}

export function buildBig(app, demo, peek) {
  applyTurn(recall('homeos-turn') || '');
  page = 'home';
  $('#app').innerHTML = `<div class="wall">
    <nav class="side" id="side" aria-label="NUHomeOS"></nav>
    <div class="wallmain">${peek ? `<div class="banner peekbar"><span>${t('peekNote')}</span><button type="button" data-act="peekEnd">${t('peekEnd')}</button></div>` : demo ? `<div class="banner">${t('sample')}</div>` : ''}<main id="page"></main></div></div>`;
  resumeHelp(app);
}

// Draws only when something changed, so a scrolled list stays where it was.
function draw(box, html) {
  if (box.lastHtml === html) return false;
  const at = [...box.querySelectorAll('[data-keep]')].map((x) => x.scrollTop);
  box.innerHTML = html;
  box.lastHtml = html;
  box.querySelectorAll('[data-keep]').forEach((x, i) => { x.scrollTop = at[i] || 0; });
  return true;
}

export function renderBig(app) {
  receive(app);
  const box = $('#page'), side = $('#side');
  const bed = bedNow(app), show = helpOn() ? 'help' : bed ? 'bed' : page;
  document.documentElement.classList.toggle('bedtime', show === 'bed');
  if (bed) bedChimes(app, bed);
  document.documentElement.classList.toggle('helping', show === 'help');
  draw(side, MENU.map(([id, pic, label]) => [id, pic, label, show === id || (id === 'more' && show === 'timers')]).map(([id, pic, label, on]) => `<button class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''} data-act="${ACTS[id] || 'page'}" data-id="${id}"><span class="pic">${pic}</span><span>${t(label)}</span></button>`).join('')
    + `<span class="sidefoot"><span class="pill" id="status" hidden></span><span class="footrow"><button data-act="turn" aria-label="${t('turnScreen')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9M18 2.5v4h-4"/></svg></button><button data-act="settings" aria-label="${t('settings')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4.500v5h4v-5zM7 14.500v5h4v-5z"/></svg></button></span></span>`);
  box.className = 'pg-' + show;
  if (show === 'help') helpPage(app, box);
  else if (show === 'bed') bedPage(app, box, bed);
  else if (show === 'meals') mealsPage(app, box);
  else if (show === 'calendar') paintCalendar(app, box);
  else if (show === 'shopping') draw(box, shopping(app));
  else if (show === 'stars') starsPage(app, box);
  else if (show === 'ping') pingPage(app, box);
  else if (show === 'timers') timersPage(box);
  else if (show === 'more') draw(box, `<div class="wallhead"><h1>${t('more')}</h1></div><div class="moregrid">${MORE.map(([id, pic, label]) => `<button data-act="${ACTS[id] || 'page'}" data-id="${id}"><span class="pic">${pic}</span><b>${t(label)}</b></button>`).join('')}</div>`);
  else draw(box, home(app));
}

/* ---------- home ---------- */

function dayName(app, day) {
  if (day === L.addDays(app.S.today, 1)) return t('tomorrow');
  return app.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'short' });
}
function nextCard(app, x, big, minute) {
  const S = app.S, today = x.day === S.today;
  const wait = x.hours ? x.hours.from - minute : 0;
  const label = !today ? dayName(app, x.day) : x.now ? t('nextNow') : !x.hours ? t('today') : !big ? t('laterToday') : wait <= 90 ? t('nextMin', { n: wait }) : t('nextUp');
  const when = [x.hours ? fmtHours(x.e) : t('allDay'), x.last > x.day ? L.cap(t('until', { date: app.fmtDate(x.last) })) : ''].filter((v, i) => v && !(i === 0 && !x.hours && x.last > x.day)).join(' · ');
  return `<button class="next ${big ? 'big' : ''} ${shadeOf(app, x.e.who)}" data-act="event" data-id="${esc(x.e.id)}|${x.day}"><span class="pic">${eventPic(x.e.title)}</span>
    <span class="words"><small>${esc(label)}</small><b>${say(x.e.title)}</b><span class="when">${initials(app, x.e.who)}<span>${esc(when.replace(/ – /g, '\u00a0– '))}</span></span></span></button>`;
}

function home(app) {
  const S = app.S, now = new Date(), minute = L.minuteOfDay(now);
  const clock = new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(now);
  // What is on today leads. Once the day is clear, tonight's dinner takes the big card and tomorrow the small one.
  let ahead = L.upcoming(S.events, S.today, minute, { most: 4 }), still = ahead.filter((x) => x.day === S.today);
  const cooking = minute < 21 * 60 + 30, dinner = cooking && mealOn(app, S.today, 'dinner');
  // when the dinner card is going to show, a plain "Dinner" event is not listed a second time
  const twin = dinner && dinnerEvent(app);
  if (twin && (minute >= 17 * 60 || still.filter((x) => x.e.id !== twin.id).length < 2)) {
    ahead = ahead.filter((x) => x.day !== S.today || x.e.id !== twin.id);
    still = ahead.filter((x) => x.day === S.today);
  }
  // from five in the afternoon tonight's dinner leads, with the next event beside it
  const cards = minute >= 17 * 60 && dinner ? [dinnerCard(app, true), ahead[0] ? nextCard(app, ahead[0], false, minute) : ''] : still.length > 1 ? [nextCard(app, still[0], true, minute), nextCard(app, still[1], false, minute)]
    : still.length ? [nextCard(app, still[0], true, minute), dinner ? dinnerCard(app, false) : ahead[1] ? nextCard(app, ahead[1], false, minute) : '']
      : cooking ? [dinnerCard(app, true), ahead[0] ? nextCard(app, ahead[0], false, minute) : '']
        : [ahead[0] ? nextCard(app, ahead[0], true, minute) : '', ahead[1] ? nextCard(app, ahead[1], false, minute) : ''];
  const holiday = holidaysOn(S.today, getLang())[0], tomorrow = holidaysOn(L.addDays(S.today, 1), getLang())[0];
  const need = S.shopping.filter((i) => !i.gone && i.status === 'need').length;
  const { due } = L.tasksForToday(S.tasks, S.done, S.today);
  const routineOf = (id) => (id.startsWith('kid:') ? routineRows(app, id.slice(4)) : { part: '', now: [], anytime: [] });
  const free = [];
  // one list for each person: the routine for this time of day, then everything for any time
  const column = (id, name, head) => {
    const rows = due.filter((r) => r.task.who === id), routine = routineOf(id);
    const row = (act, key, pic, title, done, late) => `<button class="ptask ${done ? 'done' : ''}" data-act="${act}" data-id="${esc(key)}" aria-pressed="${done}"><span class="pic">${pic}</span><span class="title">${esc(title)}${late ? `<small class="late">${t('overdue')}</small>` : ''}</span><span class="tick">${done ? '✓' : ''}</span></button>`;
    const step = (m) => row('toggleStar', id.slice(4) + '|' + m.id, esc(m.pic), m.name, m.done);
    const first = routine.now.map(step).join('');
    const any = routine.anytime.map(step).join('') + rows.map((r) => row('toggleTask', r.task.id, taskPic(r.task.title), r.task.title, r.done, r.overdue)).join('');
    const all = [...routine.now, ...routine.anytime, ...rows];
    if (!all.length) { free.push(L.shortName(name)); return ''; } // nothing today: no empty column
    const label = (text) => `<h3 class="pwhen">${esc(text)}</h3>`;
    return `<section class="person ${id ? shade(app, id) : 'p-none'}" aria-label="${esc(name)}"><h2>${head}<span>${esc(L.shortName(name))}</span></h2><div class="ptasks" data-keep>${first ? label(t('pd_' + routine.part)) + first : ''}${any ? (first ? label(t('anytime')) : '') + any : ''}
      ${all.some((x) => !x.done) ? '' : `<p class="calm"><i class="em">🎉</i>${t('allDone')}</p>`}</div></section>`;
  };
  // people who left the house's list can still have tasks: those show under "Anyone"
  const people = app.people(), known = new Set(people.map((p) => p.id));
  const loose = due.some((r) => !known.has(r.task.who));
  if (loose) for (const r of due) if (!known.has(r.task.who)) r.task = { ...r.task, who: '' };
  const notes = [...S.notes].sort((a, b) => b.at - a.at);
  const columns = [...people.map((p) => column(p.id, p.name, initial(app, p.id, 'mid'))), loose ? column('', t('anyone'), '<span class="ini p-none mid">👥</span>') : ''].filter(Boolean);
  return `<header class="walltop"><h1 class="clock">${bigClock(clock)}</h1><div><p class="date">${esc(app.fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
      ${weatherChip()}${holiday || tomorrow ? `<span class="pillbox"><i class="em">🌴</i>${esc((holiday ? '' : t('tomorrow') + ': ') + (holiday || tomorrow).name)}</span>` : ''}${needsTouch() ? `<span class="pillbox plain"><i class="em">🔈</i>${t('touchSound')}</span>` : ''}</div>${strip(app, 'wallprayers')}</header>
    <div class="nexts">${cards[0] || `<button class="next big p-none" data-act="newEvent"><span class="pic">🌴</span><span class="words"><b>${t('nothingPlanned')}</b><span class="when">${t('tapToAdd')}</span></span></button>`}
      ${cards[1] || `<button class="next p-none" data-act="page" data-id="shopping"><span class="pic">🛒</span><span class="words"><small>${t('shopping')}</small><b>${esc(need ? t('toBuyCount', { n: need }) : t('listEmpty'))}</b></span></button>`}</div>
    ${free.length ? `<p class="freeline">${esc(t('freeList', { names: free.join(', ') }))}</p>` : ''}
    <div class="persons ${columns.length > 6 ? 'many' : ''} n${columns.length}" style="--n:${columns.length || 1}">${columns.join('')}</div>
    <footer class="wallfoot"><button class="notecard p-sand" data-act="${notes.length ? 'wallNotes' : 'addNote'}"><span class="pic">📌</span><span class="words"><small>${t('notes')}${notes.length > 1 ? ` (${notes.length})` : ''}</small><b>${say(notes[0]?.text || t('noNotes'))}</b></span></button>
      ${countdownRow(app)}<button class="footbtn" data-act="addNote"><span class="pic">📝</span>${t('addNote')}</button><button class="footbtn" data-act="addTask"><span class="pic">✅</span>${t('addTask')}</button><button class="footbtn" data-act="newEvent"><span class="pic">📅</span>${t('addEvent')}</button></footer>`;
}

/* ---------- shopping ---------- */

// Which meals an item is for, or who asked for it.
export function why(app, i, short = false) {
  const dishes = [...new Set(Object.keys(i.parts || {}).map((id) => app.S.meals.find((m) => m.id === id)?.name).filter(Boolean))];
  if (dishes.length) return t('forMeal', { name: names(dishes) });
  // on the wall the initial already says who has it, and there is no need to say it came from the wall
  if (app.isScreen() && short && (i.who || app.S.members.find((m) => m.id === i.addedBy)?.role === 'screen')) return '';
  return i.addedBy === app.S.user && !app.isScreen() ? t('addedByMe') : app.byWhom('addedBy', i.addedBy);
}
export const names = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + list.at(-1) : list[0] || '');
function shopping(app) {
  const items = app.S.shopping.filter((i) => !i.gone).sort((a, b) => Number(a.status === 'bought') - Number(b.status === 'bought') || Number(!!b.urgent) - Number(!!a.urgent) || a.name.localeCompare(b.name));
  const need = items.filter((i) => i.status === 'need').length;
  const card = (i) => {
    const got = i.status === 'bought';
    return `<div class="buy ${aisleShade(i)} ${got ? 'got' : ''}"><button class="buymain" data-act="editItem" data-id="${esc(i.id)}"><span class="pic">${itemIcon(i.name, i.cat)}</span><span class="title">${say(i.name + (i.qty ? ', ' + i.qty : ''))}${got ? '' : `<small>${i.urgent ? `<b class="urgent">${t('needToday')}</b> ` : say(why(app, i, true))}</small>`}</span>${i.who ? initial(app, i.who) : ''}</button>
      <button class="tick" data-act="toggleItem" data-id="${esc(i.id)}" aria-pressed="${got}" aria-label="${esc(i.name)}">${got ? '✓' : ''}</button></div>`;
  };
  const cols = byAisle(items);
  // the longest aisle gets the most room; the others share what is left, so nothing hides below a gap
  const [first, ...rest] = [...cols].sort((a, b) => b[1].length - a[1].length);
  const part = ([c, list]) => `<section><h2><i class="em">${AISLES[c][0]}</i>${t(c)}</h2><div class="buys">${list.map(card).join('')}</div></section>`;
  return `<div class="wallhead"><h1>${t('shopping')} <small>${need ? esc(t('things', { n: need })) : ''}</small></h1><div class="headbtns">${items.length > need ? `<button class="btn" data-act="clearBought">${t('clearBought')}</button>` : ''}<button class="btn" data-act="browseItems">${GRID}${t('pickOpen')}</button><button class="btn" data-act="pBuy"><i class="em">＋</i>${t('pBuy')}</button><button class="btn primary" data-act="goShopping"><i class="em">🛍️</i>${t('goShopping')}</button></div></div>
    <div class="aisles" data-keep>${cols.length ? `<div class="aislecols ${first[1].length > 3 ? 'wide' : ''} ${rest.length ? '' : 'only'}">${part(first)}${rest.length ? `<div class="others">${rest.map(part).join('')}</div>` : ''}</div>` : `<p class="card calm"><i class="em">🎉</i>${t('listEmpty')}</p>`}</div>
    <section class="runout"><h2>${t('runningOut')}</h2>${app.usuals()}</section>`;
}
