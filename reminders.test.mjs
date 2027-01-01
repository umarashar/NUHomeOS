import test from 'node:test';
import assert from 'node:assert/strict';
import { dueList, remindOf, hearers, holidayName } from './reminders.js';

const members = [
  { id: 'dad', role: 'admin', active: true }, { id: 'mum', role: 'admin', active: true },
  { id: 'helper', role: 'helper', active: true }, { id: 'screen', role: 'screen', active: true },
  { id: 'gone', role: 'adult', active: false },
];
const ev = (x) => ({ id: 'a', title: 'Dinner', day: '2027-01-10', end: '', time: '19:00', who: [], repeat: 'none', ...x });
const now = Date.parse('2027-01-02T08:00:00+08:00');
const mine = (events) => dueList(events, members, '2027-01-02', now).filter((x) => x.event);
const ids = (list) => list.map((m) => m.id);

test('one day before unless chosen otherwise', () => {
  assert.equal(mine([ev({})])[0].at, Date.parse('2027-01-09T19:00:00+08:00'));
  assert.equal(mine([ev({ remind: 5 })])[0].at, Date.parse('2027-01-10T18:55:00+08:00'));
  assert.equal(mine([ev({ remind: 2880 })])[0].at, Date.parse('2027-01-08T19:00:00+08:00'));
  assert.equal(mine([ev({ remind: 0 })]).length, 0);
});
test('all-day events use 9 am, and have no reminder shorter than a day', () => {
  assert.equal(remindOf({ time: '', remind: 30 }), 1440);
  assert.equal(mine([ev({ time: '' })])[0].at, Date.parse('2027-01-09T09:00:00+08:00'));
});
test('only the people it is for; everyone for the family; adults for a child', () => {
  assert.deepEqual(ids(hearers({ who: ['helper'] }, members)), ['helper']);
  assert.deepEqual(ids(hearers({ who: [] }, members)), ['dad', 'mum', 'helper']);
  assert.deepEqual(ids(hearers({ who: ['kid:1'] }, members)), ['dad', 'mum']);
});
test('repeats come round each time, and past reminders are left out', () => {
  assert.equal(mine([ev({ day: '2027-01-04', repeat: 'week' })])[0].id, 'a|2027-01-04');
  assert.ok(mine([ev({ day: '2027-01-04', repeat: 'week' })]).length >= 8);
  assert.equal(mine([ev({ day: '2027-01-02', time: '10:00' })]).length, 0);
});
test('holidays remind everyone the day before', () => {
  const h = dueList([], members, '2027-01-02', now)[0];
  assert.equal(h.at, Date.parse('2027-01-21T09:00:00+08:00'));
  assert.equal(h.people.length, 3);
  assert.equal(holidayName(h.day, h.holiday, 'en'), 'Thaipusam');
});
