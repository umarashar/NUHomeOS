import { firebaseConfig } from './config.js';
import { t, tIn, setLang, getLang, locale, localeOf, LANGS } from './i18n.js';
import * as L from './logic.js';
import { createActions, SHOP_CATS, SPEND_CATS } from './actions.js';

import { $, esc, remember, recall, openSheet, closeSheet, onSubmit, choice, toast, armed, confetti, closeOverlay, paintOverlay, syncChips } from './ui.js';
import { itemPic, taskPic, guessCat, CAT_PIC, SPEND_PIC } from './pictures.js';
import { createPush } from './push.js';
import { houseCard, dinnerSheet } from './fun.js';
import { openShop } from './shop.js';
import { openKids, kidsSheet } from './kids.js';
import { buildBig, renderBig, turnScreen } from './bigscreen.js';
import { applyDaylight } from './daylight.js';
import { createOutbox } from './outbox.js';
import { openCalendar, paintCalendar, eventSheet, resetCalendar, whatsOn } from './calendar.js';

const demo = !firebaseConfig;
// Log lines are only sent once the published rules are known to accept them.
const logReady = () => demo || recall('homeos-logok') === '1';
const S = {
  user: null, me: null, owner: false, tab: 'today', filter: null, today: L.todayStr(),
  members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {},
  home: null, dinner: null, kidsCfg: null, pushCfg: null, kidStats: [], stars: [], thanksIn: [], thanksOut: [],
  events: [], inbox: [], inboxLimit: 60,
};
const EMPTY = () => ({ members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {},
  home: null, dinner: null, kidsCfg: null, pushCfg: null, kidStats: [], stars: [], thanksIn: [], thanksOut: [], events: [], inbox: [], inboxLimit: 60 });
let store, actions, fb, auth;
let unsubs = [], meUnsub = null, dataKey = '', queued = false, refreshed = false, restored = false, openInbox = location.hash === '#inbox';
const inboxCol = () => 'inbox/' + S.user + '/items';
const fresh = new Set(); // notifications not yet seen when the tab was opened

const isAdmin = () => S.me?.role === 'admin';
const isScreen = () => S.me?.role === 'screen';
const isParent = () => S.me && (S.me.role === 'admin' || S.me.role === 'adult');
const canMoney = () => S.me && !isScreen() && (S.me.role === 'admin' || S.me.money);
const member = (id) => S.members.find((m) => m.id === id);
const lowLimit = () => S.home?.lowSen ?? 5000;
// Children have no login, so a task for one is filed as "kid:" and their id.
const forKid = (id) => !!id && id.startsWith('kid:');
const kids = () => (S.kidsCfg?.kids || []).map((k) => ({ id: 'kid:' + k.id, name: k.name }));
const nameOf = (id) => member(id)?.name || (forKid(id) ? kids().find((k) => k.id === id)?.name || t('anyone') : (id || '').split('@')[0]);
const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...opts }).format(new Date(d + 'T00:00:00Z'));
const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

/* ---------- notifications ---------- */

const push = createPush({
  url: () => (demo ? '' : S.pushCfg?.url || ''),
  token: () => auth.currentUser.getIdToken(),
  lang: () => getLang(),
});
// Every notification is also kept in the reader's Notifications tab, whether or not their phone rings.
// Neither step ever holds up or breaks the action itself.
function deliver(messages) {
  if (!messages.length) return;
  actions.keepNotices(messages).catch((err) => console.error('notice', err));
  if (push.ready()) push.send(messages).catch((err) => console.error('notify', err));
}
const canHear = (m) => !!m && m.id !== S.user && m.active && m.role !== 'screen';
// Writes each message in the reader's language.
function tell(people, mark, key, vars = {}) {
  deliver(people.filter(canHear).map((m) => ({ to: m.id, title: mark + ' NUHomeOS', body: tIn(m.lang, key, typeof vars === 'function' ? vars(m.lang) : vars) })));
}
const everyone = () => S.members;

/* Things added one after another (shopping, tasks, calendar) go out together: one message per person. */
const MARKS = { buy: '🛒', list: '🛒', task: '✅', event: '📅', eventChange: '📅', eventOff: '📅' };
const SAY = { buy: 'n_buy', list: 'n_list', event: 'n_event', eventChange: 'n_event_change', eventOff: 'n_event_off' };
const dateIn = (day, lang) => new Intl.DateTimeFormat(localeOf(lang), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(day + 'T00:00:00Z'));
const whenIn = (x, lang) => [dateIn(x.day, lang),
  x.time ? new Intl.DateTimeFormat(localeOf(lang), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date('2000-01-01T' + x.time + ':00Z')) : ''].filter(Boolean).join(', ') +
  (x.end > x.day ? ' – ' + dateIn(x.end, lang) : '');
function compose(batch) {
  if (!S.me) return [];
  return [...new Set(batch.map((x) => x.to))].map((to) => {
    const m = member(to);
    if (!canHear(m)) return null;
    const lines = [], marks = new Set();
    for (const kind of Object.keys(MARKS)) {
      const rows = batch.filter((x) => x.to === to && x.kind === kind);
      if (!rows.length) continue;
      const names = rows.map((x) => (x.day ? `${x.name} (${whenIn(x, m.lang)})` : x.name));
      const items = names.length <= 5 ? names.join(', ') : tIn(m.lang, 'andMore', { items: names.slice(0, 5).join(', '), n: names.length - 5 });
      lines.push(kind === 'task'
        ? tIn(m.lang, rows.length === 1 ? 'n_task' : 'n_tasks', { name: S.me.name, n: rows.length, task: items, items })
        : tIn(m.lang, SAY[kind], { name: S.me.name, items }));
      marks.add(MARKS[kind]);
    }
    return lines.length ? { to, title: (marks.size === 1 ? [...marks][0] : '🏠') + ' NUHomeOS', body: lines.join('\n').slice(0, 500) } : null;
  }).filter(Boolean);
}
const outbox = createOutbox({
  ready: () => S.members.length > 0,
  send: (batch) => deliver(compose(batch)),
  save: (items) => remember('homeos-outbox', items.length ? JSON.stringify({ by: S.user, at: Date.now(), items }) : null),
  load: () => {
    try {
      const kept = JSON.parse(recall('homeos-outbox'));
      return kept?.by === S.user && Date.now() - kept.at < 43200000 ? kept.items : [];
    } catch { return []; }
  },
});
function tellFamily(kind, id, v) {
  for (const m of S.members.filter(canHear)) outbox.add({ to: m.id, kind, id, name: v.title, day: v.day, end: v.end, time: v.time });
}
// putting the app away sends whatever is waiting
addEventListener('pagehide', () => outbox.flush());

/* ---------- calendar ---------- */

function saveEvent(item, v) {
  const id = item?.id || store.newId('events');
  act(item ? actions.editEvent(item, v) : actions.addEvent({ ...v, id }));
  if (item && item.title === v.title && item.day === v.day && (item.end || '') === v.end && item.time === v.time) return toast(t('saved'));
  const unsent = outbox.find(id);
  tellFamily(item && unsent?.kind !== 'event' ? 'eventChange' : 'event', id, v);
  toast(t('saved'));
}
function removeEvent(item) {
  act(actions.removeEvent(item));
  const unsent = outbox.find(item.id);
  outbox.drop(item.id);
  const past = item.repeat === 'none' && (item.end || item.day) < S.today;
  if (unsent?.kind !== 'event' && !past) tellFamily('eventOff', item.id, item);
  toast(item.title + ' ×', () => {
    act(actions.restoreEvent(item));
    if (!outbox.drop(item.id) && !past) tellFamily('event', item.id, item);
  });
}

