import { firebaseConfig } from './config.js';
import { t, setLang, getLang, locale, LANGS } from './i18n.js';
import * as L from './logic.js';
import { createActions, SHOP_CATS, SPEND_CATS } from './actions.js';

const demo = !firebaseConfig;
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const remember = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } };
const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const S = {
  user: null, me: null, tab: 'today', filter: null, today: L.todayStr(), cat: 'groceries',
  members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {},
};
let store, actions, fb, auth;
let unsubs = [], meUnsub = null, dataKey = '', queued = false;

const isAdmin = () => S.me?.role === 'admin';
const isParent = () => S.me && S.me.role !== 'helper';
const canMoney = () => S.me && (S.me.role === 'admin' || S.me.money);
const nameOf = (id) => S.members.find((m) => m.id === id)?.name || (id || '').split('@')[0];
const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...opts }).format(new Date(d + 'T00:00:00Z'));
const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

/* ---------- start-up ---------- */

async function boot() {
  setLang(recall('homeos-lang') || 'en');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (demo) {
    const { demoStore } = await import('./store-demo.js');
    store = demoStore();
    actions = createActions(store, () => ({ me: S.user, today: S.today }));
    const who = recall('homeos-demo-user');
    return who ? signedIn(who) : showPicker();
  }
  screen(`<p class="center muted">${t('loading')}</p>`);
  fb = await import('./vendor/firebase.js');
  const { firebaseStore } = await import('./store-firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  store = firebaseStore(db, fb);
  actions = createActions(store, () => ({ me: S.user, today: S.today }));
  fb.onAuthStateChanged(auth, (u) => (u ? signedIn(u.email.toLowerCase()) : showSignIn()));
}

function stopData() { unsubs.forEach((u) => u()); unsubs = []; dataKey = ''; }
function reset() {
  stopData();
  meUnsub?.(); meUnsub = null;
  closeSheet();
  Object.assign(S, { user: null, me: null, tab: 'today', filter: null, members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {} });
}

function signedIn(email) {
  reset();
  S.user = email;
  screen(`<p class="center muted">${t('loading')}</p>`);
  meUnsub = store.watch({ col: 'members', id: email }, (m, meta) => {
    if (!m || !m.active) {
      stopData(); S.me = null;
      if (!meta.fromCache) showNotMember();
      return;
    }
    const first = !S.me;
    S.me = m;
    if (first || m.lang !== getLang()) { setLang(m.lang); remember('homeos-lang', m.lang); buildShell(); }
    startData();
    schedule();
  }, () => showNotMember());
}

function startData() {
  const key = [S.user, S.me.role, S.me.money, S.today].join('|');
  if (key === dataKey) return;
  stopData();
  dataKey = key;
  const listen = (name, spec, after) => {
    unsubs.push(store.watch(spec, (data, meta) => {
      S[name] = data; S.meta[name] = meta;
      after?.(data, meta);
      schedule();
    }, (err) => console.error(name, err)));
  };
  listen('members', { col: 'members' });
  listen('tasks', { col: 'tasks', where: ['live', true] });
  listen('done', { col: 'done', where: ['date', S.today] });
  listen('shopping', { col: 'shopping', where: ['live', true] });
  listen('notes', { col: 'notes', where: ['live', true] });
  if (canMoney()) {
    listen('box', { col: 'cash', id: 'box' }, (box, meta) => {
      if (!box && !meta.fromCache && isAdmin()) act(actions.startBox());
      if (box && !meta.fromCache && !meta.hasPendingWrites) remember('homeos-synced', String(Date.now()));
    });
    listen('entries', { col: 'cashEntries', order: 'at', limit: 100 });
    listen('counts', { col: 'cashCounts', order: 'at', limit: 5 });
  } else {
    Object.assign(S, { box: null, entries: [], counts: [] });
    if (S.tab === 'money') S.tab = 'today';
  }
}

function act(promise) {
  return promise.catch((err) => { console.error(err); toast(t('saveFailed')); });
}

function newDayCheck() {
  const d = L.todayStr();
  if (d === S.today) return;
  S.today = d;
  if (S.me) { startData(); schedule(); }
}
setInterval(newDayCheck, 60000);
document.addEventListener('visibilitychange', () => !document.hidden && newDayCheck());
addEventListener('online', () => schedule());
addEventListener('offline', () => schedule());

/* ---------- full screens (sign in etc.) ---------- */

function screen(html) { $('#app').innerHTML = `<main class="solo">${html}</main>`; }
const logo = `<img class="logo" src="./icons/icon-192.png" alt="" width="72" height="72"><h1>Home OS</h1>`;

function showPicker() {
  reset();
  screen(`${logo}<p class="muted">${t('sample')}</p><p>${t('pickWho')}</p>
    <button class="btn primary" data-act="demoAs" data-id="dad@demo">Dad · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="mum@demo">Mum · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="helper@demo">${t('role_helper')}</button>`);
}

function showSignIn() {
  reset();
  screen(`${logo}
    <form id="signin" class="stack" novalidate>
      <label>${t('email')}<input name="email" type="email" autocomplete="username" autocapitalize="off" required></label>
      <label>${t('password')}<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="error" id="err" role="alert"></p>
      <button class="btn primary">${t('signIn')}</button>
      <button class="link" type="button" data-act="forgot">${t('forgot')}</button>
    </form>`);
  $('#signin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    $('#err').textContent = '';
    try { await fb.signInWithEmailAndPassword(auth, f.email.value.trim(), f.password.value); }
    catch (err) { console.error(err.code || err); $('#err').textContent = t('signInFail'); }
  });
}

