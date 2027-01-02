// The family calendar: one shared timeline for a day or five, a list for a week, and the month and year.
// Colour says who something is for; sand means more than one person.
import { t, locale, getLang } from './i18n.js';
import { $, esc, say, facts, openSheet, closeSheet, onSubmit, choice, toast, syncChips, remember, recall } from './ui.js';
import * as L from './logic.js';
import { eventPic, taskPic } from './pictures.js';
import { holidaysOn, holidayAbout } from './holidays.js';
import { CHOICES, USUAL, remindOf } from './reminders.js';
import { initial, initials, shade, shadeOf } from './people.js';

let view = '', picked = '', only = '';
export function resetCalendar(day) { picked = day; only = ''; }

const wall = () => document.documentElement.classList.contains('tv');
const views = () => (wall() ? ['day', 'days', 'month', 'year'] : ['day', 'week', 'month', 'year']);
function currentView() {
  const v = view || recall('homeos-calview');
  return views().includes(v) ? v : wall() ? 'days' : 'week';
}
// five days across; three when the screen stands upright, so names stay readable
const across = () => (document.documentElement.classList.contains('turned') || matchMedia('(orientation: portrait)').matches ? 3 : 5);
function setView(v) { view = v; remember('homeos-calview', v); }

export const fmtClock = (hm) => (hm ? new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date('2000-01-01T' + hm + ':00Z')) : t('allDay'));
export const fmtHours = (e) => fmtClock(e.time) + (L.toMin(e.until) > L.toMin(e.time) ? ' – ' + fmtClock(e.until) : '');
const forWhom = (app, e) => (e.who?.length ? e.who.map(app.nameOf).join(', ') : t('wholeFamily'));
const REPEATS = [['none', 'once'], ['day', 'daily'], ['week', 'weekly'], ['fortnight', 'fortnightly'], ['month', 'monthly'], ['year', 'everyYear']];
const repeats = (e) => (e.repeat && e.repeat !== 'none' ? t(REPEATS.find(([k]) => k === e.repeat)?.[1] || 'once') : '');
export const canChange = (app, e) => app.isParent() || e.addedBy === app.S.user;
const mine = (e) => !only || !e.who?.length || e.who.includes(only);

const PALM = '🌴';
const holidayNote = (h) => [t('holiday'), h.note === 'tentative' ? t('tentative') : h.note === 'employer' ? t('byEmployer') : '', h.where === 'kl' ? t('klOnly') : h.where === 'sel' ? t('selOnly') : ''].filter(Boolean).join(' · ');
const shortDate = (app, d) => app.fmtDate(d, { day: 'numeric', month: 'short' });

// One event as a coloured row, for the phone's lists.
export function eventRow(app, e, day) {
  const { from, to } = L.eventSpan(e, day);
  const long = to > from;
  const when = [long ? shortDate(app, from) + ' – ' + shortDate(app, to) : '', long && !e.time ? '' : fmtHours(e), repeats(e)];
  return `<button type="button" class="shoprow evrow ${shadeOf(app, e.who)}" data-ev="${esc(e.id)}" data-on="${day}" aria-label="${esc([e.title, ...when, forWhom(app, e)].filter(Boolean).join(', '))}">
  <span class="pic">${eventPic(e.title)}</span><span class="title">${say(e.title)}<span class="sub">${facts(when)}</span></span>${initials(app, e.who)}</button>`;
}
export const holidayRows = (day) => holidaysOn(day, getLang()).map((h, i) => `<button type="button" class="shoprow holrow" data-act="holiday" data-id="${day}|${i}"><span class="pic">${PALM}</span><span class="title">${say(h.name)}<span class="sub">${esc(L.flow(holidayNote(h)))}</span></span></button>`).join('');

export function openHoliday(app, day, i) {
  const h = holidaysOn(day, getLang())[i];
  if (!h) return;
  openSheet(t('holiday'), `<div class="evcard p-hol"><span class="pic">${PALM}</span><h3>${say(h.name)}</h3>
    <p><i class="em">📅</i><span>${esc(app.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' }))}</span></p>
    <p class="about">${esc(holidayAbout(h, getLang()))}</p></div>`);
}

export function openEvent(app, id, day) {
  const e = app.S.events.find((x) => x.id === id);
  if (!e) return;
  eventCard(app, e, day || e.day);
}