/* ---------- start-up ---------- */

async function boot() {
  applyDaylight();
  setLang(recall('homeos-lang') || 'en');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (demo) {
    const { demoStore } = await import('./store-demo.js');
    store = demoStore();
    actions = createActions(store, () => ({ me: S.user, today: S.today, log: logReady() }));
    const who = recall('homeos-demo-user');
    return who ? signedIn(who) : showPicker();
  }
  screen(`<p class="center muted">${t('loading')}</p>`);
  fb = await import('./firebase.js');
  const { firebaseStore } = await import('./store-firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  store = firebaseStore(db, fb);
  actions = createActions(store, () => ({ me: S.user, today: S.today, log: logReady() }));
  fb.onAuthStateChanged(auth, (u) => (u ? signedIn(u.email.toLowerCase()) : showSignIn()));
}

function stopData() { unsubs.forEach((u) => u()); unsubs = []; dataKey = ''; }
function reset() {
  stopData();
  meUnsub?.(); meUnsub = null;
  closeOverlay();
  closeSheet();
  Object.assign(S, { user: null, me: null, owner: false, tab: 'today', filter: null }, EMPTY());
  refreshed = false;
  waiting.clear();
  paintAsk();
  outbox.reset();
  restored = false;
  document.documentElement.classList.remove('tv');
  applyDaylight();
}

function signedIn(email) {
  reset();
  S.user = email;
  if (openInbox) { S.tab = 'inbox'; openInbox = false; history.replaceState(null, '', './'); }
  screen(`<p class="center muted">${t('loading')}</p>`);
  meUnsub = store.watch({ col: 'members', id: email }, (m, meta) => {
    if (!m || !m.active) {
      stopData(); S.me = null;
      if (!meta.fromCache) showNotMember();
      return;
    }
    const first = !S.me || S.me.role !== m.role;
    S.me = m;
    if (first || m.lang !== getLang()) { setLang(m.lang); remember('homeos-lang', m.lang); buildShell(); }
    if (first && isScreen()) keepAwake();
    startData();
    schedule();
  }, () => showNotMember());
}

function startData() {
  const key = [S.user, S.me.role, S.me.money, S.today, S.inboxLimit].join('|');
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
  listen('members', { col: 'members' }, (list) => {
    if (restored || !list.length) return;
    restored = true;
    outbox.resume(); // left over from when the app was closed
    restoreWaiting();
  });
  listen('events', { col: 'events', where: ['live', true] });
  if (!isScreen()) listen('inbox', { col: inboxCol(), order: 'at', limit: S.inboxLimit });
  unsubs.push(store.watch({ col: 'owners', id: S.user }, (doc, meta) => {
    S.owner = !!doc;
    if (!meta.fromCache) remember('homeos-logok', '1');
  }, (err) => {
    // Older rules refuse this read: keep the app working and leave the log off.
    S.owner = false;
    if (err.code === 'permission-denied') remember('homeos-logok', null);
  }));
  listen('tasks', { col: 'tasks', where: ['live', true] });
  listen('done', { col: 'done', where: ['date', S.today] });
  listen('shopping', { col: 'shopping', where: ['live', true] });
  listen('notes', { col: 'notes', where: ['live', true] });
  listen('home', { col: 'settings', id: 'home' });
  listen('dinner', { col: 'settings', id: 'dinner' });
  listen('kidsCfg', { col: 'settings', id: 'kids' });
  listen('pushCfg', { col: 'settings', id: 'push' }, (cfg) => {
    if (!cfg?.url || refreshed || isScreen()) return;
    refreshed = true;
    push.refresh().catch((err) => console.error('notify', err));
  });
  listen('kidStats', { col: 'kidStats' });
  listen('stars', { col: 'stars', where: ['date', S.today] });
  listen('thanksIn', { col: 'thanks', where: [['to', S.user], ['seen', false]] });
  listen('thanksOut', { col: 'thanks', where: [['by', S.user], ['date', S.today]] });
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
setInterval(() => applyDaylight(), 30000);
// a tapped notification opens the list of notifications
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data !== 'inbox' || !S.me || isScreen()) return;
  closeOverlay(); closeSheet();
  S.tab = 'inbox';
  schedule();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return outbox.flush();
  applyDaylight();
  newDayCheck();
  navigator.clearAppBadge?.().catch(() => {});
  if (isScreen()) keepAwake();
});
// The family screen stays on, keeps its clock right, and tidies itself after a minute or two untouched.
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* the screen's own timer applies */ } }
setInterval(() => isScreen() && schedule(), 15000);
let idle;
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => {
    clearTimeout(idle);
    if (isScreen()) idle = setTimeout(() => { closeOverlay(); closeSheet(); }, 120000);
  }, true);
}
addEventListener('online', () => schedule());
addEventListener('offline', () => schedule());

/* ---------- full screens (sign in etc.) ---------- */

function screen(html) { $('#app').innerHTML = `<main class="solo">${html}</main>`; }
const logo = `<img class="logo" src="./icon-192.png" alt="" width="72" height="72"><h1>NUHomeOS</h1>`;

function showPicker() {
  reset();
  screen(`${logo}<p class="muted">${t('sample')}</p><p>${t('pickWho')}</p>
    <button class="btn primary" data-act="demoAs" data-id="dad@demo">Dad · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="mum@demo">Mum · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="helper@demo">${t('role_helper')}</button>
    <button class="btn" data-act="demoAs" data-id="screen@demo">${t('role_screen')}</button>`);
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
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4"/>',
  inbox: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>',
  money: '<path d="M3.500 7h17v11h-17zM3.500 10.5h17M15 14.500h2"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[name]}</svg>`;

function buildShell() {
  closeOverlay();
  document.documentElement.classList.toggle('tv', isScreen());
  applyDaylight();
  if (isScreen()) { buildBig(demo); return schedule(); }
  $('#app').innerHTML = `
    ${demo ? `<div class="banner">${t('sample')}</div>` : ''}
    <header class="top">
      <div><p class="muted small" id="date"></p><h1 id="title"></h1></div>
      <div class="topright"><span class="pill" id="status" hidden></span>
      <button class="avatar" data-act="settings" id="avatar" aria-label="${t('settings')}"></button></div>
    </header>
    <main>
      <section id="scr-today">
        <div id="onstrip"></div>
        <div id="alerts"></div>
        <div id="house"></div>
        <div id="notes"></div>
        <div class="sectionhead"><h2>${t('tasks')}</h2><div class="seg" id="filter"></div></div>
        <div id="tasks"></div>
        <div id="taskadd"></div>
        <div id="funrow"></div>
      </section>
      <section id="scr-shopping">
        <form id="additem" class="card addbar" autocomplete="off">
          <div class="addrow">
            <input name="item" autocapitalize="words" placeholder="${t('itemName')}" maxlength="80" enterkeyhint="done" aria-label="${t('itemName')}">
            <input name="qty" class="qty" placeholder="${t('qty')}" maxlength="40" aria-label="${t('qty')}">
            <button class="btn primary">${t('add')}</button>
          </div>
          <p class="muted small" id="goes" aria-live="polite"></p>
        </form>
        <div id="shopgo"></div>
        <div id="staples"></div>
        <div id="need"></div>
        <div id="boughtlist"></div>
      </section>
      <section id="scr-calendar" class="cal"></section>
      <section id="scr-inbox"></section>
      <section id="scr-money">
        <div id="balance"></div>
        <div class="actions" id="moneyactions"></div>
        <div id="moneyalerts"></div>
        <div id="history"></div>
      </section>
    </main>
    <button class="fab" data-act="plus" aria-label="${t('plus')}">＋</button>
    <nav class="tabs" id="tabs"></nav>`;
  $('#additem').addEventListener('submit', submitItem);
  $('#additem input[name=item]').addEventListener('input', (e) => {
    const name = e.target.value.trim();
    $('#goes').textContent = name.length > 1 ? itemPic(name, guessCat(name)) + ' ' + t('goesTo', { cat: t(guessCat(name)) }) : '';
  });
  schedule();
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); repaintQuick(); });
}

