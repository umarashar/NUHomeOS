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
  const get = async () => (await d.store.all('shopping'))[0];
  await assertSucceeds(d.a.assignItems([await get()], HELPER));
  await assertSucceeds(h.a.setBought(await get(), true));
  await assertSucceeds(s.a.addAgain(await get()));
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
  await assertSucceeds(h.a.setDinners(['Sup ayam', 'Nasi goreng']));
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
