// Every change the app makes, written once. The Firebase store and the sample-data
// store both run these, and firestore.rules checks the same shapes.
export const SHOP_CATS = ['groceries', 'cleaning', 'toiletries', 'baby', 'household'];
export const SPEND_CATS = ['groceries', 'household', 'transport', 'baby', 'medical', 'other'];

export function createActions(store, ctx) {
  const me = () => ctx().me;
  const set = (col, id, data) => ({ op: 'set', col, id, data });
  const upd = (col, id, data) => ({ op: 'update', col, id, data });
  const del = (col, id) => ({ op: 'delete', col, id });
  // write some fields, creating the document if it is not there yet
  const merge = (col, id, data) => ({ op: 'merge', col, id, data });
  const run = (...ops) => store.batch(ops);
  // Puts an earlier item back on the list. The name shown is always whoever added it this time:
  // a stored item keeps its first name for good, so another person's item is retired and a fresh one
  // takes its place. The new id follows from the old, so two people adding it at once get one item.
  const relist = (item, v = {}) => {
    const next = { qty: item.qty || '', status: 'need', gone: false, live: true, boughtBy: null, at: store.now(), ...v };
    if (item.addedBy === me()) return [upd('shopping', item.id, { ...next, ...(item.who ? { who: '' } : {}), ...(item.urgent ? { urgent: false } : {}) })];
    const [, root, n] = item.id.match(/^(.*?)(?:-r(\d+))?$/);
    return [set('shopping', root + '-r' + (Number(n || 0) + 1), { name: item.name, cat: item.cat, staple: !!item.staple, addedBy: me(), ...next }),
      upd('shopping', item.id, { gone: true, live: false, staple: false })];
  };
  // One line in the activity log, saved in the same write as the change it describes.
  const logLine = (type, text = '', sen = 0) => (ctx().log
    ? [set('log', store.newId('log'), { by: me(), at: store.now(), type, text: String(text).slice(0, 300), sen })]
    : []);
  const logged = (line, ...ops) => run(...ops, ...logLine(...line));
  const label = (e) => e.note || e.cat || '';

  const entry = (kind, sen, o = {}) => ({
    kind, sen, own: false, cat: '', note: '', by: me(), date: ctx().today, at: store.now(),
    ref: null, receivedAt: null, receivedBy: null, hasReceipt: false, ...o,
  });
  // A cash entry and the balance always change together, in one write.
  const cash = (line, id, e, ...more) =>
    logged(line, set('cashEntries', id, e), upd('cash', 'box', { balanceSen: store.inc(e.own ? 0 : e.sen), last: id }), ...more);

  return {
    saveMember: (email, m) => logged(['person_save', m.name], set('members', email, { name: m.name, role: m.role, lang: m.lang, money: !!m.money, active: m.active !== false, ...(m.photos ? { photos: true } : {}) })),
    setLang: (lang) => run(upd('members', me(), { lang })),

    addTask: (t) => logged(['task_add', t.title], set('tasks', t.id || store.newId('tasks'), {
      title: t.title, who: t.who || '', repeat: t.repeat,
      day: t.repeat === 'weekly' || t.repeat === 'monthly' ? t.day : null, date: t.repeat === 'none' ? t.date : null,
      doneAt: null, doneBy: null, live: true, createdBy: me(), createdAt: store.now(),
    })),
    editTask: (task, t) => logged(['task_edit', t.title], upd('tasks', task.id, {
      title: t.title, who: t.who || '', repeat: t.repeat,
      day: t.repeat === 'weekly' || t.repeat === 'monthly' ? t.day : null, date: t.repeat === 'none' ? t.date : null,
    })),
    removeTask: (task) => logged(['task_remove', task.title], upd('tasks', task.id, { live: false })),
    setDone: (task, done) => {
      const line = [done ? 'task_done' : 'task_undone', task.title];
      if (task.repeat === 'none' || task.repeat === 'monthly') return logged(line, upd('tasks', task.id, { doneAt: done ? store.now() : null, doneBy: done ? me() : null }));
      const id = task.id + '_' + ctx().today;
      return logged(line, done ? set('done', id, { task: task.id, date: ctx().today, by: me(), at: store.now() }) : del('done', id));
    },

    addItem: (i) => logged(['item_add', i.name], set('shopping', i.id || store.newId('shopping'), {
      name: i.name, qty: i.qty || '', cat: i.cat, status: 'need', staple: !!i.staple,
      gone: false, live: true, addedBy: me(), boughtBy: null, at: store.now(), ...(i.parts ? { parts: i.parts } : {}),
    })),
    setBought: (item, bought) => logged([bought ? 'item_bought' : 'item_unbought', item.name], upd('shopping', item.id, { status: bought ? 'bought' : 'need', boughtBy: bought ? me() : null })),
    addAgain: (item, qty, parts, staple) => logged(['item_again', item.name], ...relist(item, { ...(qty ? { qty } : {}), ...(staple ? { staple } : {}), ...(item.parts || parts ? { parts: parts || {} } : {}) })),
    editItem: (item, v) => logged(['item_edit', v.name], upd('shopping', item.id, { name: v.name, qty: v.qty, cat: v.cat, staple: !!v.staple, live: !item.gone || !!v.staple, ...(v.who || item.who ? { who: v.who || '' } : {}), ...(v.urgent || item.urgent ? { urgent: !!v.urgent } : {}),
      // an amount typed by hand replaces the sum of what each meal needs
      ...(item.parts && v.qty !== item.qty ? { parts: { ...Object.fromEntries(Object.keys(item.parts).map((k) => [k, ''])), own: v.qty } } : {}) })),
    // who has been asked to buy these
    assignItems: (items, who) => Promise.all(items.map((i) => logged(['item_assign', i.name], upd('shopping', i.id, { who })))),
    removeItem: (item) => logged(['item_remove', item.name], upd('shopping', item.id, { gone: true, staple: false, live: false })),
    restoreItem: (item) => logged(['item_restore', item.name], upd('shopping', item.id, { gone: false, staple: !!item.staple, live: true })),
    // one write each: a single large batch can exceed the security rules' lookup limit
    clearBought: (items) => Promise.all(items.map((i) => logged(['item_clear', i.name], upd('shopping', i.id, { gone: true, live: !!i.staple })))),

    // off the list, but still one of the usuals
    unlist: (item) => logged(['item_remove', item.name], upd('shopping', item.id, { gone: true, live: !!item.staple, status: 'need', boughtBy: null })),

    thank: ({ taskId, to, title }) => logged(['thank', title], set('thanks', taskId + '_' + ctx().today + '_' + me(), { to, by: me(), text: title.slice(0, 120), date: ctx().today, at: store.now(), seen: false })),
    seenThanks: (items) => run(...items.map((x) => upd('thanks', x.id, { seen: true }))),

    setLow: (lowSen) => logged(['setting', '', lowSen], set('settings', 'home', { lowSen })),
    setKids: ({ kids, missions, rewards }) => logged(['setting', 'Star missions'], set('settings', 'kids', { kids, missions, rewards })),
    setHomeInfo: (v) => logged(['setting', 'Home Info'], set('settings', 'info', v)),
    setColours: (people) => logged(['setting', 'Colours'], set('settings', 'colours', { people })),
    setHouse: (h) => logged(['setting', 'Big screen'], set('settings', 'house', h)),
    setTonight: (v) => logged(['tonight', v.guest ? 'Guest Mode' : v.skip ? 'Skip Tonight' : v.later ? '+' + v.later + ' min' : ''],
      set('settings', 'tonight', { date: v.date, later: v.later || 0, skip: !!v.skip, guest: !!v.guest, mute: !!v.mute, by: me(), at: store.now() })),

    // ---------- meals ----------
    saveRecipe: (r) => {
      const id = r.id || store.newId('recipes');
      return logged(['recipe_save', r.name], merge('recipes', id, { name: r.name, pic: r.pic || '', serves: r.serves || 0, items: r.items || [], steps: r.steps || '', img: r.img || '', live: true, by: r.by || me(), at: store.now() }));
    },
    removeRecipe: (r) => logged(['recipe_remove', r.name], upd('recipes', r.id, { live: false })),
    planMeal: (m) => logged(['meal_plan', m.name], set('meals', m.date + '_' + m.slot, {
      date: m.date, slot: m.slot, name: m.name, pic: m.pic || '', recipe: m.recipe || '', cook: m.cook || '', have: m.have || [], by: me(), at: store.now() })),
    // what the kitchen has already, so it is not asked about again
    haveIngredients: (m, have) => run(upd('meals', m.id, { have, by: me(), at: store.now() })),
    dropMeal: (m) => logged(['meal_drop', m.name], del('meals', m.id)),
    // what meals need, already worked out by mealplan.js: one write each, like clearing the list
    listIngredients: (list, catOf) => Promise.all(list.map((x) => (!x.item
      ? logged(['item_add', x.name], set('shopping', store.newId('shopping'), { name: x.name, qty: x.qty, cat: catOf(x.name), status: 'need', staple: false, gone: false, live: true, addedBy: me(), boughtBy: null, at: store.now(), parts: x.parts }))
      : logged([x.again ? 'item_again' : 'item_edit', x.name], ...(x.again ? relist(x.item, { qty: x.qty, parts: x.parts || {} }) : [upd('shopping', x.item.id, { qty: x.qty, parts: x.parts })]))))),
    unlistIngredients: (list) => Promise.all(list.map((x) => (x.off
      ? logged(['item_remove', x.item.name], upd('shopping', x.item.id, { gone: true, live: !!x.item.staple, status: 'need', boughtBy: null, parts: {} }))
      : logged(['item_edit', x.item.name], upd('shopping', x.item.id, { qty: x.qty, parts: x.parts }))))),

    // ---------- photos: a small copy for lists, and the full one kept apart ----------
    addPhoto: ({ thumb, img, wide }) => {
      const id = store.newId('photos');
      return logged(['photo_add', ''], set('photos', id, { thumb, wide: !!wide, by: me(), at: store.now() }), set('photoFiles', id, { img, by: me() })).then(() => id);
    },
    removePhoto: (p) => logged(['photo_remove', ''], del('photos', p.id), del('photoFiles', p.id)),
    setFace: (id, img) => run(img ? set('faces', id, { img, by: me() }) : del('faces', id)),

    setPushUrl: (url) => logged(['setting', 'Notifications'], set('settings', 'push', { url })),

    addStar: (kid, mission) => logged(['star', kid.name + ' · ' + mission.name],
      set('stars', kid.id + '__' + mission.id + '__' + ctx().today, { kid: kid.id, mission: mission.id, date: ctx().today, by: me(), at: store.now() }),
      merge('kidStats', kid.id, { stars: store.inc(1) })),
    removeStar: (kid, mission) => logged(['star_undo', kid.name + ' · ' + mission.name],
      del('stars', kid.id + '__' + mission.id + '__' + ctx().today),
      merge('kidStats', kid.id, { stars: store.inc(-1) })),
    redeem: (kid, reward) => logged(['reward', kid.name + ' · ' + reward.name],
      set('redemptions', store.newId('redemptions'), { kid: kid.id, reward: reward.name, cost: reward.cost, by: me(), at: store.now() }),
      merge('kidStats', kid.id, { spent: store.inc(reward.cost) })),

    addEvent: (e) => logged(['event_add', e.title], set('events', e.id || store.newId('events'), {
      title: e.title, day: e.day, end: e.end || '', time: e.time || '', ...(e.until ? { until: e.until } : {}), who: e.who || [], repeat: e.repeat || 'none', ...(e.place ? { place: e.place } : {}), ...(e.note ? { note: e.note } : {}), ...(e.remind !== undefined && e.remind !== 1440 ? { remind: e.remind } : {}), ...(e.ends ? { ends: e.ends } : {}), ...(e.count !== undefined ? { count: e.count } : {}), live: true, addedBy: me(), at: store.now(),
    })),
    editEvent: (ev, v) => logged(['event_edit', v.title], upd('events', ev.id, { title: v.title, day: v.day, end: v.end || '', time: v.time, ...(v.until || ev.until ? { until: v.until || '' } : {}), who: v.who, repeat: v.repeat, ...(v.place || ev.place ? { place: v.place || '' } : {}), ...(v.note || ev.note ? { note: v.note || '' } : {}), ...(v.remind !== undefined && (v.remind !== 1440 || ev.remind !== undefined) ? { remind: v.remind } : {}), ...(v.ends || ev.ends ? { ends: v.ends || '' } : {}), ...(v.count !== undefined ? { count: v.count } : {}) })),
    // one date of a series, taken out or put back
    skipDate: (ev, day) => logged(['event_edit', ev.title], upd('events', ev.id, { skip: [...new Set([...(ev.skip || []), day])].slice(-200) })),
    unskipDate: (ev, day) => logged(['event_edit', ev.title], upd('events', ev.id, { skip: (ev.skip || []).filter((d) => d !== day) })),
    removeEvent: (ev) => logged(['event_remove', ev.title], upd('events', ev.id, { live: false })),
    restoreEvent: (ev) => logged(['event_add', ev.title], upd('events', ev.id, { live: true })),

    // each person's own record of what they were told
    keepNotices: (list) => Promise.all(list.map((m) => run(set(`inbox/${m.to}/items`, store.newId(`inbox/${m.to}/items`),
      { from: me(), title: m.title, body: m.body, at: store.now(), seen: false })))),
    dropNotices: (items) => Promise.all(items.map((x) => run(del(`inbox/${me()}/items`, x.id)))),
    seenNotices: (items) => Promise.all(items.map((x) => run(upd(`inbox/${me()}/items`, x.id, { seen: true })))),

    notePassword: (name) => run(...logLine(['password', name])), // never the password itself

    addNote: (text) => logged(['note_add', text], set('notes', store.newId('notes'), { text, by: me(), at: store.now(), live: true })),
    editNote: (note, text) => logged(['note_edit', text], upd('notes', note.id, { text })),
    hideNote: (note) => logged(['note_remove', note.text], upd('notes', note.id, { live: false })),

    startBox: () => run(set('cash', 'box', { balanceSen: 0, last: '' })),
    addExpense: ({ sen, cat, note, own, date, img }) => {
      const id = store.newId('cashEntries');
      const e = entry('expense', -sen, { own: !!own, cat, note, date, hasReceipt: !!img });
      return cash(['spend', label(e), -sen], id, e, ...(img ? [set('receipts', id, { img, by: me() })] : []));
    },
    addTopup: ({ sen, note }) => cash(['topup', note, sen], store.newId('cashEntries'), entry('topup', sen, { note })),
    confirmTopup: (e) => logged(['received', e.note || '', e.sen], upd('cashEntries', e.id, { receivedAt: store.now(), receivedBy: me() })),
    reverse: (e) => cash(['cancel', label(e), -e.sen], 'rev_' + e.id, entry('reversal', -e.sen, { own: e.own, cat: e.cat, ref: e.id })),
    repay: (e, fromBox) => cash(['repay', label(e), e.sen], 'pay_' + e.id, entry('repay', e.sen, { own: !fromBox, cat: e.cat, ref: e.id })),
    addReceipt: (e, img) => logged(['receipt_add', label(e), e.sen], set('receipts', e.id, { img, by: me() }), upd('cashEntries', e.id, { hasReceipt: true })),
    // ---------- the helper's salary record: never edited, a mistake is cancelled ----------
    addSalary: (s) => {
      const e = {
        kind: 'salary', to: s.to, date: s.date, month: s.month,
        sen: s.basicSen + (s.extraSen || 0) - (s.deductSen || 0), basicSen: s.basicSen, extraSen: s.extraSen || 0, deductSen: s.deductSen || 0,
        feeSen: s.feeSen || 0, idr: s.idr || 0, rate: s.rate || 0, method: s.method, ref: s.ref || '', note: s.note || '', source: s.source || 'app',
        by: me(), at: store.now(), receivedAt: null, receivedBy: null, hasReceipt: !!s.img,
      };
      return logged(['salary_add', s.month, e.sen], set('salaries', s.id, e), ...(s.img ? [set('salaryReceipts', s.id, { img: s.img, by: me(), to: s.to })] : []));
    },
    cancelSalary: (e) => logged(['salary_cancel', e.month, e.sen], set('salaries', 'rev_' + e.id, {
      kind: 'reversal', to: e.to, date: ctx().today, month: e.month, sen: e.sen, basicSen: 0, extraSen: 0, deductSen: 0,
      feeSen: 0, idr: 0, rate: 0, method: e.method, ref: e.id, note: '', source: 'app',
      by: me(), at: store.now(), receivedAt: null, receivedBy: null, hasReceipt: false,
    })),
    confirmSalary: (e) => logged(['salary_received', e.month, e.sen], upd('salaries', e.id, { receivedAt: store.now(), receivedBy: me() })),
    setSalaryPayee: (e, note) => logged(['salary_payee', e.month, e.sen], upd('salaries', e.id, { note })),
    saveSalaryCfg: (to, c) => logged(['salary_setup', ''], set('salaryCfg', to, { holder: c.holder, bank: c.bank, last4: c.last4, employer: c.employer, payer: c.payer })),

    saveLoan: (to, c) => logged(['salary_loan', '', c.amountSen], set('salaryLoans', to, { amountSen: c.amountSen, monthlySen: c.monthlySen, first: c.first, before: c.before })),
    removeLoan: (to) => logged(['salary_loan', ''], del('salaryLoans', to)),

    recordCount: ({ countedSen, systemSen, note }) =>
      logged(['count', note, countedSen], set('cashCounts', store.newId('cashCounts'), { countedSen, systemSen, diffSen: countedSen - systemSen, note, by: me(), at: store.now() })),
    adjust: (count) => cash(['adjust', count.note, count.diffSen], 'adj_' + count.id, entry('adjust', count.diffSen, { note: count.note, ref: count.id })),
  };
}