function render() {
  if (!S.me) return;
  paintOverlay();
  paintAsk();
  if (isScreen()) {
    if (!$('#btasks')) return;
    renderBig(ctx);
    return status();
  }
  if (!$('#tabs')) return;
  $('#date').textContent = fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#title').textContent = S.tab === 'today' ? t('hello', { name: S.me.name }) : t(S.tab);
  if (S.tab !== 'inbox') fresh.clear();
  $('#avatar').textContent = S.me.name.slice(0, 1).toUpperCase();
  status();
  const tabs = ['today', 'shopping', 'calendar', ...(canMoney() ? ['money'] : []), 'inbox'];
  const unread = S.tab === 'inbox' ? 0 : S.inbox.filter((x) => !x.seen).length;
  $('#tabs').innerHTML = tabs.map((k) => `<button data-act="tab" data-id="${k}" class="${S.tab === k ? 'on' : ''}" ${S.tab === k ? 'aria-current="page"' : ''}>${svg(k)}<span>${t(k)}</span>${k === 'inbox' && unread ? `<b class="count" aria-label="${unread}">${unread > 9 ? '9+' : unread}</b>` : ''}</button>`).join('');
  for (const k of ['today', 'shopping', 'calendar', 'inbox', 'money']) $('#scr-' + k).hidden = S.tab !== k;
  if (S.tab === 'today') renderToday();
  else if (S.tab === 'shopping') renderShopping();
  else if (S.tab === 'calendar') paintCalendar(ctx, $('#scr-calendar'));
  else if (S.tab === 'inbox') renderInbox();
  else renderMoney();
}

function status() {
  const pending = Object.values(S.meta).some((m) => m.hasPendingWrites);
  const pill = $('#status');
  pill.hidden = navigator.onLine && !pending;
  pill.textContent = navigator.onLine ? t('syncing') : t('offline');
}

/* ---------- notifications ---------- */

function renderInbox() {
  const unseen = S.inbox.filter((x) => !x.seen);
  if (unseen.length && !document.hidden) {
    unseen.forEach((x) => fresh.add(x.id));
    actions.seenNotices(unseen).catch((err) => console.error('notice', err));
  }
  const dayLabel = (day) => (day === S.today ? t('today') : day === L.addDays(S.today, -1) ? t('yesterday') : fmtDate(day, { weekday: 'long', day: 'numeric', month: 'short' }));
  const days = [];
  for (const n of S.inbox) {
    const day = L.dayOf(n.at) || S.today;
    if (days.at(-1)?.day !== day) days.push({ day, rows: [] });
    days.at(-1).rows.push(n);
  }
  const off = push.ready() && recall('homeos-push') !== '1';
  $('#scr-inbox').innerHTML = (off ? `<div class="card alert"><span>${t('notifHint')}</span><button class="btn small primary" data-act="settings">${t('settings')}</button></div>` : '') +
    (days.map((d) => `<h3>${esc(dayLabel(d.day))}</h3><ul class="card list">${d.rows.map((n) => `<li class="row notice ${fresh.has(n.id) ? 'new' : ''}">
      <span class="pic">${esc((n.title || '').split(' ')[0])}</span><div class="main"><span class="title">${esc(n.body)}</span><span class="sub">${esc([nameOf(n.from), n.at ? fmtTime(n.at) : ''].filter(Boolean).join(' · '))}</span></div></li>`).join('')}</ul>`).join('')
    || `<p class="card muted">${t('noNotices')}</p>`) +
    (S.inbox.length >= S.inboxLimit ? `<button class="btn wide" data-act="olderNotices">${t('showMore')}</button>` : '');
}

/* ---------- today ---------- */

function alertCard(text, action, id, label) {
  return `<div class="card alert"><span>${esc(text)}</span>${action ? `<button class="btn small primary" data-act="${action}" data-id="${esc(id)}">${esc(label)}</button>` : ''}</div>`;
}
const lowAlert = () => (S.box && canMoney() && lowLimit() > 0 && S.box.balanceSen < lowLimit()
  ? alertCard(t('lowCash', { amount: L.fmtRM(S.box.balanceSen) }), isAdmin() ? 'topup' : '', '', t('topup')) : '');
