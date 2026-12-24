// The family calendar: what's on, who it is for, and which tasks fall on each day.
import { t, locale, getLang } from './i18n.js';
import { $, esc, openOverlay, closeOverlay, openSheet, closeSheet, onSubmit, choice, toast, syncChips } from './ui.js';
import * as L from './logic.js';
import { eventPic, taskPic } from './pictures.js';
import { holidaysOn } from './holidays.js';

let month = '', picked = '';
export function resetCalendar(day) { picked = day; month = day.slice(0, 7); }

const fmtClock = (hm) => (hm ? new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date('2000-01-01T' + hm + ':00Z')) : t('allDay'));
const forWhom = (app, e) => (e.who?.length ? e.who.map(app.nameOf).join(', ') : t('wholeFamily'));
const repeats = (e) => (e.repeat === 'week' ? t('weekly') : e.repeat === 'year' ? t('everyYear') : '');
const mayChange = (app, e) => app.isParent() || e.addedBy === app.S.user;

const PALM = '🌴';
const holidayNote = (h) => [t('holiday'), h.note === 'tentative' ? t('tentative') : h.note === 'employer' ? t('byEmployer') : '', h.where === 'kl' ? t('klOnly') : h.where === 'sel' ? t('selOnly') : ''].filter(Boolean).join(' · ');

const shortDate = (app, d) => app.fmtDate(d, { day: 'numeric', month: 'short' });
function eventRow(app, e, day) {
  const { from, to } = L.eventSpan(e, day);
  const long = to > from;
  const when = [long ? shortDate(app, from) + ' – ' + shortDate(app, to) : '', long && !e.time ? '' : fmtClock(e.time)];
  return `<button type="button" class="shoprow evrow" data-ev="${esc(e.id)}" data-on="${day}">
  <span class="pic">${eventPic(e.title)}</span><span class="title">${esc(e.title)}<span class="sub">${esc([...when, forWhom(app, e), repeats(e)].filter(Boolean).join(' · '))}</span></span></button>`;
}

// The next seven days, for the strip across the family screen and the top of the Today page.
export function whatsOn(app, most = 4) {
  const rows = [], told = new Set(); // something lasting several days is named once
  for (let i = 0; i < 7 && rows.length < most; i++) {
    const day = L.addDays(app.S.today, i);
    const found = [...holidaysOn(day, getLang()).map((h) => ({ pic: PALM, text: h.name })),
      ...L.eventsOn(app.S.events, day).flatMap((e) => {
        const { from, to } = L.eventSpan(e, day);
        if (told.has(e.id + from)) return [];
        told.add(e.id + from);
        const text = (e.time && day === from ? fmtClock(e.time) + ' ' : '') + e.title + (to > from ? '\u00a0· ' + t('until', { date: shortDate(app, to) }).replace(/ /g, '\u00a0') : '');
        return [{ pic: eventPic(e.title), text }];
      })];
    for (const x of found) if (rows.length < most) rows.push({ ...x, day, i });
  }
  return rows.map((x) => `<span class="on-item ${x.i === 0 ? 'now' : ''}"><span>${x.pic}</span><span><b>${esc(x.i === 0 ? t('today') : x.i === 1 ? t('tomorrow') : app.fmtDate(x.day, { weekday: 'short', day: 'numeric' }))}</b> ${esc(x.text)}</span></span>`).join('');
}

export function openCalendar(app, day) {
  resetCalendar(day || app.S.today);
  openOverlay('cal', (box) => paintCalendar(app, box));
}

