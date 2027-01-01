// "Try it" mode: sample data kept only on this phone, until config.js is filled in.
import { todayStr, addDays } from './logic.js';

const KEY = 'homeos-demo-v2';

function seed() {
  const now = Date.now(), today = todayStr();
  const task = (title, who, repeat, extra = {}) => ({ title, who, repeat, day: null, date: null, doneAt: null, doneBy: null, live: true, createdBy: 'dad@demo', createdAt: now, ...extra });
  const item = (name, qty, cat, staple) => ({ name, qty, cat, status: 'need', staple, gone: false, live: true, addedBy: 'mum@demo', boughtBy: null, at: now });
  const e = (kind, sen, by, cat, note, ago, extra = {}) => ({ kind, sen, own: false, cat, note, by, date: today, at: now - ago, ref: null, receivedAt: null, receivedBy: null, hasReceipt: false, ...extra });
  const pay = (ago, to) => {
    const date = addDays(today.slice(0, 8) + '01', ago === 1 ? -3 : -33);
    return { kind: 'salary', to, date, month: date.slice(0, 7), sen: 100000, basicSen: 100000, extraSen: 10000, deductSen: 10000, feeSen: 1200,
      idr: 5700000, rate: 3800, method: 'wise', ref: 'SAMPLE' + ago, note: '', source: 'app', by: 'dad@demo', at: now - ago * 1000,
      receivedAt: ago === 1 ? null : now, receivedBy: ago === 1 ? null : to, hasReceipt: false };
  };
  return {
    members: {
      'dad@demo': { name: 'Dad', role: 'admin', lang: 'en', money: true, active: true },
      'mum@demo': { name: 'Mum', role: 'admin', lang: 'en', money: true, active: true },
      'helper@demo': { name: 'Helper', role: 'helper', lang: 'en', money: true, active: true },
      'screen@demo': { name: 'Kitchen screen', role: 'screen', lang: 'en', money: false, active: true },
    },
    tasks: {
      t1: task('Water the plants', 'helper@demo', 'daily'),
      t2: task('Change bed sheets', 'helper@demo', 'weekly', { day: new Date(today + 'T00:00:00Z').getUTCDay() }),
      t3: task('Take out the rubbish', '', 'daily'),
      t4: task('Book air-con service', 'dad@demo', 'none', { date: today }),
    },
    done: {},
    shopping: {
      s1: item('Rice', '5 kg', 'groceries', true),
      s2: item('Eggs', '1 tray', 'groceries', true),
      s3: item('Dish soap', '', 'cleaning', true),
      s4: item('Diapers', 'size L', 'baby', true),
    },
    events: {
      v1: { title: 'Dinner', day: today, time: '19:00', who: [], repeat: 'none', live: true, addedBy: 'mum@demo', at: now },
      v2: { title: 'Appointment', day: addDays(today, 2), time: '10:00', who: ['mum@demo'], repeat: 'none', live: true, addedBy: 'mum@demo', at: now },
    },
    notes: { n1: { text: 'Plumber is coming at 3 pm', by: 'mum@demo', at: now, live: true } },
    cash: { box: { balanceSen: 25750, last: 'c2' } },
    cashEntries: {
      c1: e('topup', 30000, 'dad@demo', '', 'Weekly cash', 7200000),
      c2: e('expense', -4250, 'helper@demo', 'groceries', 'Vegetables and fish', 3600000),
    },
    receipts: {}, cashCounts: {},
    salaries: {
      p1: pay(2, 'helper@demo'),
      p2: pay(1, 'helper@demo'),
    },
    salaryCfg: { 'helper@demo': { holder: 'Sample Helper', bank: 'Sample Bank', last4: '0000', employer: 'Sample Employer', payer: 'Dad' } },
    salaryLoans: { 'helper@demo': { amountSen: 120000, monthlySen: 10000, first: addDays(today.slice(0, 8) + '01', -150).slice(0, 7),
      before: [150, 120, 90].map((d) => addDays(today.slice(0, 8) + '01', -d + 3).slice(0, 7)) } },
    salaryReceipts: {}, thanks: {}, stars: {}, kidStats: {}, redemptions: {}, settings: {}, recipes: {}, meals: {}, photos: {}, photoFiles: {}, faces: {}, log: {}, owners: { 'dad@demo': { log: true } },
  };
}

export function demoStore(storage = globalThis.localStorage) {
  let db;
  try { db = JSON.parse(storage.getItem(KEY)); } catch { db = null; }
  db = db || seed();
  const subs = new Set();
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const read = (spec) => {
    if (spec.id) { const d = (db[spec.col] || {})[spec.id]; return d ? { id: spec.id, ...copy(d) } : null; }
    let rows = Object.entries(db[spec.col] || {}).map(([id, d]) => ({ id, ...copy(d) }));
    const wheres = !spec.where ? [] : Array.isArray(spec.where[0]) ? spec.where : [spec.where];
    for (const [field, value] of wheres) rows = rows.filter((r) => r[field] === value);
    if (spec.since) rows = rows.filter((r) => r[spec.since[0]] >= spec.since[1]);
    if (spec.order) rows.sort((a, b) => b[spec.order] - a[spec.order]);
    return spec.limit ? rows.slice(0, spec.limit) : rows;
  };
  const meta = { fromCache: false, hasPendingWrites: false };
  let seq = 0;
  return {
    now: () => Date.now(),
    inc: (n) => ({ __inc: n }),
    newId: () => 'x' + Date.now().toString(36) + (seq++) + Math.random().toString(36).slice(2, 6),
    watch(spec, cb) {
      const sub = () => cb(read(spec), meta);
      subs.add(sub);
      queueMicrotask(() => subs.has(sub) && sub());
      return () => subs.delete(sub);
    },
    batch(ops) {
      for (const o of ops) {
        db[o.col] = db[o.col] || {};
        if (o.op === 'delete') delete db[o.col][o.id];
        else if (o.op === 'set') db[o.col][o.id] = copy(o.data);
        else {
          if (o.op === 'merge') db[o.col][o.id] = db[o.col][o.id] || {};
          const cur = db[o.col][o.id];
          if (!cur) return Promise.reject(new Error('missing ' + o.col + '/' + o.id));
          for (const [k, v] of Object.entries(o.data)) cur[k] = v && v.__inc !== undefined ? (cur[k] || 0) + v.__inc : v;
        }
      }
      try { storage.setItem(KEY, JSON.stringify(db)); } catch { /* full or private mode */ }
      queueMicrotask(() => [...subs].forEach((s) => s()));
      return Promise.resolve();
    },
    get: (col, id) => Promise.resolve(read({ col, id })),
    all: (col) => Promise.resolve(read({ col })),
    recent: (col, n) => Promise.resolve(read({ col, order: 'at', limit: n })),
  };
}
