import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readList, whoIs, whenIs, withSteps } from './bulk.js';
const people = [{ id: 'd@x', name: 'Dad' }, { id: 'h@x', name: 'Helper Ann' }, { id: 'a@x', name: 'Ann' }, { id: 's@x', name: 'Aunt Sue' }];
const ctx = { people, me: 'd@x', today: '2027-01-02', tasks: [] };

test('who and when are read, and never guessed', () => {
  assert.deepEqual(['me', 'Anyone', 'ann', 'helper', 'Sue', 'Bob', ''].map((w) => whoIs(w, people, 'd@x')), ['d@x', '', 'a@x', 'h@x', 's@x', null, null]);
  assert.equal(whoIs('ann', people.filter((p) => p.id !== 'a@x').concat({ id: 'b@x', name: 'Ann Bee' }), 'd@x'), null);
  assert.deepEqual(whenIs('Every Monday', '2027-01-02'), { repeat: 'weekly', day: 1, date: '2027-01-02' });
  assert.equal(whenIs('every sun', '').day, 0);
  assert.equal(whenIs('Every Month 31', '').day, 31);
  assert.equal(whenIs('2027-01-05', '').date, '2027-01-05');
  for (const bad of ['Every Month 32', 'every moon', 'sometimes', '2027-13-40']) assert.equal(whenIs(bad, ''), null);
});
test('a list becomes tasks and steps, without doubles', () => {
  const r = readList('Vacuum | Helper | Every Day\nGroceries | Anyone | Every Mon\n\nvacuum | helper | every day\nX | Bob | Every Day\nY | Me | now and then\nBedtime: Shower, Milk ,', { ...ctx, tasks: [{ title: 'Groceries', who: '', repeat: 'weekly', day: 1, live: true }] });
  assert.deepEqual(r.tasks.map((x) => [x.title, x.have, x.bad]), [['Vacuum', false, ''], ['Groceries', true, ''], ['vacuum', true, ''], ['X', false, 'who'], ['Y', false, 'when']]);
  assert.deepEqual(r.steps, [{ when: 'bed', names: ['Shower', 'Milk'] }]);
});
test('steps replace one part of the day and keep the ones already there', () => {
  const old = [{ id: 'm', name: 'Eat', when: 'morning' }, { id: 'b1', name: 'Shower', when: 'bed' }, { id: 'b2', name: 'Teeth', when: 'bed' }];
  const next = withSteps(old, [{ when: 'bed', names: ['Milk', 'shower'] }], (m) => m.when, (name, when) => ({ id: 'new', name, when }));
  assert.deepEqual(next.map((m) => m.id), ['m', 'new', 'b1']);
});
