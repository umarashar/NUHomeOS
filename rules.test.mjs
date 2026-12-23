// Checks firestore.rules with the app's own write code, against Google's local emulator.
// Run: npm run test:rules   (needs Java; GitHub runs it for you, see .github/workflows/test.yml)
import test from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import * as firestore from 'firebase/firestore';
import { createActions } from './actions.js';
import { firebaseStore } from './store-firebase.js';

const TODAY = '2026-12-23';
const DAD = 'dad@example.com', MUM = 'mum@example.com', HELPER = 'helper@example.com', KID = 'aunt@example.com';
let env;

const as = (email) => {
  const db = env.authenticatedContext(email.split('@')[0], { email }).firestore();
  const store = firebaseStore(db, firestore);
  return { db, store, a: createActions(store, () => ({ me: email, today: TODAY })) };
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
  await assertFails(d.a.confirmTopup(top.id));
  await assertSucceeds(h.a.confirmTopup(top.id));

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
  await assertFails(h.a.removeTask(by('mine').id));
  await assertSucceeds(d.a.removeTask(by('mine').id));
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
