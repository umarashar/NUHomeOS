// Runs anywhere: node --test logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { createActions } from './actions.js';
import { demoStore } from './store-demo.js';
import { guessCat, itemPic } from './pictures.js';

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

test('each change writes one activity line, only when logging is on', async () => {
  const { store, a, ctx } = setup();
  await a.addNote('quiet');
  assert.equal((await store.all('log')).length, 0);
  ctx.log = true;
  await a.addNote('hello');
  await a.addExpense({ sen: 500, cat: 'transport', note: '', date: ctx.today });
  const rows = await store.recent('log', 10);
  assert.deepEqual(rows.map((r) => r.type).sort(), ['note_add', 'spend']);
  assert.equal(rows.find((r) => r.type === 'spend').sen, -500);
});

test('monthly tasks: due, overdue, ticked, short months and coming up', () => {
  const tk = (day, extra = {}) => ({ id: 'm', title: 'TNB', who: '', repeat: 'monthly', day, doneAt: null, createdAt: Date.parse('2026-01-01T00:00:00Z'), ...extra });
  const on = (task, today) => L.tasksForToday([task], [], today);
  assert.equal(on(tk(23), '2026-12-23').due[0].overdue, false);
  assert.equal(on(tk(5), '2026-12-23').due[0].overdue, true);
  assert.equal(on(tk(28), '2026-12-23').later[0].date, '2026-12-28');
  assert.equal(on(tk(2, { doneAt: Date.parse('2026-12-02T04:00:00Z') }), '2026-12-29').later[0].date, '2027-01-02');
  assert.equal(on(tk(31), '2027-02-28').due[0].date, '2027-02-28');
  const paidToday = on(tk(23, { doneAt: Date.parse('2026-12-23T04:00:00Z'), doneBy: 'dad@demo' }), '2026-12-23');
  assert.equal(paidToday.due[0].done, true);
  // added after the date had passed: nothing is "overdue", it starts next month
  const late = on(tk(5, { createdAt: Date.parse('2026-12-20T04:00:00Z') }), '2026-12-23');
  assert.equal(late.due.length, 0);
  assert.equal(late.later[0].date, '2027-01-05');
  assert.equal(on(tk(28), '2026-12-23').later[0].early, true);
  assert.equal(late.later[0].early, false);
});

test('the house lights up fully only when everything is done', () => {
  assert.deepEqual(L.houseWindows(2, 5), { n: 5, lit: 2 });
  assert.deepEqual(L.houseWindows(5, 5), { n: 5, lit: 5 });
  assert.equal(L.houseWindows(19, 20).lit < 9, true);
});

test('items get a sensible picture and aisle', () => {
  assert.equal(guessCat('Milk'), 'groceries');
  assert.equal(guessCat('Dish soap'), 'cleaning');
  assert.equal(guessCat('Popok'), 'baby');
  assert.equal(guessCat('something unknown'), 'groceries');
  assert.ok(itemPic('Eggs', 'groceries'));
});

test('usuals, thank-yous, stars and rewards', async () => {
  const { store, ctx, a } = setup();
  await a.addItem({ name: 'Bread', cat: 'groceries', staple: true });
  const bread = async () => (await store.all('shopping')).find((i) => i.name === 'Bread');
  await a.unlist(await bread());
  assert.deepEqual([(await bread()).gone, (await bread()).live], [true, true]);

  await a.thank({ taskId: 't1', to: 'helper@demo', title: 'Water the plants' });
  ctx.me = 'helper@demo';
  let got;
  store.watch({ col: 'thanks', where: [['to', 'helper@demo'], ['seen', false]] }, (rows) => { got = rows; })();
  store.watch({ col: 'thanks', where: [['to', 'helper@demo'], ['seen', false]] }, (rows) => { got = rows; });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(got.length, 1);
  await a.seenThanks(got);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(got.length, 0);

  const kid = { id: 'k1', name: 'A' };
  for (let i = 0; i < 12; i++) await a.addStar(kid, { id: 'm' + i, name: 'mission' });
  await a.removeStar(kid, { id: 'm0', name: 'mission' });
  await a.redeem(kid, { name: 'Story', cost: 5 });
  const p = L.kidProgress(await store.get('kidStats', 'k1'));
  assert.deepEqual([p.stars, p.balance, p.level, p.step], [11, 6, 2, 1]);
  assert.deepEqual(p.badges, ['badgeFirst', 'badgeHands']);
});

test('the family screen darkens through the evening and lightens at dawn', async () => {
  const { nightLevel, minuteOfDay } = await import('./logic.js');
  const at = (h, m = 0) => nightLevel(h * 60 + m);
  assert.equal(at(12), 0);
  assert.equal(at(18), 0);
  assert.equal(at(19), 0.5);
  assert.equal(at(20), 1);
  assert.equal(at(2), 1);
  assert.equal(at(7), 0.5);
  assert.equal(at(7, 30), 0);
  assert.equal(minuteOfDay(new Date('2026-12-23T11:15:00Z')), 19 * 60 + 15); // 7:15 pm in Malaysia
});

test('calendar: events repeat weekly or yearly, and tasks land on their days', async () => {
  const { eventOn, eventsOn, tasksOn } = await import('./logic.js');
  const e = (day, repeat, title = 'x', time = '') => ({ day, repeat, title, time });
  assert.equal(eventOn(e('2026-12-24', 'none'), '2026-12-24'), true);
  assert.equal(eventOn(e('2026-12-24', 'none'), '2026-12-31'), false);
  assert.equal(eventOn(e('2026-12-24', 'week'), '2026-12-31'), true);
  assert.equal(eventOn(e('2026-12-24', 'week'), '2026-12-17'), false);
  assert.equal(eventOn(e('2026-12-24', 'year'), '2027-12-24'), true);
  assert.equal(eventOn(e('2028-02-29', 'year'), '2029-02-28'), true);
  const { eventSpan } = await import('./logic.js');
  const trip = (repeat) => ({ ...e('2026-12-30', repeat), end: '2027-01-02' });
  assert.deepEqual(['2026-12-29', '2026-12-30', '2027-01-02', '2027-01-03'].map((d) => eventOn(trip('none'), d)), [false, true, true, false]);
  assert.deepEqual(eventSpan(trip('year'), '2028-01-01'), { from: '2027-12-30', to: '2028-01-02' });
  assert.deepEqual(eventSpan(trip('week'), '2027-01-08'), { from: '2027-01-06', to: '2027-01-09' });
  assert.equal(eventOn(trip('week'), '2027-01-04'), false);
  assert.deepEqual(eventsOn([e('2026-12-24', 'none', 'b', '19:00'), e('2026-12-24', 'none', 'a')], '2026-12-24').map((x) => x.title), ['a', 'b']);
  const made = Date.parse('2026-12-01T02:00:00Z');
  const tasks = [
    { title: 'once', repeat: 'none', date: '2026-12-24', createdAt: made },
    { title: 'daily', repeat: 'daily', createdAt: made },
    { title: 'thu', repeat: 'weekly', day: 4, createdAt: made },
    { title: 'end', repeat: 'monthly', day: 31, createdAt: made },
  ];
  assert.deepEqual(tasksOn(tasks, '2026-12-24').map((x) => x.title), ['daily', 'once', 'thu']);
  assert.deepEqual(tasksOn(tasks, '2027-02-28').map((x) => x.title), ['daily', 'end']);
  assert.deepEqual(tasksOn(tasks, '2026-11-26'), []);
});
