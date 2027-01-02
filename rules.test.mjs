// Checks firestore.rules with the app's own write code, against Google's local emulator.
// Run: npm run test:rules   (needs Java; GitHub runs it for you, see .github/workflows/test.yml)
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import * as firestore from 'firebase/firestore';
import { createActions } from './actions.js';
import { firebaseStore } from './store-firebase.js';

const TODAY = '2026-12-23';
const DAD = 'dad@example.com', MUM = 'mum@example.com', HELPER = 'helper@example.com', KID = 'aunt@example.com', SCREEN = 'screen@example.com';
let env;

const as = (email) => {
  const db = env.authenticatedContext(email.split('@')[0], { email }).firestore();
  const store = firebaseStore(db, firestore);
  return { db, store, a: createActions(store, () => ({ me: email, today: TODAY, log: true })) };
};
const read = (who, path) => firestore.getDoc(firestore.doc(who.db, path));
const write = (who, path, data) => firestore.setDoc(firestore.doc(who.db, path), data);
const person = (name, role, money) => ({ name, role, lang: 'en', money, active: true });

test.before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-home-os', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
});
test.after(() => env?.cleanup());
test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (path, data) => firestore.setDoc(firestore.doc(db, path), data);
    await put('members/' + DAD, person('Dad', 'admin', true));
    await put('members/' + MUM, person('Mum', 'admin', true));
    await put('members/' + HELPER, person('Helper', 'helper', true));
    await put('members/' + KID, person('Aunt', 'adult', false));
    await put('members/' + SCREEN, person('Screen', 'screen', false));
    await put('cash/box', { balanceSen: 10000, last: '' });
  });
});

const entries = async (who) => who.store.all('cashEntries');

test('strangers get nothing', async () => {
  const x = as('stranger@example.com');
  await assertFails(read(x, 'cash/box'));
  await assertFails(read(x, 'members/' + DAD));
  await assertFails(x.a.addNote('hi'));
  await assertFails(write(x, 'members/stranger@example.com', person('X', 'admin', true)));
});

test('money is hidden from members without permission', async () => {
  const k = as(KID);
  await assertFails(read(k, 'cash/box'));
  await assertFails(k.a.addExpense({ sen: 100, cat: 'other', note: '', date: TODAY }));
  await assertSucceeds(k.a.addNote('hello'));
});

test('helper records spending; balance and record move together', async () => {
  const h = as(HELPER);
  await assertSucceeds(h.a.addExpense({ sen: 4250, cat: 'groceries', note: 'veg', date: TODAY }));
  await assertSucceeds(h.a.addExpense({ sen: 100, cat: 'transport', note: '', own: true, date: TODAY }));
  await assertSucceeds(h.a.addExpense({ sen: 200, cat: 'other', note: '', date: TODAY, img: 'data:image/jpeg;base64,AAAA' }));
});

test('nobody can change the balance or history directly', async () => {
  const d = as(DAD), h = as(HELPER);
  await h.a.addExpense({ sen: 4250, cat: 'groceries', note: 'veg', date: TODAY });
  const [e] = await entries(d);
  for (const who of [d, h]) {
    await assertFails(write(who, 'cash/box', { balanceSen: 999999, last: e.id }));
    await assertFails(write(who, 'cash/box', { balanceSen: 999999, last: 'made-up' }));
    await assertFails(firestore.updateDoc(firestore.doc(who.db, 'cashEntries/' + e.id), { sen: -1 }));
    await assertFails(firestore.deleteDoc(firestore.doc(who.db, 'cashEntries/' + e.id)));
    const { id, ...copy } = e;
    await assertFails(write(who, 'cashEntries/loose', { ...copy, note: 'no box change' }));
  }
});

test('only an admin tops up, cancels and pays back; the helper confirms cash', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertFails(h.a.addTopup({ sen: 5000, note: '' }));
  await assertSucceeds(d.a.addTopup({ sen: 5000, note: '' }));
  const top = (await entries(d))[0];
  await assertFails(d.a.confirmTopup(top));
  await assertSucceeds(h.a.confirmTopup(top));

  await h.a.addExpense({ sen: 700, cat: 'transport', note: 'bus', own: true, date: TODAY });
  const own = (await entries(d)).find((e) => e.note === 'bus');
  await assertFails(h.a.repay(own, true));
  await assertFails(h.a.reverse(own));
  await assertSucceeds(d.a.repay(own, true));
  await assertFails(d.a.repay(own, true));
  await assertFails(d.a.reverse(own));
  await assertSucceeds(d.a.reverse(top));
  await assertFails(d.a.reverse(top));
});