const thanksCards = () => S.thanksIn.slice(0, 3).map((x) => alertCard(t('thanksFrom', { name: nameOf(x.by), task: x.text }), 'thanksOk', x.id, t('ok'))).join('');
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
  let alerts = thanksCards();
  if (S.me.role === 'helper' && canMoney()) alerts += topupAlerts();
  if (isAdmin()) {
    const owed = L.owedEntries(S.entries, S.members);
    for (const who of new Set(owed.map((e) => e.by))) {
      const sum = -owed.filter((e) => e.by === who).reduce((a, e) => a + e.sen, 0);
      alerts += alertCard(t('owe', { name: nameOf(who), amount: L.fmtRM(sum) }), 'tab', 'money', t('repay'));
    }
    alerts += countAlert();
  }
  $('#alerts').innerHTML = alerts + lowAlert();
  const on = whatsOn(ctx, 3);
  $('#onstrip').innerHTML = on ? `<button type="button" class="card onstrip" data-act="calendar">${on}</button>` : '';

  const notes = [...S.notes].sort((a, b) => b.at - a.at).slice(0, 5);
  $('#notes').innerHTML = `<div class="card"><div class="cardhead"><h2>${t('notes')}</h2><button class="link" data-act="addNote">＋ ${t('addNote')}</button></div>
    ${notes.length ? notes.map((n) => `<div class="note"><div><p>${esc(n.text)}</p><p class="muted small">${esc(nameOf(n.by))} · ${fmtDate(L.dayOf(n.at))}</p></div>
      ${isParent() || n.by === S.user ? `<button class="iconbtn" data-act="hideNote" data-id="${esc(n.id)}" aria-label="${t('remove')}">×</button>` : ''}</div>`).join('') : `<p class="muted">${t('noNotes')}</p>`}</div>`;

  const filter = S.filter || (S.me.role === 'helper' ? 'mine' : 'all');
  $('#filter').innerHTML = [['mine', t('mine')], ['all', t('everyone')]].map(([k, label]) =>
    `<button data-act="filter" data-id="${k}" class="${filter === k ? 'on' : ''}" aria-pressed="${filter === k}">${label}</button>`).join('');
  const { due, later } = L.tasksForToday(S.tasks, S.done, S.today);
  $('#house').innerHTML = due.length ? houseCard(due.filter((r) => r.done).length, due.length) : '';
  const thanked = new Set(S.thanksOut.map((x) => x.id));
  const show = (r) => filter === 'all' || r.task.who === S.user || r.task.who === '';
  const row = (r, future) => {
    const tk = r.task;
    const allowed = (!future || r.early) && (isParent() || tk.who === '' || tk.who === S.user || forKid(tk.who));
    const sub = [tk.who ? nameOf(tk.who) : t('anyone'),
      tk.repeat === 'daily' ? t('daily') : tk.repeat === 'weekly' ? t('weekly') : '',
      tk.repeat === 'monthly' ? t('monthly') : '',
      (tk.repeat === 'monthly' || tk.repeat === 'none') && r.date ? fmtDate(r.date) : '',
      r.done && r.by ? t('doneBy', { name: nameOf(r.by) }) : ''].filter(Boolean).map(esc).join(' · ');
    return `<li class="row ${r.done ? 'done' : ''}">
      <button class="check" data-act="toggleTask" data-id="${esc(tk.id)}" aria-pressed="${r.done}" aria-label="${esc(tk.title)}" ${allowed ? '' : 'disabled'}></button>
      <div class="main"><span class="title">${taskPic(tk.title)} ${esc(tk.title)}</span><span class="sub">${r.overdue ? `<b class="late">${t('overdue')}</b> · ` : ''}${sub}</span></div>
      ${r.done && r.by && r.by !== S.user && member(r.by) && member(r.by).role !== 'screen'
        ? `<button class="iconbtn heart" data-act="thank" data-id="${esc(tk.id)}" aria-pressed="${thanked.has(thankId(tk.id))}" aria-label="${t('sayThanks')}">${thanked.has(thankId(tk.id)) ? '❤️' : '♡'}</button>` : ''}
      ${isParent() ? `<button class="iconbtn" data-act="taskMenu" data-id="${esc(tk.id)}" aria-label="${t('remove')}">⋯</button>` : ''}</li>`;
  };
  const visible = due.filter(show);
  const upcoming = later.filter(show);
  $('#tasks').innerHTML = (visible.length ? `<ul class="card list">${visible.map((r) => row(r)).join('')}</ul>` : `<p class="card muted">${t('noTasks')}</p>`) +
    (upcoming.length ? `<h3>${t('comingUp')}</h3><ul class="card list">${upcoming.slice(0, 10).map((r) => row(r, true)).join('')}</ul>` : '');
  $('#taskadd').innerHTML = isParent() ? `<button class="btn wide" data-act="addTask">＋ ${t('addTask')}</button>` : '';
  $('#funrow').innerHTML = `<div class="tiles two">
    <button class="tile" data-act="dinner"><span class="pic">🎡</span><span>${t('dinner')}</span></button>
    <button class="tile" data-act="kids"><span class="pic">⭐</span><span>${t('stars')}</span></button></div>
    ${isParent() && S.kidsCfg ? `<p class="center"><button class="link" data-act="kidsSetup">⚙︎ ${t('manage')}</button></p>` : ''}`;
}
const thankId = (taskId) => taskId + '_' + S.today + '_' + S.user;

/* ---------- shopping ---------- */

function itemRow(i) {
  const bought = i.status === 'bought';
  return `<li class="row ${bought ? 'done' : ''}">
    <button class="check" data-act="toggleItem" data-id="${esc(i.id)}" aria-pressed="${bought}" aria-label="${esc(i.name)}"></button>
    <button class="main" data-act="editItem" data-id="${esc(i.id)}"><span class="title">${itemPic(i.name, i.cat)} ${esc(i.name)}${i.qty ? ` <em>${esc(i.qty)}</em>` : ''}</span>
      <span class="sub">${esc(bought ? t('boughtBy', { name: nameOf(i.boughtBy) }) : (i.who ? t('forWho', { name: nameOf(i.who) }) + ' · ' : '') + t('addedBy', { name: nameOf(i.addedBy) }))}</span></button>
    <button class="iconbtn star ${i.staple ? 'on' : ''}" data-act="star" data-id="${esc(i.id)}" aria-pressed="${i.staple}" aria-label="${t('regular')}">${i.staple ? '★' : '☆'}</button></li>`;
}

function renderShopping() {
  const items = [...S.shopping].sort((a, b) => a.name.localeCompare(b.name));
  $('#staples').innerHTML = `<h3>${t('usuals')}</h3>${usualTiles()}`;
  const need = items.filter((i) => !i.gone && i.status === 'need');
  $('#shopgo').innerHTML = need.length ? `<button class="btn primary wide" data-act="shop">🛒 ${t('shopMode')}</button>` : '';
  $('#need').innerHTML = need.length ? SHOP_CATS.map((c) => {
    const group = need.filter((i) => i.cat === c);
    return group.length ? `<h3>${CAT_PIC[c]} ${t(c)}</h3><ul class="card list">${group.map(itemRow).join('')}</ul>` : '';
  }).join('') : `<p class="card muted">${t('listEmpty')}</p>`;
  const got = items.filter((i) => !i.gone && i.status === 'bought');
  $('#boughtlist').innerHTML = got.length ? `<div class="sectionhead"><h3>${t('bought')}</h3><button class="link" data-act="clearBought">${t('clearBought')}</button></div><ul class="card list">${got.map(itemRow).join('')}</ul>` : '';
}

// The things bought often, as big buttons. Before there are any, offer common ones.
function usualTiles() {
  const usual = S.shopping.filter((i) => i.staple).sort((a, b) => a.name.localeCompare(b.name));
  const tile = (name, cat, on, action, id) => `<button type="button" class="tile ${on ? 'on' : ''}" data-act="${action}" data-id="${esc(id)}" aria-pressed="${on}">
    <span class="pic">${itemPic(name, cat)}</span><span>${esc(name)}</span></button>`;
  const have = new Set(usual.map((i) => itemPic(i.name, i.cat)));
  const starters = Array.from({ length: 9 }, (_, i) => t('sug_' + (i + 1)))
    .filter((n) => !have.has(itemPic(n, guessCat(n)))).slice(0, Math.max(0, 9 - Math.max(usual.length, 3)));
  return `<p class="muted small">${t(usual.length ? 'usualsHint' : 'usualsStart')}</p>
    <div class="tiles">${usual.map((i) => tile(i.name, i.cat, !i.gone && i.status === 'need', 'usual', i.id)).join('')}
    ${starters.map((n) => tile(n, guessCat(n), false, 'newUsual', n)).join('')}
    <button type="button" class="tile add" data-act="addUsual"><span class="pic">＋</span><span>${t('addUsual')}</span></button></div>`;
}

/* ---------- who should buy it ---------- */

