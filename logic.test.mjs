// Runs anywhere: node --test logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { createActions } from './actions.js';
import { demoStore } from './store-demo.js';
import { guessCat, itemPic, pickOf, aisleOf, itemIcon } from './pictures.js';
import { ART, PICKS } from './icons.js';
import * as M from './mealplan.js';
import { calculated, timesFor, nextPrayer } from './solat.js';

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

test('the colours follow the sun: dark from Maghrib to sunrise, and they only drift in between', async () => {
  const { minuteOfDay } = await import('./logic.js');
  const { coloursAt, mix } = await import('./daylight.js');
  const sun = { rise: 439, set: 1157 };
  assert.equal(coloursAt(438, sun).night, true);
  assert.equal(coloursAt(439, sun).night, false);
  assert.equal(coloursAt(1156, sun).night, false);
  assert.equal(coloursAt(1157, sun).night, true);
  assert.equal(mix('#00000000', '#ffffff80', 1), '#ffffff80');
  // from one minute to the next nothing moves by more than a few shades, except at the two turns
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (let m = 0; m < 1440; m++) {
    const a = coloursAt(m, sun), b = coloursAt((m + 1) % 1440, sun);
    if (a.night !== b.night) continue;
    for (const name of Object.keys(a.set)) rgb(a.set[name]).forEach((v, i) => assert.ok(Math.abs(v - rgb(b.set[name])[i]) <= 3, `${name} jumps at ${m}`));
  }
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

test('events know when they start and finish on a day', () => {
  const e = { id: 'a', title: 'Lunch', day: '2026-12-26', end: '', time: '13:30', until: '15:00', repeat: 'none' };
  assert.deepEqual(L.eventHours(e, '2026-12-26'), { from: 810, to: 900 });
  assert.deepEqual(L.eventHours({ ...e, until: undefined }, '2026-12-26'), { from: 810, to: 870 }, 'older events are an hour long');
  assert.deepEqual(L.eventHours({ ...e, until: '12:00' }, '2026-12-26'), { from: 810, to: 870 }, 'an end before the start is ignored');
  assert.equal(L.eventHours({ ...e, time: '' }, '2026-12-26'), null);
  assert.equal(L.eventHours(e, '2026-12-27'), null);
  assert.deepEqual(L.eventHours({ ...e, time: '23:30', until: '' }, '2026-12-26'), { from: 1410, to: 1440 }, 'never runs past midnight');
  assert.equal(L.eventHours({ ...e, end: '2026-12-28' }, '2026-12-27'), null, 'later days of a trip have no time');
  assert.equal(L.toHM(1500), '23:59');
});

test('what people type starts with a capital', () => {
  for (const [a, b] of [['buy milk', 'Buy milk'], ['  eggs ', 'Eggs'], ['iPad charger', 'iPad charger'], ['TNB bill', 'TNB bill'], ['牛奶', '牛奶'], ['2 eggs', '2 eggs'], ['élan', 'Élan'], ['', ''], [undefined, '']]) assert.equal(L.cap(a), b);
});

test('lines break where a person would break them', () => {
  const nb = (x) => x.replace(/\u00a0/g, '_');
  assert.equal(nb(L.flow('Buy birthday present for Grandma')), 'Buy birthday present for_Grandma');
  assert.equal(nb(L.flow('Pay Back Sinta: RM 12.00 (Gas)')), 'Pay Back Sinta: RM_12.00_(Gas)');
  assert.equal(nb(L.flow('1:30 pm – 3:00 pm')), '1:30_pm_– 3:00_pm');
  assert.equal(nb(L.flow('Milk, 2 L')), 'Milk, 2_L');
  assert.equal(nb(L.flow('Plumber')), 'Plumber');
  assert.equal(nb(L.flow('Dentist appointment')), 'Dentist appointment', 'two words may each have a line');
  assert.equal(nb(L.flow('Discuss kitchen renovation quotations')), 'Discuss kitchen renovation quotations', 'long words are not tied together');
});

test('events that overlap are placed side by side', () => {
  const lanes = L.inLanes([{ id: 'c', from: 600, to: 660 }, { id: 'a', from: 540, to: 630 }, { id: 'b', from: 570, to: 660 }, { id: 'd', from: 630, to: 690 }, { id: 'e', from: 800, to: 860 }]);
  const by = Object.fromEntries(lanes.map((x) => [x.id, [x.lane, x.lanes]]));
  assert.deepEqual(by, { a: [0, 3], b: [1, 3], c: [2, 3], d: [0, 3], e: [0, 1] });
  for (const x of lanes) for (const y of lanes) if (x.id !== y.id && x.lane === y.lane) assert.ok(x.to <= y.from || y.to <= x.from, 'nothing is drawn on top of another');
  assert.deepEqual(L.inLanes([]), []);
});

test('what is next skips what is over and names a trip once', () => {
  const ev = (id, day, time, o = {}) => ({ id, title: id, day, end: '', time, repeat: 'none', ...o });
  const list = [ev('swim', '2026-12-26', '10:00', { until: '11:00' }), ev('trip', '2026-12-23', '', { end: '2026-12-30' }), ev('art', '2026-12-26', '16:00'), ev('lunch', '2026-12-26', '13:30'), ev('bike', '2026-12-27', '11:00')];
  assert.deepEqual(L.upcoming(list, '2026-12-26', 760).map((x) => x.e.id), ['lunch', 'art', 'trip', 'bike']);
  assert.equal(L.upcoming(list, '2026-12-26', 640)[0].e.id, 'swim');
  assert.equal(L.upcoming(list, '2026-12-26', 640)[0].now, true);
  assert.deepEqual(L.upcoming([], '2026-12-26', 0), []);
});

test('everyone gets a different colour, and the same one everywhere', () => {
  const m = (id, name, role) => ({ id, name, role, active: true });
  const members = [m('n', 'Maya', 'admin'), m('t', 'Sinta', 'helper'), m('u', 'Omar', 'admin'), m('s', 'Screen', 'screen')];
  const kids = [{ id: 'kid:1', name: 'Adam' }, { id: 'kid:2', name: 'Lily' }];
  assert.deepEqual(L.colourMap(members, kids), { u: 'blue', n: 'rose', 'kid:1': 'green', 'kid:2': 'lavender', t: 'teal' });
  assert.deepEqual(L.colourMap([...members].reverse(), kids), L.colourMap(members, kids), 'the order they load in does not matter');
  const chosen = L.colourMap(members, kids, { n: 'blue', t: 'nonsense' });
  assert.equal(chosen.n, 'blue');
  assert.equal(new Set(Object.values(chosen)).size, 5);
  const more = L.colourMap([...members, m('g', 'Aunt Grace', 'adult')], kids);
  assert.deepEqual([more['kid:1'], more['kid:2'], more.t], ['green', 'lavender', 'teal'], 'one more adult does not take a child’s colour');
  assert.equal(new Set(Object.values(more)).size, 6);
  assert.equal(L.shortName('Omar Abdul Rahman'), 'Omar');
  assert.equal(L.shortName('Maya'), 'Maya');
  assert.equal(L.sharedColour(['u'], chosen), chosen.u);
  assert.equal(L.sharedColour(['u', 'n'], chosen), 'sand');
  assert.equal(L.sharedColour([], chosen), 'sand');
});

test('an end time and "need today" are only written when used', async () => {
  const { store, a } = setup();
  await a.addEvent({ id: 'e1', title: 'Old style', day: '2026-12-26' });
  assert.ok(!('until' in (await store.get('events', 'e1'))));
  await a.addEvent({ id: 'e2', title: 'Lunch', day: '2026-12-26', time: '13:30', until: '15:00' });
  const e2 = await store.get('events', 'e2');
  assert.equal(e2.until, '15:00');
  await a.editEvent(e2, { ...e2, until: '' });
  assert.equal((await store.get('events', 'e2')).until, '');
  const rice = await store.get('shopping', 's1');
  await a.editItem(rice, { ...rice, urgent: true });
  assert.equal((await store.get('shopping', 's1')).urgent, true);
  await a.addAgain(await store.get('shopping', 's1'));
  const again = (await store.all('shopping')).filter((i) => i.name === rice.name && i.live);
  assert.equal(again.length, 1);
  assert.ok(!again[0].urgent, 'buying it again starts calm');
  assert.equal(again[0].addedBy, 'dad@demo', 'and it is credited to whoever put it back');
  assert.equal(again[0].staple, rice.staple);
  // the same person again: the same item, no copies
  await a.addAgain(again[0]);
  assert.equal((await store.all('shopping')).filter((i) => i.name === rice.name && i.live).length, 1);
});

test('every colour stays readable at every minute of the day and night', async () => {
  const { coloursAt } = await import('./daylight.js');
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const under = ['bg', 'card', 'field', 'side', 'accent-soft', 'warn-soft', 'hol-soft', 'blue', 'rose', 'green', 'lavender', 'teal', 'peach', 'olive', 'sand'];
  const weak = [];
  // the earliest and latest the sun rises and sets here through the year
  for (const sun of [{ rise: 418, set: 1150 }, { rise: 442, set: 1171 }]) for (let minute = 0; minute < 1440; minute += 5) {
    const { set } = coloursAt(minute, sun);
    const check = (fg, bg, need = 4.5) => { const r = ratio(fg, set[bg]); if (r < need) weak.push([minute, fg, bg, r.toFixed(2)].join(' ')); };
    for (const b of under) { check(set.ink, b, 7); check(set.muted, b); }
    for (const b of ['bg', 'card', 'field', 'accent-soft']) check(set.link, b);
    check(set.warn, 'warn-soft'); check(set.danger, 'card'); check(set.danger, 'bg');
    check('#ffffff', 'accent');
  }
  assert.deepEqual(weak, []);
});

const hm = (v) => Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
test('prayer times: our own sum stays within two minutes of JAKIM\'s published times', () => {
  // JAKIM, zone SGR01, August 2026: Subuh, Syuruk, Zohor, Asar, Maghrib, Isyak
  const jakim = { '01': '6:01 7:11 13:22 16:43 19:30 20:42', '10': '6:01 7:11 13:21 16:40 19:28 20:40', '20': '6:01 7:09 13:20 16:34 19:25 20:36', '31': '6:00 7:07 13:16 16:25 19:21 20:31' };
  for (const [d, row] of Object.entries(jakim)) {
    calculated('2026-08-' + d).forEach((v, i) => { const [h, m] = row.split(' ')[i].split(':').map(Number); assert.ok(Math.abs(v - (h * 60 + m)) <= 1, `${d}: ${hm(v)} for ${row.split(' ')[i]}`); });
  }
  // every day for years: in order, and nothing odd
  for (let d = '2026-01-01'; d < '2029-01-01'; d = L.addDays(d, 1)) { const t = calculated(d); assert.ok(t.every((v, i) => Number.isInteger(v) && (i === 0 || v > t[i - 1] + 40)), d); }
});
test('the official times win, anything odd is ignored, and after Isyak comes Subuh', () => {
  const saved = { zone: 'SGR01', days: { '2026-12-26': [361, 434, 796, 999, 1154, 1229], '2026-12-27': [1, 2] } };
  assert.equal(timesFor(saved, '2026-12-26').official, true);
  assert.equal(timesFor(saved, '2026-12-27').official, false);
  assert.equal(timesFor(null, '2026-12-26').official, false);
  assert.deepEqual(nextPrayer(saved, '2026-12-26', '2026-12-27', 400), { i: 2, at: 796, tomorrow: false }); // sunrise is not a prayer
  assert.equal(nextPrayer(saved, '2026-12-26', '2026-12-27', 1300).tomorrow, true);
});
test('amounts add up the way a person would write them', () => {
  assert.equal(M.addQty(['500 g', '1 kg']), '1.5 kg');
  assert.equal(M.addQty(['300 g', '200 g']), '500 g');
  assert.equal(M.addQty(['3', '6']), '9');
  assert.equal(M.addQty(['1,5 l', '500 ml']), '2 l');
  assert.equal(M.addQty(['2 bunch', 'a little']), '2 bunch + a little');
  assert.equal(M.addQty(['', '']), '');
});
test('ingredients are read one a line, however they are typed', () => {
  assert.deepEqual(M.readIngredients('chicken, 500 g\n2 cloves garlic\n• Salt\nSalt\n\n1/2 cup of rice'), [
    { name: 'Chicken', qty: '500 g' }, { name: 'Garlic', qty: '2 cloves' }, { name: 'Salt', qty: '' }, { name: 'Rice', qty: '1/2 cup' }]);
  const same = [{ name: 'Fish', qty: '4' }, { name: 'Limes', qty: '' }];
  assert.deepEqual(M.readIngredients(M.writeIngredients(same)), same);
});
test('a week of meals becomes one line for each thing, and comes off again', async () => {
  const { store, a: actions } = setup();
  const recipes = [{ id: 'a', items: [{ name: 'Potatoes', qty: '3' }, { name: 'Salt', qty: '' }] }, { id: 'b', items: [{ name: 'potatoes', qty: '6' }, { name: 'Cheese', qty: '' }] }];
  const A = { id: '2026-12-26_dinner', recipe: 'a' }, B = { id: '2026-12-27_dinner', recipe: 'b' };
  const list = () => store.all('shopping'), rows = async (meals) => M.ingredientsFor(meals, recipes, await list());
  let r = await rows([A, B]);
  assert.deepEqual(r.map((x) => [x.name, x.qty, x.state]), [['Potatoes', '9', 'need'], ['Salt', '', 'home'], ['Cheese', '', 'need']]);
  await actions.listIngredients(M.toList(r.filter((x) => x.state === 'need'), await list()), guessCat);
  const potatoes = async () => (await list()).find((i) => i.name === 'Potatoes');
  assert.equal((await potatoes()).qty, '9');
  assert.equal((await rows([A, B]))[0].state, 'listed');
  assert.equal(M.stillToBuy(A.id, await list()).length, 1);
  await actions.unlistIngredients(M.offList(B.id, await list()));
  assert.equal((await potatoes()).qty, '3');
  assert.equal((await list()).find((i) => i.name === 'Cheese').gone, true);
  // bought means nothing left to buy; planning it again puts it back with only the new amount
  await actions.setBought(await potatoes(), true);
  assert.equal(M.stillToBuy(A.id, await list()).length, 0);
  assert.equal((await rows([B]))[0].state, 'bought');
  await actions.listIngredients(M.toList([(await rows([B]))[0]], await list()), guessCat);
  assert.deepEqual([(await potatoes()).qty, (await potatoes()).status], ['6', 'need']);
});
test('something already on the list keeps its own amount when a meal joins it', async () => {
  const { store, a: actions } = setup();
  const rice = (await store.all('shopping')).find((i) => i.name === 'Rice');
  const row = M.ingredientsFor([{ id: 'm1', recipe: 'r' }], [{ id: 'r', items: [{ name: 'rice', qty: '500 g' }] }], [rice]);
  await actions.listIngredients(M.toList(row, [rice]), guessCat);
  const now = await store.get('shopping', rice.id);
  assert.equal(now.qty, '5.5 kg');
  await actions.unlistIngredients(M.offList('m1', [now]));
  assert.equal((await store.get('shopping', rice.id)).qty, '5 kg');
});
test('bedtime: on time, later, skipped, for guests, and gone by morning', () => {
  const cfg = L.houseCfg(null), at = (h, m) => h * 60 + m, none = L.tonightNow(null, '2026-12-26', 0);
  assert.equal(L.bedtimeAt(cfg, none, at(20, 59)), null);
  assert.equal(L.bedtimeAt(cfg, none, at(21, 0)).left, 30);
  assert.equal(L.bedtimeAt(cfg, none, at(21, 25)).stage, 'soon');
  assert.equal(L.bedtimeAt(cfg, none, at(21, 31)).stage, 'night');
  assert.equal(L.bedtimeAt(cfg, none, at(21, 33)), null);
  const doc = { date: '2026-12-26', later: 60, skip: false, guest: false, mute: true };
  const late = L.tonightNow(doc, '2026-12-26', at(20, 0));
  assert.equal(L.bedtimeAt(cfg, late, at(21, 30)), null);
  assert.equal(L.bedtimeAt(cfg, late, at(22, 0)).left, 30);
  assert.equal(L.bedtimeAt(cfg, { ...late, guest: true }, at(22, 0)), null);
  // still tonight at 5 am, over by 6
  assert.equal(L.tonightNow(doc, '2026-12-27', at(5, 59)).mute, true);
  assert.equal(L.tonightNow(doc, '2026-12-27', at(6, 0)).mute, false);
  assert.ok(L.isNight(cfg, at(23, 0)) && L.isNight(cfg, at(3, 0)) && !L.isNight(cfg, at(6, 0)) && !L.isNight(cfg, at(21, 0)));
});

test('line icons and categories for typed and picked things', () => {
  for (const [name, icon, cat] of [['Susu segar', 'Glass of milk', 'groceries'], ['Fresh milk 2L', 'Glass of milk', 'groceries'], ['Fish sauce', 'Fish sauce', 'groceries'], ['Sabun cuci piring', 'Dish soap', 'cleaning'], ['Baby wipes', 'Wet wipes', 'baby']]) {
    assert.equal(pickOf(name)?.i, icon, name);
    assert.equal(guessCat(name), cat, name);
  }
  assert.equal(aisleOf({ name: 'Tembikai', cat: 'groceries' }), 'fresh');
  assert.equal(aisleOf({ name: 'Ikan bilis', cat: 'groceries' }), 'meat');
  for (const [icon, , , , names] of PICKS) for (const n of names) assert.ok(ART[pickOf(n).i], icon + ': ' + n);
  for (const n of ['Panadol', 'Something odd']) assert.match(itemIcon(n, 'groceries'), /^<svg /);
});

test('the version shown in Settings is the one the app is saved under', async () => {
  const { readFileSync } = await import('node:fs');
  const { VERSION } = await import('./version.js');
  assert.match(readFileSync('sw.js', 'utf8'), new RegExp(`homeos-v${VERSION}'`));
});

test('the window page shows on the first opening of the day, and steps aside after a bad start', async () => {
  const { windowDue, greetKey } = await import('./windowpage.js');
  const { readFileSync } = await import('node:fs');
  const now = Date.parse('2027-01-02T09:00:00+08:00'), at = (minutes, v) => windowDue({ on: true, left: now - minutes * 60000, now, stumbled: false, ...v });
  assert.equal(at(10), false);
  assert.equal(at(8 * 60), false); // 1 am the same day
  assert.equal(at(10 * 60), true); // last night
  assert.equal(at(0, { left: 0 }), true); // never opened before
  assert.equal(at(60, { on: false }), false);
  assert.equal(at(60, { stumbled: true }), false);
  assert.deepEqual([4, 5, 12, 14, 18.4, 18.5, 23].map(greetKey), ['winEvening', 'winMorning', 'winNoon', 'winAfternoon', 'winAfternoon', 'winEvening', 'winEvening']);
  const sw = readFileSync('sw.js', 'utf8');
  for (const f of ['windowpage.js', 'windowscene.js', 'window-fabric.jpg']) assert.ok(sw.includes(`'./${f}'`), f);
});

test('every file the app opens with is in the saved copy, and the background colours can be read', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const sw = readFileSync('sw.js', 'utf8');
  for (const f of readdirSync('.').filter((n) => n.endsWith('.js') && n !== 'sw.js' && !n.endsWith('worker.js'))) assert.ok(sw.includes(`'./${f}'`), f);
  const { parts } = await import('./glow.js');
  assert.deepEqual(parts('#ff800080').map((v) => Math.round(v * 100) / 100), [255, 128, 0, 0.5]);
  assert.deepEqual(parts('rgb(238 164 128 / 0.77)'), [238, 164, 128, 0.77]);
});

test('events can repeat more ways, stop, and lose single dates', () => {
  const at = (repeat, extra = {}) => ({ day: '2027-01-31', title: 'x', repeat, ...extra });
  assert.equal(L.eventOn(at('day'), '2027-02-03'), true);
  assert.equal(L.eventOn(at('fortnight'), '2027-02-07'), false);
  assert.equal(L.eventOn(at('fortnight'), '2027-02-14'), true);
  assert.equal(L.eventOn(at('month'), '2027-02-28'), true); // a shorter month
  assert.equal(L.eventOn(at('week', { ends: '2027-02-07' }), '2027-02-14'), false);
  assert.equal(L.eventOn(at('week', { skip: ['2027-02-07'] }), '2027-02-07'), false);
  assert.equal(L.eventOn(at('week', { skip: ['2027-01-31'] }), '2027-01-31'), false);
  assert.equal(L.eventOn(at('none', { skip: ['2027-01-31'] }), '2027-01-31'), true); // no longer a series
});

test('countdowns show what was asked for, and birthdays a month ahead', () => {
  const events = [
    { id: 'a', title: 'Trip', day: '2027-03-20', repeat: 'none', count: true },
    { id: 'b', title: 'Ali Birthday', day: '2020-01-12', repeat: 'year' },
    { id: 'c', title: 'Mum Birthday', day: '2020-06-01', repeat: 'year' },
    { id: 'd', title: 'Sam Birthday', day: '2020-01-05', repeat: 'year', count: false },
  ];
  assert.deepEqual(L.countdowns(events, '2027-01-01').map((x) => [x.e.id, x.days]), [['b', 11], ['a', 78]]);
});

test('the phone calendars get every date, with removed ones left out', () => {
  const e = { id: 'a', title: 'Swim', day: '2027-01-04', time: '10:00', repeat: 'week', ends: '2027-01-25', skip: ['2027-01-11'] };
  assert.deepEqual(L.feedEvents([e], '2027-01-01').map((x) => x.day), ['2027-01-04', '2027-01-18', '2027-01-25']);
});