test('cash count, then adjustment by an admin only', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertSucceeds(h.a.recordCount({ countedSen: 9500, systemSen: 10000, note: '' }));
  const [c] = await d.store.all('cashCounts');
  await assertFails(h.a.adjust(c));
  await assertFails(d.a.adjust({ ...c, diffSen: 5000 }));
  await assertSucceeds(d.a.adjust(c));
});

test('receipt photo can be added once, later', async () => {
  const h = as(HELPER);
  await h.a.addExpense({ sen: 100, cat: 'other', note: '', date: TODAY });
  const [e] = await entries(h);
  await assertSucceeds(h.a.addReceipt(e, 'data:image/jpeg;base64,AAAA'));
  await assertFails(h.a.addReceipt(e, 'data:image/jpeg;base64,BBBB'));
});

test('tasks: parents manage, helper ticks only their own or shared', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertFails(h.a.addTask({ title: 'x', who: '', repeat: 'daily' }));
  await assertSucceeds(d.a.addTask({ title: 'mine', who: HELPER, repeat: 'none', date: TODAY }));
  await assertSucceeds(d.a.addTask({ title: 'dads', who: DAD, repeat: 'daily' }));
  await assertSucceeds(d.a.addTask({ title: 'weekly', who: '', repeat: 'weekly', day: 3 }));
  const all = await d.store.all('tasks');
  const by = (t) => all.find((x) => x.title === t);
  await assertSucceeds(h.a.setDone(by('mine'), true));
  await assertSucceeds(h.a.setDone(by('mine'), false));
  await assertFails(h.a.setDone(by('dads'), true));
  await assertSucceeds(h.a.setDone(by('weekly'), true));
  await assertSucceeds(h.a.setDone(by('weekly'), false));
  await assertFails(h.a.removeTask(by('mine')));
  const change = { title: 'renamed', who: DAD, repeat: 'monthly', day: 5 };
  await assertFails(h.a.editTask(by('mine'), change));
  await assertSucceeds(d.a.editTask(by('mine'), change));
  await assertFails(d.a.editTask(by('mine'), { ...change, day: 40 }));
  await assertFails(d.a.editTask(by('mine'), { ...change, title: '' }));
  await assertSucceeds(h.a.addNote('milk'));
  const note = async () => (await h.store.all('notes'))[0];
  await assertSucceeds(h.a.editNote(await note(), 'more milk'));
  await assertSucceeds(d.a.editNote(await note(), 'oat milk'));
  await assertSucceeds(d.a.addNote('dad note'));
  const dads = (await h.store.all('notes')).find((n) => n.text === 'dad note');
  await assertFails(h.a.editNote(dads, 'changed'));
  await assertSucceeds(d.a.removeTask(by('mine')));
});

test('shopping: everyone adds, buys, restores', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertSucceeds(d.a.addItem({ name: 'Rice', qty: '5 kg', cat: 'groceries' }));
  const get = async () => (await h.store.all('shopping'))[0];
  await assertSucceeds(h.a.setBought(await get(), true));
  await assertSucceeds(d.a.editItem(await get(), { name: 'Rice', qty: '10 kg', cat: 'groceries', staple: true }));
  await assertSucceeds(h.a.clearBought([await get()]));
  await assertSucceeds(h.a.addAgain(await get()));
  for (let i = 0; i < 25; i++) await d.a.addItem({ name: 'item' + i, cat: 'household' });
  const many = await h.store.all('shopping');
  for (const item of many) await h.a.setBought(item, true);
  await assertSucceeds(h.a.clearBought(await h.store.all('shopping')));
  await assertSucceeds(h.a.addAgain(await get()));
  await assertSucceeds(h.a.removeItem(await get()));
  await assertSucceeds(h.a.restoreItem(await get()));
});

