// Pure helpers: dates, money, which tasks show today, what the helper is owed.
export const TZ = 'Asia/Kuala_Lumpur';

export function todayStr(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
export const dayOf = (ms) => (ms ? todayStr(new Date(ms)) : '');

export function parseRM(text) {
  const s = String(text).trim().replace(/^rm\s*/i, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [r, c = ''] = s.split('.');
  return Number(r) * 100 + Number((c + '00').slice(0, 2));
}
export function fmtRM(sen) {
  const a = Math.abs(sen);
  return (sen < 0 ? '−' : '') + 'RM ' + Math.floor(a / 100).toLocaleString('en-MY') + '.' + String(a % 100).padStart(2, '0');
}

// The date a monthly task falls on in this month: day 31 means the last day of a shorter month.
export function monthDue(today, day) {
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return today.slice(0, 8) + String(Math.min(Math.max(1, day || 1), last)).padStart(2, '0');
}
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function tasksForToday(tasks, done, today) {
  const ticked = new Map(done.map((d) => [d.id, d]));
  const due = [], later = [];
  const row = (task, o = {}) => ({ task, done: false, by: null, overdue: false, date: task.date || '', ...o });
  for (const t of tasks) {
    if (t.repeat === 'daily' || (t.repeat === 'weekly' && t.day === weekday(today))) {
      const d = ticked.get(t.id + '_' + today);
      due.push(row(t, { done: !!d, by: d ? d.by : null }));
    } else if (t.repeat === 'monthly') {
      const date = monthDue(today, t.day);
      const made = dayOf(t.createdAt);
      // added after this month's date had passed: it starts next month
      const skip = made.slice(0, 7) === today.slice(0, 7) && date < made;
      const paid = t.doneAt && dayOf(t.doneAt).slice(0, 7) === today.slice(0, 7);
      if (paid && dayOf(t.doneAt) === today) due.push(row(t, { done: true, by: t.doneBy, date }));
      else if (!paid && !skip && date <= today) due.push(row(t, { overdue: date < today, date }));
      else {
        // the next date always shows under "coming up", so a bill never drops out of sight.
        // One still due this month can be ticked early (paid before the date).
        const next = !paid && !skip && date > today ? date : monthDue(addDays(monthDue(today, 31), 1), t.day);
        later.push(row(t, { date: next, early: next.slice(0, 7) === today.slice(0, 7) }));
      }
    } else if (t.repeat === 'none') {
      if (t.doneAt) {
        if (dayOf(t.doneAt) === today) due.push(row(t, { done: true, by: t.doneBy }));
      } else if (!t.date || t.date <= today) {
        due.push(row(t, { overdue: !!t.date && t.date < today }));
      } else later.push(row(t));
    }
  }
  later.sort((a, b) => a.date.localeCompare(b.date));
  due.sort((a, b) => Number(a.done) - Number(b.done) || Number(b.overdue) - Number(a.overdue) || a.task.title.localeCompare(b.task.title));
  return { due, later };
}

// The little house: up to nine windows, all lit only when everything is done.
export function houseWindows(done, total) {
  const n = Math.min(total, 9);
  if (done >= total) return { n, lit: n };
  return { n, lit: total <= 9 ? done : Math.floor((done / total) * n) };
}

export const BADGES = [['badgeFirst', 1], ['badgeHands', 10], ['badgeStar', 30], ['badgeSuper', 75]];
export function kidProgress(stats) {
  const stars = Math.max(0, stats?.stars || 0), spent = stats?.spent || 0;
  return { stars, balance: Math.max(0, stars - spent), level: Math.floor(stars / 10) + 1, step: stars % 10, badges: BADGES.filter(([, need]) => stars >= need).map(([k]) => k) };
}

// State of each cash entry that other entries point at.
export function entryFlags(entries) {
  const reversed = new Set(entries.filter((e) => e.kind === 'reversal').map((e) => e.ref));
  const repaid = new Set(entries.filter((e) => e.kind === 'repay' && !reversed.has(e.id)).map((e) => e.ref));
  return { reversed, repaid };
}
export function owedEntries(entries, members) {
  const { reversed, repaid } = entryFlags(entries);
  const helpers = new Set(members.filter((m) => m.role === 'helper').map((m) => m.id));
  return entries.filter((e) => e.kind === 'expense' && e.own && helpers.has(e.by) && !reversed.has(e.id) && !repaid.has(e.id));
}

export function toCSV(entries, members) {
  const name = (id) => (members.find((m) => m.id === id) || {}).name || id;
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const head = 'Date,Type,Category,Note,By,Amount (RM),Paid with own money,Receipt';
  const rows = [...entries].sort((a, b) => a.at - b.at).map((e) =>
    [cell(e.date), cell(e.kind), cell(e.cat), cell(e.note), cell(name(e.by)), (e.sen / 100).toFixed(2), e.own ? 'yes' : 'no', e.hasReceipt ? 'yes' : 'no'].join(','));
  return [head, ...rows].join('\n');
}

// How far into night it is, from 0 (day) to 1 (night), in minutes after midnight in Malaysia.
// The family screen dims through the evening and lightens again at dawn.
export const DUSK = [18 * 60, 20 * 60];
export const DAWN = [6 * 60 + 30, 7 * 60 + 30];
export function nightLevel(min) {
  if (min >= DUSK[1] || min < DAWN[0]) return 1;
  if (min >= DUSK[0]) return (min - DUSK[0]) / (DUSK[1] - DUSK[0]);
  if (min < DAWN[1]) return 1 - (min - DAWN[0]) / (DAWN[1] - DAWN[0]);
  return 0;
}
export function minuteOfDay(date) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date).split(':').map(Number);
  return h * 60 + m;
}

