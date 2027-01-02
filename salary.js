// The helper's salary record: pay sums, and choosing what goes on a statement.
// Pure functions only. No names or amounts are written here: they live in the private database.
import { todayStr, addDays } from './logic.js';

// ---------- numbers ----------
export const fmtIDR = (n) => 'Rp ' + Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
// "4,500,000" or "4.500.000" or "Rp 4500000": whole rupiah
export function parseIDR(text) {
  const s = String(text).trim().replace(/^(rp|idr)\s*/i, '').replace(/[.,]00$/, '').replace(/[.,\s](?=\d{3}(\D|$))/g, '');
  return /^\d{1,10}$/.test(s) ? Number(s) : null;
}

// ---------- entries ----------
export const salaryMoney = ({ basicSen = 0, extraSen = 0, deductSen = 0 }) => basicSen + extraSen - deductSen;
export const cancelledIds = (list) => new Set(list.filter((e) => e.kind === 'reversal').map((e) => e.ref));
// What was paid, shown against the usual pay: anything short of it is a deduction, anything over is extra.
export function splitPay(paid, basic, extra) {
  if (!basic) return { basicSen: paid, extraSen: 0, deductSen: 0 };
  const short = basic + extra - paid;
  return short >= 0 ? { basicSen: basic, extraSen: extra, deductSen: short } : { basicSen: basic, extraSen: extra - short, deductSen: 0 };
}
// Who the money was sent to. Kept in the record's note field; blank means the helper herself.
export const paidTo = (e, holder) => (e.note || '').trim() || holder;
export function byReceiver(list, holder) {
  const out = new Map();
  for (const e of list) {
    const name = paidTo(e, holder), key = name.toLowerCase();
    const row = out.get(key) || { name, n: 0, sen: 0, idr: 0 };
    row.n++; row.sen += e.sen; row.idr += e.idr || 0;
    out.set(key, row);
  }
  return [...out.values()];
}
// payments that still stand, newest first
export function validSalaries(list) {
  const off = cancelledIds(list);
  return list.filter((e) => e.kind === 'salary' && !off.has(e.id)).sort(newest);
}
export const newest = (a, b) => (a.date === b.date ? (b.at || 0) - (a.at || 0) : a.date < b.date ? 1 : -1);
export const totals = (list) => list.reduce((a, e) => ({ sen: a.sen + e.sen, idr: a.idr + (e.idr || 0) }), { sen: 0, idr: 0 });

// N months back from today, as a first date to include
export function monthsBack(today, n) {
  const [y, m, d] = today.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return addDays(first.toISOString().slice(0, 8) + String(Math.min(d, last)).padStart(2, '0'), 1);
}
export const inPeriod = (list, from, to) => list.filter((e) => e.date >= from && e.date <= to);
export const monthEnd = (ym) => addDays(addDays(ym + '-28', 4).slice(0, 8) + '01', -1);
export function monthRange(from, to) {
  const out = [], ok = /^\d{4}-\d{2}$/;
  if (!ok.test(from) || !ok.test(to)) return out;
  for (let m = from; m <= to && out.length < 36; m = addDays(m + '-28', 4).slice(0, 7)) out.push(m);
  return out;
}
// The last `n` salary months that end at the newest record (every month when n is 0): what a statement covers.
export function lastMonths(list, n) {
  if (!list.length) return { rows: [], first: '', last: '' };
  const last = list.reduce((a, e) => (e.month > a ? e.month : a), '');
  const [y, m] = last.split('-').map(Number);
  const start = n ? new Date(Date.UTC(y, m - n, 1)).toISOString().slice(0, 7) : '';
  const rows = list.filter((e) => e.month >= start);
  return { rows, first: rows.reduce((a, e) => (e.month < a ? e.month : a), last), last };
}
export const monthBefore = (day) => addDays(day.slice(0, 8) + '01', -1).slice(0, 7);

// The month the one-tap button records: early in a month, an unrecorded last month comes first.
export function dueMonth(today, valid) {
  const before = monthBefore(today);
  const early = Number(today.slice(8)) <= 10;
  return early && valid.length && !valid.some((e) => e.month === before) ? before : today.slice(0, 7);
}
export const wiseBase = (ref) => 'wise_' + String(ref).replace(/[^A-Za-z0-9-]/g, '').slice(0, 60);
// An id that is free: a transfer can only be recorded once, unless that record was cancelled.
export function freeId(list, base) {
  const off = cancelledIds(list), taken = new Set(list.map((e) => e.id));
  for (let n = 1; n < 20; n++) {
    const id = n === 1 ? base : base + '_' + n;
    if (!taken.has(id)) return id;
    if (!off.has(id)) return null;
  }
  return null;
}


// ---------- the statement ----------
export const statementNo = (now = new Date(), rand = Math.random()) =>
  'SAL-' + todayStr(now).replace(/-/g, '') + '-' + Math.floor(rand * 36 ** 4).toString(36).toUpperCase().padStart(4, '0');
// A plain spreadsheet of every record, cancelled ones marked, to keep outside the app.
export function salaryCSV(list, holder) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rm = (sen) => ((sen || 0) / 100).toFixed(2);
  const off = cancelledIds(list);
  const rows = list.filter((e) => e.kind === 'salary').sort((a, b) => -newest(a, b)).map((e) =>
    [cell(e.date), cell(e.month), cell(paidTo(e, holder)), rm(e.basicSen), rm(e.extraSen), rm(e.deductSen), rm(e.sen), e.idr || '', cell(e.method), cell(e.ref), off.has(e.id) ? 'yes' : 'no'].join(','));
  return ['Paid on,Month,Paid to,Basic (RM),Extra (RM),Deducted (RM),Total (RM),Total (IDR),Method,Reference,Cancelled', ...rows].join('\n');
}
export const last4 = (v) => String(v ?? '').replace(/\D/g, '').slice(-4);
export const statementReady = (cfg) => !!(cfg && cfg.holder && cfg.employer && cfg.payer);