// Things just added wait in a bar until someone is chosen, so several can be added and sent as one message.
const waiting = new Map(); // item id -> { name, listed }
let barShown = '';
function askWho(id, name) { waiting.set(id, { name, listed: false }); saveWaiting(); paintAsk(); }
// an unanswered question survives the app being closed
function saveWaiting() {
  remember('homeos-waiting', waiting.size ? JSON.stringify({ by: S.user, at: Date.now(), items: [...waiting].map(([id, w]) => [id, w.name]) }) : null);
}
function restoreWaiting() {
  try {
    const kept = JSON.parse(recall('homeos-waiting'));
    if (kept?.by !== S.user || Date.now() - kept.at > 43200000) return;
    for (const [id, name] of kept.items) waiting.set(id, { name, listed: false, old: true });
  } catch { /* nothing kept */ }
}
function paintAsk() {
  // forget anything since taken off the list or bought
  for (const [id, w] of waiting) {
    const i = byId(S.shopping, id);
    if (i && !i.gone && i.status === 'need') w.listed = true;
    else if (w.listed || (w.old && S.meta.shopping && !S.meta.shopping.fromCache)) waiting.delete(id);
  }
  let bar = $('#assignbar');
  document.body.classList.toggle('assigning', waiting.size > 0);
  if (!waiting.size) { bar?.remove(); barShown = ''; return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'assignbar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', t('whoBuys'));
    bar.onclick = (e) => { const b = e.target.closest('[data-who]'); if (b) chooseBuyer(b.dataset.who); };
    document.body.append(bar);
    barShown = '';
  }
  const people = S.members.filter((m) => m.active && m.role !== 'screen').sort((a, b) => Number(b.id === S.user) - Number(a.id === S.user) || a.name.localeCompare(b.name));
  const html = `<p><b>${t('whoBuys')}</b> <span class="muted">${esc([...waiting.values()].map((w) => w.name).join(', '))}</span></p>
    <div class="chips">${people.map((m) => `<button type="button" class="chip" data-who="${esc(m.id)}">${esc(m.id === S.user ? t('me') : m.name)}</button>`).join('')}<button type="button" class="chip" data-who="">${t('anyone')}</button></div>`;
  if (html !== barShown) bar.innerHTML = barShown = html;
}
function chooseBuyer(who) {
  const items = [...waiting].map(([id, w]) => ({ id, name: w.name }));
  if (who) act(actions.assignItems(items, who));
  for (const i of items) {
    outbox.drop(i.id);
    for (const m of S.members.filter((x) => canHear(x) && (!who || x.id === who))) outbox.add({ to: m.id, kind: who ? 'buy' : 'list', id: i.id, name: i.name });
  }
  waiting.clear();
  saveWaiting();
  paintAsk();
  toast(!who ? t('anyoneBuys') : who === S.user ? t('yoursToBuy') : t('willBuy', { name: nameOf(who) }));
}

// Adds by name, reusing an earlier item of the same name. Returns false if it is already on the list.
function addByName(name, qty = '', staple = false) {
  const same = S.shopping.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (same && !same.gone && same.status === 'need') {
    if (staple && !same.staple) act(actions.editItem(same, { ...same, staple: true }));
    toast(t('alreadyOn'));
    return false;
  }
  if (same) {
    act(actions.addAgain(same, qty));
    if (staple && !same.staple) act(actions.editItem({ ...same, gone: false }, { ...same, qty: qty || same.qty, staple: true, who: '' }));
    askWho(same.id, same.name);
  } else {
    const id = store.newId('shopping');
    act(actions.addItem({ id, name, qty, cat: guessCat(name), staple }));
    askWho(id, name);
  }
  return true;
}

// Quick add from the + button or the family screen: tap a usual, or type.
function quickBuy() {
  const s = openSheet(t('pBuy'), `<form class="addrow" autocomplete="off"><input name="item" autocapitalize="words" maxlength="80" placeholder="${t('itemName')}" aria-label="${t('itemName')}" enterkeyhint="done">
    <button class="btn primary">${t('add')}</button></form><p class="muted small" id="added" aria-live="polite"></p><div id="quick">${usualTiles()}</div>`);
  s.dataset.quick = '1';
  const said = (name) => { const p = $('#added', s); if (p) p.textContent = t('addedItem', { name }); };
  onSubmit(s, (f) => {
    const name = f.item.value.trim();
    if (name && addByName(name)) said(name);
    f.item.value = '';
  });
}
const repaintQuick = () => { const box = $('#sheet [data-quick] #quick'); if (box) box.innerHTML = usualTiles(); };