// The family calendar. Events can come round every day, week, two weeks (all from their first day), month or year (same date).
// 'ends' is the last day a new one may start; 'skip' lists the starting dates that were taken out of the series.
// An event with an end date covers every day up to it, and so does each time it comes round.
function startsOn(e, day) {
  if (day < e.day || (e.repeat !== 'none' && e.skip?.includes(day))) return false;
  if (day === e.day) return true;
  if (e.ends && day > e.ends) return false;
  if (e.repeat === 'day') return true;
  if (e.repeat === 'fortnight') return daysBetween(e.day, day) % 14 === 0;
  // the 31st falls on the last day of a shorter month
  if (e.repeat === 'month') return day === monthDue(day, Number(e.day.slice(8)));
  if (e.repeat === 'week') return weekday(day) === weekday(e.day);
  // a 29 February date falls on the 28th in other years
  if (e.repeat === 'year') return day.slice(5, 7) === e.day.slice(5, 7) && day === monthDue(day, Number(e.day.slice(8)));
  return false;
}
export const MAX_SPAN = 366;
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
// how many days an event runs past its first one
export const eventDays = (e) => (e?.end > e?.day ? Math.min(daysBetween(e.day, e.end), MAX_SPAN) : 0);
// The occurrence that covers a day, as { from, to }, or null.
export function eventSpan(e, day) {
  if (day < e.day) return null;
  const more = eventDays(e);
  for (let back = 0; back <= more; back++) {
    const from = addDays(day, -back);
    if (startsOn(e, from)) return { from, to: addDays(from, more) };
  }
  return null;
}
export const eventOn = (e, day) => !!eventSpan(e, day);
export const eventsOn = (events, day) => events.filter((e) => eventOn(e, day))
  .sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title));

// Every date the family calendar holds from a month back to a year ahead, one entry each, for the phones' calendars.
export function feedEvents(events, today, { back = 31, ahead = 366 } = {}) {
  const out = [];
  for (let i = -back; i <= ahead; i++) {
    const day = addDays(today, i);
    for (const e of events) {
      if (!startsOn(e, day)) continue;
      const more = eventDays(e);
      out.push({ id: e.id, title: e.title, day, end: more ? addDays(day, more) : '', time: e.time || '', until: e.until || '', place: e.place || '' });
    }
  }
  return out;
}

// Days to go to the things worth counting down to, soonest first. Birthdays count themselves for the last month.
const BIRTHDAY = /birthday|hari jadi|hari lahir|ulang tahun/i;
export function countdowns(events, today, { most = 3, birthdayWithin = 30 } = {}) {
  const out = [];
  for (const e of events) {
    const asked = !!e.count;
    if (!asked && !(e.count === undefined && e.repeat === 'year' && BIRTHDAY.test(e.title))) continue;
    const within = asked ? 400 : birthdayWithin;
    for (let i = 0; i <= within; i++) {
      const day = addDays(today, i);
      if (eventSpan(e, day)?.from === day) { out.push({ e, day, days: i }); break; }
    }
  }
  return out.sort((a, b) => a.days - b.days || a.e.title.localeCompare(b.e.title)).slice(0, most);
}

