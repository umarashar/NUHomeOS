// The evening at home: the bedtime routine on the family screen, and the switches that change just tonight.
import { t } from './i18n.js';
import { $, esc, openSheet, closeSheet, onSubmit, choice, toast, remember, recall } from './ui.js';
import * as L from './logic.js';
import { hold, chime, startHelp } from './ping.js';
import { initial, shade } from './people.js';
import { bedList, wireStars } from './kids.js';
import { azanOn } from './prayers.js';
import { fmtClock } from './calendar.js';

const minuteNow = () => L.minuteOfDay(new Date());
const clockOf = (min) => fmtClock(L.toHM(min)).replace(/ /g, '\u00a0');
export const bedNow = (app) => (app.kids().length ? L.bedtimeAt(app.house(), app.tonight(), minuteNow()) : null);

// Everything not mentioned stays as it is; a choice made on an earlier evening is dropped.
export function setTonight(app, change) {
  const minute = minuteNow(), next = { ...app.tonight(), ...change, date: L.eveningOf(app.S.today, minute) };
  app.S.tonightCfg = next;
  app.act(app.actions().setTonight(next));
  app.tellSender();
  app.repaint();
}

/* ---------- the switches ---------- */
const toggle = (id, on, label, note = '') => `<button type="button" class="switchrow" role="switch" id="${id}" aria-checked="${on}"><span class="words"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</span><span class="knob ${on ? 'on' : ''}"><i></i></span></button>`;
export function tonightSheet(app) {
  const wall = app.isScreen();
  const s = openSheet(t('tonight'), '<div id="tn"></div>');
  const box = $('#tn', s);
  const paint = () => {
    const cfg = app.house(), now = app.tonight();
    const from = L.toMin(cfg.bedStart) + now.later, to = L.toMin(cfg.bedEnd) + now.later;
    const state = !cfg.bedOn ? t('bedOff') : now.guest ? t('pausedGuest') : now.skip ? t('skipped') : t('fromTo', { from: clockOf(from), to: clockOf(to) });
    box.innerHTML = `${wall ? `<p class="muted">${t('pressHold')}</p>` : ''}
      <section class="evening p-lavender"><div class="evhead"><span class="pic">🌙</span><span class="words"><b>${t('bedRoutine')}</b><small>${esc(state)}</small></span></div>
        ${cfg.bedOn && !now.guest ? `${now.skip ? '' : `<p class="label">${t('startLater')}</p><div class="two">${[30, 60].map((n) => `<button type="button" class="btn light ${now.later === n ? 'on' : ''}" data-later="${n}" aria-pressed="${now.later === n}">${n === 30 ? t('minutes30') : t('hour1')}</button>`).join('')}</div>`}
        <button type="button" class="btn light wide ${now.skip ? 'on' : ''}" id="skip" aria-pressed="${now.skip}">${t(now.skip ? 'bedBackOn' : 'skipTonight')}</button>` : ''}</section>
      <section class="evening p-sand">${toggle('guest', now.guest, `<i class="em">🏡</i>${t('guestMode')}`, now.guest ? t('guestUntil') : '')}
        <p class="small">${t('guestHint')}</p></section>
      <section class="evening p-blue">${toggle('azanon', !now.mute, `<i class="em">🕌</i>${t('playAzan')}`, t('justTonight'))}</section>
      ${!wall && app.isAdmin() ? `<button class="btn wide" data-act="house"><i class="em">⏰</i>${t('usualTimes')}</button>` : ''}`;
    // a passing finger must not change the evening, so the big screen asks for a press and hold
    const press = (el, fn) => { if (!el) return; if (wall) { el.classList.add('holdbtn'); hold(el, 1200, fn); } else el.onclick = fn; };
    box.querySelectorAll('[data-later]').forEach((b) => press(b, () => { const n = Number(b.dataset.later); setTonight(app, { later: now.later === n ? 0 : n }); paint(); }));
    press($('#skip', box), () => { setTonight(app, { skip: !now.skip }); paint(); });
    press($('#guest', box), () => { setTonight(app, { guest: !now.guest }); if (wall) closeSheet(); else paint(); });
    press($('#azanon', box), () => { setTonight(app, { mute: !now.mute }); paint(); });
  };
  paint();
}

