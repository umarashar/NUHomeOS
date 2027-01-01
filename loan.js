// A loan to the helper, paid back out of her salary. Pure sums only: the figures live in the private database.
// The salary record is the truth: a month with a salary record counts exactly what was deducted from it.
// `before` lists months repaid before the salary record had them.
import { addDays } from './logic.js';

export const nextMonth = (ym) => addDays(ym + '-28', 4).slice(0, 7);

// loan: { amountSen, monthlySen, first: 'YYYY-MM', before: ['YYYY-MM'] }; salaries: her payments that still stand
export function loanState(loan, salaries, today) {
  const now = today.slice(0, 7), deducted = new Map();
  for (const e of salaries) deducted.set(e.month, (deducted.get(e.month) || 0) + (e.deductSen || 0));
  const last = [...deducted.keys()].reduce((a, m) => (m > a ? m : a), '');
  const before = new Set(loan.before || []);
  const rows = [];
  let left = loan.amountSen, plan = loan.amountSen; // what is really owed, and where the plan takes it
  for (let month = loan.first; rows.length < 120; month = nextMonth(month)) {
    let kind, sen;
    if (deducted.has(month) || before.has(month)) {
      sen = Math.min(deducted.has(month) ? deducted.get(month) : loan.monthlySen, plan);
      kind = sen ? 'paid' : 'skipped';
      left -= Math.min(sen, left);
    } else if (month < now) {
      sen = 0; kind = 'missed';
    } else {
      sen = Math.min(loan.monthlySen, plan); kind = 'due';
    }
    plan -= sen;
    rows.push({ month, sen, kind, leftSen: plan });
    if (!plan && month >= last) break;
    if (!plan && !last) break;
  }
  const paidSen = loan.amountSen - left;
  return {
    rows, paidSen, leftSen: left, share: loan.amountSen ? paidSen / loan.amountSen : 0,
    end: rows.find((r) => !r.leftSen)?.month || '',
    next: left ? rows.find((r) => r.kind === 'due') || null : null,
    toGo: rows.filter((r) => r.kind === 'due' && r.sen).length,
  };
}
// what to take off the next salary: the usual amount, or what is left, or nothing once it is paid
export const dueSen = (loan, state) => Math.min(loan.monthlySen, state.leftSen);
// what was still owed once that month's salary was paid
export const leftAfter = (state, month) => {
  let left = null;
  for (const r of state.rows) { if (r.month > month || r.kind === 'due') break; left = r.leftSen; }
  return left;
};
