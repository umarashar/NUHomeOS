// Runs anywhere: node --test logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { createActions } from './actions.js';
import { demoStore } from './store-demo.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const setup = (who = 'dad@demo') => {
  const store = demoStore(memory());
  const ctx = { me: who, today: L.todayStr() };
  return { store, ctx, a: createActions(store, () => ctx) };
};
const balance = async (s) => (await s.get('cash', 'box')).balanceSen;

test('money is read in whole sen', () => {
  assert.equal(L.parseRM('12.50'), 1250);
  assert.equal(L.parseRM('12,5'), 1250);
  assert.equal(L.parseRM('RM 1,200'), 120000);
  assert.equal(L.parseRM('0.07'), 7);
  for (const bad of ['', 'abc', '-5', '1.234', '1e3']) assert.equal(L.parseRM(bad), null);
  assert.equal(L.fmtRM(-4250), '−RM 42.50');
  assert.equal(L.fmtRM(120005), 'RM 1,200.05');
});

test('the day is the Malaysian day', () => {
  assert.equal(L.todayStr(new Date('2026-12-23T16:30:00Z')), '2026-12-24');
});

test('spending, own money, pay back and cancel keep the balance right', async () => {
  const { store, a, ctx } = setup('helper@demo');
  const start = await balance(store);
  await a.addExpense({ sen: 1000, cat: 'groceries', note: 'box', own: false, date: ctx.today });
  assert.equal(await balance(store), start - 1000);
  await a.addExpense({ sen: 700, cat: 'transport', note: 'own', own: true, date: ctx.today });
  assert.equal(await balance(store), start - 1000, 'own money leaves the box alone');

  const members = await store.all('members');
  let owed = L.owedEntries(await store.all('cashEntries'), members);
  assert.equal(owed.length, 1);
  ctx.me = 'dad@demo';
  await a.repay(owed[0], true);
  assert.equal(await balance(store), start - 1700);
  assert.equal(L.owedEntries(await store.all('cashEntries'), members).length, 0);

  const first = (await store.all('cashEntries')).find((e) => e.note === 'box');
  await a.reverse(first);
  assert.equal(await balance(store), start - 700);
});

test('a cash count adjustment moves the balance to what was counted', async () => {
  const { store, a } = setup();
  const system = await balance(store);
  await a.recordCount({ countedSen: system - 500, systemSen: system, note: '' });
  const [count] = await store.all('cashCounts');
  assert.equal(count.diffSen, -500);
  await a.adjust(count);
  assert.equal(await balance(store), system - 500);
});

test('repeating tasks reset each day; late one-offs stay visible', () => {
  const tasks = [
    { id: 'd', title: 'daily', repeat: 'daily', who: '' },
    { id: 'o', title: 'old', repeat: 'none', who: '', date: '2026-12-01', doneAt: null },
    { id: 'f', title: 'future', repeat: 'none', who: '', date: '2027-01-05', doneAt: null },
  ];
  const r = L.tasksForToday(tasks, [{ id: 'd_2026-12-22', by: 'x' }], '2026-12-23');
  assert.equal(r.due.find((x) => x.task.id === 'd').done, false);
  assert.equal(r.due.find((x) => x.task.id === 'o').overdue, true);
  assert.deepEqual(r.later.map((x) => x.task.id), ['f']);
});

test('exported text cannot run as a spreadsheet formula', () => {
  const csv = L.toCSV([{ date: 'd', kind: 'expense', cat: '', note: '=HYPERLINK("x")', by: 'a', sen: -100, at: 1 }], []);
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
});