function showNotMember() {
  closeSheet();
  screen(`${logo}<p>${esc(t('notMember', { email: S.user }))}</p>
    <div class="card help">
      <p><b>First-time setup (admin only)</b></p>
      <p>In Firebase → Firestore Database, start a collection <code>members</code>, and add a document with ID <code>${esc(S.user)}</code>:</p>
      <ul><li><code>name</code> (string): your name</li><li><code>role</code> (string): admin</li><li><code>lang</code> (string): en</li>
      <li><code>money</code> (boolean): true</li><li><code>active</code> (boolean): true</li></ul>
    </div>
    <button class="btn" data-act="signOut">${t('signOut')}</button>`);
}

/* ---------- shell ---------- */

const ICONS = {
  today: '<path d="M4 11.5 12 5l8 6.5V20h-5v-5H9v5H4z"/>',
  shopping: '<path d="M5 8h14l-1.2 11.2H6.2zM9 8V6a3 3 0 0 1 6 0v2"/>',
  money: '<path d="M3.500 7h17v11h-17zM3.500 10.5h17M15 14.500h2"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[name]}</svg>`;

function buildShell() {
  $('#app').innerHTML = `
    ${demo ? `<div class="banner">${t('sample')}</div>` : ''}
    <header class="top">
      <div><p class="muted small" id="date"></p><h1 id="title"></h1></div>
      <div class="topright"><span class="pill" id="status" hidden></span>
      <button class="avatar" data-act="settings" id="avatar" aria-label="${t('settings')}"></button></div>
    </header>
    <main>
      <section id="scr-today">
        <div id="alerts"></div>
        <div id="notes"></div>
        <div class="sectionhead"><h2>${t('tasks')}</h2><div class="seg" id="filter"></div></div>
        <div id="tasks"></div>
        <div id="taskadd"></div>
      </section>
      <section id="scr-shopping">
        <form id="additem" class="card addbar" autocomplete="off">
          <div class="addrow">
            <input name="item" placeholder="${t('itemName')}" maxlength="80" enterkeyhint="done" aria-label="${t('itemName')}">
            <input name="qty" class="qty" placeholder="${t('qty')}" maxlength="40" aria-label="${t('qty')}">
            <button class="btn primary">${t('add')}</button>
          </div>
          <div class="chips" id="cats"></div>
        </form>
        <div id="staples"></div>
        <div id="need"></div>
        <div id="boughtlist"></div>
      </section>
      <section id="scr-money">
        <div id="balance"></div>
        <div class="actions" id="moneyactions"></div>
        <div id="moneyalerts"></div>
        <div id="history"></div>
      </section>
    </main>
    <nav class="tabs" id="tabs"></nav>`;
  $('#additem').addEventListener('submit', submitItem);
  schedule();
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); });
}

function render() {
  if (!S.me || !$('#tabs')) return;
  $('#date').textContent = fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#title').textContent = S.tab === 'today' ? t('hello', { name: S.me.name }) : t(S.tab);
  $('#avatar').textContent = S.me.name.slice(0, 1).toUpperCase();
  const pending = Object.values(S.meta).some((m) => m.hasPendingWrites);
  const status = $('#status');
  status.hidden = navigator.onLine && !pending;
  status.textContent = navigator.onLine ? t('syncing') : t('offline');
  const tabs = ['today', 'shopping', ...(canMoney() ? ['money'] : [])];
  $('#tabs').innerHTML = tabs.map((k) => `<button data-act="tab" data-id="${k}" class="${S.tab === k ? 'on' : ''}" ${S.tab === k ? 'aria-current="page"' : ''}>${svg(k)}<span>${t(k)}</span></button>`).join('');
  for (const k of ['today', 'shopping', 'money']) $('#scr-' + k).hidden = S.tab !== k;
  if (S.tab === 'today') renderToday();
  else if (S.tab === 'shopping') renderShopping();
  else renderMoney();
}

/* ---------- today ---------- */

