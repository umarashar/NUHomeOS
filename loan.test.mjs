import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loanState, dueSen, leftAfter } from './loan.js';

const loan = { amountSen: 100000, monthlySen: 20000, first: '2026-03', before: ['2026-03', '2026-04'] };
const pay = (month, deductSen) => ({ month, deductSen });

test('loan: months before the record, then what each salary really deducted', () => {
  const s = loanState(loan, [pay('2026-05', 20000), pay('2026-06', 30000)], '2026-07-03');
  assert.equal(s.paidSen, 90000);
  assert.equal(s.leftSen, 10000);
  assert.equal(s.next.month, '2026-07');
  assert.equal(s.next.sen, 10000);
  assert.equal(s.end, '2026-07');
  assert.equal(dueSen(loan, s), 10000);
  assert.equal(leftAfter(s, '2026-05'), 40000);
});

test('loan: a month with no deduction or no record pushes the end back', () => {
  const s = loanState(loan, [pay('2026-05', 0)], '2026-07-03');
  assert.deepEqual(s.rows.slice(2, 5).map((r) => r.kind), ['skipped', 'missed', 'due']);
  assert.equal(s.leftSen, 60000);
  assert.equal(s.end, '2026-09');
  assert.equal(s.toGo, 3);
});

test('loan: paid off leaves nothing to deduct, and a record beats a ticked month', () => {
  const s = loanState(loan, [pay('2026-03', 100000)], '2026-07-03');
  assert.equal(s.leftSen, 0);
  assert.equal(s.paidSen, 100000);
  assert.equal(s.next, null);
  assert.equal(dueSen(loan, s), 0);
});
