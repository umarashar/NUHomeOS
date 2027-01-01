// When to remind people about events and holidays. The app works out the list and hands it to the sender,
// which only has to send each one when its time comes.
import * as L from './logic.js';
import { HOLIDAYS, holidaysOn } from './holidays.js';

export const USUAL = 1440; // one day before
export const CHOICES = [0, 5, 30, 60, 1440, 2880]; // minutes before; 0 is none
export const ALL_DAY_HOUR = '09:00'; // something with no time is reminded about at this hour
export const AHEAD = 60; // days of the calendar worked out at a time
export const MOST = 300;

// Events saved before reminders existed have the usual one. "5 minutes before" means nothing without a time.
export const remindOf = (e) => {
  const n = CHOICES.includes(e?.remind) ? e.remind : USUAL;
  return !e?.time && n > 0 && n < USUAL ? USUAL : n;
};

// Malaysia keeps the same clock all year.
const moment = (day, time) => Date.parse(`${day}T${time || ALL_DAY_HOUR}:00+08:00`);

// Who an event's reminder goes to: the people it is for, or everyone when it is for the whole family.
// Children have no phone, so something only for them goes to the parents and other adults.
export function hearers(e, members) {
  const phones = members.filter((m) => m.active && m.role !== 'screen');
  if (!e.who?.length) return phones;
  const named = phones.filter((m) => e.who.includes(m.id));
  return named.length ? named : phones.filter((m) => m.role !== 'helper');
}

// Every reminder still to come, soonest first: { id, at, event | holiday, day, time, people }.
export function dueList(events, members, today, now) {
  const out = [];
  const everyone = hearers({}, members);
  // two days further than we send for, so a reminder two days early is not missed
  for (let i = 0; i <= AHEAD + 2; i++) {
    const day = L.addDays(today, i);
    for (const e of events) {
      const before = remindOf(e);
      if (!before || L.eventSpan(e, day)?.from !== day) continue;
      out.push({ id: `${e.id}|${day}`, at: moment(day, e.time) - before * 60000, event: e, day, time: e.time || '', people: hearers(e, members) });
    }
    HOLIDAYS.forEach((h, n) => {
      if (h[0] === day) out.push({ id: `hol|${day}|${h[1][0]}`, at: moment(day, '') - USUAL * 60000, holiday: n, day, time: '', people: everyone });
    });
  }
  const last = moment(L.addDays(today, AHEAD), '23:59');
  return out.filter((x) => x.at > now && x.at <= last && x.people.length).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
export const holidayName = (day, n, lang) => holidaysOn(day, lang)[HOLIDAYS.filter((h) => h[0] === day).indexOf(HOLIDAYS[n])]?.name || '';