// A tap only shows the event. Changing it is a second, deliberate tap.
function eventCard(app, e, day) {
  const { from, to } = L.eventSpan(e, day);
  const full = (d) => app.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const line = (icon, text) => (text ? `<p><i class="em">${icon}</i><span>${esc(text)}</span></p>` : '');
  const s = openSheet(t('event'), `<div class="evcard ${shadeOf(app, e.who)}">
    <span class="pic">${eventPic(e.title)}</span><h3>${say(e.title)}</h3>
    ${line('📅', to > from ? full(from) + ' – ' + full(to) : full(from))}
    ${line('🕒', fmtHours(e))}
    ${line('🔁', repeats(e) && e.ends ? repeats(e) + ' · ' + L.cap(t('until', { date: app.fmtDate(e.ends) })) : repeats(e))}
    ${line('🔔', remindOf(e) ? t('rm' + remindOf(e)) : '')}
    ${line('👥', forWhom(app, e))}
    ${line('📍', e.place)}
    ${line('📝', e.note)}</div>
    ${e.place ? `<div class="golinks"><a class="btn" href="https://waze.com/ul?q=${encodeURIComponent(e.place)}&navigate=yes" target="_blank" rel="noopener">Waze</a><a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.place)}" target="_blank" rel="noopener">Google Maps</a></div>` : ''}
    ${canChange(app, e) ? `<button class="btn primary wide" type="button" id="edit">${t('editEvent')}</button>` : ''}`);
  const edit = $('#edit', s);
  if (edit) edit.onclick = () => eventSheet(app, e, day);
}

/* ---------- day and five days: one timeline ---------- */

function timeline(app, start, count) {
  const S = app.S;
  const days = Array.from({ length: count }, (_, i) => L.addDays(start, i));
  const end = days[count - 1];
  const bars = [];
  const at = (i, span = 1) => (count > 1 ? `style="grid-column:${i + 1} / span ${span}"` : '');
  days.forEach((day, i) => {
    holidaysOn(day, getLang()).forEach((h, n) => bars.push(`<button type="button" class="bar p-hol" ${at(i)} data-act="holiday" data-id="${day}|${n}"><i class="em">${PALM}</i>${esc(h.name)}</button>`));
  });
  const seen = new Set();
  days.forEach((day, i) => {
    for (const e of L.eventsOn(S.events, day).filter(mine)) {
      const { from, to } = L.eventSpan(e, day);
      const long = to > from;
      if ((!long && L.eventHours(e, day)) || seen.has(e.id + from)) continue;
      seen.add(e.id + from);
      const span = L.daysBetween(day, to < end ? to : end) + 1;
      bars.push(`<button type="button" class="bar ${shadeOf(app, e.who)}" ${at(i, span)} data-ev="${esc(e.id)}" data-on="${day}"><i class="em">${eventPic(e.title)}</i>${esc(e.title)}${long && to > end ? ` <small>${esc(t('until', { date: shortDate(app, to) }))}</small>` : ''}</button>`);
    }
  });
  days.forEach((day, i) => {
    for (const x of L.tasksOn(S.tasks, day)) {
      if (x.repeat !== 'daily' && (!only || x.who === only)) bars.push(`<span class="bar task ${x.who ? shade(app, x.who) : 'p-none'}" ${at(i)}><i class="em">${taskPic(x.title)}</i>${esc(x.title)}</span>`);
    }
  });

  const minute = L.minuteOfDay(new Date());
  // how many can sit side by side before their names need the whole width
  const roomy = count > 1 || across() === 3 ? 1 : 2;
  const bare = (hm) => `${(Number(hm.slice(0, 2)) + 11) % 12 + 1}:${hm.slice(3)}`;
  const col = (day) => {
    const items = L.eventsOn(S.events, day).filter((e) => mine(e) && !L.eventDays(e)).map((e) => ({ e, ...L.eventHours(e, day) })).filter((x) => x.to);
    return `<div class="tlcol ${day === S.today ? 'today' : ''}" data-col="${day}">${L.inLanes(items).map(({ e, from, to, lane, lanes }) => {
      const long = (to - from) / 60;
      return `<button type="button" class="tlev ${shadeOf(app, e.who)} ${long < 0.8 ? 'short' : ''} ${lanes > roomy ? 'slim' : ''} ${lanes > (count > 1 ? 2 : wall() ? 5 : 3) ? 'lots' : ''} ${long >= 1.45 ? 'tall' : ''} ${lanes > 1 && Math.max(...e.title.split(/[\s-]/).map((w) => w.length)) > (lanes > 2 ? 6 : 8) ? 'wordy' : ''}" style="--f:${from / 60};--l:${long};--lane:${lane};--lanes:${lanes}" data-ev="${esc(e.id)}" data-on="${day}" aria-label="${esc([e.title, fmtHours(e), forWhom(app, e)].join(', '))}">
        <span class="tlname">${lanes > 2 && count > 1 ? '' : `<i class="em">${eventPic(e.title)}</i>`}${lanes > roomy ? esc(e.title) : say(e.title)}</span><span class="tlwhen">${esc(lanes > roomy ? bare(e.time) : count > 1 ? fmtClock(e.time) : fmtHours(e))}</span>${initials(app, e.who)}</button>`;
    }).join('')}${day === S.today ? `<i class="nowline" style="--f:${minute / 60}"></i>` : ''}</div>`;
  };
  const hour = (h) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric' }).format(new Date(Date.UTC(2000, 0, 1, h)));
  return `<div class="tl" style="--n:${count}">
    ${count > 1 ? `<div class="tlhead"><span></span>${days.map((d) => `<button type="button" class="tlday ${d === S.today ? 'today' : ''}" data-day="${d}"><span>${esc(app.fmtDate(d, { weekday: 'short', day: 'numeric' }))}</span></button>`).join('')}</div>` : ''}
    ${bars.length ? `<div class="tlall"><span class="tllabel">${t('allDay')}</span><div class="tlbars">${bars.join('')}</div></div>` : ''}
    <div class="tlwrap"><div class="tlmore up"></div><div class="tlscroll"><div class="tlbody"><div class="tlhours">${Array.from({ length: 24 }, (_, h) => `<span>${h ? esc(hour(h)) : ''}</span>`).join('')}</div>${days.map(col).join('')}</div></div><div class="tlmore down"></div></div></div>`;
}

// Events above or below the part of the day on show are counted at that edge, one pill for each day.
function markHidden(scroller) {
  const wrap = scroller.parentElement, hours = $('.tlhours', scroller);
  const top = scroller.scrollTop, bottom = top + scroller.clientHeight;
  const cols = [...scroller.querySelectorAll('.tlcol')];
  for (const edge of ['up', 'down']) {
    const box = $('.tlmore.' + edge, wrap);
    box.style.gridTemplateColumns = `${hours.offsetWidth}px repeat(${cols.length}, minmax(0, 1fr))`;
    box.innerHTML = '<span></span>' + cols.map((col) => {
      const out = [...col.querySelectorAll('.tlev')].filter((e) => (edge === 'up' ? e.offsetTop + e.offsetHeight <= top + 8 : e.offsetTop >= bottom - 8));
      if (!out.length) return '<span></span>';
      const to = edge === 'up' ? Math.min(...out.map((e) => e.offsetTop)) : Math.max(...out.map((e) => e.offsetTop));
      return `<span><button type="button" data-to="${to}">${edge === 'up' ? '↑' : '↓'} ${esc(t(edge === 'up' ? 'calEarlier' : 'calLater', { n: out.length }))}</button></span>`;
    }).join('');
    box.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { scroller.scrollTop = Number(b.dataset.to) - 12; markHidden(scroller); }; });
  }
}

/* ---------- week (phone), month and year ---------- */

const mondayOf = (day) => L.addDays(day, -((L.weekday(day) + 6) % 7));
// The colours of what is on a day, for the small dots.
function dots(app, day) {
  const all = [...(holidaysOn(day, getLang()).length ? ['p-hol'] : []), ...L.eventsOn(app.S.events, day).filter(mine).map((e) => shadeOf(app, e.who))];
  return [...new Set(all)].slice(0, 4).map((c) => `<i class="dot ${c}"></i>`).join('');
}

const dayLabel = (app, day) => (day === app.S.today ? t('today') : day === L.addDays(app.S.today, 1) ? t('tomorrow') : app.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' }));
const dayEvents = (app, day) => L.eventsOn(app.S.events, day).sort((a, b) => Number(!a.time) - Number(!b.time) || 0);

function taskRows(app, day) {
  const S = app.S;
  const ticked = new Set(day === S.today ? S.done.map((d) => d.task) : []);
  const done = (x) => (x.repeat === 'none' || x.repeat === 'monthly' ? !!x.doneAt && (x.repeat === 'none' || L.dayOf(x.doneAt).slice(0, 7) === day.slice(0, 7)) : ticked.has(x.id));
  const tasks = L.tasksOn(S.tasks, day);
  return tasks.length ? `<h3>${t('tasks')}</h3>${tasks.map((x) => `<div class="pillrow ${x.who ? shade(app, x.who) : 'p-none'} ${done(x) ? 'done' : ''}"><span class="pic">${taskPic(x.title)}</span><span class="title">${say(x.title)}</span>${done(x) ? '<span>✓</span>' : ''}${x.who ? initial(app, x.who) : ''}</div>`).join('')}` : '';
}

function agenda(app, day) {
  const rows = holidayRows(day) + dayEvents(app, day).map((e) => eventRow(app, e, day)).join('');
  return `<h2 class="dayname">${esc(dayLabel(app, day))}</h2>${rows || `<p class="card muted">${t('nothingOn')}</p>`}
    ${taskRows(app, day)}`;
}

// The whole week in one list: every day with something on, and the day picked above (with its tasks).
// Something lasting several days is listed once, on its first day in this week.
function weekList(app, from) {
  const listed = new Set();
  return Array.from({ length: 7 }, (_, i) => {
    const day = L.addDays(from, i);
    const events = dayEvents(app, day).filter((e) => {
      if (!L.eventDays(e)) return true;
      const key = e.id + L.eventSpan(e, day).from;
      return !listed.has(key) && !!listed.add(key);
    });
    const rows = holidayRows(day) + events.map((e) => eventRow(app, e, day)).join('');
    const tasks = day === picked ? taskRows(app, day) : '';
    if (!rows && !tasks && day !== picked) return '';
    return `<section data-wday="${day}"><h2 class="dayname">${esc(dayLabel(app, day))}</h2>${rows || `<p class="card muted">${t('nothingOn')}</p>`}${tasks}</section>`;
  }).join('');
}

function weekPage(app) {
  const from = mondayOf(picked);
  return `<div class="strip">${Array.from({ length: 7 }, (_, i) => {
    const d = L.addDays(from, i);
    return `<button type="button" class="stripday ${d === picked ? 'on' : ''} ${d === app.S.today ? 'today' : ''}" data-pick="${d}" aria-pressed="${d === picked}" aria-label="${esc(app.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }))}"><small>${esc(app.fmtDate(d, { weekday: 'short' }))}</small><b>${Number(d.slice(8))}</b><span class="dots">${dots(app, d)}</span></button>`;
  }).join('')}</div>${weekList(app, from)}`;
}

function monthPage(app) {
  const S = app.S, month = picked.slice(0, 7), first = month + '-01';
  const start = mondayOf(first);
  const [y, m] = month.split('-').map(Number);
  const rows = Math.ceil((L.daysBetween(start, first) + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7);
  const names = Array.from({ length: 7 }, (_, i) => app.fmtDate(L.addDays('2023-01-02', i), { weekday: 'short' }));
  const cell = (i) => {
    const day = L.addDays(start, i);
    const events = L.eventsOn(S.events, day).filter(mine).sort((a, b) => L.eventDays(b) - L.eventDays(a));
    // daily chores would fill every square, so they are left out
    const mark = (e) => ({ cls: shadeOf(app, e.who), pic: eventPic(e.title), text: L.eventSpan(e, day).from === day || i % 7 === 0 ? e.title : '', name: e.title });
    // something lasting several days comes first, so it runs across in one line
    const marks = [...events.filter(L.eventDays).map(mark), ...holidaysOn(day, getLang()).map((h) => ({ cls: 'p-hol', pic: PALM, text: h.name })), ...events.filter((e) => !L.eventDays(e)).map(mark),
      ...L.tasksOn(S.tasks, day).filter((x) => x.repeat !== 'daily' && (!only || x.who === only)).map((x) => ({ cls: 'task ' + (x.who ? shade(app, x.who) : 'p-none'), pic: taskPic(x.title), text: x.title }))];
    const shown = marks.slice(0, marks.length > 3 ? 2 : 3);
    return `<button type="button" class="calcell ${day.slice(0, 7) === month ? '' : 'out'} ${day === S.today ? 'today' : ''} ${day === picked ? 'on' : ''}" data-pick="${day}" aria-pressed="${day === picked}" aria-label="${esc(app.fmtDate(day, { day: 'numeric', month: 'long' }) + (marks.length ? ': ' + marks.map((x) => x.name || x.text).join(', ') : ''))}">
      <span class="num">${Number(day.slice(8))}</span><span class="marks">${shown.map((x) => `<span class="bar ${x.cls}">${x.text ? `<i class="em">${x.pic}</i>${esc(x.text)}` : '&nbsp;'}</span>`).join('')}${marks.length > shown.length ? `<span class="more">+${marks.length - shown.length}</span>` : ''}</span><span class="dots">${dots(app, day)}</span></button>`;
  };
  return `<div class="calgrid" style="--rows:${rows}">${names.map((n) => `<span class="calday">${esc(n)}</span>`).join('')}${Array.from({ length: rows * 7 }, (_, i) => cell(i)).join('')}</div>${wall() ? '' : agenda(app, picked)}`;
}

function yearPage(app) {
  const year = Number(picked.slice(0, 4));
  return `<div class="yeargrid">${Array.from({ length: 12 }, (_, m) => {
    const first = `${year}-${String(m + 1).padStart(2, '0')}-01`;
    const lead = (L.weekday(first) + 6) % 7, last = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return `<button type="button" class="mini" data-month="${first}"><b>${esc(app.fmtDate(first, { month: 'long' }))}</b><span class="minidays">${'<i></i>'.repeat(lead)}${Array.from({ length: last }, (_, d) => {
      const day = L.addDays(first, d);
      return `<i class="${day === app.S.today ? 'today' : holidaysOn(day, getLang()).length ? 'hol' : ''}">${d + 1}</i>`;
    }).join('')}</span></button>`;
  }).join('')}</div><p class="legend"><i class="hol"></i> ${t('holiday')}</p>`;
}

/* ---------- the page ---------- */

function step(by) {
  const v = currentView();
  if (v === 'month') { const [y, m] = picked.split('-').map(Number); picked = new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 10); }
  else if (v === 'year') picked = Number(picked.slice(0, 4)) + by + '-01-01';
  else picked = L.addDays(picked, by * { day: 1, days: across(), week: 7 }[v]);
}

// The month, year or day being looked at. On a phone this is the page's own title.
export function calTitle(app) {
  if (!picked) resetCalendar(app.S.today);
  const v = currentView(), month = app.fmtDate(picked, { month: wall() ? 'long' : 'short', year: 'numeric' }); // short on a phone, to stay on one line beside the buttons
  return v === 'year' ? picked.slice(0, 4) : v === 'day' ? app.fmtDate(picked, wall() ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' })
    : v === 'days' ? app.fmtDate(picked, { day: 'numeric', month: 'short' }) + ' – ' + app.fmtDate(L.addDays(picked, across() - 1), { day: 'numeric', month: 'short' }) : month;
}

export function paintCalendar(app, box) {
  const S = app.S, title = calTitle(app), v = currentView();
  const here = v === 'month' ? picked.slice(0, 7) === S.today.slice(0, 7) : v === 'year' ? picked.slice(0, 4) === S.today.slice(0, 4) : picked === S.today;
  const names = { day: 'vDay', days: 'vDays', week: 'vWeek', month: 'vMonth', year: 'vYear' };
  const body = v === 'day' ? timeline(app, picked, 1) : v === 'days' ? timeline(app, picked, across()) : v === 'week' ? weekPage(app) : v === 'month' ? monthPage(app) : yearPage(app);
  const arrow = (by) => `<button type="button" class="btn round" data-step="${by}" aria-label="${t(by < 0 ? 'back' : 'forward')}">${by < 0 ? '‹' : '›'}</button>`;
  const seg = `<div class="seg" role="group">${views().map((k) => `<button type="button" data-view="${k}" class="${k === v ? 'on' : ''}" aria-pressed="${k === v}">${t(names[k], { n: across() })}</button>`).join('')}</div>`;
  const html = `<div class="calwrap v-${v} ${here ? '' : 'away'}">
    ${wall() ? `<header class="calhead"><h1 class="caltitle">${esc(title)}</h1><div class="calmove">${arrow(-1)}<button type="button" class="btn" data-step="0" ${here ? 'disabled' : ''}>${t('today')}</button>${arrow(1)}</div>${seg}</header>`
      : `<header class="calhead">${arrow(-1)}${seg}${arrow(1)}</header>${here ? '' : `<button type="button" class="btn small wide" data-step="0">${t('backToday')}</button>`}`}
    ${wall() && v !== 'year' ? `<div class="chips people">${app.people().map((p) => `<button type="button" class="chip ${shade(app, p.id)} ${only === p.id ? 'on' : ''}" data-only="${esc(p.id)}" aria-pressed="${only === p.id}">${initial(app, p.id)}${esc(L.shortName(p.name))}</button>`).join('')}</div>` : ''}
    <div class="calbody">${body}</div></div>`;

  // The big screen repaints every few seconds: leave the page alone when nothing changed, and keep its place when it did.
  if (box.dataset.shown === '1' && box.lastCal === html) return;
  const key = v + picked, scroller = $('.tlscroll', box);
  const top = scroller && box.lastKey === key ? scroller.scrollTop : null;
  box.innerHTML = html;
  box.dataset.shown = '1'; box.lastCal = html; box.lastKey = key;
  const tl = $('.tlscroll', box);
  if (tl) {
    let from = picked === S.today ? Math.max(0, Math.min(Math.floor(L.minuteOfDay(new Date()) / 60) - 2, 15)) : 8;
    // on the big screen, squeeze the hours so that what is still to come today fits without scrolling
    let span = 0;
    if (wall() && picked === S.today) {
      const now = L.minuteOfDay(new Date()), left = L.eventsOn(S.events, S.today).filter(mine).map((e) => L.eventHours(e, S.today)).filter((x) => x && x.to > now);
      if (left.length) {
        from = Math.floor(Math.min(now, ...left.map((x) => x.from)) / 60);
        span = Math.ceil(Math.max(...left.map((x) => x.to)) / 60) - from;
      }
    }
    const place = () => {
      if (span && span * (tl.scrollHeight / 24) > tl.clientHeight) {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        tl.firstElementChild.style.setProperty('--hr', Math.max(1.9 * rem, (tl.clientHeight - 16) / span) + 'px');
      }
      tl.scrollTop = top ?? Math.max(0, (tl.scrollHeight / 24) * from - 12); // the hour's own label stays whole
      markHidden(tl);
    };
    place();
    if (span) place(); // the "earlier" marker that just appeared takes some of the height
    tl.onscroll = () => markHidden(tl);
  }

  const repaint = () => { paintCalendar(app, box); if (!wall()) app.repaint(); };
  const each = (sel, fn) => box.querySelectorAll(sel).forEach((b) => { b.onclick = (ev) => fn(b, ev); });
  each('[data-view]', (b) => { setView(b.dataset.view); repaint(); });
  each('[data-step]', (b) => { const by = Number(b.dataset.step); if (by) step(by); else picked = S.today; repaint(); });
  each('[data-only]', (b) => { only = only === b.dataset.only ? '' : b.dataset.only; repaint(); });
  each('[data-day]', (b) => { picked = b.dataset.day; setView('day'); repaint(); });
  each('[data-pick]', (b) => {
    picked = b.dataset.pick;
    if (wall()) setView('day');
    repaint();
    // in the week list, bring the tapped day into view
    if (b.classList.contains('stripday')) setTimeout(() => document.querySelector(`[data-wday="${picked}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
  });
  each('[data-month]', (b) => { picked = b.dataset.month.slice(0, 7) === S.today.slice(0, 7) ? S.today : b.dataset.month; setView('month'); repaint(); });
  each('[data-ev]', (b, ev) => { ev.stopPropagation(); openEvent(app, b.dataset.ev, b.dataset.on); });
  // an empty part of the timeline adds something at that time
  each('[data-col]', (col, ev) => {
    if (ev.target !== col) return;
    const half = Math.floor((ev.offsetY / col.offsetHeight) * 48);
    eventSheet(app, null, col.dataset.col, L.toHM(half * 30));
  });
}
export const pickedDay = (app) => picked || app.S.today;