// Every task that falls on a day, for the calendar.
export function tasksOn(tasks, day) {
  return tasks.filter((t) => {
    if (t.repeat === 'none') return t.date === day;
    if (day < dayOf(t.createdAt)) return false;
    if (t.repeat === 'daily') return true;
    if (t.repeat === 'weekly') return t.day === weekday(day);
    return day === monthDue(day, t.day);
  }).sort((a, b) => a.title.localeCompare(b.title));
}

// The first letter of what people type. Names like iPad, and words in other scripts, are left alone.
export const cap = (text) => { const s = String(text ?? '').trim(); return /^\p{Ll}(?!\p{Lu})/u.test(s) ? s[0].toUpperCase() + s.slice(1) : s; };

// Where a line may break. Non-breaking spaces keep an amount or time in one piece, stop a dash or dot from starting
// a line, and keep a short last word with the one before it, so no word is left alone at the end.
const NB = '\u00a0', PAIR = 15;
const UNITS = 'am|pm|a\\.m\\.|p\\.m\\.|PG|TGH|PTG|MLM|kg|g|ml|l|km|cm|min|mnt|hr|jam|pcs|pack|packs|tray|h';
export function flow(text) {
  const s = String(text ?? '')
    .replace(new RegExp(`(\\d) (?=(?:${UNITS})(?![\\p{L}]))`, 'giu'), '$1' + NB)
    .replace(/\bRM (?=[\d−-])/g, 'RM' + NB)
    .replace(/ (?=[–—·/&] )/g, NB);
  const words = s.split(' ');
  if (words.length < 3) return s;
  const last = words.pop();
  const joined = words.at(-1) + NB + last;
  const pair = words.at(-1).split(NB).pop().length + 1 + last.length;
  return pair <= PAIR && joined.length <= 18 ? [...words.slice(0, -1), joined].join(' ') : [...words, last].join(' ');
}
// ---------- times within a day ----------
export const toMin = (hm) => (/^\d\d:\d\d$/.test(hm || '') ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
export const toHM = (min) => { const m = Math.max(0, Math.min(1439, Math.round(min))); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const USUAL_LENGTH = 60; // events saved without an end time are drawn an hour long
// How an event sits on one day: { from, to } in minutes, or null when it has no time on that day.
// The time belongs to the first day of something that lasts several days.
export function eventHours(e, day) {
  const span = eventSpan(e, day);
  const from = toMin(e.time);
  if (!span || from === null || day !== span.from) return null;
  const until = toMin(e.until);
  return { from, to: Math.min(1440, until !== null && until > from ? until : from + USUAL_LENGTH) };
}

// Events that overlap share the width: each gets a lane, and the number of lanes in its group.
export function inLanes(items) {
  const sorted = [...items].sort((a, b) => a.from - b.from || b.to - a.to);
  const out = [];
  let group = [], ends = [], latest = -1;
  const close = () => { for (const x of group) out.push({ ...x, lanes: ends.length }); group = []; ends = []; };
  for (const x of sorted) {
    if (x.from >= latest) { close(); latest = -1; }
    let lane = ends.findIndex((end) => end <= x.from);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = x.to;
    latest = Math.max(latest, x.to);
    group.push({ ...x, lane });
  }
  close();
  return out;
}

// What comes next, soonest first. Timed things still to finish today come before things that last all day,
// and something lasting several days is named once.
export function upcoming(events, today, minute, { days = 14, most = 4 } = {}) {
  const out = [], told = new Set();
  for (let i = 0; i <= days && out.length < most; i++) {
    const day = addDays(today, i);
    const found = [];
    for (const e of eventsOn(events, day)) {
      const { from, to } = eventSpan(e, day);
      if (told.has(e.id + from)) continue;
      const hours = eventHours(e, day);
      if (i === 0 && hours && hours.to <= minute && to === day) continue; // already over
      told.add(e.id + from);
      found.push({ e, day, hours, last: to, now: i === 0 && !!hours && hours.from <= minute });
    }
    found.sort((a, b) => Number(!a.hours) - Number(!b.hours) || (a.hours?.from ?? 0) - (b.hours?.from ?? 0));
    out.push(...found);
  }
  return out.slice(0, most);
}

// ---------- a colour for each person ----------
// Everyone in the same order everywhere: parents, children, then the helper.
export function household(members, kids) {
  const here = members.filter((m) => m.active && m.role !== 'screen');
  return [...here.filter((m) => m.role !== 'helper').sort((a, b) => b.name.localeCompare(a.name)), ...kids,
    ...here.filter((m) => m.role === 'helper').sort((a, b) => a.name.localeCompare(b.name))];
}
export const COLOURS = ['blue', 'rose', 'green', 'lavender', 'teal', 'peach', 'olive'];
// The family's own choices come first. Everyone else gets a colour nobody has yet, always in the same order,
// so a person looks the same on every phone and on the big screen.
export function colourMap(members, kids, chosen = {}) {
  const map = {}, used = new Set();
  const people = household(members, kids).map((p) => [p.id, p.id.startsWith('kid:') ? ['green', 'lavender'] : p.role === 'helper' ? ['teal'] : ['blue', 'rose']]);
  for (const [id] of people) if (COLOURS.includes(chosen?.[id])) { map[id] = chosen[id]; used.add(chosen[id]); }
  // first the usual colours for parents, children and helper, then whatever is left for anyone else
  for (const pass of [(wish) => wish, () => COLOURS]) {
    for (const [id, wish] of people) {
      const free = map[id] ? null : pass(wish).find((c) => !used.has(c));
      if (free) { map[id] = free; used.add(free); }
    }
  }
  people.forEach(([id], i) => { map[id] = map[id] || COLOURS[i % COLOURS.length]; });
  return map;
}
// A long name is cut to its first word where there is little room.
export const shortName = (name) => (name.length > 11 && name.includes(' ') ? name.split(' ')[0] : name);
// Sand means it is for more than one person. No names at all means the whole family.
export const sharedColour = (who, colours) => (who?.length === 1 ? colours[who[0]] || 'sand' : 'sand');

// ---------- the evening: bedtime, guest mode and the night clock ----------
export const HOUSE = {
  bedOn: true, bedStart: '21:00', bedEnd: '21:30',
  azan: [true, true, true, true, true],
  frameAfter: 5, frameEvery: 30, frameInfo: true, nightOn: true, nightFrom: '21:30', nightTo: '06:00',
};
export const houseCfg = (doc) => ({ ...HOUSE, ...(doc || {}) });
export const MORNING = 6 * 60;
// An evening lasts until 6 in the morning, so a choice made for tonight undoes itself.
export const eveningOf = (today, minute) => (minute < MORNING ? addDays(today, -1) : today);
export function tonightNow(doc, today, minute) {
  const on = !!doc && doc.date === eveningOf(today, minute);
  return { later: on ? doc.later || 0 : 0, skip: on && !!doc.skip, guest: on && !!doc.guest, mute: on && !!doc.mute };
}
// The bedtime routine at this minute, or null when it is not running.
export function bedtimeAt(cfg, tonight, minute) {
  const from = toMin(cfg.bedStart) + tonight.later, to = Math.min(1439, toMin(cfg.bedEnd) + tonight.later);
  if (!cfg.bedOn || tonight.skip || tonight.guest || !(to > from) || minute < from || minute >= to + 3) return null;
  return { from, to, left: Math.max(0, to - minute), part: Math.min(1, (minute - from) / (to - from)), stage: minute >= to ? 'night' : to - minute <= 5 ? 'soon' : 'on' };
}
export function isNight(cfg, minute) {
  const from = toMin(cfg.nightFrom), to = toMin(cfg.nightTo);
  return cfg.nightOn && (from > to ? minute >= from || minute < to : minute >= from && minute < to);
}
export const mondayOf = (day) => addDays(day, -((weekday(day) + 6) % 7));

// ---------- children's routines ----------
export const PERIODS = ['morning', 'afternoon', 'bed', 'chores'];
export const periodNow = (minute) => (minute < 12 * 60 ? 'morning' : minute < 17 * 60 ? 'afternoon' : 'bed');
export const periodOf = (m) => (PERIODS.includes(m.when) ? m.when : 'chores');