function alertCard(text, action, id, label) {
  return `<div class="card alert"><span>${esc(text)}</span><button class="btn small primary" data-act="${action}" data-id="${esc(id)}">${esc(label)}</button></div>`;
}
const openTopups = () => {
  const { reversed } = L.entryFlags(S.entries);
  return S.entries.filter((e) => e.kind === 'topup' && !e.receivedAt && !reversed.has(e.id) && e.by !== S.user);
};
function countAlert() {
  const c = S.counts[0];
  if (!c || !c.diffSen || S.entries.some((e) => e.id === 'adj_' + c.id)) return '';
  const text = t(c.diffSen < 0 ? 'countShort' : 'countOver', { amount: L.fmtRM(Math.abs(c.diffSen)) });
  return isAdmin() ? alertCard(text, 'adjust', c.id, t('adjust')) : `<div class="card alert"><span>${esc(text)}</span></div>`;
}
const topupAlerts = () => openTopups().map((e) => alertCard(t('gave', { name: nameOf(e.by), amount: L.fmtRM(e.sen) }), 'confirmTopup', e.id, t('received'))).join('');

function renderToday() {
  let alerts = '';
  if (S.me.role === 'helper' && canMoney()) alerts += topupAlerts();
  if (isAdmin()) {
    const owed = L.owedEntries(S.entries, S.members);
    for (const who of new Set(owed.map((e) => e.by))) {
      const sum = -owed.filter((e) => e.by === who).reduce((a, e) => a + e.sen, 0);
      alerts += alertCard(t('owe', { name: nameOf(who), amount: L.fmtRM(sum) }), 'tab', 'money', t('repay'));
    }
    alerts += countAlert();
  }
  $('#alerts').innerHTML = alerts;

  const notes = [...S.notes].sort((a, b) => b.at - a.at).slice(0, 5);
  $('#notes').innerHTML = `<div class="card"><div class="cardhead"><h2>${t('notes')}</h2><button class="link" data-act="addNote">＋ ${t('addNote')}</button></div>
    ${notes.length ? notes.map((n) => `<div class="note"><div><p>${esc(n.text)}</p><p class="muted small">${esc(nameOf(n.by))} · ${fmtDate(L.dayOf(n.at))}</p></div>
      ${isParent() || n.by === S.user ? `<button class="iconbtn" data-act="hideNote" data-id="${esc(n.id)}" aria-label="${t('remove')}">×</button>` : ''}</div>`).join('') : `<p class="muted">${t('noNotes')}</p>`}</div>`;

  const filter = S.filter || (S.me.role === 'helper' ? 'mine' : 'all');
  $('#filter').innerHTML = [['mine', t('mine')], ['all', t('everyone')]].map(([k, label]) =>
    `<button data-act="filter" data-id="${k}" class="${filter === k ? 'on' : ''}" aria-pressed="${filter === k}">${label}</button>`).join('');
  const { due, later } = L.tasksForToday(S.tasks, S.done, S.today);
  const show = (r) => filter === 'all' || r.task.who === S.user || r.task.who === '';
  const row = (r, future) => {
    const tk = r.task;
    const allowed = !future && (isParent() || tk.who === '' || tk.who === S.user);
    const sub = [tk.who ? nameOf(tk.who) : t('anyone'),
      tk.repeat === 'daily' ? t('daily') : tk.repeat === 'weekly' ? t('weekly') : tk.date ? fmtDate(tk.date) : '',
      r.done && r.by ? t('doneBy', { name: nameOf(r.by) }) : ''].filter(Boolean).map(esc).join(' · ');
    return `<li class="row ${r.done ? 'done' : ''}">
      <button class="check" data-act="toggleTask" data-id="${esc(tk.id)}" aria-pressed="${r.done}" aria-label="${esc(tk.title)}" ${allowed ? '' : 'disabled'}></button>
      <div class="main"><span class="title">${esc(tk.title)}</span><span class="sub">${r.overdue ? `<b class="late">${t('overdue')}</b> · ` : ''}${sub}</span></div>
      ${isParent() ? `<button class="iconbtn" data-act="taskMenu" data-id="${esc(tk.id)}" aria-label="${t('remove')}">⋯</button>` : ''}</li>`;
  };
  const visible = due.filter(show);
  const upcoming = later.filter(show);
  $('#tasks').innerHTML = (visible.length ? `<ul class="card list">${visible.map((r) => row(r)).join('')}</ul>` : `<p class="card muted">${t('noTasks')}</p>`) +
    (upcoming.length ? `<h3>${t('comingUp')}</h3><ul class="card list">${upcoming.slice(0, 10).map((r) => row(r, true)).join('')}</ul>` : '');
  $('#taskadd').innerHTML = isParent() ? `<button class="btn wide" data-act="addTask">＋ ${t('addTask')}</button>` : '';
}

/* ---------- shopping ---------- */

const chips = (list, on, action) => list.map((c) => `<button type="button" class="chip ${c === on ? 'on' : ''}" aria-pressed="${c === on}" data-act="${action}" data-id="${c}">${t(c)}</button>`).join('');

