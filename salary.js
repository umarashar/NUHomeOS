// The helper's salary record: reading a Wise export, and choosing what goes on a statement.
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
export const monthBefore = (day) => addDays(day.slice(0, 8) + '01', -1).slice(0, 7);

// The month the one-tap button records: early in a month, an unrecorded last month comes first.
export function dueMonth(today, valid) {
  const before = monthBefore(today);
  const early = Number(today.slice(8)) <= 10;
  return early && valid.length && !valid.some((e) => e.month === before) ? before : today.slice(0, 7);
}
// a payment already recorded by hand, met again in a Wise file
export const sameByHand = (e, x) => !e.ref && Math.abs(Date.parse(e.date) - Date.parse(x.date)) <= 5 * 864e5 && Math.abs(e.sen - x.sen) <= 5000;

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
export const wiseBase = (ref) => 'wise_' + String(ref).replace(/[^A-Za-z0-9-]/g, '').slice(0, 60);

// ---------- Wise export ----------
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text).replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) ? n : 0; };

// Wise's statement of a rupiah balance: money is added from ringgit, then sent on. It has no ringgit
// column, so each transfer is converted at the rate of the top-up before it (Wise's charge for that is not shown).
function readBalance(head, rows) {
  const at = (name) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const need = {
    ref: at('TransferWise ID'), time: at('Date Time'), amount: at('Amount'), currency: at('Currency'), fromCur: at('Exchange From'),
    toCur: at('Exchange To'), rate: at('Exchange Rate'), payee: at('Payee Name'), fees: at('Total fees'), kind: at('Transaction Details Type'),
  };
  if (Object.values(need).some((i) => i < 0)) return null;
  const items = rows.map((r) => {
    const v = (k) => String(r[need[k]] ?? '').trim();
    const m = v('time').match(/^(\d{2})-(\d{2})-(\d{4}) ([\d:.]+)/);
    return m && { v, date: `${m[3]}-${m[2]}-${m[1]}`, when: `${m[3]}-${m[2]}-${m[1]} ${m[4]}` };
  }).filter(Boolean).sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
  const out = [];
  let rate = 0; // rupiah for one ringgit
  for (const { v, date } of items) {
    if (v('fromCur') === 'MYR' && v('toCur') === 'IDR' && num(v('rate')) > 0) { rate = num(v('rate')); continue; }
    if (v('kind') !== 'TRANSFER' || v('currency') !== 'IDR' || v('toCur') || num(v('amount')) >= 0 || !v('payee') || !v('ref') || !rate) continue;
    const fees = num(v('fees')), idr = Math.round(-num(v('amount')) - fees);
    if (idr <= 0) continue;
    out.push({ ref: v('ref'), date, sen: Math.round((idr / rate) * 100), feeSen: Math.round((fees / rate) * 100), idr, rate, recipient: v('payee'), estimated: true });
  }
  return out.reverse();
}

// Completed transfers from ringgit into rupiah, newest first. Takes a Wise transaction history
// or a rupiah balance statement; null for any other file.
export function readWise(text) {
  const [head, ...rows] = parseCSV(text);
  if (!head) return null;
  if (head.some((h) => h.trim() === 'TransferWise ID')) return readBalance(head, rows);
  const at = (name) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const need = {
    ref: at('ID'), status: at('Status'), direction: at('Direction'), created: at('Created on'), finished: at('Finished on'),
    fee: at('Source fee amount'), feeCur: at('Source fee currency'), source: at('Source amount (after fees)'), sourceCur: at('Source currency'),
    to: at('Target name'), target: at('Target amount (after fees)'), targetCur: at('Target currency'), rate: at('Exchange rate'),
  };
  if (['ref', 'status', 'source', 'sourceCur', 'target', 'targetCur'].some((k) => need[k] < 0) || (need.finished < 0 && need.created < 0)) return null;
  const out = [];
  for (const r of rows) {
    const v = (k) => (need[k] < 0 ? '' : String(r[need[k]] ?? '').trim());
    const date = (v('finished') || v('created')).slice(0, 10);
    if (v('status').toUpperCase() !== 'COMPLETED' || v('direction').toUpperCase() === 'IN') continue;
    if (v('sourceCur').toUpperCase() !== 'MYR' || v('targetCur').toUpperCase() !== 'IDR') continue;
    const sen = Math.round(num(v('source')) * 100), idr = Math.round(num(v('target')));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || sen <= 0 || idr <= 0 || !v('ref')) continue;
    const feeSen = !v('feeCur') || v('feeCur').toUpperCase() === 'MYR' ? Math.round(num(v('fee')) * 100) : 0;
    out.push({ ref: v('ref'), date, sen, feeSen, idr, rate: num(v('rate')) || idr / (sen / 100), recipient: v('to') });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// ---------- the statement ----------
export const statementNo = (now = new Date(), rand = Math.random()) =>
  'SAL-' + todayStr(now).replace(/-/g, '') + '-' + Math.floor(rand * 36 ** 4).toString(36).toUpperCase().padStart(4, '0');
export const last4 = (v) => String(v ?? '').replace(/\D/g, '').slice(-4);
export const statementReady = (cfg) => !!(cfg && cfg.holder && cfg.employer && cfg.payer);