/* ---------- the usual times ---------- */
export function houseSheet(app) {
  const c = app.house();
  const prayers = ['Subuh', 'Zohor', 'Asar', 'Maghrib', 'Isyak'];
  const s = openSheet(t('usualTimes'), `<form class="stack" novalidate>
    <label class="switch"><input type="checkbox" name="bedOn" ${c.bedOn ? 'checked' : ''}><span><b>${t('bedRoutine')}</b></span></label>
    <div class="two"><label>${t('starts')}<input type="time" name="bedStart" value="${esc(c.bedStart)}"></label><label>${t('lightsOut')}<input type="time" name="bedEnd" value="${esc(c.bedEnd)}"></label></div>
    <p class="muted small">${t('bedHint')}</p>
    <p class="label">${t('azanWhich')}</p><div class="chips">${prayers.map((p, i) => `<label class="chip radio ${c.azan[i] !== false ? 'on' : ''}"><input type="checkbox" name="azan" value="${i}" ${c.azan[i] !== false ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div>
    <p class="muted small">${t('azanHint')}</p>
    <label class="switch"><input type="checkbox" name="nightOn" ${c.nightOn ? 'checked' : ''}><span><b>${t('nightClock')}</b></span></label>
    <div class="two"><label>${t('from')}<input type="time" name="nightFrom" value="${esc(c.nightFrom)}"></label><label>${t('to')}<input type="time" name="nightTo" value="${esc(c.nightTo)}"></label></div>
    <p class="error" role="alert"></p><button class="btn primary">${t('save')}</button></form>`);
  onSubmit(s, (f) => {
    const e = f.elements, time = (n) => e[n].value.slice(0, 5);
    if (!['bedStart', 'bedEnd', 'nightFrom', 'nightTo'].every((n) => L.toMin(time(n)) !== null) || L.toMin(time('bedEnd')) <= L.toMin(time('bedStart'))) { $('.error', s).textContent = t('badTimes'); return; }
    const ticked = new Set([...f.querySelectorAll('input[name=azan]:checked')].map((x) => Number(x.value)));
    app.saveHouse({ bedOn: e.bedOn.checked, bedStart: time('bedStart'), bedEnd: time('bedEnd'), azan: [0, 1, 2, 3, 4].map((i) => ticked.has(i)), nightOn: e.nightOn.checked, nightFrom: time('nightFrom'), nightTo: time('nightTo') });
    closeSheet();
    toast(t('saved'));
  });
}

/* ---------- bedtime on the family screen ---------- */
// Three sounds an evening: the start, five minutes left, and lights out. They wait for the azan to finish.
export function bedChimes(app, bed) {
  if (azanOn()) return;
  const key = L.eveningOf(app.S.today, minuteNow()) + '_' + bed.from + '_' + bed.stage;
  if (recall('homeos-bed') === key) return;
  remember('homeos-bed', key);
  chime({ on: [523, 659, 784, 1047], soon: [784, 659], night: [659, 523, 392] }[bed.stage]);
}
export function bedPage(app, box, bed) {
  const kids = app.kids();
  if (bed.stage === 'night') {
    const names = kids.map((k) => L.shortName(k.name));
    const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + names.at(-1) : names[0];
    const html = `<div class="goodnight"><span class="pic">🌙</span><h1>${esc(t('goodnight', { names: list }))}</h1><p>${t('sweetDreams')}</p></div>`;
    if (box.lastHtml !== html) { box.innerHTML = html; box.lastHtml = html; }
    return;
  }
  const out = clockOf(bed.to);
  const html = `<div class="bed"><header><span class="pic">🌙</span><div class="grow"><h1>${t('bedRoutine')}</h1><p>${esc(bed.left === 1 ? t('lastMinute', { time: out }) : t('untilOut', { n: bed.left, time: out }))}</p></div><b class="bedclock">${esc(clockOf(minuteNow()).replace(/[\s\u00a0]?[ap]\.?m\.?|[\s\u00a0]?(PG|TGH|PTG|MLM)/i, ''))}</b>
      <div class="bedbtns"><button class="btn holdbtn" id="bedend">${t('holdEnd')}</button><button class="btn holdbtn sosbtn" id="bedhelp"><i class="em">🆘</i>${t('helpHold')}</button></div></header>
    <div class="bedbar ${bed.stage}"><i style="width:${Math.round(bed.part * 100)}%"></i></div>
    <div class="bedkids" style="--n:${Math.min(3, kids.length)}">${kids.map((k) => { const { rows, done } = bedList(app, k.id.slice(4)); return `<section class="${shade(app, k.id)}"><h2>${initial(app, k.id, 'mid')}<span class="grow">${esc(L.shortName(k.name))}</span><small>${t('doneOf', { done, total: rows.length })}</small></h2>${rows.map((m) => `<button class="bedtask ${m.done ? 'on' : ''}" data-kidid="${esc(k.id.slice(4))}" data-mission="${esc(m.id)}" aria-pressed="${m.done}"><span class="pic">${esc(m.pic)}</span><span class="title">${esc(m.name)}</span><span class="tick">${m.done ? '✓' : ''}</span></button>`).join('')}</section>`; }).join('')}</div></div>`;
  if (box.lastHtml === html) return;
  box.innerHTML = html; box.lastHtml = html;
  wireStars(app, box);
  hold($('#bedend', box), 3000, () => { setTonight(app, { skip: true }); toast(t('bedEnded'), () => setTonight(app, { skip: false })); });
  hold($('#bedhelp', box), 2000, () => startHelp(app));
}