test('admin manages people but cannot lock themselves out', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertSucceeds(d.a.saveMember('new@example.com', person('New', 'adult', false)));
  await assertFails(d.a.saveMember(DAD, person('Dad', 'helper', true)));
  await assertFails(h.a.saveMember(HELPER, person('Helper', 'admin', true)));
  await assertSucceeds(h.a.setLang('id'));
});

test('activity log: saved with the change, readable only by the owner, never altered', async () => {
  await env.withSecurityRulesDisabled((ctx) => firestore.setDoc(firestore.doc(ctx.firestore(), 'owners/' + DAD), { log: true }));
  const d = as(DAD), m = as(MUM), h = as(HELPER);
  await assertSucceeds(h.a.addNote('milk is finished'));
  const rows = await assertSucceeds(d.store.recent('log', 10));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].by, HELPER);
  await assertFails(m.store.recent('log', 10));
  await assertFails(h.store.recent('log', 10));
  await assertFails(firestore.deleteDoc(firestore.doc(d.db, 'log/' + rows[0].id)));
  await assertFails(firestore.updateDoc(firestore.doc(d.db, 'log/' + rows[0].id), { text: 'changed' }));
  await assertFails(write(h, 'log/fake', { by: DAD, at: firestore.serverTimestamp(), type: 'note_add', text: 'x', sen: 0 }));
  await assertFails(write(m, 'owners/' + MUM, { log: true }));
  await assertSucceeds(read(m, 'owners/' + MUM));
  await assertFails(read(m, 'owners/' + DAD));
});

test('family screen: ticks and adds, but no money and nothing to manage', async () => {
  const d = as(DAD), s = as(SCREEN);
  await assertFails(d.a.saveMember('tv@example.com', person('TV', 'screen', true)));
  await assertSucceeds(d.a.saveMember('tv@example.com', person('TV', 'screen', false)));
  await assertSucceeds(d.a.addTask({ title: 'dads', who: DAD, repeat: 'daily' }));
  await assertSucceeds(d.a.addTask({ title: 'once', who: DAD, repeat: 'none', date: TODAY }));
  const all = await d.store.all('tasks');
  const by = (t) => all.find((x) => x.title === t);
  await assertSucceeds(s.a.setDone(by('dads'), true));
  await assertSucceeds(s.a.setDone(by('dads'), false));
  await assertSucceeds(s.a.setDone(by('once'), true));
  await assertSucceeds(s.a.addItem({ name: 'Milk', cat: 'groceries' }));
  await assertSucceeds(s.a.addNote('from the kitchen'));
  await assertSucceeds(s.a.addTask({ title: 'from the screen', who: DAD, repeat: 'daily' }));
  await assertFails(s.a.removeTask(by('dads')));
  await assertFails(read(s, 'cash/box'));
  await assertFails(s.a.addExpense({ sen: 100, cat: 'other', note: '', date: TODAY }));
});

test('a child\'s task can be ticked by the helper', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertSucceeds(d.a.addTask({ title: 'toys', who: 'kid:abc', repeat: 'daily' }));
  await assertSucceeds(d.a.addTask({ title: 'shoes', who: 'kid:abc', repeat: 'none', date: TODAY }));
  const all = await d.store.all('tasks');
  await assertSucceeds(h.a.setDone(all.find((x) => x.title === 'toys'), true));
  await assertSucceeds(h.a.setDone(all.find((x) => x.title === 'shoes'), true));
});

test('shopping: someone can be asked to buy an item', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN);
  await assertSucceeds(d.a.addItem({ name: 'Bread', cat: 'groceries' }));
  const get = async () => (await d.store.all('shopping')).find((i) => i.live);
  await assertSucceeds(d.a.assignItems([await get()], HELPER));
  await assertSucceeds(h.a.setBought(await get(), true));
  await assertSucceeds(s.a.addAgain(await get()));
  assert.equal((await get()).addedBy, SCREEN);
  // from the wall, then a phone, then the helper: always the last person, never two of them
  for (const [x, who] of [[d, DAD], [h, HELPER], [d, DAD]]) {
    const bread = await get();
    await assertSucceeds(x.a.unlist(bread));
    await assertSucceeds(x.a.addAgain(bread, '2', null, true));
    assert.equal((await get()).addedBy, who);
    assert.equal((await d.store.all('shopping')).filter((i) => i.live).length, 1);
  }
  await assertSucceeds(s.a.assignItems([await get()], DAD));
  await assertFails(d.a.assignItems([await get()], 'x'.repeat(101)));
});

