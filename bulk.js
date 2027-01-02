// Add Several: reads a pasted list of tasks and bedtime steps. Nothing is saved here; app.js shows it first.
//   Vacuum the Floor | Helper | Every Day        who: a name, Me or Anyone     when: Every Day, Every Mon, Every Month 5,
//   Bedtime: Shower, Pyjamas, Milk               2027-01-05, or nothing for today
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const PARTS = { morning: 'morning', afternoon: 'afternoon', bedtime: 'bed' };
const plain = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const MOST_LINES = 40;

export function whoIs(text, people, me) {
  const w = plain(text);
  if (w === 'me') return me;
  if (w === 'anyone') return '';
  const exact = people.filter((p) => plain(p.name) === w);
  const found = exact.length ? exact : people.filter((p) => plain(p.name).split(' ').includes(w));
  return found.length === 1 ? found[0].id : null; // nobody, or more than one: never guess
}
export function whenIs(text, today) {
  const w = plain(text || '');
  if (!w || w === 'today' || w === 'once') return { repeat: 'none', day: null, date: today };
  if (w === 'every day') return { repeat: 'daily', day: null, date: today };
  const month = /^every month (\d{1,2})$/.exec(w);
  if (month && month[1] >= 1 && month[1] <= 31) return { repeat: 'monthly', day: Number(month[1]), date: today };
  const week = /^every ([a-z]+)$/.exec(w), day = week ? DAYS.findIndex((d) => week[1] === d || week[1] === { tue: 'tues', thu: 'thurs' }[d] || week[1] === { sun: 'sunday', mon: 'monday', tue: 'tuesday', wed: 'wednesday', thu: 'thursday', fri: 'friday', sat: 'saturday' }[d]) : -1;
  if (day >= 0) return { repeat: 'weekly', day, date: today };
  if (/^\d{4}-\d\d-\d\d$/.test(w) && !Number.isNaN(Date.parse(w))) return { repeat: 'none', day: null, date: w };
  return null;
}
// `tasks`: each with `bad` ('who' or 'when') if it cannot be added, or `have` if the same one is already there.
// `steps`: the whole list for a part of the day, which takes the place of the one before.
export function readList(text, { people, me, today, tasks }) {
  const out = { tasks: [], steps: [] };
  for (const line of String(text).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, MOST_LINES)) {
    const part = /^(morning|afternoon|bedtime)\s*:(.*)$/i.exec(line);
    if (part) {
      const names = part[2].split(',').map((n) => n.trim().slice(0, 40)).filter(Boolean);
      if (names.length) out.steps.push({ when: PARTS[part[1].toLowerCase()], names });
      continue;
    }
    const [title, who = '', when = ''] = line.split('|').map((x) => x.trim());
    if (!title) continue;
    const id = whoIs(who, people, me), at = whenIs(when, today);
    const row = { title: title.slice(0, 120), who: id, asked: who, ...(at || {}), bad: id === null ? 'who' : at ? '' : 'when' };
    const same = (x) => plain(x.title) === plain(row.title) && (x.who || '') === row.who && x.repeat === row.repeat
      && (row.repeat === 'none' ? x.date === row.date : row.repeat === 'daily' || x.day === row.day);
    row.have = !row.bad && (tasks.some((x) => x.live !== false && same(x)) || out.tasks.some(same));
    out.tasks.push(row);
  }
  return out;
}
// Steps that are already there keep their stars; the other parts of the day are left alone.
export function withSteps(missions, steps, periodOf, make) {
  let next = missions;
  for (const s of steps) {
    const old = next.filter((m) => periodOf(m) === s.when);
    next = [...next.filter((m) => periodOf(m) !== s.when), ...s.names.map((n) => old.find((m) => plain(m.name) === plain(n)) || make(n, s.when))];
  }
  return next;
}