function submitItem(e) {
  e.preventDefault();
  const f = e.target;
  const name = f.item.value.trim();
  if (!name) return f.item.focus();
  const qty = f.qty.value.trim();
  addByName(name, qty);
  f.item.value = ''; f.qty.value = '';
  $('#goes').textContent = '';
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
  const title = (SPEND_PIC[e.cat] ? SPEND_PIC[e.cat] + ' ' : '') + (e.note || (e.cat ? t(e.cat) : t('kind_' + e.kind)));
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
      ${whole ? `<p class="small">${t('spentMonth', { amount: L.fmtRM(spent) })}</p>` : ''}
      <p class="small muted">${lowLimit() ? t('lowSet', { amount: L.fmtRM(lowLimit()) }) : t('lowOff')} ${isAdmin() ? `<button class="link" data-act="lowSet">${t('change')}</button>` : ''}</p></div>` : `<p class="card muted">${t('noBox')}</p>`;
  $('#moneyactions').innerHTML = S.box ? `<button class="btn primary" data-act="spend">📷 ${t('recordSpend')}</button>
      ${isAdmin() ? `<button class="btn" data-act="topup">${t('topup')}</button>` : ''}
      ${S.me.role !== 'adult' ? `<button class="btn" data-act="count">${t('countCash')}</button>` : ''}` : '';
  let alerts = S.me.role === 'helper' ? topupAlerts() : '';
  if (isAdmin()) {
    alerts += L.owedEntries(S.entries, S.members).map((e) => alertCard(t('owe', { name: nameOf(e.by), amount: L.fmtRM(-e.sen) }) + (e.note ? ` (${e.note})` : ''), 'repayAsk', e.id, t('repay'))).join('');
  }
  $('#moneyalerts').innerHTML = lowAlert() + alerts + countAlert();
  $('#history').innerHTML = `<div class="sectionhead"><h3>${t('history')}</h3>${isAdmin() ? `<button class="link" data-act="export">${t('export')}</button>` : ''}</div>` +
    (S.entries.length ? `<ul class="card list">${S.entries.map((e) => entryRow(e, flags)).join('')}</ul>` : `<p class="card muted">${t('noHistory')}</p>`);
}

/* ---------- sheets and toasts ---------- */

function noteSheet() {
  const s = openSheet(t('addNote'), `<form class="stack"><textarea name="text" rows="3" maxlength="300" required aria-label="${t('note')}"></textarea><button class="btn primary">${t('save')}</button></form>`);
  $('textarea', s).focus();
  onSubmit(s, (f) => { const v = f.text.value.trim(); if (!v) return; postNote(v); closeSheet(); });
}
function postNote(text) {
  act(actions.addNote(text));
  tell(everyone(), '📝', 'n_note', { name: S.me.name, text });
}

function taskSheet(date) {
  const days = Array.from({ length: 7 }, (_, i) => [String(i), new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + i)))]);
  const bills = [1, 2, 3, 4].map((i) => t('tpl_' + i));
  const s = openSheet(t('addTask'), `<form class="stack">
    <p class="label">${t('quickBills')}</p><div class="chips">${bills.map((b) => `<button type="button" class="chip add" data-bill="${esc(b)}">${taskPic(b)} ${esc(b)}</button>`).join('')}</div>
    <label>${t('whatTask')}<input name="title" autocapitalize="words" maxlength="120" required></label>
    <p class="label">${t('who')}</p>${choice('who', [['', t('anyone')], ...[...S.members.filter((m) => m.active && m.role !== 'screen'), ...kids()].map((m) => [m.id, m.name])], '')}
    ${isParent() ? `<button type="button" class="link" id="addkid">＋ ${t('addChild')}</button>` : ''}
    <p class="label">${t('repeat')}</p>${choice('repeat', [['none', t('once')], ['daily', t('daily')], ['weekly', t('weekly')], ['monthly', t('monthly')]], 'none')}
    <label id="whenMonth" hidden>${t('dayOfMonth')}<input name="mday" inputmode="numeric" maxlength="2" value="${Number((date || S.today).slice(8))}"></label>
    <div id="whenDay" hidden><p class="label">${t('day')}</p>${choice('day', days, String(L.weekday(date || S.today)))}</div>
    <label id="whenDate">${t('date')}<input name="date" type="date" value="${date || S.today}"></label>
    <button class="btn primary">${t('save')}</button></form>`);
  const showWhen = (repeat) => {
    $('#whenDay').hidden = repeat !== 'weekly';
    $('#whenDate').hidden = repeat !== 'none';
    $('#whenMonth').hidden = repeat !== 'monthly';
  };
  const addKid = $('#addkid', s);
  if (addKid) addKid.onclick = () => kidsSheet(ctx);
  s.querySelectorAll('[data-bill]').forEach((b) => {
    b.onclick = () => {
      $('input[name=title]', s).value = b.dataset.bill;
      $('input[name=repeat][value=monthly]', s).checked = true;
      syncChips(s);
      showWhen('monthly');
      $('input[name=mday]', s).focus();
    };
  });
  $('form', s).addEventListener('change', (e) => { if (e.target.name === 'repeat') showWhen(e.target.value); });
  onSubmit(s, (f) => {
    const title = f.title.value.trim();
    if (!title) return;
    const day = f.repeat.value === 'monthly' ? Math.min(31, Math.max(1, parseInt(f.mday.value, 10) || 1)) : Number(f.day.value);
    const id = store.newId('tasks');
    act(actions.addTask({ id, title, who: f.who.value, repeat: f.repeat.value, day, date: f.date.value || S.today }));
    if (canHear(member(f.who.value))) outbox.add({ to: f.who.value, kind: 'task', id, name: title });
    closeSheet();
  });
}

function itemSheet(item) {
  const s = openSheet(t('editItem'), `<form class="stack">
    <label>${t('name')}<input name="item" autocapitalize="words" maxlength="80" value="${esc(item.name)}" required></label>
    <label>${t('qty')}<input name="qty" maxlength="40" value="${esc(item.qty)}"></label>
    <p class="label">${t('category')}</p>${choice('cat', SHOP_CATS.map((c) => [c, t(c)]), item.cat)}
    <p class="label">${t('whoBuys')}</p>${choice('who', [['', t('anyone')], ...S.members.filter((m) => m.active && m.role !== 'screen').map((m) => [m.id, m.name])], item.who || '')}
    <label class="switch"><input type="checkbox" name="staple" ${item.staple ? 'checked' : ''}> ${t('regular')}</label>
    <button class="btn primary">${t('save')}</button>
    <button class="btn danger" type="button" id="del">${t('remove')}</button></form>`);
  onSubmit(s, (f) => {
    const name = f.item.value.trim();
    if (!name) return;
    act(actions.editItem(item, { name, qty: f.qty.value.trim(), cat: f.cat.value, staple: f.staple.checked, who: f.who.value }));
    if (f.who.value !== (item.who || '')) {
      outbox.drop(item.id);
      if (canHear(member(f.who.value))) outbox.add({ to: f.who.value, kind: 'buy', id: item.id, name });
    }
    waiting.delete(item.id);
    saveWaiting();
    closeSheet();
  });
  $('#del', s).onclick = () => {
    act(actions.removeItem(item));
    outbox.drop(item.id);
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

const photoInput = (label = t('receiptAdd'), big = '') => `<label class="btn filebtn ${big}"><input type="file" accept="image/*" name="photo"><span>📷 ${label}</span></label><img class="preview" alt="${t('receipt')}" hidden>`;

function spendSheet() {
  let img = null, busy = null;
  const s = openSheet(t('recordSpend'), `<form class="stack" novalidate>
    ${photoInput(t('snap'), 'snap')}
    <label>${t('amount')}<input name="amount" class="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
    <p class="label">${t('category')}</p>${choice('cat', SPEND_CATS.map((c) => [c, SPEND_PIC[c] + ' ' + t(c)]), 'groceries')}
    <label>${t('note')}<input name="note" maxlength="200"></label>
    <p class="label">${t('paidFrom')}</p>${choice('own', [['', t('fromBox')], ['1', t('ownMoney')]], '')}
    <label>${t('date')}<input name="date" type="date" value="${S.today}" max="${S.today}"></label>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>`);
  $('input[type=file]', s).addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    busy = shrink(file).then((data) => {
      img = data;
      const pv = $('.preview', s); pv.src = data; pv.hidden = false;
      $('.filebtn span', s).textContent = '✓ ' + t('receiptReady');
      $('input[name=amount]', s).focus();
    }).catch(() => { $('.error', s).textContent = t('receiptBad'); });
  });
  let saving = false;
  onSubmit(s, async (f) => {
    const sen = L.parseRM(f.amount.value);
    if (!sen) { $('.error', s).textContent = t('badAmount'); return; }
    if (saving) return;
    saving = true;
    await busy;
    const spent = { sen, cat: f.cat.value, note: f.note.value.trim(), own: !!f.own.value };
    const left = (S.box?.balanceSen ?? 0) - (spent.own ? 0 : sen);
    act(actions.addExpense({ ...spent, date: f.date.value || S.today, img }));
    if (!isAdmin()) {
      tell(S.members.filter((m) => m.role === 'admin'), '💵', spent.own ? 'n_own' : 'n_spent',
        (lang) => ({ name: S.me.name, amount: L.fmtRM(sen), what: (spent.note || tIn(lang, spent.cat)) + (!spent.own && lowLimit() > 0 && left < lowLimit() ? ', ' + tIn(lang, 'lowCash', { amount: L.fmtRM(left) }) : '') }));
    }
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
  const pay = (fromBox) => {
    if (done) return;
    done = true;
    act(actions.repay(e, fromBox));
    tell([member(e.by)], '💵', 'n_repaid', { amount: L.fmtRM(-e.sen) });
    closeSheet();
    toast(t('saved'));
  };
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

async function logSheet(count = 100) {
  let rows;
  try { rows = await store.recent('log', count); } catch (err) { console.error(err); return toast(t('saveFailed')); }
  let day = '', html = '';
  for (const r of rows) {
    const d = L.dayOf(r.at);
    if (d !== day) {
      html += `${day ? '</ul>' : ''}<h3>${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'long' })}</h3><ul class="card list">`;
      day = d;
    }
    const what = SPEND_CATS.includes(r.text) ? t(r.text) : r.text;
    html += `<li class="row"><div class="main"><span class="title">${t('log_' + r.type)}${what ? ': ' + esc(what) : ''}</span>
      <span class="sub">${fmtTime(r.at)} · ${esc(nameOf(r.by))}</span></div>${r.sen ? `<span class="amt">${L.fmtRM(r.sen)}</span>` : ''}</li>`;
  }
  openSheet(t('activityLog'), rows.length
    ? html + '</ul>' + (rows.length === count && count < 500 ? `<button class="btn wide" id="more">${t('showMore')}</button>` : '')
    : `<p class="card muted">${t('noLog')}</p>`);
  const more = $('#more');
  if (more) more.onclick = () => logSheet(count + 200);
}

function settingsSheet() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  openSheet(t('settings'), `<p><b>${esc(S.me.name)}</b> · ${t('role_' + S.me.role)}<br><span class="muted small">${esc(S.user)}</span></p>
    <p class="label">${t('language')}</p><div class="chips">${LANGS.map(([k, label]) => `<button class="chip ${getLang() === k ? 'on' : ''}" data-act="lang" data-id="${k}">${label}</button>`).join('')}</div>
    ${isScreen() ? '' : `<p class="label">${t('notif')}</p><div id="notif" class="stack"></div>`}
    ${isAdmin() ? `<p class="label">${t('family')}</p><ul class="card list">${S.members.map((m) => `<li class="row"><button class="main" data-act="person" data-id="${esc(m.id)}"><span class="title">${esc(m.name)}</span><span class="sub">${t(S.owner && m.id === S.user ? 'role_super' : 'role_' + m.role)} · ${esc(m.id)}</span></button></li>`).join('')}</ul>
      <button class="btn wide" data-act="person" data-id="">＋ ${t('addPerson')}</button>` : ''}
    ${S.owner ? `<button class="btn wide" data-act="log">${t('activityLog')}</button>` : ''}
    ${standalone ? '' : `<p class="muted small">${t('install')}</p>`}
    <div class="stack">${demo ? `<button class="btn" data-act="signOut">${t('switchPerson')}</button><button class="btn danger" data-act="resetSample">${t('resetSample')}</button>`
      : `<button class="btn" data-act="signOut">${t('signOut')}</button>`}</div>`);
  if (!isScreen()) notifSection();
}

async function notifSection() {
  const show = (html) => { const box = $('#notif'); if (box) box.innerHTML = html; return box; };
  if (demo) return show(`<p class="muted small">${t('notifDemo')}</p>`);
  const sender = S.owner ? `<form class="stack" id="sender"><label>${t('senderUrl')}<input name="url" type="url" autocapitalize="off" autocomplete="off" value="${esc(S.pushCfg?.url)}" placeholder="https://…workers.dev"></label>
    <p class="error" role="alert"></p><button class="btn">${t('save')}</button></form>` : '';
  let state = 'unset', problem = '';
  try { state = await push.state(); } catch (err) { console.error(err); state = 'off'; problem = t('notifFail', { why: err.message }); }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const body = {
    unset: `<p class="muted small">${t('notifSoon')}</p>`,
    unsupported: `<p class="muted small">${t(standalone ? 'notifNone' : 'notifInstall')}</p>`,
    blocked: `<p class="muted small">${t('notifBlocked')}</p>`,
    off: `<button class="btn primary" id="on">🔔 ${t('notifOn')}</button>`,
    on: `<p class="small">${t('notifIsOn')}</p><button class="btn" id="test">${t('notifTest')}</button><button class="btn" id="off">${t('notifOff')}</button>`,
  }[state];
  const box = show(body + (problem ? `<p class="error">${esc(problem)}</p>` : '') + sender);
  if (!box) return;
  const fail = (err) => { console.error(err); toast(t('notifFail', { why: err.message })); };
  const on = $('#on', box), off = $('#off', box), test = $('#test', box), form = $('#sender', box);
  if (on) on.onclick = () => push.enable().then(notifSection, fail);
  if (off) off.onclick = () => push.disable().then(notifSection, fail);
  if (test) test.onclick = () => push.send([{ to: S.user, title: '🔔 NUHomeOS', body: t('notifTestBody') }])
    .then((r) => toast(t(r.sent ? 'notifSent' : 'notifNoDevice')), fail);
  if (form) form.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = form.elements.url.value.trim().toLowerCase().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url)) { $('.error', form).textContent = t('senderBad'); return; }
    act(actions.setPushUrl(url));
    S.pushCfg = { url };
    toast(t('saved'));
    notifSection();
  });
}

function personSheet(person) {
  const self = person?.id === S.user;
  const s = openSheet(person ? person.name : t('addPerson'), `<form class="stack" novalidate>
    ${person ? '' : `<p class="muted small">${demo ? '' : t('makeLogin')}</p>`}
    <label>${t('email')}<input name="email" type="email" autocapitalize="off" autocomplete="off" value="${esc(person?.id)}" ${person ? 'readonly' : ''}></label>
    <label>${t('name')}<input name="who" maxlength="40" value="${esc(person?.name)}"></label>
    <div ${self ? 'hidden' : ''}><p class="label">${t('role')}</p>${choice('role', ['admin', 'adult', 'helper', 'screen'].map((r) => [r, t('role_' + r)]), person?.role || 'helper')}
    <p class="muted small">${t('screenHint')}</p>
    <label class="switch"><input type="checkbox" name="money" ${person ? (person.money ? 'checked' : '') : 'checked'}> ${t('seesMoney')}</label>
    <label class="switch"><input type="checkbox" name="active" ${person && !person.active ? '' : 'checked'}> ${t('activeAccount')}</label></div>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>${person && S.owner ? `
    <form class="stack pwform" id="pw" novalidate>
      <label>${t('newPassword')}<input name="pw" type="password" autocomplete="new-password" autocapitalize="off" maxlength="128"></label>
      <label class="switch"><input type="checkbox" id="pwshow"> ${t('showPassword')}</label>
      <p class="error" role="alert"></p>
      <button class="btn">🔑 ${t('setPassword')}</button>
      <button class="link" type="button" id="pwmail">${t('resetLink')}</button></form>` : ''}`);
  if (person && S.owner) passwordForm($('#pw', s), person);
  onSubmit(s, (f) => {
    const email = f.email.value.trim().toLowerCase();
    const name = f.who.value.trim();
    if (!/^[^@\s/]+@[^@\s/]+$/.test(email) || !name) { $('.error', s).textContent = `${t('email')} + ${t('name')}`; return; }
    act(actions.saveMember(email, {
      name, role: f.role.value, lang: person?.lang || 'en',
      money: f.role.value !== 'screen' && (f.role.value === 'admin' || f.money.checked), active: f.active.checked,
    }));
    if (person && !f.active.checked) push.forget(email).catch((err) => console.error('notify', err));
    closeSheet();
    toast(t('saved'));
  });
}

// Super admin only. The button is hidden from everyone else, and the sender checks again on its side.
const PW_PROBLEMS = { 'no key': 'pwNoKey', 'no account': 'pwNoAccount', 'not found': 'pwUpdate', 'too short': 'pwShort' };
function passwordForm(form, person) {
  const problem = (text) => { $('.error', form).textContent = text; };
  const button = $('button.btn', form);
  $('#pwshow', form).onchange = (e) => { form.elements.pw.type = e.target.checked ? 'text' : 'password'; };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = form.elements.pw.value;
    if (value.length < 8) return problem(t('pwShort'));
    if (demo) return problem(t('notifDemo'));
    if (!push.ready()) return problem(t('pwNoSender'));
    problem('');
    button.disabled = true;
    try {
      await push.setPassword(person.id, value);
      act(actions.notePassword(person.name));
      closeSheet();
      toast(t('pwDone', { name: person.name }));
    } catch (err) {
      problem(PW_PROBLEMS[err.message] ? t(PW_PROBLEMS[err.message]) : t('pwFailed', { why: err.message }));
      button.disabled = false;
    }
  });
  $('#pwmail', form).onclick = async () => {
    if (demo) return problem(t('notifDemo'));
    try {
      await fb.sendPasswordResetEmail(auth, person.id);
      problem('');
      toast(t('resetSent'));
    } catch (err) { problem(t('pwFailed', { why: err.code || err.message })); }
  };
}

/* ---------- taps ---------- */

const byId = (list, id) => list.find((x) => x.id === id);
const handlers = {
  tab: (id) => { if (id === 'calendar') resetCalendar(S.today); S.tab = id; scrollTo(0, 0); schedule(); },
  calendar: () => (isScreen() ? openCalendar(ctx) : handlers.tab('calendar')),
  newEvent: () => eventSheet(ctx, null, S.today),
  olderNotices: () => { S.inboxLimit += 100; startData(); },
  filter: (id) => { S.filter = id; schedule(); },
  close: () => closeSheet(),
  settings: () => settingsSheet(),
  turn: () => turnScreen(),
  addNote: () => noteSheet(),
  plus: () => {
    const tile = (act_, pic, label) => `<button class="tile" data-act="${act_}"><span class="pic">${pic}</span><span>${label}</span></button>`;
    openSheet(t('plusTitle'), `<div class="tiles two">${tile('pBuy', '🛒', t('pBuy'))}${canMoney() && S.box ? tile('spend', '💵', t('pSpent')) : ''}
      ${isParent() ? tile('addTask', '✅', t('pTask')) : ''}${tile('addNote', '📝', t('pNote'))}${tile('newEvent', '📅', t('pEvent'))}</div>`);
  },
  pBuy: () => quickBuy(),
  usual: (id) => {
    const i = byId(S.shopping, id);
    if (!i.gone && i.status === 'need') { waiting.delete(i.id); outbox.drop(i.id); saveWaiting(); act(actions.unlist(i)); paintAsk(); }
    else { act(actions.addAgain(i)); askWho(i.id, i.name); }
  },
  newUsual: (name) => addByName(name, '', true),
  addUsual: () => {
    const s = openSheet(t('addUsual'), `<form class="stack" autocomplete="off"><label>${t('name')}<input name="item" autocapitalize="words" maxlength="80" required></label><button class="btn primary">${t('save')}</button></form>`);
    $('input', s).focus();
    onSubmit(s, (f) => { const v = f.item.value.trim(); if (!v) return; addByName(v, '', true); closeSheet(); });
  },
  shop: () => openShop(ctx),
  thank: (id) => {
    if (S.thanksOut.some((x) => x.id === thankId(id))) return;
    const r = L.tasksForToday(S.tasks, S.done, S.today).due.find((x) => x.task.id === id);
    if (!r?.by) return;
    act(actions.thank({ taskId: id, to: r.by, title: r.task.title }));
    tell([member(r.by)], '❤️', 'n_thanks', { name: S.me.name, task: r.task.title });
    confetti(['❤️']);
    toast(t('thanksSent'));
  },
  thanksOk: (id) => act(actions.seenThanks([byId(S.thanksIn, id)])),
  dinner: () => dinnerSheet(ctx),
  kids: () => openKids(ctx),
  kidsSetup: () => kidsSheet(ctx),
  lowSet: () => amountSheet(t('change'), t('lowAsk'), (sen) => { act(actions.setLow(sen)); toast(t('saved')); }),
  hideNote: (id) => act(actions.hideNote(byId(S.notes, id))),
  addTask: () => taskSheet(),
  taskMenu: (id) => {
    const task = byId(S.tasks, id);
    const s = openSheet(task.title, `<button class="btn danger wide" id="del">${t('remove')}</button>`);
    $('#del', s).onclick = (e) => { if (armed(e.currentTarget)) { act(actions.removeTask(task)); outbox.drop(task.id); closeSheet(); } };
  },
  toggleTask: (id) => {
    const { due, later } = L.tasksForToday(S.tasks, S.done, S.today);
    const now = due.find((x) => x.task.id === id);
    const r = now || later.find((x) => x.task.id === id && x.early);
    if (!r) return;
    if (r.done && !isParent() && r.by !== S.user) return toast(t('notYours'));
    act(actions.setDone(r.task, !r.done));
    if (r.done) return;
    toast('✓ ' + r.task.title, () => act(actions.setDone(r.task, false)));
    if (now && due.filter((x) => !x.done).length === 1) confetti(['🎉', '🏠', '⭐']); // that was the last one
  },
  toggleItem: (id) => {
    const item = byId(S.shopping, id);
    const buy = item.status !== 'bought';
    act(actions.setBought(item, buy));
    if (buy) outbox.drop(item.id);
    if (buy) toast('✓ ' + item.name, () => act(actions.setBought(item, false)));
  },
  editItem: (id) => itemSheet(byId(S.shopping, id)),
  star: (id) => { const i = byId(S.shopping, id); act(actions.editItem(i, { ...i, staple: !i.staple })); },
  clearBought: () => act(actions.clearBought(S.shopping.filter((i) => !i.gone && i.status === 'bought'))),
  spend: () => spendSheet(),
  topup: () => amountSheet(t('topup'), t('amount'), (sen, note) => {
    if (!sen) return false;
    act(actions.addTopup({ sen, note }));
    tell(S.members.filter((m) => m.role === 'helper' && m.money), '💵', 'n_topup', { name: S.me.name, amount: L.fmtRM(sen) });
    toast(t('saved'));
  }),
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
  confirmTopup: (id) => {
    const e = byId(S.entries, id);
    act(actions.confirmTopup(e));
    tell([member(e.by)], '💵', 'n_received', { name: S.me.name, amount: L.fmtRM(e.sen) });
    closeSheet();
    toast(t('saved'));
  },
  log: () => logSheet(),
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
  signOut: async () => {
    closeSheet();
    outbox.flush();
    if (demo) { remember('homeos-demo-user', null); return showPicker(); }
    // a signed-out phone should stop getting this person's notifications
    await Promise.race([push.disable(), new Promise((done) => setTimeout(done, 3000))]).catch(() => {});
    fb.signOut(auth);
  },
  resetSample: () => { remember('homeos-demo-v2', null); remember('homeos-demo-user', null); location.reload(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) handlers[el.dataset.act]?.(el.dataset.id);
});

// What the other screens (shop mode, missions, dinner wheel, family screen) need from here.
const ctx = {
  S, isParent, canMoney, nameOf, fmtDate, act, armed, saveEvent, removeEvent,
  people: () => [...S.members.filter((m) => m.active && m.role !== 'screen'), ...kids()],
  addTask: (date) => taskSheet(date),
  canAddTask: () => isParent() || isScreen(),
  actions: () => actions,
  repaint: () => schedule(),
  spend: () => spendSheet(),
  note: (text) => postNote(text),
  canTell: () => push.ready(),
  tellShopping: () => tell(everyone(), '🛒', 'n_shopping', { name: S.me.name }),
};

// Keep bottom sheets above the iPhone keyboard.
if (window.visualViewport) {
  const lift = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px');
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
}

boot().catch((err) => { console.error(err); screen(`${logo}<p>${t('saveFailed')}</p>`); });
