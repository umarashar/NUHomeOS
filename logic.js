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

export function tasksForToday(tasks, done, today) {
  const ticked = new Map(done.map((d) => [d.id, d]));
  const due = [], later = [];
  for (const t of tasks) {
    if (t.repeat === 'daily' || (t.repeat === 'weekly' && t.day === weekday(today))) {
      const d = ticked.get(t.id + '_' + today);
      due.push({ task: t, done: !!d, by: d ? d.by : null, overdue: false });
    } else if (t.repeat === 'none') {
      if (t.doneAt) {
        if (dayOf(t.doneAt) === today) due.push({ task: t, done: true, by: t.doneBy, overdue: false });
      } else if (!t.date || t.date <= today) {
        due.push({ task: t, done: false, by: null, overdue: !!t.date && t.date < today });
      } else later.push({ task: t, done: false, by: null, overdue: false });
    }
  }
  later.sort((a, b) => a.task.date.localeCompare(b.task.date));
  due.sort((a, b) => Number(a.done) - Number(b.done) || Number(b.overdue) - Number(a.overdue) || a.task.title.localeCompare(b.task.title));
  return { due, later };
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