export function paintCalendar(app, box) {
  const S = app.S;
  if (!picked) resetCalendar(S.today);
  const [y, m] = month.split('-').map(Number);
  const first = month + '-01';
  const start = L.addDays(first, -L.weekday(first)); // weeks start on Sunday
  const cells = Math.ceil((L.weekday(first) + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7) * 7;
  const names = Array.from({ length: 7 }, (_, i) => app.fmtDate(L.addDays('2023-01-01', i), { weekday: 'short' }));

  const cell = (i) => {
    const day = L.addDays(start, i);
    // daily chores would fill every square, so they only show in the day's own list
    const holidays = holidaysOn(day, getLang());
    const marks = [
      ...holidays.map((h) => ({ cls: 'hol', pic: PALM, text: h.name })),
      ...L.eventsOn(S.events, day).map((e) => ({ cls: 'ev', pic: eventPic(e.title), text: e.title })),
      ...L.tasksOn(S.tasks, day).filter((x) => x.repeat !== 'daily').map((x) => ({ cls: 'tk', pic: taskPic(x.title), text: x.title })),
    ];
    const shown = marks.slice(0, marks.length > 3 ? 2 : 3);
    return `<button type="button" class="calcell ${day.slice(0, 7) === month ? '' : 'out'} ${day === S.today ? 'today' : ''} ${day === picked ? 'on' : ''} ${holidays.length ? 'holiday' : ''}" data-day="${day}" aria-pressed="${day === picked}" aria-label="${esc(app.fmtDate(day, { day: 'numeric', month: 'long' }) + (marks.length ? ': ' + marks.map((x) => x.text).join(', ') : ''))}">
      <span class="num">${Number(day.slice(8))}</span>${shown.map((x) => `<span class="calchip ${x.cls}"><i>${x.pic}</i> ${esc(x.text)}</span>`).join('')}${marks.length > shown.length ? `<span class="calmore">+${marks.length - shown.length}</span>` : ''}</button>`;
  };

  const events = L.eventsOn(S.events, picked);
  const tasks = L.tasksOn(S.tasks, picked);
  const ticked = new Set(picked === S.today ? S.done.map((d) => d.task) : []);
  const done = (x) => (x.repeat === 'none' || x.repeat === 'monthly' ? !!x.doneAt && (x.repeat === 'none' || L.dayOf(x.doneAt).slice(0, 7) === picked.slice(0, 7)) : ticked.has(x.id));
  const full = box.id === 'full';

  box.innerHTML = `<div class="calwrap">
    <header class="calhead">
      <button type="button" class="btn calnav" data-nav="-1" aria-label="${t('prevMonth')}">‹</button>
      <h2>${esc(app.fmtDate(first, { month: 'long', year: 'numeric' }))}</h2>
      <button type="button" class="btn calnav" data-nav="1" aria-label="${t('nextMonth')}">›</button>
      <button type="button" class="btn" data-nav="0">${t('today')}</button>
      ${full ? `<button type="button" class="btn calclose">${t('close')}</button>` : ''}
    </header>
    <div class="calbody">
      <div class="calgrid">${names.map((n) => `<span class="calday">${esc(n)}</span>`).join('')}${Array.from({ length: cells }, (_, i) => cell(i)).join('')}</div>
      <section class="calpanel">
        <h2>${esc(app.fmtDate(picked, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
        ${holidaysOn(picked, getLang()).map((h) => `<div class="shoprow holrow"><span class="pic">${PALM}</span><span class="title">${esc(h.name)}<span class="sub">${esc(holidayNote(h))}</span></span></div>`).join('')}
        ${events.map((e) => eventRow(app, e, picked)).join('') || (holidaysOn(picked, getLang()).length ? '' : `<p class="muted">${t('nothingOn')}</p>`)}
        <button type="button" class="btn primary wide" data-new>＋ ${t('addEvent')}</button>
        ${tasks.length ? `<h3>${t('tasks')}</h3><ul class="card list">${tasks.map((x) => `<li class="row ${done(x) ? 'off' : ''}"><div class="main"><span class="title">${taskPic(x.title)} ${esc(x.title)}</span><span class="sub">${esc(x.who ? app.nameOf(x.who) : t('anyone'))}${done(x) ? ' ✓' : ''}</span></div></li>`).join('')}</ul>` : ''}
        ${app.canAddTask() ? `<button type="button" class="btn wide" data-newtask>✅ ${t('addTask')}</button>` : ''}
      </section>
    </div></div>`;

  const repaint = () => paintCalendar(app, box);
  box.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { picked = b.dataset.day; month = picked.slice(0, 7); repaint(); }; });
  box.querySelectorAll('[data-nav]').forEach((b) => {
    b.onclick = () => {
      const step = Number(b.dataset.nav);
      if (!step) resetCalendar(S.today);
      else {
        month = new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
        picked = month === S.today.slice(0, 7) ? S.today : month + '-01';
      }
      repaint();
    };
  });
  box.querySelectorAll('[data-ev]').forEach((b) => {
    b.onclick = () => {
      const e = S.events.find((x) => x.id === b.dataset.ev);
      if (!e) return;
      if (mayChange(app, e)) eventSheet(app, e, b.dataset.on);
      else toast([e.title, fmtClock(e.time), forWhom(app, e)].join(' · '));
    };
  });
  $('[data-new]', box).onclick = () => eventSheet(app, null, picked);
  const task = $('[data-newtask]', box);
  if (task) task.onclick = () => app.addTask(picked);
  const close = $('.calclose', box);
  if (close) close.onclick = () => closeOverlay();
}