test('calendar: anyone at home can add, only parents or the adder can change', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN);
  const dinner = { title: 'Dinner', day: TODAY, time: '19:00', who: [], repeat: 'none' };
  await assertSucceeds(d.a.addEvent(dinner));
  await assertSucceeds(h.a.addEvent({ ...dinner, title: 'Day off', time: '' }));
  await assertSucceeds(s.a.addEvent({ ...dinner, title: 'Party', who: ['kid:abc'], repeat: 'year' }));
  const by = async (title) => (await d.store.all('events')).find((x) => x.title === title);
  await assertFails(h.a.removeEvent(await by('Dinner')));
  await assertFails(s.a.editEvent(await by('Dinner'), { ...dinner, time: '20:00' }));
  await assertSucceeds(d.a.editEvent(await by('Day off'), { ...dinner, title: 'Day off' }));
  await assertSucceeds(h.a.removeEvent(await by('Day off')));
  await assertFails(d.a.addEvent({ ...dinner, time: 'soon' }));
  await assertFails(d.a.addEvent({ ...dinner, repeat: 'daily' }));
  // longer choices of repeat, an end to the series, dates taken out of it and a countdown
  await assertSucceeds(d.a.addEvent({ ...dinner, title: 'Swim', repeat: 'fortnight', ends: '2099-06-01', count: true }));
  await assertSucceeds(d.a.skipDate(await by('Swim'), '2099-01-15'));
  await assertSucceeds(d.a.unskipDate(await by('Swim'), '2099-01-15'));
  await assertFails(d.a.addEvent({ ...dinner, repeat: 'month', ends: 'someday' }));
  // a location and notes can go on an event, but not endless ones
  const extra = { title: 'Lunch', day: TODAY, time: '', who: [], repeat: 'none', live: true, addedBy: DAD };
  await assertSucceeds(d.store.batch([{ op: 'set', col: 'events', id: 'placed', data: { ...extra, place: 'KLCC', note: 'Level 2', at: d.store.now() } }]));
  await assertFails(d.store.batch([{ op: 'set', col: 'events', id: 'toolong', data: { ...extra, place: 'x'.repeat(121), at: d.store.now() } }]));

  // when to remind: only the choices the app offers
  await assertSucceeds(d.a.addEvent({ ...dinner, title: 'Soon', remind: 30 }));
  await assertSucceeds(d.a.editEvent(await by('Soon'), { ...dinner, title: 'Soon', remind: 1440 }));
  await assertFails(d.a.addEvent({ ...dinner, remind: 7 }));

  // several days, and events saved before end dates existed
  await assertSucceeds(d.a.addEvent({ ...dinner, title: 'Trip', time: '', end: '2099-01-03' }));
  await assertSucceeds(d.a.editEvent(await by('Trip'), { ...dinner, title: 'Trip', end: '' }));
  await assertFails(d.a.addEvent({ ...dinner, end: 'later' }));
  await assertSucceeds(d.store.batch([{ op: 'set', col: 'events', id: 'older', data: { title: 'Older', day: TODAY, time: '', who: [], repeat: 'none', live: true, addedBy: DAD, at: d.store.now() } }]));
  await assertSucceeds(d.a.removeEvent(await by('Older')));
});

test('notifications: anyone at home can leave one, only the reader sees it', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN);
  const note = { to: HELPER, title: '✅ NUHomeOS', body: 'New task for you: x' };
  await assertSucceeds(d.a.keepNotices([note]));
  await assertSucceeds(s.a.keepNotices([note]));
  const mine = await h.store.recent(`inbox/${HELPER}/items`, 10);
  await assertSucceeds(h.a.seenNotices(mine));
  await assertFails(d.store.recent(`inbox/${HELPER}/items`, 10));
  await assertFails(h.a.keepNotices([{ ...note, to: HELPER }])); // not to yourself
  await assertFails(d.a.keepNotices([{ ...note, body: 'x'.repeat(501) }]));
});