function itemRow(i) {
  const bought = i.status === 'bought';
  return `<li class="row ${bought ? 'done' : ''}">
    <button class="check" data-act="toggleItem" data-id="${esc(i.id)}" aria-pressed="${bought}" aria-label="${esc(i.name)}"></button>
    <button class="main" data-act="editItem" data-id="${esc(i.id)}"><span class="title">${esc(i.name)}${i.qty ? ` <em>${esc(i.qty)}</em>` : ''}</span>
      <span class="sub">${esc(bought ? t('boughtBy', { name: nameOf(i.boughtBy) }) : t('addedBy', { name: nameOf(i.addedBy) }))}</span></button>
    <button class="iconbtn star ${i.staple ? 'on' : ''}" data-act="star" data-id="${esc(i.id)}" aria-pressed="${i.staple}" aria-label="${t('regular')}">${i.staple ? '★' : '☆'}</button></li>`;
}

function renderShopping() {
  $('#cats').innerHTML = chips(SHOP_CATS, S.cat, 'cat');
  const items = [...S.shopping].sort((a, b) => a.name.localeCompare(b.name));
  const again = items.filter((i) => i.gone && i.staple);
  $('#staples').innerHTML = again.length ? `<h3>${t('buyAgain')}</h3><div class="chips">${again.map((i) => `<button class="chip add" data-act="again" data-id="${esc(i.id)}">＋ ${esc(i.name)}</button>`).join('')}</div>` : '';
  const need = items.filter((i) => !i.gone && i.status === 'need');
  $('#need').innerHTML = need.length ? SHOP_CATS.map((c) => {
    const group = need.filter((i) => i.cat === c);
    return group.length ? `<h3>${t(c)}</h3><ul class="card list">${group.map(itemRow).join('')}</ul>` : '';
  }).join('') : `<p class="card muted">${t('listEmpty')}</p>`;
  const got = items.filter((i) => !i.gone && i.status === 'bought');
  $('#boughtlist').innerHTML = got.length ? `<div class="sectionhead"><h3>${t('bought')}</h3><button class="link" data-act="clearBought">${t('clearBought')}</button></div><ul class="card list">${got.map(itemRow).join('')}</ul>` : '';
}

function submitItem(e) {
  e.preventDefault();
  const f = e.target;
  const name = f.item.value.trim();
  if (!name) return f.item.focus();
  const qty = f.qty.value.trim();
  const same = S.shopping.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (same && !same.gone && same.status === 'need') toast(t('alreadyOn'));
  else if (same) {
    act(actions.addAgain(same));
    if (qty) act(actions.editItem({ ...same, gone: false }, { ...same, qty }));
  } else act(actions.addItem({ name, qty, cat: S.cat }));
  f.item.value = ''; f.qty.value = '';
  f.item.focus();
}

/* ---------- money ---------- */

function entryRow(e, flags) {
  const off = flags.reversed.has(e.id);
  const owed = e.kind === 'expense' && e.own && !off && !flags.repaid.has(e.id) && S.members.find((m) => m.id === e.by)?.role === 'helper';
  const badges = [
    off ? `<b class="tag">${t('cancelled')}</b>` : '',
    e.own ? `<b class="tag">${t('ownShort')}</b>` : '',
    owed ? `<b class="tag warn">${t('owedBadge')}</b>` : '',
    e.kind === 'expense' && !e.hasReceipt && !off ? `<b class="tag warn">${t('noReceipt')}</b>` : '',
    e.kind === 'topup' && !e.receivedAt && !off ? `<b class="tag warn">${t('notReceived')}</b>` : '',
  ].join('');
  const title = e.note || (e.cat ? t(e.cat) : t('kind_' + e.kind));
  return `<li class="row ${off ? 'off' : ''}"><button class="main" data-act="entry" data-id="${esc(e.id)}">
      <span class="title">${esc(title)}</span>
      <span class="sub">${fmtDate(e.date)} · ${esc(nameOf(e.by))}${e.note || e.cat ? ' · ' + t('kind_' + e.kind) : ''} ${badges}</span></button>
      <span class="amt ${e.sen > 0 ? 'plus' : ''}">${e.sen > 0 ? '+' : ''}${L.fmtRM(e.sen)}</span></li>`;
}