// Common things are one tap, so the screen's keyboard is rarely needed.
const PRESETS = ['ev_dinner', 'ev_appointment', 'ev_birthday', 'ev_work', 'ev_travel', 'ev_party', 'ev_school'];
const TIMES = ['', '12:00', '18:00', '19:00', '20:00', '21:00'];

export function eventSheet(app, item, day) {
  const time = item?.time || '';
  const who = new Set(item?.who || []);
  const people = app.people();
  const s = openSheet(t(item ? 'editEvent' : 'addEvent'), `<form class="stack">
    <div class="chips">${PRESETS.map((k) => `<button type="button" class="chip add" data-preset="${esc(t(k))}">${eventPic(t(k))} ${t(k)}</button>`).join('')}</div>
    <label>${t('eventWhat')}<input name="title" autocapitalize="words" maxlength="80" value="${esc(item?.title || '')}" required></label>
    <label>${t('startDate')}<input name="date" type="date" value="${esc(item ? item.day : day)}" required></label>
    <label>${t('endDate')}<input name="end" type="date" value="${esc(item ? (item.end > item.day ? item.end : item.day) : day)}"></label>
    <p class="muted small">${t('endHint')}</p>
    <p class="label">${t('eventTime')}</p>${choice('time', [...TIMES.map((x) => [x, fmtClock(x)]), ['other', t('otherTime')]], TIMES.includes(time) ? time : 'other')}
    <input name="clock" type="time" value="${esc(TIMES.includes(time) ? '' : time)}" aria-label="${t('otherTime')}">
    <p class="label">${t('eventWho')}</p><div class="chips">${people.map((p) => `<label class="chip radio ${who.has(p.id) ? 'on' : ''}"><input type="checkbox" name="who" value="${esc(p.id)}" ${who.has(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div>
    <p class="muted small">${t('eventWhoHint')}</p>
    <p class="label">${t('repeat')}</p>${choice('repeat', [['none', t('once')], ['week', t('weekly')], ['year', t('everyYear')]], item?.repeat || 'none')}
    <button class="btn primary">${t('save')}</button>
    ${item ? `<button class="btn danger" type="button" id="del">${t('remove')}</button>` : ''}</form>`);
  const form = $('form', s);
  const pickTime = (value) => { form.querySelector(`input[name=time][value="${value}"]`).checked = true; syncChips(form); };
  // moving the start moves the end with it, so the event keeps its length
  let length = L.eventDays(item);
  const { date: first, end: last } = form.elements;
  first.addEventListener('change', () => { if (first.value) last.value = L.addDays(first.value, length); });
  last.addEventListener('change', () => { if (last.value >= first.value) length = L.eventDays({ day: first.value, end: last.value }); });
  form.elements.clock.addEventListener('input', (e) => { if (e.target.value) pickTime('other'); });
  s.querySelectorAll('[data-preset]').forEach((b) => { b.onclick = () => { form.elements.title.value = b.dataset.preset; }; });
  onSubmit(s, (f) => {
    const title = f.title.value.trim();
    const date = f.date.value;
    if (!title || !date) return;
    const end = f.end.value;
    if (end && (end < date || L.daysBetween(date, end) > L.MAX_SPAN)) return toast(t('badEnd'));
    const v = {
      title, day: date, end: end > date ? end : '',
      time: f.time.value === 'other' ? f.clock.value.slice(0, 5) : f.time.value,
      who: [...f.querySelectorAll('input[name=who]:checked')].map((x) => x.value),
      repeat: f.repeat.value,
    };
    app.saveEvent(item, v);
    picked = date; month = date.slice(0, 7);
    closeSheet();
    app.repaint();
  });
  const del = $('#del', s);
  if (del) del.onclick = () => { if (!app.armed(del)) return; app.removeEvent(item); closeSheet(); };
}
