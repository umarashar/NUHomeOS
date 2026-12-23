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

// The family calendar. Weekly events come round on the same weekday from their first day, yearly ones on the same date.
// An event with an end date covers every day up to it, and so does each time it comes round.
function startsOn(e, day) {
  if (day === e.day) return true;
  if (day < e.day) return false;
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
