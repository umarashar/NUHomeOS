// Every change the app makes, written once. The Firebase store and the sample-data
// store both run these, and firestore.rules checks the same shapes.
export const SHOP_CATS = ['groceries', 'cleaning', 'toiletries', 'baby', 'household'];
export const SPEND_CATS = ['groceries', 'household', 'transport', 'baby', 'medical', 'other'];

export function createActions(store, ctx) {
  const me = () => ctx().me;
  const set = (col, id, data) => ({ op: 'set', col, id, data });
  const upd = (col, id, data) => ({ op: 'update', col, id, data });
  const del = (col, id) => ({ op: 'delete', col, id });
  const run = (...ops) => store.batch(ops);

  const entry = (kind, sen, o = {}) => ({
    kind, sen, own: false, cat: '', note: '', by: me(), date: ctx().today, at: store.now(),
    ref: null, receivedAt: null, receivedBy: null, hasReceipt: false, ...o,
  });
  // A cash entry and the balance always change together, in one write.
  const cash = (id, e, ...more) =>
    run(set('cashEntries', id, e), upd('cash', 'box', { balanceSen: store.inc(e.own ? 0 : e.sen), last: id }), ...more);

  return {
    saveMember: (email, m) => run(set('members', email, { name: m.name, role: m.role, lang: m.lang, money: !!m.money, active: m.active !== false })),
    setLang: (lang) => run(upd('members', me(), { lang })),

    addTask: (t) => run(set('tasks', store.newId('tasks'), {
      title: t.title, who: t.who || '', repeat: t.repeat,
      day: t.repeat === 'weekly' ? t.day : null, date: t.repeat === 'none' ? t.date : null,
      doneAt: null, doneBy: null, live: true, createdBy: me(), createdAt: store.now(),
    })),
    removeTask: (id) => run(upd('tasks', id, { live: false })),
    setDone: (task, done) => {
      if (task.repeat === 'none') return run(upd('tasks', task.id, { doneAt: done ? store.now() : null, doneBy: done ? me() : null }));
      const id = task.id + '_' + ctx().today;
      return done ? run(set('done', id, { task: task.id, date: ctx().today, by: me(), at: store.now() })) : run(del('done', id));
    },

    addItem: (i) => run(set('shopping', store.newId('shopping'), {
      name: i.name, qty: i.qty || '', cat: i.cat, status: 'need', staple: !!i.staple,
      gone: false, live: true, addedBy: me(), boughtBy: null, at: store.now(),
    })),
    setBought: (item, bought) => run(upd('shopping', item.id, { status: bought ? 'bought' : 'need', boughtBy: bought ? me() : null })),
    addAgain: (item) => run(upd('shopping', item.id, { status: 'need', gone: false, live: true, boughtBy: null, at: store.now() })),
    editItem: (item, v) => run(upd('shopping', item.id, { name: v.name, qty: v.qty, cat: v.cat, staple: !!v.staple, live: !item.gone || !!v.staple })),
    removeItem: (item) => run(upd('shopping', item.id, { gone: true, staple: false, live: false })),
    restoreItem: (item) => run(upd('shopping', item.id, { gone: false, staple: !!item.staple, live: true })),
    // one write each: a single large batch can exceed the security rules' lookup limit
    clearBought: (items) => Promise.all(items.map((i) => run(upd('shopping', i.id, { gone: true, live: !!i.staple })))),

    addNote: (text) => run(set('notes', store.newId('notes'), { text, by: me(), at: store.now(), live: true })),
    hideNote: (id) => run(upd('notes', id, { live: false })),

    startBox: () => run(set('cash', 'box', { balanceSen: 0, last: '' })),
    addExpense: ({ sen, cat, note, own, date, img }) => {
      const id = store.newId('cashEntries');
      const e = entry('expense', -sen, { own: !!own, cat, note, date, hasReceipt: !!img });
      return cash(id, e, ...(img ? [set('receipts', id, { img, by: me() })] : []));
    },
    addTopup: ({ sen, note }) => cash(store.newId('cashEntries'), entry('topup', sen, { note })),
    confirmTopup: (id) => run(upd('cashEntries', id, { receivedAt: store.now(), receivedBy: me() })),
    reverse: (e) => cash('rev_' + e.id, entry('reversal', -e.sen, { own: e.own, cat: e.cat, ref: e.id })),
    repay: (e, fromBox) => cash('pay_' + e.id, entry('repay', e.sen, { own: !fromBox, cat: e.cat, ref: e.id })),
    addReceipt: (e, img) => run(set('receipts', e.id, { img, by: me() }), upd('cashEntries', e.id, { hasReceipt: true })),
    recordCount: ({ countedSen, systemSen, note }) =>
      run(set('cashCounts', store.newId('cashCounts'), { countedSen, systemSen, diffSen: countedSen - systemSen, note, by: me(), at: store.now() })),
    adjust: (count) => cash('adj_' + count.id, entry('adjust', count.diffSen, { note: count.note, ref: count.id })),
  };
}