test('home info: only parents write it or read it', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN), x = as('stranger@example.com');
  const info = { guestSsid: 'Guest', guestPass: 'example', homeSsid: '', homePass: '', address: 'Example Street', unit: '1', parking: '2', guestParking: '3' };
  await assertSucceeds(d.a.setHomeInfo(info));
  await assertSucceeds(read(as(KID), 'settings/info'));
  await assertFails(read(h, 'settings/info'));
  await assertFails(read(s, 'settings/info'));
  await assertFails(read(x, 'settings/info'));
  await assertFails(h.a.setHomeInfo(info));
  await assertFails(s.a.setHomeInfo(info));
  await assertFails(d.a.setHomeInfo({ ...info, address: 'x'.repeat(301) }));
  await assertFails(write(d, 'settings/info', { ...info, extra: 'no' }));
});

test('monthly tasks', async () => {
  const d = as(DAD), h = as(HELPER);
  await assertFails(d.a.addTask({ title: 'bad', who: '', repeat: 'monthly', day: 40 }));
  await assertSucceeds(d.a.addTask({ title: 'TNB', who: '', repeat: 'monthly', day: 5 }));
  const [task] = await d.store.all('tasks');
  await assertSucceeds(h.a.setDone(task, true));
  await assertSucceeds(h.a.setDone(task, false));
});

test('usuals: taken off the list and put back', async () => {
  const h = as(HELPER), s = as(SCREEN);
  await assertSucceeds(h.a.addItem({ name: 'Eggs', cat: 'groceries', staple: true }));
  const get = async () => (await h.store.all('shopping'))[0];
  await assertSucceeds(h.a.unlist(await get()));
  await assertSucceeds(s.a.addAgain(await get()));
});

test('settings: each only by the right person', async () => {
  await env.withSecurityRulesDisabled((ctx) => firestore.setDoc(firestore.doc(ctx.firestore(), 'owners/' + DAD), { log: true }));
  const d = as(DAD), m = as(MUM), h = as(HELPER), s = as(SCREEN);
  await assertSucceeds(m.a.setLow(3000));
  await assertFails(h.a.setLow(0));
  const kids = { kids: [{ id: 'k1', name: 'A' }], missions: [], rewards: [] };
  await assertSucceeds(m.a.setKids(kids));
  await assertFails(h.a.setKids(kids));
  await assertFails(s.a.setKids(kids));
  await assertSucceeds(d.a.setPushUrl('https://nuhomeos.example.workers.dev'));
  await assertFails(m.a.setPushUrl('https://nuhomeos.example.workers.dev'));
  await assertFails(d.a.setPushUrl('https://evil.example.com'));
  await assertFails(write(d, 'settings/other', { x: 1 }));
  await assertSucceeds(read(h, 'settings/push'));
});

test('thank-you: only the two people involved can see it', async () => {
  const d = as(DAD), m = as(MUM), h = as(HELPER);
  await assertSucceeds(d.a.thank({ taskId: 't1', to: HELPER, title: 'Water the plants' }));
  await assertFails(d.a.thank({ taskId: 't2', to: DAD, title: 'x' }));
  await assertFails(d.a.thank({ taskId: 't3', to: 'nobody@example.com', title: 'x' }));
  const mine = firestore.query(firestore.collection(h.db, 'thanks'), firestore.where('to', '==', HELPER), firestore.where('seen', '==', false));
  const got = await assertSucceeds(firestore.getDocs(mine));
  assert.equal(got.size, 1);
  const id = got.docs[0].id;
  await assertFails(read(m, 'thanks/' + id));
  await assertFails(firestore.getDocs(firestore.collection(m.db, 'thanks')));
  await assertFails(d.a.seenThanks([{ id }]));
  await assertSucceeds(h.a.seenThanks([{ id }]));
});

test('stars: one a day per mission, rewards by parents only', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN);
  const kid = { id: 'k1', name: 'A' }, mission = { id: 'toys', name: 'Toys' }, reward = { name: 'Story', cost: 1 };
  await assertSucceeds(h.a.addStar(kid, mission));
  await assertFails(h.a.addStar(kid, mission));
  await assertSucceeds(h.a.removeStar(kid, mission));
  await assertSucceeds(s.a.addStar(kid, mission));
  await assertFails(h.a.removeStar(kid, mission));
  await assertSucceeds(d.a.removeStar(kid, mission));
  await assertSucceeds(d.a.addStar(kid, mission));
  await assertFails(write(h, 'kidStats/k1', { stars: 500 }));
  await assertFails(write(h, 'kidStats/k2', { stars: 500 }));
  await assertFails(h.a.redeem(kid, reward));
  await assertSucceeds(d.a.redeem(kid, reward));
});