// Common things are one tap, so the screen's keyboard is rarely needed.
const PRESETS = ['ev_dinner', 'ev_appointment', 'ev_birthday', 'ev_work', 'ev_travel', 'ev_party', 'ev_school'];
const TIMES = ['', '09:00', '12:00', '16:00', '18:00', '19:00', '20:00'];

const LENGTHS = [0, 30, 60, 90, 120, 180, 240];
const lengthName = (min) => (!min ? t('notSure') : min < 60 ? t('minutes', { n: min }) : t('hours', { n: String(min / 60).replace('.5', '½').replace(/^0½/, '½') }));

// `use` receives the details instead of saving them, for events that are not on the calendar yet.
export function eventSheet(app, item, day, at = '', use = null) {
  // Opened from one date of a series: change just that one, or every time.
  const span = item && !use && item.repeat && item.repeat !== 'none' ? L.eventSpan(item, day) : null;
  const time = item ? item.time : at;
  const lasts = item && L.toMin(item.until) > L.toMin(item.time) ? L.toMin(item.until) - L.toMin(item.time) : 0;
  const lengths = [...new Set([...LENGTHS, lasts])].sort((a, b) => a - b);
  const who = new Set(item?.who || []);
  const people = app.people();
  const s = openSheet(t(item ? 'editEvent' : 'addEvent'), `<form class="stack evform"><div class="stack evcol">
    ${span ? `<p class="label">${t('changeWhich')}</p>${choice('scope', [['one', t('onlyDate', { date: shortDate(app, span.from) })], ['all', t('everyTime')]], 'one')}` : ''}
    <div class="chips">${PRESETS.map((k) => `<button type="button" class="chip add" data-preset="${esc(t(k))}"><i class="em">${eventPic(t(k))}</i>${t(k)}</button>`).join('')}</div>
    <label>${t('eventWhat')}<input name="title" autocapitalize="words" maxlength="80" value="${esc(item?.title || '')}" required></label>
    <label>${t('startDate')}<input name="date" type="date" value="${esc(span ? span.from : item ? item.day : day)}" required></label>
    </div><div class="stack evcol">
    <p class="label">${t('eventTime')}</p>${choice('time', [...TIMES.map((x) => [x, fmtClock(x)]), ['other', t('otherTime')]], TIMES.includes(time) ? time : 'other')}
    <input name="clock" type="time" value="${esc(TIMES.includes(time) ? '' : time)}" aria-label="${t('otherTime')}">
    <p class="label">${t('eventWho')}</p><div class="chips">${people.map((p) => `<label class="chip radio ${who.has(p.id) ? 'on' : ''}"><input type="checkbox" name="who" value="${esc(p.id)}" ${who.has(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div>
    <p class="muted small">${t('eventWhoHint')}</p>
    <details class="evmore" ${item && (item.place || item.note || item.until || item.end > item.day || item.repeat !== 'none' || item.count || remindOf(item) !== USUAL) ? 'open' : ''}><summary>${t('evMore')}</summary><div class="stack">
    <label>${t('where')}<input name="place" maxlength="120" autocomplete="off" value="${esc(item?.place || '')}"></label>
    <label>${t('details')}<textarea name="note" rows="2" maxlength="300">${esc(item?.note || '')}</textarea></label>
    <label>${t('endDate')}<input name="end" type="date" value="${esc(span ? span.to : item ? (item.end > item.day ? item.end : item.day) : day)}"></label>
    <p class="muted small">${t('endHint')}</p>
    <div id="howlong"><p class="label">${t('howLong')}</p>${choice('lasts', lengths.map((n) => [String(n), n % 30 ? t('minutes', { n }) : lengthName(n)]), String(lasts))}</div>
    <div id="repeating" class="stack"><p class="label">${t('repeat')}</p>${choice('repeat', REPEATS.map(([k, n]) => [k, t(n)]), item?.repeat || 'none')}
    <label id="until">${t('repeatEnds')}<input name="ends" type="date" value="${esc(item?.ends || '')}"></label></div>
    <label class="chip radio ${item?.count ? 'on' : ''}" id="counting"><input type="checkbox" name="count" ${item?.count ? 'checked' : ''}><span><i class="em">⏳</i>${t('countDown')}</span></label>
    <p class="label">${t('remindMe')}</p>${choice('remind', CHOICES.map((n) => [String(n), t('rm' + n)]), String(item ? remindOf(item) : USUAL))}
    <p class="muted small">${t('remindHint')}</p>
    </div></details></div>
    <button class="btn primary evsave">${t('save')}</button>
    ${item && !use ? `<button class="btn danger" type="button" id="del">${t('remove')}</button>` : ''}</form>`);
  const form = $('form', s);
  const pickTime = (value) => { form.querySelector(`input[name=time][value="${value}"]`).checked = true; syncChips(form); };
  // moving the start moves the end with it, so the event keeps its length
  let length = L.eventDays(item);
  const { date: first, end: last } = form.elements;
  first.addEventListener('change', () => { if (first.value) last.value = L.addDays(first.value, length); });
  last.addEventListener('change', () => { if (last.value >= first.value) length = L.eventDays({ day: first.value, end: last.value }); });
  form.elements.clock.addEventListener('input', (e) => { if (e.target.value) pickTime('other'); });
  // a length only makes sense once there is a time
  const showClock = () => { form.elements.clock.hidden = form.time.value !== 'other'; };
  form.addEventListener('change', showClock);
  showClock();
  const showLength = () => { $('#howlong', s).hidden = form.time.value === '' || (form.time.value === 'other' && !form.elements.clock.value); };
  // without a time there is nothing to count minutes back from
  const showReminders = () => {
    const allDay = form.time.value === '' || (form.time.value === 'other' && !form.elements.clock.value);
    for (const input of form.querySelectorAll('input[name=remind]')) {
      const short = Number(input.value) > 0 && Number(input.value) < USUAL;
      input.closest('.chip').hidden = allDay && short;
      if (allDay && short && input.checked) form.querySelector(`input[name=remind][value="${USUAL}"]`).checked = true;
    }
    syncChips(form);
  };
  form.addEventListener('change', showReminders);
  form.elements.clock.addEventListener('input', showReminders);
  showReminders();
  form.addEventListener('change', showLength);
  form.elements.clock.addEventListener('input', showLength);
  showLength();
  const one = () => !!span && form.scope.value === 'one';
  const showRepeat = () => { $('#repeating', s).hidden = one(); $('#until', s).hidden = form.repeat.value === 'none'; };
  form.addEventListener('change', (ev) => {
    // the dates shown follow the choice: this one, or the first of the series
    if (ev.target.name === 'scope') {
      first.value = one() ? span.from : item.day;
      last.value = one() ? span.to : item.end > item.day ? item.end : item.day;
      length = L.eventDays(item);
    }
    showRepeat();
  });
  showRepeat();
  s.querySelectorAll('[data-preset]').forEach((b) => { b.onclick = () => { form.elements.title.value = b.dataset.preset; }; });
  onSubmit(s, (f) => {
    const title = L.cap(f.title.value);
    const date = f.date.value;
    if (!title || !date) return;
    const end = f.end.value;
    if (end && (end < date || L.daysBetween(date, end) > L.MAX_SPAN)) return toast(t('badEnd'));
    const starts = f.time.value === 'other' ? f.clock.value.slice(0, 5) : f.time.value;
    const long = Number(f.lasts.value);
    const v = {
      title, day: date, end: end > date ? end : '',
      time: starts, until: starts && long ? L.toHM(L.toMin(starts) + long) : '',
      who: [...f.querySelectorAll('input[name=who]:checked')].map((x) => x.value),
      repeat: f.repeat.value, place: f.place.value.trim(), note: f.note.value.trim(),
      remind: Number(f.remind.value),
    };
    const ends = f.repeat.value !== 'none' ? f.ends.value : '';
    if (!one() && ends && ends < date) return toast(t('badEnd'));
    if (ends) v.ends = ends;
    // left unsaid unless it was ever chosen, so birthdays go on counting by themselves
    if (f.count.checked || item?.count !== undefined) v.count = f.count.checked;
    if (use) { closeSheet(); return use(v); }
    if (one()) app.saveOccurrence(item, span.from, { ...v, repeat: 'none', ends: '' });
    else app.saveEvent(item, v);
    picked = date;
    closeSheet();
    app.repaint();
  });
  const del = $('#del', s);
  if (del) del.onclick = () => { if (!app.armed(del)) return; if (one()) app.removeOccurrence(item, span.from); else app.removeEvent(item); closeSheet(); };
}
