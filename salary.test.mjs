import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from './salary.js';
import { makePDF, wrap } from './pdf.js';
import { statementPDF } from './statement.js';

const HEAD = 'ID,Status,Direction,"Created on","Finished on","Source fee amount","Source fee currency","Target fee amount","Target fee currency","Source name","Source amount (after fees)","Source currency","Target name","Target amount (after fees)","Target currency","Exchange rate",Reference,Batch,"Created by",Category,Note';
const line = (id, status, direction, day, fee, sen, cur, to, idr, target) =>
  `TRANSFER-${id},${status},${direction},"${day} 09:00:00","${day} 09:05:00",${fee},MYR,,,"Sample Payer",${sen},${cur},"${to}",${idr},${target},3800.5,,,,,`;
const CSV = '\ufeff' + [HEAD,
  line(1, 'COMPLETED', 'OUT', '2026-02-27', '12.40', '1500.00', 'MYR', 'Sample, Helper', '5700750', 'IDR'),
  line(2, 'CANCELLED', 'OUT', '2026-03-27', '12.40', '1500.00', 'MYR', 'Sample Helper', '5700750', 'IDR'),
  line(3, 'COMPLETED', 'IN', '2026-03-28', '0', '1500.00', 'MYR', 'Sample Helper', '5700750', 'IDR'),
  line(4, 'COMPLETED', 'OUT', '2026-04-01', '3.00', '200.00', 'MYR', 'Someone Else', '150', 'SGD'),
  line(5, 'COMPLETED', 'OUT', '2026-04-27', '12.40', '1600.00', 'MYR', 'Sample Helper', '6080800', 'IDR'),
].join('\r\n') + '\r\n';

test('a Wise export: only completed ringgit to rupiah transfers, newest first', () => {
  const found = P.readWise(CSV);
  assert.deepEqual(found.map((x) => x.ref), ['TRANSFER-5', 'TRANSFER-1']);
  assert.deepEqual(found[1], { ref: 'TRANSFER-1', date: '2026-02-27', sen: 150000, feeSen: 1240, idr: 5700750, rate: 3800.5, recipient: 'Sample, Helper' });
  assert.equal(P.readWise('date,amount\n2026-01-01,5'), null);
  assert.equal(P.readWise(''), null);
});

test('a Wise rupiah balance statement: transfers sent on, converted at the rate of the top-up', () => {
  const head = '"TransferWise ID",Date,"Date Time",Amount,Currency,Description,"Exchange From","Exchange To","Exchange Rate","Payee Name","Total fees","Transaction Details Type"';
  const found = P.readWise([head,
    'TRANSFER-12,26-02-2026,"26-02-2026 19:01:11.338",-7606458.00,IDR,"Sent money",,,,"Sample Helper",6458.00,TRANSFER',
    'TRANSFER-11,26-02-2026,"26-02-2026 19:00:11.408",7600000.00,IDR,"Topped up account",MYR,IDR,4000.00000,,0.00,MONEY_ADDED',
    'TRANSFER-10,07-02-2026,"07-02-2026 14:03:38.130",-315420.00,IDR,"Sent money",IDR,MYR,0.00022,"Someone",1756.00,TRANSFER',
  ].join('\n'));
  assert.deepEqual(found, [{ ref: 'TRANSFER-12', date: '2026-02-26', sen: 190000, feeSen: 161, idr: 7600000, rate: 4000, recipient: 'Sample Helper', estimated: true }]);
});

test('rupiah typed by hand', () => {
  for (const v of ['4500000', '4,500,000', '4.500.000', 'Rp 4.500.000', 'IDR 4,500,000.00']) assert.equal(P.parseIDR(v), 4500000, v);
  for (const v of ['', 'abc', '12.5', '-4']) assert.equal(P.parseIDR(v), null, v);
  assert.equal(P.fmtIDR(5700750), 'Rp 5.700.750');
});

test('cancelled payments drop out, and their transfer can be recorded again', () => {
  const pay = (id, date, sen) => ({ id, kind: 'salary', date, sen, idr: sen * 38, at: 1 });
  const list = [pay('a', '2026-02-27', 100), pay('b', '2026-03-27', 200), { id: 'rev_a', kind: 'reversal', ref: 'a', date: '2026-04-01', sen: 100 }];
  assert.deepEqual(P.validSalaries(list).map((e) => e.id), ['b']);
  assert.deepEqual(P.totals(P.validSalaries(list)), { sen: 200, idr: 7600 });
  assert.equal(P.freeId(list, 'a'), 'a_2');
  assert.equal(P.freeId(list, 'b'), null);
  assert.equal(P.freeId(list, 'c'), 'c');
  assert.equal(P.wiseBase('TRANSFER-1/../x'), 'wise_TRANSFER-1x');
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
  assert.ok(P.sameByHand({ ref: '', date: '2027-01-27', sen: 100000 }, { date: '2027-01-26', sen: 99900 }));
  assert.ok(!P.sameByHand({ ref: '', date: '2027-01-27', sen: 100000 }, { date: '2027-01-26', sen: 800000 }));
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
  assert.match(text, /\/Count 3 /);
  assert.match(text, /Sample \\\(Helper\\\)/);
  assert.match(text, /\*\*\*\* 1234/);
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