test('new look: end times, need today, colours, and answering a ping', async () => {
  const d = as(DAD), h = as(HELPER), k = as(KID), s = as(SCREEN);
  await assertSucceeds(d.a.addEvent({ id: 'timed', title: 'Lunch', day: TODAY, time: '13:30', until: '15:00' }));
  await assertFails(d.a.addEvent({ id: 'bad', title: 'Lunch', day: TODAY, time: '13:30', until: 'three' }));
  const timed = await d.store.get('events', 'timed');
  await assertSucceeds(d.a.editEvent(timed, { ...timed, until: '' }));

  await assertSucceeds(h.a.addItem({ id: 'milk', name: 'Milk', cat: 'groceries' }));
  const milk = await h.store.get('shopping', 'milk');
  await assertSucceeds(s.a.editItem(milk, { ...milk, urgent: true, who: MUM }));
  await assertSucceeds(h.a.addAgain(await h.store.get('shopping', 'milk')));

  await assertSucceeds(d.a.setColours({ [DAD]: 'blue' }));
  await assertSucceeds(k.a.setColours({ [DAD]: 'rose' }));
  await assertFails(h.a.setColours({ [DAD]: 'teal' }));
  await assertFails(s.a.setColours({ [DAD]: 'teal' }));

  // a child at the family screen reaches a parent, and the answer comes back to the screen only
  await assertSucceeds(s.a.keepNotices([{ to: MUM, title: '👋 Lily', body: 'Come here please' }]));
  await assertSucceeds(as(MUM).a.keepNotices([{ to: SCREEN, title: '💬 Mum', body: 'On my way' }]));
  const col = 'inbox/' + SCREEN + '/items';
  assert.equal((await s.store.all(col)).length, 1);
  await assertFails(d.store.all(col));
});

const HOUSE = { bedOn: true, bedStart: '21:00', bedEnd: '21:30', azan: [true, true, true, true, false], frameAfter: 5, frameEvery: 30, frameInfo: true, nightOn: true, nightFrom: '21:30', nightTo: '06:00' };
test('evenings: admins set the usual times; tonight can also be changed at the big screen', async () => {
  const d = as(DAD), h = as(HELPER), k = as(KID), s = as(SCREEN);
  await assertSucceeds(d.a.setHouse(HOUSE));
  for (const x of [h, k, s]) await assertFails(x.a.setHouse(HOUSE));
  await assertFails(d.a.setHouse({ ...HOUSE, bedStart: 'nine' }));
  await assertFails(d.a.setHouse({ ...HOUSE, extra: 1 }));
  const night = { date: TODAY, later: 30, guest: true };
  await assertSucceeds(d.a.setTonight(night));
  await assertSucceeds(s.a.setTonight({ ...night, later: 0, skip: true }));
  await assertFails(h.a.setTonight(night));
  await assertFails(k.a.setTonight(night));
  await assertFails(d.a.setTonight({ ...night, later: 999 }));
  await assertSucceeds(read(h, 'settings/tonight'));
});