function renderMoney() {
  const synced = Number(recall('homeos-synced'));
  const flags = L.entryFlags(S.entries);
  const month = S.today.slice(0, 7);
  const spent = -S.entries.filter((e) => e.kind === 'expense' && !flags.reversed.has(e.id) && e.date.startsWith(month)).reduce((a, e) => a + e.sen, 0);
  const whole = S.entries.length < 100 || L.dayOf(S.entries[S.entries.length - 1].at) < month + '-01';
  $('#balance').innerHTML = S.box ? `<div class="card balance"><p class="muted small">${t('pettyCash')}</p><p class="big">${L.fmtRM(S.box.balanceSen)}</p>
      <p class="muted small">${demo ? '' : S.meta.box?.hasPendingWrites || !synced ? t('notSynced') : t('lastSynced', { time: fmtDate(L.dayOf(synced)) + ', ' + fmtTime(synced) })}</p>
      ${whole ? `<p class="small">${t('spentMonth', { amount: L.fmtRM(spent) })}</p>` : ''}</div>` : `<p class="card muted">${t('noBox')}</p>`;
  $('#moneyactions').innerHTML = S.box ? `<button class="btn primary" data-act="spend">${t('recordSpend')}</button>
      ${isAdmin() ? `<button class="btn" data-act="topup">${t('topup')}</button>` : ''}
      ${S.me.role !== 'adult' ? `<button class="btn" data-act="count">${t('countCash')}</button>` : ''}` : '';
  let alerts = S.me.role === 'helper' ? topupAlerts() : '';
  if (isAdmin()) {
    alerts += L.owedEntries(S.entries, S.members).map((e) => alertCard(t('owe', { name: nameOf(e.by), amount: L.fmtRM(-e.sen) }) + (e.note ? ` (${e.note})` : ''), 'repayAsk', e.id, t('repay'))).join('');
  }
  $('#moneyalerts').innerHTML = alerts + countAlert();
  $('#history').innerHTML = `<div class="sectionhead"><h3>${t('history')}</h3>${isAdmin() ? `<button class="link" data-act="export">${t('export')}</button>` : ''}</div>` +
    (S.entries.length ? `<ul class="card list">${S.entries.map((e) => entryRow(e, flags)).join('')}</ul>` : `<p class="card muted">${t('noHistory')}</p>`);
}

/* ---------- sheets and toasts ---------- */

