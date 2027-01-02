import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from './salary.js';
import { makePDF, wrap } from './pdf.js';
import { statementPDF } from './statement.js';

test('rupiah typed by hand', () => {
  for (const v of ['4500000', '4,500,000', '4.500.000', 'Rp 4.500.000', 'IDR 4,500,000.00']) assert.equal(P.parseIDR(v), 4500000, v);
  for (const v of ['', 'abc', '12.5', '-4']) assert.equal(P.parseIDR(v), null, v);
  assert.equal(P.fmtIDR(5700750), 'Rp 5.700.750');
});

test('a payment shown against the usual pay', () => {
  assert.deepEqual(P.splitPay(90000, 100000, 5000), { basicSen: 100000, extraSen: 5000, deductSen: 15000 });
  assert.deepEqual(P.splitPay(110000, 100000, 5000), { basicSen: 100000, extraSen: 10000, deductSen: 0 });
  assert.deepEqual(P.splitPay(90000, 0, 0), { basicSen: 90000, extraSen: 0, deductSen: 0 });
});

test('the month the one-tap button records', () => {
  const v = [{ month: '2026-12' }];
  assert.equal(P.dueMonth('2026-12-29', v), '2026-12');
  assert.equal(P.dueMonth('2027-01-03', v), '2027-01');
  assert.equal(P.dueMonth('2027-02-03', v), '2027-01');
  assert.equal(P.dueMonth('2027-02-26', v), '2027-02');
});

test('totals by who the money went to', () => {
  const r = P.byReceiver([{ sen: 100, idr: 5 }, { sen: 200, note: 'Kin One' }, { sen: 50, note: 'kin one ' }], 'Helper');
  assert.deepEqual(r, [{ name: 'Helper', n: 1, sen: 100, idr: 5 }, { name: 'Kin One', n: 2, sen: 250, idr: 0 }]);
});

test('ready-made periods end at the newest salary month', () => {
  const v = ['2026-11', '2026-10', '2026-07', '2026-06', '2026-05'].map((month) => ({ month }));
  const six = P.lastMonths(v, 6);
  assert.deepEqual([six.first, six.last, six.rows.length], ['2026-06', '2026-11', 4]);
  assert.equal(P.lastMonths(v, 0).first, '2026-05');
  assert.equal(P.lastMonths([{ month: '2027-01' }, { month: '2026-10' }], 3).rows.length, 1);
  assert.deepEqual(P.lastMonths([], 6).rows, []);
});

test('periods', () => {
  assert.equal(P.monthsBack('2026-12-28', 3), '2026-09-29');
  assert.equal(P.monthsBack('2026-12-31', 10), '2026-03-01');
  assert.equal(P.monthsBack('2027-01-15', 12), '2026-01-16');
  assert.equal(P.monthBefore('2026-01-03'), '2025-12');
});

test('the statement is a readable PDF, over several pages when long', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ date: '2026-02-27', month: '2026-02', sen: 150000, idr: 5700000, method: 'wise', ref: 'TRANSFER-' + i, at: i }));
  const cfg = { holder: 'Sample (Helper)', bank: 'Sample Bank', last4: '1234', employer: 'Sample Employer', payer: 'Sample Payer' };
  const bytes = statementPDF({ cfg, rows, from: '2026-02-01', to: '2026-12-28', number: 'SAL-TEST', issued: '2026-12-28' });
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/Count 5 /);
  assert.match(text, /Sample \\\(Helper\\\)/);
  assert.doesNotMatch(text, /1234|Sample Bank/); // no account details, only names
  assert.match(text, /RM 90,000\.00/);
  // every entry in the index points at its object
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((at, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, at)));
  assert.equal(wrap('one two three', 10, 30).length, 3);
  assert.ok(makePDF().bytes('x').length > 100);
});

test('every new file is kept for use without signal', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  for (const f of ['salary.js', 'salary-ui.js', 'statement.js', 'pdf.js']) assert.ok(sw.includes("'./" + f + "'"), f);
});

test('months to fill in', () => {
  assert.deepEqual(P.monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(P.monthRange('2027-02', '2027-01'), []);
  assert.equal(P.monthEnd('2028-02'), '2028-02-29');
});

test('the export lists every record, marks cancelled ones and keeps formulas as text', () => {
  const base = { kind: 'salary', month: '2027-01', basicSen: 100000, extraSen: 0, deductSen: 0, sen: 100000, method: 'bank' };
  const csv = P.salaryCSV([{ ...base, id: 'a', date: '2027-01-02', note: '=1+1' }, { ...base, id: 'b', date: '2026-12-01', month: '2026-12' }, { id: 'r', kind: 'reversal', ref: 'b' }], 'Holder');
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^"2026-12-01",.*,yes$/);
  assert.match(lines[2], /"'=1\+1",1000\.00.*,no$/);
});