test('meals: anyone plans, and what they need lands on the list', async () => {
  const h = as(HELPER), s = as(SCREEN), m = as(MUM), x = as('stranger@example.com');
  const recipe = { id: 'soup', name: 'Chicken Soup', pic: '🍲', serves: 5, items: [{ name: 'Chicken', qty: '500 g' }], steps: 'Boil.', img: '' };
  await assertSucceeds(h.a.saveRecipe(recipe));
  await assertSucceeds(m.a.saveRecipe({ ...recipe, name: 'Sup Ayam', by: HELPER }));
  await assertFails(s.a.saveRecipe(recipe));
  await assertFails(x.a.saveRecipe(recipe));
  await assertFails(h.a.saveRecipe({ ...recipe, items: Array(41).fill({ name: 'x', qty: '' }) }));
  await assertSucceeds(m.a.removeRecipe(recipe));
  const meal = { date: TODAY, slot: 'dinner', name: 'Chicken Soup', pic: '🍲', recipe: 'soup', cook: HELPER };
  await assertSucceeds(s.a.planMeal(meal));
  await assertSucceeds(h.a.planMeal({ ...meal, name: 'Fish' }));
  await assertFails(h.a.planMeal({ ...meal, slot: 'supper' }));
  await assertSucceeds(m.a.haveIngredients({ id: TODAY + '_dinner' }, ['salt']));
  await assertFails(x.a.planMeal(meal));
  const from = firestore.query(firestore.collection(s.db, 'meals'), firestore.where('date', '>=', TODAY));
  assert.equal((await assertSucceeds(firestore.getDocs(from))).docs.length, 1);
  const id = TODAY + '_dinner';
  await assertSucceeds(s.a.listIngredients([{ item: null, name: 'Chicken', qty: '500 g', parts: { [id]: '500 g' } }], () => 'groceries'));
  const [item] = await h.store.all('shopping');
  assert.deepEqual(item.parts, { [id]: '500 g' });
  await assertSucceeds(h.a.listIngredients([{ item, name: 'Chicken', qty: '1 kg', parts: { own: '500 g', [id]: '500 g' } }], () => 'groceries'));
  await assertSucceeds(h.a.unlistIngredients([{ item, parts: { own: '500 g' }, qty: '500 g' }]));
  await assertSucceeds(m.a.unlistIngredients([{ item, off: true }]));
  await assertSucceeds(s.a.dropMeal({ id, name: 'Fish' }));
});

test('photos: parents add, a helper only when allowed, and only family can look', async () => {
  const d = as(DAD), k = as(KID), h = as(HELPER), s = as(SCREEN), x = as('stranger@example.com');
  const shot = { thumb: 'data:image/jpeg;base64,AA', img: 'data:image/jpeg;base64,AAAA', wide: true };
  const mine = await assertSucceeds(k.a.addPhoto(shot)), dads = await assertSucceeds(d.a.addPhoto(shot));
  await assertFails(h.a.addPhoto(shot));
  await assertFails(s.a.addPhoto(shot));
  await assertSucceeds(read(s, 'photoFiles/' + mine));
  await assertFails(read(x, 'photoFiles/' + mine));
  await assertFails(read(x, 'photos/' + mine));
  await assertFails(k.a.removePhoto({ id: dads }));
  await assertFails(s.a.removePhoto({ id: mine }));
  await assertSucceeds(d.a.removePhoto({ id: mine }));
  await assertSucceeds(d.a.saveMember(HELPER, { ...person('Helper', 'helper', true), photos: true }));
  const hers = await assertSucceeds(h.a.addPhoto(shot));
  await assertFails(h.a.removePhoto({ id: dads }));
  await assertSucceeds(h.a.removePhoto({ id: hers }));
  await assertSucceeds(h.a.setLang('id')); // still allowed with the new field there
  await assertFails(write(h, 'members/' + HELPER, { ...person('Helper', 'admin', true), photos: true }));
});

test('profile photos: your own, or a parent for anyone', async () => {
  const d = as(DAD), h = as(HELPER), s = as(SCREEN), img = 'data:image/jpeg;base64,AA';
  await assertSucceeds(h.a.setFace(HELPER, img));
  await assertSucceeds(d.a.setFace('kid:k1', img));
  await assertFails(h.a.setFace('kid:k1', img));
  await assertFails(h.a.setFace(DAD, img));
  await assertFails(s.a.setFace(SCREEN, img));
  await assertSucceeds(h.a.setFace(HELPER, ''));
});