function closeSheet() { $('#sheet').innerHTML = ''; document.body.classList.remove('locked'); }
function openSheet(title, body) {
  $('#toast').classList.remove('show');
  $('#sheet').innerHTML = `<div class="backdrop" data-act="close"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheethead"><h2>${esc(title)}</h2><button class="iconbtn" data-act="close" aria-label="${t('close')}">×</button></div>${body}</div>`;
  document.body.classList.add('locked');
  return $('#sheet .sheet');
}
function onSubmit(root, fn) {
  $('form', root).addEventListener('submit', (e) => { e.preventDefault(); fn(e.target); });
}
// Radio buttons drawn as chips.
const choice = (name, options, on) => `<div class="chips">${options.map(([v, label]) =>
  `<label class="chip radio"><input type="radio" name="${name}" value="${esc(v)}" ${v === on ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>`;

let toastTimer;
function toast(msg, undo) {
  const box = $('#toast');
  box.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${t('undo')}</button>` : ''}`;
  box.classList.add('show');
  if (undo) $('button', box).onclick = () => { box.classList.remove('show'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 4500);
}

// Destructive buttons need a second tap.
function armed(el) {
  if (el.dataset.armed) return true;
  el.dataset.armed = '1';
  el.textContent = t('tapAgain');
  return false;
}

function noteSheet() {
  const s = openSheet(t('addNote'), `<form class="stack"><textarea name="text" rows="3" maxlength="300" required aria-label="${t('note')}"></textarea><button class="btn primary">${t('save')}</button></form>`);
  $('textarea', s).focus();
  onSubmit(s, (f) => { const v = f.text.value.trim(); if (!v) return; act(actions.addNote(v)); closeSheet(); });
}

function taskSheet() {
  const days = Array.from({ length: 7 }, (_, i) => [String(i), new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + i)))]);
  const s = openSheet(t('addTask'), `<form class="stack">
    <label>${t('whatTask')}<input name="title" maxlength="120" required></label>
    <p class="label">${t('who')}</p>${choice('who', [['', t('anyone')], ...S.members.filter((m) => m.active).map((m) => [m.id, m.name])], '')}
    <p class="label">${t('repeat')}</p>${choice('repeat', [['none', t('once')], ['daily', t('daily')], ['weekly', t('weekly')]], 'none')}
    <div id="whenDay" hidden><p class="label">${t('day')}</p>${choice('day', days, String(L.weekday(S.today)))}</div>
    <label id="whenDate">${t('date')}<input name="date" type="date" value="${S.today}"></label>
    <button class="btn primary">${t('save')}</button></form>`);
  $('input[name=title]', s).focus();
  $('form', s).addEventListener('change', (e) => {
    if (e.target.name !== 'repeat') return;
    $('#whenDay').hidden = e.target.value !== 'weekly';
    $('#whenDate').hidden = e.target.value !== 'none';
  });
  onSubmit(s, (f) => {
    const title = f.title.value.trim();
    if (!title) return;
    act(actions.addTask({ title, who: f.who.value, repeat: f.repeat.value, day: Number(f.day.value), date: f.date.value || S.today }));
    closeSheet();
  });
}

function itemSheet(item) {
  const s = openSheet(t('editItem'), `<form class="stack">
    <label>${t('name')}<input name="item" maxlength="80" value="${esc(item.name)}" required></label>
    <label>${t('qty')}<input name="qty" maxlength="40" value="${esc(item.qty)}"></label>
    <p class="label">${t('category')}</p>${choice('cat', SHOP_CATS.map((c) => [c, t(c)]), item.cat)}
    <label class="switch"><input type="checkbox" name="staple" ${item.staple ? 'checked' : ''}> ${t('regular')}</label>
    <button class="btn primary">${t('save')}</button>
    <button class="btn danger" type="button" id="del">${t('remove')}</button></form>`);
  onSubmit(s, (f) => {
    const name = f.item.value.trim();
    if (!name) return;
    act(actions.editItem(item, { name, qty: f.qty.value.trim(), cat: f.cat.value, staple: f.staple.checked }));
    closeSheet();
  });
  $('#del', s).onclick = () => {
    act(actions.removeItem(item));
    closeSheet();
    toast(item.name + ' ×', () => act(actions.restoreItem(item)));
  };
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let max = 1280, quality = 0.65, out = '';
    for (let i = 0; i < 6; i++) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', quality);
      if (out.length < 300000) return out;
      max = Math.round(max * 0.8);
      quality = Math.max(0.4, quality - 0.07);
    }
    throw new Error('photo too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const photoInput = () => `<label class="btn filebtn"><input type="file" accept="image/*" name="photo"><span>📷 ${t('receiptAdd')}</span></label><img class="preview" alt="${t('receipt')}" hidden>`;

function spendSheet() {
  let img = null, busy = null;
  const s = openSheet(t('recordSpend'), `<form class="stack" novalidate>
    <label>${t('amount')}<input name="amount" class="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
    <p class="label">${t('category')}</p>${choice('cat', SPEND_CATS.map((c) => [c, t(c)]), 'groceries')}
    <label>${t('note')}<input name="note" maxlength="200"></label>
    <p class="label">${t('paidFrom')}</p>${choice('own', [['', t('fromBox')], ['1', t('ownMoney')]], '')}
    <label>${t('date')}<input name="date" type="date" value="${S.today}" max="${S.today}"></label>
    ${photoInput()}
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>`);
  $('input[name=amount]', s).focus();
  $('input[type=file]', s).addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    busy = shrink(file).then((data) => {
      img = data;
      const pv = $('.preview', s); pv.src = data; pv.hidden = false;
      $('.filebtn span', s).textContent = '✓ ' + t('receiptReady');
    }).catch(() => { $('.error', s).textContent = t('receiptBad'); });
  });
  let saving = false;
  onSubmit(s, async (f) => {
    const sen = L.parseRM(f.amount.value);
    if (!sen) { $('.error', s).textContent = t('badAmount'); return; }
    if (saving) return;
    saving = true;
    await busy;
    act(actions.addExpense({ sen, cat: f.cat.value, note: f.note.value.trim(), own: !!f.own.value, date: f.date.value || S.today, img }));
    closeSheet();
    toast(t('saved'));
  });
}

function amountSheet(title, question, done) {
  const s = openSheet(title, `<form class="stack" novalidate>
    <label>${question}<input name="amount" class="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
    <label>${t('note')}<input name="note" maxlength="200"></label>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>`);
  $('input[name=amount]', s).focus();
  let saved = false;
  onSubmit(s, (f) => {
    const sen = L.parseRM(f.amount.value);
    if (sen === null) { $('.error', s).textContent = t('badAmount'); return; }
    if (saved) return;
    if (done(sen, f.note.value.trim()) === false) { $('.error', s).textContent = t('badAmount'); return; }
    saved = true;
    closeSheet();
  });
}

function entrySheet(e) {
  const flags = L.entryFlags(S.entries);
  const off = flags.reversed.has(e.id);
  const cancellable = isAdmin() && ['expense', 'topup', 'adjust'].includes(e.kind) && !off && !S.entries.some((x) => x.id === 'pay_' + e.id);
  const mayPhoto = e.kind === 'expense' && !e.hasReceipt && !off && (e.by === S.user || isAdmin());
  const lines = [
    [t('date'), fmtDate(e.date, { day: 'numeric', month: 'long', year: 'numeric' })],
    [t('who'), nameOf(e.by)],
    e.cat ? [t('category'), t(e.cat)] : null,
    e.note ? [t('note'), e.note] : null,
    e.kind === 'expense' ? [t('paidFrom'), e.own ? t('ownShort') : t('fromBox')] : null,
    e.kind === 'topup' ? [t('received'), e.receivedAt ? t('receivedBy', { name: nameOf(e.receivedBy) }) : t('notReceived')] : null,
    flags.repaid.has(e.id) ? [t('paidBack'), '✓'] : null,
    off ? [t('cancelled'), '✓'] : null,
  ].filter(Boolean);
  const s = openSheet(`${t('kind_' + e.kind)} · ${L.fmtRM(e.sen)}`, `<dl>${lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${e.hasReceipt ? `<div id="photo"><p class="muted">${t('receiptLoading')}</p></div>` : ''}
    <div class="stack">${mayPhoto ? photoInput() : ''}
    ${e.kind === 'topup' && !e.receivedAt && !off && e.by !== S.user ? `<button class="btn primary" data-act="confirmTopup" data-id="${esc(e.id)}">${t('received')}</button>` : ''}
    ${cancellable ? `<button class="btn danger" type="button" id="cancel">${t('cancelEntry')}</button>` : ''}</div>`);
  if (e.hasReceipt) {
    const show = (html) => { const box = $('#photo', s); if (box) box.innerHTML = html; };
    store.get('receipts', e.id).then((r) => show(r && String(r.img).startsWith('data:image/') ? `<img class="receipt" src="${esc(r.img)}" alt="${t('receipt')}">` : `<p class="muted">${t('receiptMissing')}</p>`))
      .catch(() => show(`<p class="muted">${t('receiptMissing')}</p>`));
  }
  if (mayPhoto) {
    $('input[type=file]', s).addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (file) shrink(file).then((img) => { act(actions.addReceipt(e, img)); closeSheet(); toast(t('saved')); }).catch(() => toast(t('receiptBad')));
    });
  }
  if (cancellable) $('#cancel', s).onclick = (ev) => { if (armed(ev.currentTarget)) { act(actions.reverse(e)); closeSheet(); } };
}

function repaySheet(e) {
  const s = openSheet(t('owe', { name: nameOf(e.by), amount: L.fmtRM(-e.sen) }), `<div class="stack">
    <button class="btn primary" id="box">${t('repayFromBox')}</button><button class="btn" id="mine">${t('repayFromMe')}</button></div>`);
  let done = false;
  const pay = (fromBox) => { if (done) return; done = true; act(actions.repay(e, fromBox)); closeSheet(); toast(t('saved')); };
  $('#box', s).onclick = () => pay(true);
  $('#mine', s).onclick = () => pay(false);
}

async function exportSheet() {
  let rows;
  try { rows = await store.all('cashEntries'); } catch (err) { console.error(err); return toast(t('saveFailed')); }
  const file = new File(['\ufeff' + L.toCSV(rows, S.members)], `petty-cash-${S.today}.csv`, { type: 'text/csv' });
  const s = openSheet(t('export'), `<p>${esc(file.name)}</p><button class="btn primary wide" id="savefile">${t('saveFile')}</button>`);
  $('#savefile', s).onclick = () => {
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {});
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
}

function settingsSheet() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  openSheet(t('settings'), `<p><b>${esc(S.me.name)}</b> · ${t('role_' + S.me.role)}<br><span class="muted small">${esc(S.user)}</span></p>
    <p class="label">${t('language')}</p><div class="chips">${LANGS.map(([k, label]) => `<button class="chip ${getLang() === k ? 'on' : ''}" data-act="lang" data-id="${k}">${label}</button>`).join('')}</div>
    ${isAdmin() ? `<p class="label">${t('family')}</p><ul class="card list">${S.members.map((m) => `<li class="row"><button class="main" data-act="person" data-id="${esc(m.id)}"><span class="title">${esc(m.name)}</span><span class="sub">${t('role_' + m.role)} · ${esc(m.id)}</span></button></li>`).join('')}</ul>
      <button class="btn wide" data-act="person" data-id="">＋ ${t('addPerson')}</button>` : ''}
    ${standalone ? '' : `<p class="muted small">${t('install')}</p>`}
    <div class="stack">${demo ? `<button class="btn" data-act="signOut">${t('switchPerson')}</button><button class="btn danger" data-act="resetSample">${t('resetSample')}</button>`
      : `<button class="btn" data-act="signOut">${t('signOut')}</button>`}</div>`);
}

function personSheet(person) {
  const self = person?.id === S.user;
  const s = openSheet(person ? person.name : t('addPerson'), `<form class="stack" novalidate>
    ${person ? '' : `<p class="muted small">${demo ? '' : t('makeLogin')}</p>`}
    <label>${t('email')}<input name="email" type="email" autocapitalize="off" autocomplete="off" value="${esc(person?.id)}" ${person ? 'readonly' : ''}></label>
    <label>${t('name')}<input name="who" maxlength="40" value="${esc(person?.name)}"></label>
    <div ${self ? 'hidden' : ''}><p class="label">${t('role')}</p>${choice('role', ['admin', 'adult', 'helper'].map((r) => [r, t('role_' + r)]), person?.role || 'helper')}
    <label class="switch"><input type="checkbox" name="money" ${person ? (person.money ? 'checked' : '') : 'checked'}> ${t('seesMoney')}</label>
    <label class="switch"><input type="checkbox" name="active" ${person && !person.active ? '' : 'checked'}> ${t('activeAccount')}</label></div>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>`);
  onSubmit(s, (f) => {
    const email = f.email.value.trim().toLowerCase();
    const name = f.who.value.trim();
    if (!/^[^@\s/]+@[^@\s/]+$/.test(email) || !name) { $('.error', s).textContent = `${t('email')} + ${t('name')}`; return; }
    act(actions.saveMember(email, {
      name, role: f.role.value, lang: person?.lang || 'en',
      money: f.role.value === 'admin' || f.money.checked, active: f.active.checked,
    }));
    closeSheet();
    toast(t('saved'));
  });
}

/* ---------- taps ---------- */

const byId = (list, id) => list.find((x) => x.id === id);
const handlers = {
  tab: (id) => { S.tab = id; scrollTo(0, 0); schedule(); },
  filter: (id) => { S.filter = id; schedule(); },
  cat: (id) => { S.cat = id; schedule(); },
  close: () => closeSheet(),
  settings: () => settingsSheet(),
  addNote: () => noteSheet(),
  hideNote: (id) => act(actions.hideNote(id)),
  addTask: () => taskSheet(),
  taskMenu: (id) => {
    const task = byId(S.tasks, id);
    const s = openSheet(task.title, `<button class="btn danger wide" id="del">${t('remove')}</button>`);
    $('#del', s).onclick = (e) => { if (armed(e.currentTarget)) { act(actions.removeTask(id)); closeSheet(); } };
  },
  toggleTask: (id) => {
    const { due } = L.tasksForToday(S.tasks, S.done, S.today);
    const r = due.find((x) => x.task.id === id);
    if (!r) return;
    if (r.done && !isParent() && r.by !== S.user) return toast(t('notYours'));
    act(actions.setDone(r.task, !r.done));
    if (!r.done) toast('✓ ' + r.task.title, () => act(actions.setDone(r.task, false)));
  },
  toggleItem: (id) => {
    const item = byId(S.shopping, id);
    const buy = item.status !== 'bought';
    act(actions.setBought(item, buy));
    if (buy) toast('✓ ' + item.name, () => act(actions.setBought(item, false)));
  },
  editItem: (id) => itemSheet(byId(S.shopping, id)),
  star: (id) => { const i = byId(S.shopping, id); act(actions.editItem(i, { ...i, staple: !i.staple })); },
  again: (id) => act(actions.addAgain(byId(S.shopping, id))),
  clearBought: () => act(actions.clearBought(S.shopping.filter((i) => !i.gone && i.status === 'bought'))),
  spend: () => spendSheet(),
  topup: () => amountSheet(t('topup'), t('amount'), (sen, note) => { if (!sen) return false; act(actions.addTopup({ sen, note })); toast(t('saved')); }),
  count: () => amountSheet(t('countCash'), t('countAsk'), (sen, note) => {
    const diff = sen - S.box.balanceSen;
    act(actions.recordCount({ countedSen: sen, systemSen: S.box.balanceSen, note }));
    toast(diff ? t(diff < 0 ? 'countShort' : 'countOver', { amount: L.fmtRM(Math.abs(diff)) }) : t('countOk'));
  }),
  adjust: (id) => {
    const count = byId(S.counts, id);
    const s = openSheet(t(count.diffSen < 0 ? 'countShort' : 'countOver', { amount: L.fmtRM(Math.abs(count.diffSen)) }),
      `<p class="muted">${esc(nameOf(count.by))}${count.note ? ' · ' + esc(count.note) : ''}</p><button class="btn primary wide" id="ok">${t('adjust')}</button>`);
    let done = false;
    $('#ok', s).onclick = () => { if (done) return; done = true; act(actions.adjust(count)); closeSheet(); };
  },
  confirmTopup: (id) => { act(actions.confirmTopup(id)); closeSheet(); toast(t('saved')); },
  repayAsk: (id) => repaySheet(byId(S.entries, id)),
  entry: (id) => entrySheet(byId(S.entries, id)),
  export: () => exportSheet(),
  person: (id) => personSheet(id ? byId(S.members, id) : null),
  lang: (id) => {
    setLang(id); remember('homeos-lang', id);
    S.me = { ...S.me, lang: id };
    act(actions.setLang(id));
    buildShell(); settingsSheet();
  },
  demoAs: (id) => { remember('homeos-demo-user', id); signedIn(id); },
  forgot: async () => {
    const email = $('#signin input[name=email]').value.trim();
    if (!email) return $('#signin input[name=email]').focus();
    try { await fb.sendPasswordResetEmail(auth, email); } catch (err) { console.error(err.code || err); }
    $('#err').textContent = t('resetSent');
  },
  signOut: () => {
    closeSheet();
    if (demo) { remember('homeos-demo-user', null); showPicker(); }
    else fb.signOut(auth);
  },
  resetSample: () => { remember('homeos-demo-v1', null); remember('homeos-demo-user', null); location.reload(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) handlers[el.dataset.act]?.(el.dataset.id);
});

// Keep bottom sheets above the iPhone keyboard.
if (window.visualViewport) {
  const lift = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px');
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
}

boot().catch((err) => { console.error(err); screen(`${logo}<p>${t('saveFailed')}</p>`); });