test('salary: admins record it, only the helper herself can see it and confirm it', async () => {
  const d = as(DAD), h = as(HELPER), k = as(KID), s = as(SCREEN), x = as('stranger@example.com');
  const pay = { id: 'wise_TRANSFER-1', to: HELPER, date: TODAY, month: '2026-12', basicSen: 150000, extraSen: 5000, deductSen: 1000, feeSen: 1240, idr: 5852000, rate: 3800, method: 'wise', ref: 'TRANSFER-1', img: 'data:image/jpeg;base64,AA' };
  await assertFails(h.a.addSalary(pay));
  await assertFails(k.a.addSalary(pay));
  await assertFails(d.a.addSalary({ ...pay, to: MUM }));
  await assertFails(d.a.addSalary({ ...pay, month: 'December' }));
  await assertSucceeds(d.a.addSalary(pay));
  await assertFails(d.a.addSalary(pay)); // the same transfer twice
  const own = firestore.query(firestore.collection(h.db, 'salaries'), firestore.where('to', '==', HELPER));
  assert.equal((await assertSucceeds(firestore.getDocs(own))).docs.length, 1);
  await assertSucceeds(read(h, 'salaryReceipts/' + pay.id));
  for (const who of [k, s, x]) {
    await assertFails(read(who, 'salaries/' + pay.id));
    await assertFails(read(who, 'salaryReceipts/' + pay.id));
    await assertFails(who.store.all('salaries'));
  }
  const [e] = await d.store.all('salaries');
  assert.equal(e.sen, 154000);
  await assertFails(d.a.confirmSalary(e)); // only she can say it arrived
  await assertSucceeds(h.a.confirmSalary(e));
  await assertFails(h.a.confirmSalary(e));
  await assertFails(firestore.updateDoc(firestore.doc(d.db, 'salaries/' + e.id), { sen: 1 }));
  await assertFails(firestore.deleteDoc(firestore.doc(d.db, 'salaries/' + e.id)));
  await assertFails(h.a.cancelSalary(e));
  await assertSucceeds(d.a.cancelSalary(e));
  await assertFails(d.a.cancelSalary(e));
});

test('salary: only an admin can change who it was paid to, and nothing else', async () => {
  const d = as(DAD), h = as(HELPER), k = as(KID);
  await assertSucceeds(d.a.addSalary({ id: 's_2026-05', to: HELPER, date: TODAY, month: '2026-05', basicSen: 100000, method: 'wise' }));
  const [e] = await d.store.all('salaries');
  await assertFails(h.a.setSalaryPayee(e, 'Someone'));
  await assertFails(k.a.setSalaryPayee(e, 'Someone'));
  await assertFails(d.a.setSalaryPayee(e, 'x'.repeat(101)));
  await assertFails(firestore.updateDoc(firestore.doc(d.db, 'salaries/' + e.id), { note: 'Someone', sen: 1 }));
  await assertSucceeds(d.a.setSalaryPayee(e, 'Someone'));
});

test('statement details: admins write, only admins and that helper read', async () => {
  const d = as(DAD), h = as(HELPER), k = as(KID), s = as(SCREEN);
  const cfg = { holder: 'Sample Helper', bank: 'Sample Bank', last4: '1234', employer: 'Sample Employer', payer: 'Sample Payer' };
  await assertFails(h.a.saveSalaryCfg(HELPER, cfg));
  await assertFails(d.a.saveSalaryCfg(HELPER, { ...cfg, last4: '1234567890' }));
  await assertSucceeds(d.a.saveSalaryCfg(HELPER, cfg));
  await assertSucceeds(read(h, 'salaryCfg/' + HELPER));
  await assertFails(read(k, 'salaryCfg/' + HELPER));
  await assertFails(read(s, 'salaryCfg/' + HELPER));
});

test('loan: admins set it up, she can only see it, nobody else can', async () => {
  const [d, h, k, sc] = [DAD, HELPER, KID, SCREEN].map((who) => as(who));
  const loan = { amountSen: 120000, monthlySen: 10000, first: '2026-05', before: ['2026-05'] };
  await assertFails(h.a.saveLoan(HELPER, loan));
  await assertFails(d.a.saveLoan(MUM, loan)); // only a helper can have one
  await assertFails(d.a.saveLoan(HELPER, { ...loan, amountSen: -1 }));
  await assertSucceeds(d.a.saveLoan(HELPER, loan));
  await assertSucceeds(read(h, 'salaryLoans/' + HELPER));
  await assertFails(read(k, 'salaryLoans/' + HELPER));
  await assertFails(read(sc, 'salaryLoans/' + HELPER));
  await assertFails(h.a.removeLoan(HELPER));
  await assertSucceeds(d.a.removeLoan(HELPER));
});
