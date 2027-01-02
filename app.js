import { firebaseConfig } from './config.js';
import { t, tIn, setLang, getLang, locale, localeOf, LANGS } from './i18n.js';
import * as L from './logic.js';
import { createActions, SHOP_CATS, SPEND_CATS } from './actions.js';

import { $, esc, say, facts, remember, recall, openSheet, closeSheet, onSubmit, choice, toast, armed, confetti, closeOverlay, paintOverlay, syncChips } from './ui.js';
import { salaryView } from './salary-ui.js';
import { openHome } from './homeinfo.js';
import { itemPic, taskPic, guessCat, SPEND_PIC, aisleShade, byAisle, itemIcon, aisleIcon, lineIcon, GRID } from './pictures.js';
import { openPicker } from './picker.js';
import { watchIcons, iconFor } from './emoji-icons.js';
import { initial, shade } from './people.js';
import { createPush } from './push.js';
import { openShop } from './shop.js';
import { openKids, kidsSheet, addKid, resetPeriod, stepNames, saveSteps } from './kids.js';
import { readList } from './bulk.js';
import { buildBig, renderBig, turnScreen, setPage, why, names } from './bigscreen.js';
import { replyRow, reply, openReplies, watchHelp, helpOn } from './ping.js';
import { strip, prayersSheet, refreshTimes, azanTick, testAzan, warmAzan } from './prayers.js';
import { paintMeals, openWeek, recipesSheet, mealSheet, planSheet, dinnerCard, dinnerEvent, mealOn, resetMeals } from './meals.js';
import { tonightSheet, houseSheet, setTonight, bedNow } from './tonight.js';
import { saverTick, wake, startNow, tidyPhotos, forgetPhotos } from './saver.js';
import { openPhotos } from './photos.js';
import { openMagic, readRecipe } from './magic.js';
import { applyDaylight } from './daylight.js';
import { createOutbox } from './outbox.js';
import { dueList, holidayName, MOST } from './reminders.js';
import { usageSheet } from './usage.js';
import { VERSION } from './version.js';
import { initPull } from './pull.js';
import { initTabSwipe, placePill } from './tabswipe.js';
import { initSwipe } from './swipe.js';
import { feedOn, feedLink, sendFeed, forgetFeed } from './feed.js';
import { routineRows, toggleStar } from './kids.js';
import { countdownRow } from './countdown.js';
import { initTimers } from './timers.js';
import { openWindow, closeWindow, shouldOpenWindow, windowOn, windowOpen, stillHere } from './windowpage.js';
import { weatherChip, refreshWeather, openWeather } from './weather.js';
import { paintCalendar, eventSheet, resetCalendar, pickedDay, eventRow, holidayRows, openEvent, openHoliday, fmtClock, calTitle } from './calendar.js';

const demo = !firebaseConfig;
// Log lines are only sent once the published rules are known to accept them.
const logReady = () => demo || recall('homeos-logok') === '1';
const S = {
  user: null, me: null, owner: false, tab: 'today', filter: null, today: L.todayStr(),
  members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {},
  home: null, dinner: null, kidsCfg: null, pushCfg: null, colourCfg: null, houseCfg: null, tonightCfg: null, homeInfo: null, kidStats: [], stars: [], thanksIn: [], thanksOut: [],
  recipes: [], meals: [], photos: [], faces: [],
  events: [], inbox: [], inboxLimit: 60,
};
const EMPTY = () => ({ members: [], tasks: [], done: [], shopping: [], notes: [], box: null, entries: [], counts: [], meta: {},
  home: null, dinner: null, kidsCfg: null, pushCfg: null, colourCfg: null, houseCfg: null, tonightCfg: null, homeInfo: null, kidStats: [], stars: [], thanksIn: [], thanksOut: [],
  recipes: [], meals: [], photos: [], faces: [], events: [], inbox: [], inboxLimit: 60,
  salaries: [], salaryCfg: [], salaryLoans: [], loanDenied: false, salaryDenied: false, moneyView: 'petty' });
let store, actions, fb, auth;
let unsubs = [], meUnsub = null, dataKey = '', queued = false, refreshed = false, restored = false, openInbox = location.hash === '#inbox';
const inboxCol = () => 'inbox/' + S.user + '/items';
const fresh = new Set(); // notifications not yet seen when the tab was opened
let clearedAt = 0; // when "Delete All" was pressed
const dropping = new Set(); // notifications already asked to be deleted

const isAdmin = () => S.me?.role === 'admin';
const isParent = () => S.me && (S.me.role === 'admin' || S.me.role === 'adult');
// A parent can look at the big screen from a phone. It shows the real things, but nothing is saved or sent.
let peeking = false;
try {
  if (location.hash === '#bigscreen') { sessionStorage.setItem('homeos-peek', '1'); history.replaceState(null, '', './'); }
  peeking = sessionStorage.getItem('homeos-peek') === '1';
} catch { /* no storage: no preview */ }
const isPeek = () => peeking && !!isParent();
const atWall = () => S.me?.role === 'screen'; // truly signed in as the big screen
const isScreen = () => atWall() || isPeek();
// The browser's bar is hidden on the big screen. A browser only allows that after a tap, so the next tap does it.
addEventListener('click', () => {
  if (atWall() && !document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch(() => {});
}, true);
let peekSaid = 0;
function onlyLooking() { clearTimeout(peekSaid); peekSaid = setTimeout(() => toast(t('peekOnly')), 80); return Promise.resolve(); }
// The big screen's pages need a big screen's room, so a phone shows them whole and small.
function fitWall(on) {
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  const want = on && small ? `width=${innerHeight > innerWidth ? 1080 : 1600}, viewport-fit=cover` : 'width=device-width, initial-scale=1, viewport-fit=cover';
  const meta = $('meta[name=viewport]');
  if (meta.content !== want) meta.content = want;
}
matchMedia('(orientation: portrait)').addEventListener?.('change', () => { if (isScreen()) setTimeout(() => fitWall(true), 50); });
const canMoney = () => S.me && !isScreen() && (S.me.role === 'admin' || S.me.money);
const member = (id) => S.members.find((m) => m.id === id);
const lowLimit = () => S.home?.lowSen ?? 5000;
// Children have no login, so a task for one is filed as "kid:" and their id.
const forKid = (id) => !!id && id.startsWith('kid:');
const kids = () => (S.kidsCfg?.kids || []).map((k) => ({ id: 'kid:' + k.id, name: k.name, off: !!k.off }));
const nameOf = (id) => member(id)?.name || (forKid(id) ? kids().find((k) => k.id === id)?.name || t('anyone') : (id || '').split('@')[0]);
// The big screen is not a person: nobody can tell who tapped it.
const byWhom = (key, id) => (member(id)?.role === 'screen' ? t(key + 'Screen') : t(key, { name: nameOf(id) }));
const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...opts }).format(new Date(d + 'T00:00:00Z'));
const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

// A colour for each person, worked out again only when the people or the choices change.
let colourKey = '', colourNow = {};
function colours() {
  const key = JSON.stringify([S.members.map((m) => [m.id, m.name, m.role, m.active]), S.kidsCfg?.kids, S.colourCfg?.people]);
  if (key !== colourKey) { colourKey = key; colourNow = L.colourMap(S.members, kids(), S.colourCfg?.people); }
  return colourNow;
}
const house = () => L.houseCfg(S.houseCfg);
const tonight = () => L.tonightNow(S.tonightCfg, S.today, L.minuteOfDay(new Date()));
const family = () => L.household(S.members, kids()).filter((m) => m.role !== 'helper').map((m) => m.id);

watchIcons();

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
  if (isPeek()) return onlyLooking();
  actions.keepNotices(messages).catch((err) => console.error('notice', err));
  if (push.ready()) push.send(messages).catch((err) => console.error('notify', err));
}
// The sender on Cloudflare cannot see the database, so it is told when bedtime is, and about tonight.
function tellSender() {
  if (demo || !push.ready() || isPeek() || !(isAdmin() || isScreen())) return;
  const h = house(), n = S.tonightCfg;
  const body = { bed: { on: h.bedOn && kids().some((k) => !k.off), start: h.bedStart, end: h.bedEnd }, night: n ? { date: n.date, later: n.later || 0, off: !!(n.skip || n.guest) } : null };
  const key = JSON.stringify(body);
  if (recall('homeos-sender') === key) return;
  push.call('/house', body).then(() => remember('homeos-sender', key)).catch((err) => console.error('sender', err));
}
// Reminders are sent at their time by the sender on Cloudflare, so it is given the list of what is coming,
// already written in each reader's language. Every open phone and the family screen keep it up to date.
let remindersAsked = 0, remindersTold = '';
function tellReminders() {
  clearTimeout(remindersAsked);
  remindersAsked = setTimeout(() => {
    // only from a fresh copy of the calendar and the people, never from what was saved on a phone
    if (demo || !push.ready() || isPeek()) return;
    if (!S.meta.events || S.meta.events.fromCache || !S.meta.members || S.meta.members.fromCache) return;
    const list = [];
    for (const x of dueList(S.events, S.members, S.today, Date.now())) {
      for (const m of x.people) {
        if (list.length >= MOST) break;
        const title = x.event ? x.event.title : holidayName(x.day, x.holiday, m.lang);
        list.push({ id: `${x.id}|${m.id}`, at: x.at, to: m.id, title: (x.event ? '⏰' : '🌴') + ' NUHomeOS', body: [title, whenIn({ day: x.day, time: x.time }, m.lang), x.event?.place].filter(Boolean).join(', ') });
      }
    }
    const key = JSON.stringify(list);
    if (remindersTold === key) return;
    push.call('/reminders', { list }, false).then(() => { remindersTold = key; }).catch((err) => console.error('reminders', err));
  }, 5000);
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
  if (item && item.title === v.title && item.day === v.day && (item.end || '') === v.end && item.time === v.time && (item.until || '') === v.until && (item.place || '') === (v.place || '')) return toast(t('saved'));
  const unsent = outbox.find(id);
  tellFamily(item && unsent?.kind !== 'event' ? 'eventChange' : 'event', id, v);
  toast(t('saved'));
}
// several at once, from Magic Import: one message to the family, one Undo
function addEvents(list) {
  for (const e of list) { act(actions.addEvent(e)); tellFamily('event', e.id, e); }
  toast(t(list.length === 1 ? 'mgDoneOne' : 'mgDone', { n: list.length }), () => { for (const e of list) { act(actions.removeEvent(e)); outbox.drop(e.id); } });
}
// One date of a series becomes an event of its own, or goes altogether.
function saveOccurrence(item, from, v) {
  const id = store.newId('events');
  act(actions.skipDate(item, from));
  act(actions.addEvent({ ...v, id, repeat: 'none' }));
  tellFamily('eventChange', id, v);
  toast(t('saved'));
}
function removeOccurrence(item, from) {
  act(actions.skipDate(item, from));
  toast(item.title + ' ×', () => act(actions.unskipDate({ ...item, skip: [...(item.skip || []), from] }, from)));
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

/* ---------- the page by the window, before the app ---------- */

// On phones only, and never in the way of a notification that was tapped. It goes up at once if this phone was
// signed in last time; otherwise it waits until it is known who this is.
let windowAsked = openInbox || peeking, lastNotice = 0;
function greet() {
  if (windowAsked) return;
  windowAsked = true;
  if (shouldOpenWindow()) openWindow();
}
// signed out, or the big screen: the page has no business here
function noWindow() { remember('homeos-window-ok', null); closeWindow(); }
// Back to an app the phone had kept open. Something half typed is left alone, and a tapped notification says so a moment later.
function cameBack() {
  if (!S.me || isScreen() || windowOpen() || $('#full') || $('#sheet .sheet') || !shouldOpenWindow()) return;
  const back = Date.now();
  stillHere();
  setTimeout(() => { if (lastNotice < back && !document.hidden) openWindow(); }, 250);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (S.me) stillHere(); return; }
  cameBack();
});
// iPhones do not always say the app is showing again, so listen for the other signs too
addEventListener('pageshow', cameBack);
addEventListener('focus', cameBack);
// Notes that the app is open, in case the phone closes it without a word. A phone waking the app can run this before
// it says the app is showing again, so look for a long absence first, or the note would hide it.
setInterval(() => { if (S.me && !document.hidden) { cameBack(); stillHere(); } }, 3000);

/* ---------- start-up ---------- */

function lookOnly(to) {
  const batch = to.batch.bind(to), add = outbox.add;
  to.batch = (ops) => (isPeek() ? onlyLooking() : batch(ops));
  outbox.add = (x) => (isPeek() ? onlyLooking() : add(x));
}
// The app opens from the copy kept on the phone. A new version is fetched whole in the background, for the next time it
// is opened; pulling down to reload waits for it, so that always brings the newest.
async function newest() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  await reg.update();
  const coming = reg.installing || reg.waiting;
  if (!coming) return;
  await new Promise((done) => { const look = () => { if (coming.state === 'activated' || coming.state === 'redundant') done(); }; coming.addEventListener('statechange', look); look(); });
}
// an app left open for days also looks for a new version now and then
let lookedAt = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || Date.now() - lookedAt < 3600000) return;
  lookedAt = Date.now();
  setTimeout(() => navigator.serviceWorker?.getRegistration().then((reg) => reg?.update()).catch(() => {}), 5000);
});
async function boot() {
  applyDaylight();
  setLang(recall('homeos-lang') || 'en');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  if (recall('homeos-window-ok') === '1') greet();
  if (demo) {
    const { demoStore } = await import('./store-demo.js');
    store = demoStore();
    lookOnly(store);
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
  lookOnly(store);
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
    if (first && atWall()) { keepAwake(); warmAzan(); }
    if (isScreen()) noWindow();
    else if (first) { remember('homeos-window-ok', '1'); greet(); }
    startData();
    schedule();
  }, () => showNotMember());
}

// Things saved before capitals were tidied, or typed on the big screen's keyboard, are shown with one.
const TIDY = { tasks: 'title', events: 'title', shopping: 'name', notes: 'text', members: 'name' };
const named = (list) => (list || []).map((x) => ({ ...x, name: L.cap(x.name) }));
function tidy(what, data) {
  const field = TIDY[what];
  if (field && data) return data.map((x) => ({ ...x, [field]: L.cap(x[field]) }));
  if (what === 'kidsCfg' && data) return { ...data, kids: named(data.kids), missions: named(data.missions), rewards: named(data.rewards) };
  if (what === 'dinner' && data) return { ...data, list: (data.list || []).map(L.cap) };
  return data;
}

// So an empty list is never shown as "nothing there" before it has arrived, or when it could not.
const MAIN = ['events', 'tasks', 'done', 'shopping', 'notes', 'meals'];
const got = new Set(), failed = new Set();
const emptyText = (names, otherwise) => t(names.some((n) => failed.has(n)) ? 'loadFailed' : names.every((n) => got.has(n)) ? otherwise : 'loading');
function startData() {
  const key = [S.user, S.me.role, S.me.money, S.today, S.inboxLimit].join('|');
  if (key === dataKey) return;
  stopData();
  dataKey = key;
  const listen = (name, spec, after) => {
    unsubs.push(store.watch(spec, (data, meta) => {
      got.add(name); failed.delete(name);
      S[name] = tidy(name, data); S.meta[name] = meta;
      after?.(data, meta);
      schedule();
    }, (err) => { console.error(name, err); if (MAIN.includes(name)) { failed.add(name); schedule(); } }));
  };
  listen('members', { col: 'members' }, (list) => {
    tellReminders();
    if (restored || !list.length || isPeek()) return;
    restored = true;
    outbox.resume(); // left over from when the app was closed
  });
  listen('events', { col: 'events', where: ['live', true] }, () => { tellReminders(); tellPhones(); });
  listen('inbox', { col: inboxCol(), order: 'at', limit: isScreen() ? 20 : S.inboxLimit });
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
  listen('dinner', { col: 'settings', id: 'dinner' }); // dishes from the old dinner wheel
  listen('houseCfg', { col: 'settings', id: 'house' }, tellSender);
  listen('tonightCfg', { col: 'settings', id: 'tonight' }, tellSender);
  listen('recipes', { col: 'recipes', where: ['live', true] });
  listen('meals', { col: 'meals', since: ['date', L.mondayOf(S.today)] });
  listen('faces', { col: 'faces' });
  if (atWall()) listen('photos', { col: 'photos' }, (list, meta) => { if (!meta.fromCache) tidyPhotos(list).catch(() => {}); });
  else if (photosWanted || isPeek()) listenPhotos();
  listen('kidsCfg', { col: 'settings', id: 'kids' });
  listen('colourCfg', { col: 'settings', id: 'colours' });
  // Home Info is for parents: other phones and the family screen never fetch it
  if (!isParent()) S.homeInfo = null;
  else listen('homeInfo', { col: 'settings', id: 'info' });
  listen('pushCfg', { col: 'settings', id: 'push' }, (cfg) => {
    refreshTimes(ctx);
    tellSender();
    tellReminders();
    if (!cfg?.url || refreshed || isScreen()) return;
    refreshed = true;
    push.refresh().catch((err) => console.error('notify', err));
  });
  listen('kidStats', { col: 'kidStats' });
  listen('stars', { col: 'stars', where: ['date', S.today] });
  listen('thanksIn', { col: 'thanks', where: [['to', S.user], ['seen', false]] });
  listen('thanksOut', { col: 'thanks', where: [['by', S.user], ['date', S.today]] });
  if (isAdmin() || S.me.role === 'helper') listenSalary(listen);
  else Object.assign(S, { salaries: [], salaryCfg: [], salaryLoans: [] });
  if (canMoney()) {
    listen('box', { col: 'cash', id: 'box' }, (box, meta) => {
      if (!box && !meta.fromCache && isAdmin()) act(actions.startBox());
      if (box && !meta.fromCache && !meta.hasPendingWrites) remember('homeos-synced', String(Date.now()));
    });
    listen('entries', { col: 'cashEntries', order: 'at', limit: 100 });
    listen('counts', { col: 'cashCounts', order: 'at', limit: 5 });
  } else {
    Object.assign(S, { box: null, entries: [], counts: [] });
    if (S.tab === 'money' && S.me.role !== 'helper') S.tab = 'today';
  }
}

// Admins see the salary record; the helper sees only her own.
function listenSalary(listen) {
  const own = S.me.role === 'helper';
  const denied = (err) => { console.error('salary', err); if (err.code === 'permission-denied') { S.salaryDenied = true; schedule(); } };
  S.salaryDenied = false;
  unsubs.push(store.watch(own ? { col: 'salaries', where: ['to', S.user] } : { col: 'salaries' }, (list, meta) => { S.salaries = list; S.meta.salaries = meta; schedule(); }, denied));
  unsubs.push(store.watch(own ? { col: 'salaryCfg', id: S.user } : { col: 'salaryCfg' }, (data) => { S.salaryCfg = [].concat(data || []); schedule(); }, denied));
  // on its own, so the salary record still works before the new rules are published
  S.loanDenied = false;
  unsubs.push(store.watch(own ? { col: 'salaryLoans', id: S.user } : { col: 'salaryLoans' }, (data) => { S.salaryLoans = [].concat(data || []); S.loanDenied = false; schedule(); },
    (err) => { console.error('loan', err); if (err.code === 'permission-denied') { S.loanDenied = true; schedule(); } }));
}

const idToken = () => auth.currentUser.getIdToken();
// the iPhone calendars follow the home one; only a list fresh from the server is sent
function tellPhones() {
  if (demo || !S.me || !auth?.currentUser || !S.meta.events || S.meta.events.fromCache) return;
  sendFeed(S.events, S.today, idToken);
}
setInterval(tellPhones, 60000);

async function calendarSheet() {
  const link = await feedLink(idToken);
  if (!link) return toast(t('feedFail'));
  openSheet(t('feedAdd'), `<div class="stack"><p class="muted">${t('feedHint')}</p>
    <a class="btn wide" href="${esc(link)}">${t('feedSubscribe')}</a></div>`);
}

// Phones only fetch the photo list once someone opens the photo page.
let photosWanted = false;
function listenPhotos() {
  photosWanted = true;
  unsubs.push(store.watch({ col: 'photos' }, (list) => { S.photos = list; schedule(); }, (err) => console.error('photos', err)));
}

function act(promise) {
  return promise.catch((err) => { console.error(err); toast(t('saveFailed')); });
}

// + steps aside while you read down a page, so it does not sit on what you are looking at
let lastScroll = 0;
$('#app').addEventListener('scroll', () => {
  const box = $('#app');
  const y = Math.max(0, Math.min(box.scrollTop, box.scrollHeight - box.clientHeight)); // ignore the iPhone's bounce
  if (Math.abs(y - lastScroll) < 6 && y) return;
  document.documentElement.classList.toggle('fabaway', y > lastScroll && y > 40);
  lastScroll = y;
}, { passive: true });

function newDayCheck() {
  const d = L.todayStr();
  if (d === S.today) return;
  S.today = d;
  if (S.me) { startData(); schedule(); }
}
setInterval(newDayCheck, 60000);
setInterval(() => { if (S.me) tellReminders(); }, 1800000);
setInterval(() => { if (S.me) refreshTimes(ctx); }, 1800000);
setInterval(() => onceBack(applyDaylight), 30000);
// a tapped notification opens the list of notifications
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data !== 'inbox' && e.data !== 'home') return;
  lastNotice = Date.now();
  closeWindow();
  if (!S.me || isScreen()) return;
  closeOverlay(); closeSheet();
  if (S.tab !== 'inbox') S.before = S.tab;
  S.tab = e.data === 'home' ? 'today' : 'inbox';
  schedule();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return outbox.flush();
  if (atWall()) keepAwake();
  onceBack(applyDaylight);
  onceBack(newDayCheck);
  navigator.clearAppBadge?.().catch(() => {});
});
// The family screen stays on, keeps its clock right, and tidies itself after a minute or two untouched.
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* the screen's own timer applies */ } }
setInterval(() => isScreen() && schedule(), 15000);
// the azan, bedtime and the photo frame are looked at more often, so they start on the minute
setInterval(() => {
  if (!isScreen() || !$('#page')) return;
  newDayCheck();
  if (atWall()) azanTick(ctx);
  const bed = !!bedNow(ctx);
  if (bed !== wasBed) { wasBed = bed; if (bed) { closeSheet(); closeOverlay(); } schedule(); }
  if (atWall()) saverTick(ctx, helpOn() || bed || !!$('#answer') || !!$('#sheet .sheet'));
}, 4000);
let wasBed = false;
let idle;
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => {
    clearTimeout(idle);
    if (isScreen()) wake(ctx);
    if (isScreen()) idle = setTimeout(() => { closeOverlay(); closeSheet(); resetPeriod(); resetMeals(); setPage(ctx, 'home'); }, 120000);
  }, true);
}
addEventListener('online', () => schedule());
addEventListener('offline', () => schedule());

/* ---------- full screens (sign in etc.) ---------- */

function screen(html) { $('#app').innerHTML = `<main class="solo">${html}</main>`; }
const logo = `<img class="logo" src="./icon-192.png" alt="" width="72" height="72"><h1>NUHomeOS</h1>`;

function showPicker() {
  reset();
  noWindow();
  screen(`${logo}<p class="muted">${t('sample')}</p><p>${t('pickWho')}</p>
    <button class="btn primary" data-act="demoAs" data-id="dad@demo">Dad · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="mum@demo">Mum · ${t('role_admin')}</button>
    <button class="btn" data-act="demoAs" data-id="helper@demo">${t('role_helper')}</button>
    <button class="btn" data-act="demoAs" data-id="screen@demo">${t('role_screen')}</button>`);
}

function showSignIn() {
  reset();
  noWindow();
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
  noWindow();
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
  meals: '<path d="M4 11h16a8 8 0 0 1-5 7.500V20H9v-1.500A8 8 0 0 1 4 11zM9 8c-1.200-1.500 1.200-2.500 0-4M14 8c-1.200-1.500 1.200-2.500 0-4"/>',
  wifi: '<path d="M2.5 9.5a14 14 0 0 1 19 0M5.8 13a9.2 9.2 0 0 1 12.4 0M9 16.4a4.6 4.6 0 0 1 6 0M12 19.5h.01"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[name]}</svg>`;

function buildShell() {
  closeOverlay();
  document.documentElement.classList.toggle('tv', isScreen());
  fitWall(isScreen());
  applyDaylight();
  if (isScreen()) { buildBig(ctx, demo, isPeek()); return schedule(); }
  $('#app').innerHTML = `
    ${demo ? `<div class="banner">${t('sample')}</div>` : ''}
    <header class="top">
      <div><p class="muted small" id="date"></p><h1 id="title"></h1></div>
      <div class="topright"><span class="pill" id="status" hidden></span>
      <button class="bell" data-act="homeInfo" id="homebtn" ${isParent() ? '' : 'hidden'} aria-label="${t('homeInfo')}">${svg('wifi')}</button>
      <button class="bell" data-act="tab" data-id="inbox" id="bell" aria-label="${t('inbox')}"></button>
      <button class="avatar" data-act="settings" id="avatar" aria-label="${t('settings')}"></button></div>
    </header>
    <main>
      <section id="scr-today">
        <div id="alerts"></div>
        <div id="weather"></div>
        <div id="prayers"></div>
        <div id="schedule"></div>
        <div id="dinnertoday"></div>
        <div class="sectionhead"><h2 id="taskhead">${t('tasks')}</h2><div class="seg" id="filter"></div></div>
        <div id="tasks"></div>
        <div id="notes"></div>
        <div id="countdowns"></div>
        <div id="funrow"></div>
      </section>
      <section id="scr-shopping">
        <form id="additem" class="addbar" autocomplete="off">
          <div class="addrow">
            <button type="button" class="browse" data-act="browseItems" aria-label="${t('pickOpen')}">${GRID}</button>
            <input name="item" autocapitalize="words" placeholder="${t('itemName')}" maxlength="80" enterkeyhint="done" aria-label="${t('itemName')}">
            <input name="qty" class="qty" placeholder="${t('qty')}" maxlength="40" aria-label="${t('qty')}">
            <button class="btn primary">${t('add')}</button>
          </div>
          <p class="muted small" id="goes" aria-live="polite"></p>
        </form>
        <div id="shopgo"></div>
        <div id="need"></div>
        <div id="staples"></div>
        <div id="boughtlist"></div>
      </section>
      <section id="scr-calendar" class="cal"></section>
      <section id="scr-meals"></section>
      <section id="scr-inbox"></section>
      <section id="scr-money">
        <div class="seg moneyseg" id="moneyseg" hidden></div>
        <div id="salary" hidden></div>
        <div id="balance"></div>
        <div class="tiles row" id="moneyactions"></div>
        <div id="moneyalerts"></div>
        <div id="history"></div>
      </section>
    </main>
    <button class="fab" data-act="plus" aria-label="${t('plus')}">＋</button>
    <nav class="tabs" id="tabs"><div class="tabrow"></div><div class="tablit" aria-hidden="true"></div></nav>`;
  $('#additem').addEventListener('submit', submitItem);
  // the amount box appears once there is something to give an amount to
  $('#additem').addEventListener('input', (e) => e.currentTarget.classList.toggle('typing', !!(e.currentTarget.item.value || e.currentTarget.qty.value)));
  $('#additem input[name=item]').addEventListener('input', (e) => {
    const name = e.target.value.trim();
    $('#goes').innerHTML = name.length > 1 ? itemIcon(name, guessCat(name)) + ' ' + esc(t('goesTo', { cat: t(guessCat(name)) })) : '';
  });
  schedule();
}

// Coming back to the front, the page as it was is shown first. Whatever changed meanwhile is drawn a moment later,
// so nothing stands between the tap and the first picture.
let away = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; if (away && !isScreen()) return; render(); repaintQuick(); });
}
const back = new Set();
const onceBack = (fn) => { if (away) back.add(fn); else fn(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { away = true; return; }
  const go = () => { if (!away || document.hidden) return; away = false; const jobs = [...back]; back.clear(); jobs.forEach((fn) => fn()); if (S.me) schedule(); };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(go, 30)));
  setTimeout(go, 500);
});

function render() {
  if (!S.me) return;
  paintOverlay();
  if (isScreen()) {
    if (!$('#page')) return;
    // never redraw a button while someone is holding it down
    if ($('.holding')) return setTimeout(schedule, 400);
    renderBig(ctx);
    return status();
  }
  if (!$('#tabs')) return;
  watchHelp(ctx);
  if ($('#full.sos')) closeWindow(); // a call for help comes before anything pretty
  $('#date').textContent = fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#title').textContent = titleOf(S.tab);
  if (S.tab !== 'inbox') fresh.clear();
  if (clearedAt) clearNotices();
  const face = S.faces.find((x) => x.id === S.user)?.img, photo = String(face || '').startsWith('data:image/');
  $('#avatar').textContent = photo ? '' : S.me.name.slice(0, 1).toUpperCase();
  $('#avatar').style.backgroundImage = photo ? `url(${face})` : '';
  status();
  const tabs = ['today', 'shopping', 'calendar', 'meals', ...(canMoney() || S.me.role === 'helper' ? ['money'] : [])];
  const unread = S.tab === 'inbox' ? 0 : S.inbox.filter((x) => !x.seen).length;
  // The bar is there twice: dark lettering, and over it the green highlight with the same lettering in white. Only the
  // part under the highlight shows, so a word is always the right colour, even halfway through a swipe.
  const row = $('#tabs .tabrow'), lit = $('#tabs .tablit'), inside = (k) => `${svg(k)}<span>${t(k)}</span>`;
  row.innerHTML = tabs.map((k) => `<button data-act="tab" data-id="${k}" class="${S.tab === k ? 'on' : ''}" ${S.tab === k ? 'aria-current="page"' : ''}>${inside(k)}</button>`).join('');
  const white = tabs.map((k) => `<span class="tabcopy">${inside(k)}</span>`).join('');
  if (lit.drawn !== white) { lit.innerHTML = white; lit.drawn = white; }
  $('#homebtn').hidden = S.me.role === 'helper';
  $('#bell').innerHTML = svg('bell') + (unread ? `<b class="dot" role="img" aria-label="${unread}"></b>` : '');
  $('#bell').classList.toggle('on', S.tab === 'inbox');
  // a page being swiped into view stays on show
  for (const k of ['today', 'shopping', 'calendar', 'meals', 'inbox', 'money']) $('#scr-' + k).hidden = S.tab !== k && !$('#scr-' + k).dataset.peek;
  paintTab(S.tab);
  if (!document.documentElement.classList.contains('swiping')) placePill();
}

const titleOf = (tab) => (tab === 'today' ? t('hello', { name: L.shortName(S.me.name) }) : tab === 'calendar' ? calTitle(ctx) : t(tab));
function paintTab(tab) {
  if (tab === 'today') renderToday();
  else if (tab === 'shopping') renderShopping();
  else if (tab === 'calendar') paintCalendar(ctx, $('#scr-calendar'));
  else if (tab === 'meals') paintMeals(ctx, $('#scr-meals'));
  else if (tab === 'inbox') renderInbox();
  else renderMoney();
  // the add button is for the house lists; on the salary page it only covers things up
  $('.fab').hidden = S.tab !== 'today' && S.tab !== 'calendar'; // the other pages have their own ways to add
}

function status() {
  if (!$('#status')) return;
  const pending = Object.values(S.meta).some((m) => m.hasPendingWrites);
  const pill = $('#status');
  pill.hidden = navigator.onLine && !pending;
  pill.textContent = navigator.onLine ? t('syncing') : t('offline');
}

/* ---------- notifications ---------- */

// a message from the family screen carries the child's name in its title
const NOBODY = ['Someone', 'Seseorang'];
const fromName = (n) => {
  const child = member(n.from)?.role === 'screen' && !/NUHomeOS$/.test(n.title) ? n.title.split(' ').slice(1).join(' ') : '';
  return child && !NOBODY.includes(child) ? child + ' · ' + nameOf(n.from) : nameOf(n.from);
};
const noticeText = (body = '') => {
  const [first, ...rest] = body.split(' ');
  return rest.length && iconFor(first) ? `<i class="em">${first}</i>${say(rest.join(' '))}` : say(body);
};
// only a screenful is loaded at a time, so older ones arrive as these go: keep going until none from before the press are left
function clearNotices() {
  const old = S.inbox.filter((n) => n.at && n.at <= clearedAt && !dropping.has(n.id));
  if (!old.length) return;
  old.forEach((n) => dropping.add(n.id));
  actions.dropNotices(old).catch((err) => { console.error('notice', err); clearedAt = 0; dropping.clear(); });
}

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
    (S.inbox.length ? '<button type="button" class="link clearall" id="clearall">' + t('clearAll') + '</button>' : '') +
    (days.map((d) => `<h3>${esc(dayLabel(d.day))}</h3><ul class="pills">${d.rows.map((n) => `<li class="pillrow notice ${fresh.has(n.id) ? 'new' : 'p-none'}" data-nid="${esc(n.id)}">
      <span class="pic">${esc((n.title || '').split(' ')[0])}</span><div class="main"><span class="title">${noticeText(n.body)}</span>${replyRow(ctx, n)}<span class="sub">${facts([...fromName(n).split(' · '), n.at ? fmtTime(n.at) : ''])}</span></div></li>`).join('')}</ul>`).join('')
    || `<p class="card muted">${t('noNotices')}</p>`) +
    (S.inbox.length >= S.inboxLimit ? `<button class="btn wide" data-act="olderNotices">${t('showMore')}</button>` : '');
  const all = $('#clearall');
  if (all) all.onclick = () => { if (armed(all)) { clearedAt = Date.now(); clearNotices(); } };
}

/* ---------- today ---------- */

function alertCard(text, action, id, label, note = '') {
  return `<div class="card alert"><span class="words"><b>${say(text)}</b>${note ? `<small>${say(note)}</small>` : ''}</span>${action ? `<button class="btn small primary" data-act="${action}" data-id="${esc(id)}">${esc(label)}</button>` : ''}</div>`;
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
  if (S.me.role === 'helper') alerts += canMoney() ? topupAlerts() : '';
  if (isAdmin()) {
    const owed = L.owedEntries(S.entries, S.members);
    for (const who of new Set(owed.map((e) => e.by))) {
      const sum = -owed.filter((e) => e.by === who).reduce((a, e) => a + e.sen, 0);
      alerts += alertCard(t('owe', { name: nameOf(who), amount: L.fmtRM(sum) }), 'pettyOpen', '', t('repay'));
    }
    alerts += countAlert();
  }
  $('#alerts').innerHTML = (failed.size ? alertCard(t('loadFailed'), '', '', '') : '') + alerts + lowAlert();
  $('#prayers').innerHTML = strip(ctx);
  renderSchedule();
  $('#dinnertoday').innerHTML = got.has('meals') && (mealOn(ctx, S.today, 'dinner') || L.minuteOfDay(new Date()) < 21 * 60 + 30) ? dinnerCard(ctx, false) : '';
  // from five in the afternoon tonight's dinner comes before the schedule
  const evening = L.minuteOfDay(new Date()) >= 17 * 60;
  if (evening !== ($('#dinnertoday').nextElementSibling?.id === 'schedule')) {
    if (evening) $('#schedule').before($('#dinnertoday'));
    else $('#schedule').after($('#dinnertoday'));
  }

  const notes = [...S.notes].sort((a, b) => b.at - a.at).slice(0, 5);
  $('#notes').innerHTML = notes.map((n) => `<div class="pillrow p-sand noterow"><span class="pic">📌</span><${isParent() || n.by === S.user ? `button type="button" data-act="editNote" data-id="${esc(n.id)}"` : 'div'} class="main"><span class="title">${say(n.text)}</span><span class="sub">${facts([nameOf(n.by), fmtDate(L.dayOf(n.at))])}</span></${isParent() || n.by === S.user ? 'button' : 'div'}>
      ${isParent() || n.by === S.user ? `<button class="iconbtn" data-act="hideNote" data-id="${esc(n.id)}" aria-label="${t('remove')}">×</button>` : ''}</div>`).join('');

  const filter = S.filter || 'mine';
  // children's routines have their own tab, so an unfinished one never sits among the tasks
  const routineKids = ctx.people().filter((p) => forKid(p.id) && (({ now, anytime }) => now.length + anytime.length)(routineRows(ctx, p.id.slice(4))));
  const routinesTab = filter === 'routines' && routineKids.length > 0;
  $('#filter').innerHTML = [['mine', t('mine')], ['all', t('everyone')], ...(routineKids.length ? [['routines', t('tabRoutines')]] : [])].map(([k, label]) =>
    `<button data-act="filter" data-id="${k}" class="${filter === k ? 'on' : ''}" aria-pressed="${filter === k}">${label}</button>`).join('');
  const { due, later } = L.tasksForToday(S.tasks, S.done, S.today);
  const routineOf = (id) => (forKid(id) ? routineRows(ctx, id.slice(4)) : { part: '', now: [], anytime: [] });
  const thanked = new Set(S.thanksOut.map((x) => x.id));
  const show = (r) => filter === 'all' || r.task.who === S.user;
  const row = (r, future) => {
    const tk = r.task;
    const allowed = (!future || r.early) && (isParent() || tk.who === '' || tk.who === S.user || forKid(tk.who));
    const sub = [tk.who ? nameOf(tk.who) : t('anyone'),
      tk.repeat === 'daily' ? t('daily') : tk.repeat === 'weekly' ? t('weekly') : '',
      tk.repeat === 'monthly' ? t('monthly') : '',
      (tk.repeat === 'monthly' || tk.repeat === 'none') && r.date ? fmtDate(r.date) : '',
      r.done && r.by ? byWhom('doneBy', r.by) : ''].filter(Boolean);
    return `<li class="pillrow ${tk.who ? shade(ctx, tk.who) : 'p-none'} ${r.done ? 'done' : ''}">
      <span class="pic">${taskPic(tk.title)}</span>
      <button class="check" data-act="toggleTask" data-id="${esc(tk.id)}" aria-pressed="${r.done}" aria-label="${esc(tk.title)}" ${allowed ? '' : 'disabled'}></button>
      <${isParent() ? `button type="button" data-act="editTask" data-id="${esc(tk.id)}"` : 'div'} class="main"><span class="title">${say(tk.title)}</span><span class="sub">${facts(sub, r.overdue ? t('overdue') : '')}</span></${isParent() ? 'button' : 'div'}>
      ${r.done && r.by && r.by !== S.user && member(r.by) && member(r.by).role !== 'screen'
        ? `<button class="iconbtn heart" data-act="thank" data-id="${esc(tk.id)}" aria-pressed="${thanked.has(thankId(tk.id))}" aria-label="${t('sayThanks')}">${thanked.has(thankId(tk.id)) ? '❤️' : '♡'}</button>` : ''}
      ${isParent() ? `<button class="iconbtn" data-act="taskMenu" data-id="${esc(tk.id)}" aria-label="${t('remove')}">⋯</button>` : ''}</li>`;
  };
  const visible = due.filter(show);
  const upcoming = routinesTab ? [] : later.filter(show);
  const stepRow = (kid, m) => `<li class="pillrow ${shade(ctx, kid)} ${m.done ? 'done' : ''}"><span class="pic">${esc(m.pic)}</span>
    <button class="check" data-act="toggleStar" data-id="${esc(kid.slice(4) + '|' + m.id)}" aria-pressed="${m.done}" aria-label="${esc(m.name)}"></button>
    <div class="main"><span class="title">${say(m.name)}</span><span class="sub"><i class="em">⭐</i>1</span></div></li>`;
  const list = (rows) => (rows ? `<ul class="pills">${rows}</ul>` : '');
  // a child's steps for this time of day, then everything for any time
  const childList = (id) => {
    const routine = routineOf(id);
    const first = routine.now.map((m) => stepRow(id, m)).join('');
    const any = routine.anytime.map((m) => stepRow(id, m)).join('');
    return (first ? `<h3>${t('pd_' + routine.part)}</h3>` + list(first) : '') + (any ? (first ? `<h3>${t('anytime')}</h3>` : '') + list(any) : '');
  };
  let today = '';
  if (routinesTab) today = routineKids.map((p) => `<div class="kidhead">${initial(ctx, p.id)}<b>${esc(L.shortName(p.name))}</b></div>${childList(p.id)}`).join('');
  else today = list(visible.map((r) => row(r)).join(''));
  $('#tasks').innerHTML = (today || `<p class="card muted">${emptyText(['tasks', 'done'], 'noTasks')}</p>`) +
    (upcoming.length ? `<h3>${t('comingUp')}</h3><ul class="pills">${upcoming.slice(0, 10).map((r) => row(r, true)).join('')}</ul>` : '');
  $('#funrow').innerHTML = `<div class="tiles row">
    <button class="tile" data-act="kids"><span class="pic">⭐</span><span>${t('stars')}</span></button>
    ${isAdmin() ? `<button class="tile" data-act="tonight"><span class="pic">🌙</span><span>${t('tonight')}</span></button>` : ''}
    <button class="tile" data-act="photos"><span class="pic">🖼️</span><span>${t('photoFrame')}</span></button></div>`;
}
// What is on today, and the next thing after it when the day is quiet.
function renderSchedule() {
  $('#weather').innerHTML = weatherChip();
  $('#countdowns').innerHTML = countdownRow(ctx);
  const twin = dinnerEvent(ctx)?.id; // its time is on the dinner card below
  const today = L.eventsOn(S.events, S.today).filter((e) => e.id !== twin).sort((a, b) => Number(!a.time) - Number(!b.time));
  const later = today.length < 2 ? L.upcoming(S.events, S.today, 1440, { most: 6 }).filter((x) => x.day > S.today)[0] : null;
  const rows = holidayRows(S.today) + today.map((e) => eventRow(ctx, e, S.today)).join('');
  const when = later && (later.day === L.addDays(S.today, 1) ? t('tomorrow') : fmtDate(later.day, { weekday: 'long', day: 'numeric', month: 'short' }));
  $('#schedule').innerHTML = `<div class="sectionhead"><h2>${t('schedule')}</h2><button class="link" data-act="calendar">${t('calendar')}</button></div>
    ${rows || (twin ? '' : `<p class="card muted">${emptyText(['events'], 'nothingToday')}</p>`)}${later ? `<h3>${esc(rows ? when : t('nextOn', { day: when }))}</h3>${eventRow(ctx, later.e, later.day)}` : ''}`;
}
const thankId = (taskId) => taskId + '_' + S.today + '_' + S.user;

/* ---------- shopping ---------- */

// What was just added, with the chance to ask someone to buy it.
const onList = (name) => S.shopping.find((i) => !i.gone && i.status === 'need' && i.name.toLowerCase() === L.cap(name).toLowerCase());
function offerAsk(name, tries = 15) {
  if (onList(name)) return toast(t('addedItem', { name: L.cap(name) }), () => itemSheet(onList(name)), t('askSomeone'));
  if (tries) setTimeout(() => offerAsk(name, tries - 1), 100);
}
function itemRow(i) {
  const bought = i.status === 'bought';
  return `<li class="pillrow lined ${aisleShade(i)} ${bought ? 'done' : ''}"><span class="pic">${itemIcon(i.name, i.cat)}</span>
    <button class="check" data-act="toggleItem" data-id="${esc(i.id)}" aria-pressed="${bought}" aria-label="${esc(i.name)}"></button>
    <button class="main" data-act="editItem" data-id="${esc(i.id)}"><span class="title">${say(i.name + (i.qty ? ', ' + i.qty : ''))}</span>
      <span class="sub">${facts([bought ? byWhom('boughtBy', i.boughtBy) : i.who ? (i.who === S.user ? t('meToBuy') : t('toBuy', { name: L.shortName(nameOf(i.who)) })) : why(ctx, i)], i.urgent && !bought ? t('needToday') : '')}</span></button>
    ${bought ? '' : i.who ? initial(ctx, i.who) : `<span class="askpill" aria-hidden="true">${t('askShort')}</span>`}</li>`;
}

function renderShopping() {
  const items = [...S.shopping].sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || a.name.localeCompare(b.name));
  $('#staples').innerHTML = `<h3>${t('usuals')}</h3><div role="group" aria-label="${t('usuals')}">${usualTiles(!S.shopping.some((i) => i.staple))}</div>`;
  const need = items.filter((i) => !i.gone && i.status === 'need');
  $('#shopgo').innerHTML = need.length ? `<button class="btn primary wide" data-act="goShopping">${lineIcon('Groceries')}${t('goShopping')}</button>` : '';
  $('#need').innerHTML = need.length ? byAisle(need).map(([c, group]) => `<h3 class="aisle">${aisleIcon(c)}${t(c)}</h3><ul class="pills">${group.map(itemRow).join('')}</ul>`).join('') : `<p class="card muted">${emptyText(['shopping'], 'listEmpty')}</p>`;
  const got = items.filter((i) => !i.gone && i.status === 'bought');
  $('#boughtlist').innerHTML = got.length ? `<div class="sectionhead"><h3>${t('bought')}</h3><button class="link" data-act="clearBought">${t('clearBought')}</button></div><ul class="pills">${got.map(itemRow).join('')}</ul>` : '';
}

// The things bought often, as big buttons. Before there are any, offer common ones.
function usualTiles(hint = true) {
  const usual = S.shopping.filter((i) => i.staple).sort((a, b) => a.name.localeCompare(b.name));
  const tile = (name, cat, on, action, id) => `<button type="button" class="tile ${on ? 'on' : ''}" data-act="${action}" data-id="${esc(id)}" aria-pressed="${on}">
    <span class="pic">${itemIcon(name, cat)}</span><span>${esc(name)}</span></button>`;
  const have = new Set(usual.map((i) => itemPic(i.name, i.cat)));
  const starters = Array.from({ length: 9 }, (_, i) => t('sug_' + (i + 1)))
    .filter((n) => !have.has(itemPic(n, guessCat(n)))).slice(0, Math.max(0, 9 - Math.max(usual.length, 3)));
  return `${hint ? `<p class="muted small">${t(usual.length ? 'usualsHint' : 'usualsStart')}</p>` : ''}
    <div class="tiles">${usual.map((i) => tile(i.name, i.cat, !i.gone && i.status === 'need', 'usual', i.id)).join('')}
    ${starters.map((n) => tile(n, guessCat(n), false, 'newUsual', n)).join('')}
    <button type="button" class="tile add" data-act="addUsual"><span class="pic"><svg class="li" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span><span>${t('addUsual')}</span></button></div>`;
}

// Adds by name, reusing an earlier item of the same name. Returns false if it is already on the list.
function addByName(typed, qty = '', staple = false, cat = null) {
  const name = L.cap(typed);
  const same = S.shopping.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (same && !same.gone && same.status === 'need') {
    if (staple && !same.staple) act(actions.editItem(same, { ...same, staple: true }));
    toast(t('alreadyOn'));
    return false;
  }
  if (same) {
    act(actions.addAgain(same, qty, null, staple));
  } else {
    const id = store.newId('shopping');
    act(actions.addItem({ id, name, qty, cat: cat || guessCat(name), staple }));
  }
  return true;
}

// Quick add from the + button or the family screen: tap a usual, or type.
function quickBuy() {
  const s = openSheet(t('pBuy'), `<form class="addrow" autocomplete="off"><input name="item" autocapitalize="words" maxlength="80" placeholder="${t('itemName')}" aria-label="${t('itemName')}" enterkeyhint="done">
    <button class="btn primary">${t('add')}</button></form><p class="muted small" id="added" aria-live="polite"></p><div id="quick">${usualTiles()}</div>`);
  s.dataset.quick = '1';
  const said = (name) => { const p = $('#added', s); if (p) p.textContent = t('addedItem', { name }); };
  if (!isScreen()) $('#quick', s).insertAdjacentHTML('beforebegin', `<button type="button" class="btn wide" data-act="browseItems">${GRID}${t('pickOpen')}</button>`);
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
  if (addByName(name, qty)) offerAsk(name);
  f.item.value = ''; f.qty.value = '';
  f.classList.remove('typing');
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
  // the picture of the thing bought, when its name gives it away
  const bought = e.note && itemPic(e.note, e.cat);
  const pic = e.kind === 'expense' ? (bought && bought !== '🛒' ? bought : SPEND_PIC[e.cat] || '🧾') : { topup: '💵', repay: '🤝', adjust: '🪙' }[e.kind] || '↩️';
  const day = e.date === S.today ? t('today') : e.date === L.addDays(S.today, -1) ? t('yesterday') : fmtDate(e.date);
  return `<li class="${off ? 'off cut' : e.kind === 'reversal' ? 'off' : ''}"><button class="record" data-act="entry" data-id="${esc(e.id)}"><span class="pic">${pic}</span>
      <span class="main"><span class="title">${say(e.note || (e.cat ? t(e.cat) : t('kind_' + e.kind)))}</span>
      <span class="sub">${facts([day, e.kind !== 'expense' && (e.note || e.cat) ? t('kind_' + e.kind) : '', e.hasReceipt ? t('withReceipt') : ''])}${badges ? `<span class="tags">${badges}</span>` : ''}</span></span>
      ${initial(ctx, e.by)}<span class="amt ${e.sen > 0 ? 'plus' : ''}">${e.sen > 0 ? '+' : ''}${L.fmtRM(e.sen)}</span></button></li>`;
}

// Petty cash and salary share the Money tab, each with its own space.
let salaryPaint = null;
function renderMoney() {
  const petty = canMoney();
  const salary = S.me.role === 'helper' || (isAdmin() && S.members.some((m) => m.role === 'helper'));
  const view = salary && (!petty || S.moneyView === 'salary') ? 'salary' : 'petty';
  const seg = $('#moneyseg');
  seg.hidden = !(petty && salary);
  seg.innerHTML = [['petty', t('salPetty')], ['salary', t('salTitle')]].map(([k, label]) =>
    `<button data-act="moneyView" data-id="${k}" class="${view === k ? 'on' : ''}" aria-pressed="${view === k}">${label}</button>`).join('');
  for (const id of ['#balance', '#moneyactions', '#moneyalerts', '#history']) $(id).hidden = view !== 'petty';
  $('#salary').hidden = view !== 'salary';
  if (view === 'salary') return (salaryPaint ||= salaryView(ctx))($('#salary'));
  const synced = Number(recall('homeos-synced'));
  const flags = L.entryFlags(S.entries);
  const month = S.today.slice(0, 7);
  const spent = -S.entries.filter((e) => e.kind === 'expense' && !flags.reversed.has(e.id) && e.date.startsWith(month)).reduce((a, e) => a + e.sen, 0);
  const whole = S.entries.length < 100 || L.dayOf(S.entries[S.entries.length - 1].at) < month + '-01';
  const low = `<small>${t('lowAlert')}</small><b>${lowLimit() ? t('below', { amount: L.fmtRM(lowLimit()) }) : t('off')}</b>`;
  $('#balance').innerHTML = S.box ? `<div class="card balance"><p>${t('inTheBox')}</p><p class="big">${L.fmtRM(S.box.balanceSen)}</p>
      <div class="facts2">${whole ? `<span><small>${t('spentShort')}</small><b>${L.fmtRM(spent)}</b></span>` : ''}${isAdmin() ? `<button data-act="lowSet">${low}</button>` : `<span>${low}</span>`}</div></div>` : `<p class="card muted">${t('noBox')}</p>`;
  const tile = (act, pic, label) => `<button class="tile" data-act="${act}"><span class="pic">${pic}</span><span>${t(label)}</span></button>`;
  $('#moneyactions').innerHTML = S.box ? tile('spend', '🧾', 'addExpense') + (S.me.role !== 'adult' ? tile('count', '🪙', 'countCash') : '') + (isAdmin() ? tile('topup', '💵', 'topup') : '') : '';
  let alerts = S.me.role === 'helper' ? topupAlerts() : '';
  if (isAdmin()) {
    alerts += L.owedEntries(S.entries, S.members).map((e) => alertCard(t('owe', { name: nameOf(e.by), amount: L.fmtRM(-e.sen) }), 'repayAsk', e.id, t('repay'), e.note)).join('');
  }
  $('#moneyalerts').innerHTML = lowAlert() + alerts + countAlert();
  const past = `<div class="sectionhead"><h2>${t('history')}</h2>${isAdmin() ? `<button class="link" data-act="export">${t('exportShort')}</button>` : ''}</div>` +
    (S.entries.length ? `<ul class="records">${S.entries.map((e) => entryRow(e, flags)).join('')}</ul>` : `<p class="card muted">${t('noHistory')}</p>`) +
    (demo || !S.box ? '' : `<p class="muted small synced">${S.meta.box?.hasPendingWrites || !synced ? t('notSynced') : t('lastSynced', { time: fmtDate(L.dayOf(synced)) + ', ' + fmtTime(synced) })}</p>`);
  // left alone when nothing changed: a button redrawn under a finger loses the tap
  const list = $('#history');
  if (list.drawn !== past) { list.innerHTML = past; list.drawn = past; }
}

/* ---------- sheets and toasts ---------- */

function noteSheet(note) {
  const s = openSheet(t(note ? 'editNote' : 'addNote'), `<form class="stack"><textarea name="text" rows="3" maxlength="300" required aria-label="${t('note')}">${esc(note?.text || '')}</textarea><button class="btn primary">${t('save')}</button></form>`);
  $('textarea', s).focus();
  onSubmit(s, (f) => {
    const v = f.text.value.trim();
    if (!v) return;
    if (!note) postNote(v);
    else if (L.cap(v) !== note.text) act(actions.editNote(note, L.cap(v)));
    closeSheet();
  });
}
function postNote(typed) {
  const text = L.cap(typed);
  act(actions.addNote(text));
  tell(everyone(), '📝', 'n_note', { name: S.me.name, text });
}

function taskSheet(date, task) {
  const days = Array.from({ length: 7 }, (_, i) => [String(i), new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + i)))]);
  const bills = [1, 2, 3, 4].map((i) => t('tpl_' + i));
  // on Today under Mine, a new task starts with you
  const people = L.household(S.members, kids()), showing = S.tab === 'today' && !isScreen() ? (!S.filter || S.filter === 'mine' ? S.user : S.filter) : '';
  const forWhom = task ? task.who || '' : people.some((m) => m.id === showing) ? showing : null; // null: nothing is picked yet
  date = task?.date || date;
  const s = openSheet(t(task ? 'editTask' : 'addTask'), `<form class="stack">
    ${task ? '' : `<p class="label">${t('quickBills')}</p><div class="chips">${bills.map((b) => `<button type="button" class="chip add" data-bill="${esc(b)}"><i class="em">${taskPic(b)}</i>${esc(b)}</button>`).join('')}</div>`}
    <label>${t('whatTask')}<input name="title" autocapitalize="words" maxlength="120" required value="${esc(task?.title || '')}"></label>
    <p class="label">${t('who')}</p>${choice('who', [['', t('anyone')], ...L.household(S.members, kids()).map((m) => [m.id, m.name])], forWhom)}
    ${isParent() ? `<button type="button" class="link center" id="addkid"><i class="em">＋</i>${t('addChild')}</button>
      <div class="kidrow" id="kidrow" hidden><input id="kidname" autocapitalize="words" autocomplete="off" maxlength="40" placeholder="${t('kidNameHint')}" aria-label="${t('kidNameHint')}" enterkeyhint="done"><button type="button" class="btn" id="kidyes">${t('add')}</button><button type="button" class="link" id="kidno">${t('cancel')}</button></div>` : ''}
    <p class="label">${t('repeat')}</p>${choice('repeat', [['none', t('once')], ['daily', t('daily')], ['weekly', t('weekly')], ['monthly', t('monthly')]], task?.repeat || 'none')}
    <label id="whenMonth" hidden>${t('dayOfMonth')}<input name="mday" inputmode="numeric" maxlength="2" value="${(task?.repeat === 'monthly' && task.day) || Number((date || S.today).slice(8))}"></label>
    <div id="whenDay" hidden><p class="label">${t('day')}</p>${choice('day', days, String(task?.repeat === 'weekly' ? task.day : L.weekday(date || S.today)))}</div>
    <label id="whenDate">${t('date')}<input name="date" type="date" value="${date || S.today}"></label>
    <button class="btn primary">${t('save')}</button>
    ${!task && isParent() ? `<button type="button" class="link center" id="several">${t('bulkAdd')}</button>` : ''}</form>`);
  if ($('#several', s)) $('#several', s).onclick = () => severalSheet();
  const showWhen = (repeat) => {
    $('#whenDay').hidden = repeat !== 'weekly';
    $('#whenDate').hidden = repeat !== 'none';
    $('#whenMonth').hidden = repeat !== 'monthly';
  };
  // a child is added right here, so the task being written is never lost
  if ($('#addkid', s)) {
    const name = $('#kidname', s);
    const ask = (open) => { $('#kidrow', s).hidden = !open; $('#addkid', s).hidden = open; name.value = ''; if (open) name.focus(); };
    const add = () => {
      const typed = name.value.trim();
      if (!typed) return name.focus();
      const kid = addKid(ctx, typed);
      if (!kid) return;
      const id = 'kid:' + kid;
      if (![...s.querySelectorAll('input[name=who]')].some((x) => x.value === id)) {
        const box = document.createElement('div');
        box.innerHTML = choice('who', [[id, kids().find((k) => k.id === id)?.name || L.cap(typed)]], '');
        $('input[name=who]', s).closest('.chips').append(box.querySelector('label'));
      }
      [...s.querySelectorAll('input[name=who]')].find((x) => x.value === id).checked = true;
      syncChips(s);
      ask(false);
    };
    $('#addkid', s).onclick = () => ask(true);
    $('#kidno', s).onclick = () => ask(false);
    $('#kidyes', s).onclick = add;
    name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') { e.stopPropagation(); ask(false); } };
  }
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
  if (task) showWhen(task.repeat);
  onSubmit(s, (f) => {
    const title = L.cap(f.title.value);
    if (!title) return;
    if (!s.querySelector('input[name=who]:checked')) return toast(t('needWho')); // a person, or Anyone, chosen on purpose
    const day = f.repeat.value === 'monthly' ? Math.min(31, Math.max(1, parseInt(f.mday.value, 10) || 1)) : Number(f.day.value);
    const id = task?.id || store.newId('tasks');
    const v = { id, title, who: f.who.value, repeat: f.repeat.value, day, date: f.date.value || S.today };
    act(task ? actions.editTask(task, v) : actions.addTask(v));
    // someone new to the task is told about it, and whoever it was taken from is not
    if (task && task.who !== v.who) outbox.drop(id);
    if ((!task || task.who !== v.who) && canHear(member(v.who))) outbox.add({ to: v.who, kind: 'task', id, name: title });
    closeSheet();
  });
}

// Add Several: paste a list, see what it was taken to mean, then add it all with one tap.
function severalSheet(text = '') {
  const s = openSheet(t('bulkAdd'), `<form class="stack"><textarea name="list" rows="9" required autocapitalize="off" placeholder="${t('bulkEg')}" aria-label="${t('bulkAdd')}">${esc(text)}</textarea>
    <p class="muted small">${t('bulkHint')}</p><button class="btn primary">${t('bulkCheck')}</button></form>`);
  onSubmit(s, (f) => severalCheck(f.list.value));
}
function severalCheck(text) {
  const people = L.household(S.members, kids());
  const list = readList(text, { people, me: S.user, today: S.today, tasks: S.tasks });
  const steps = list.steps.map((x) => ({ ...x, before: stepNames(ctx, x.when) })).filter((x) => x.before), good = list.tasks.filter((x) => !x.bad && !x.have);
  const day = (n) => new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + n)));
  const when = (x) => (x.repeat === 'daily' ? t('daily') : x.repeat === 'weekly' ? t('weekly') + ', ' + day(x.day) : x.repeat === 'monthly' ? t('monthly') + ', ' + x.day : ctx.fmtDate(x.date));
  const about = (x) => (x.bad === 'who' ? t('bulkWho', { name: x.asked || '?' }) : x.bad ? t('bulkWhen') : (people.find((p) => p.id === x.who)?.name || t('anyone')) + ' · ' + (x.have ? t('bulkHave') : when(x)));
  const n = good.length + steps.length;
  const s = openSheet(t('bulkAdd'), `${list.tasks.length ? `<ul class="card list bulk">${list.tasks.map((x) => `<li class="row ${x.bad ? 'bad' : x.have ? 'have' : ''}"><div class="main"><span class="title">${say(L.cap(x.title))}</span><span class="sub">${esc(about(x))}</span></div></li>`).join('')}</ul>` : ''}
    ${steps.map((x) => `<div class="card"><p><b>${t('stars')}: ${t('pd_' + x.when)}</b></p><p>${esc(x.names.join(', '))}</p>${x.before.length ? `<p class="muted small">${esc(t('bulkInstead', { list: x.before.join(', ') }))}</p>` : ''}</div>`).join('')}
    ${n ? `<button class="btn primary wide" id="addall">${t('bulkGo')}</button>` : `<p class="muted">${t('bulkNone')}</p>`}<button class="btn light wide" id="again">${t('bulkBack')}</button>`);
  $('#again', s).onclick = () => severalSheet(text);
  if (n) $('#addall', s).onclick = () => {
    closeSheet();
    for (const x of good) {
      const id = store.newId('tasks'), title = L.cap(x.title);
      act(actions.addTask({ id, title, who: x.who, repeat: x.repeat, day: x.day, date: x.date }));
      if (canHear(member(x.who))) outbox.add({ to: x.who, kind: 'task', id, name: title });
    }
    if (steps.length) saveSteps(ctx, steps);
  };
}

// Tapping an item: who should buy it, and is it needed today. Its name and amount are one tap further.
function itemSheet(item) {
  if (!item) return;
  if (item.status === 'bought') return itemEdit(item);
  const people = L.household(S.members, []), asked = people.some((m) => m.id === item.who) ? item.who : '';
  let who = asked, urgent = !!item.urgent;
  const others = names(people.filter(canHear).map((m) => L.shortName(m.name)));
  const s = openSheet(item.name, `<div class="stack"><p class="label">${t('askBuy')}</p>
      <div class="gowho ask">${people.map((m) => `<button type="button" class="tile ${shade(ctx, m.id)}" data-ask="${esc(m.id)}">${initial(ctx, m.id, 'mid')}<span>${esc(L.shortName(m.name))}</span></button>`).join('')}</div>
      <p class="muted askhint" aria-live="polite"></p>
      <button type="button" class="switchrow p-peach" role="switch" id="urgent"><span class="words"><b>${t('needToday')}</b><small>${say(t('alerts', { names: others }))}</small></span><span class="knob"><i></i></span></button>
      <button type="button" class="btn primary" id="ok"></button>
      <button type="button" class="link center" id="edit">${t('editItem')}</button></div>`,
    `<span class="pic">${itemIcon(item.name, item.cat)}</span><div><h2>${say(item.name + (item.qty ? ', ' + item.qty : ''))}</h2><p>${say(why(ctx, item))}</p></div>`);
  const paint = () => {
    const m = member(who), name = m && L.shortName(m.name);
    s.querySelectorAll('[data-ask]').forEach((b) => { b.classList.toggle('on', b.dataset.ask === who); b.setAttribute('aria-pressed', b.dataset.ask === who); });
    $('.askhint', s).innerHTML = say(!who ? t('askNobody') : who === S.user ? t('askMe') : who === asked ? t('askDone', { name }) : t('askOnly', { name }));
    $('#urgent', s).setAttribute('aria-checked', urgent);
    $('#urgent .knob', s).classList.toggle('on', urgent);
    $('#ok', s).textContent = who && who !== asked && who !== S.user ? t('ask', { name }) : who === asked && urgent === !!item.urgent ? t('shopDone') : t('save');
  };
  s.querySelectorAll('[data-ask]').forEach((b) => { b.onclick = () => { who = who === b.dataset.ask ? '' : b.dataset.ask; paint(); }; });
  $('#urgent', s).onclick = () => { urgent = !urgent; paint(); };
  $('#edit', s).onclick = () => itemEdit(byId(S.shopping, item.id) || item);
  $('#ok', s).onclick = () => {
    const now = byId(S.shopping, item.id) || item;
    if (who !== asked || urgent !== !!item.urgent) act(actions.editItem(now, { ...now, who, urgent }));
    if (urgent && !item.urgent) tell(everyone(), '🛒', 'n_urgent', { name: S.me.name, items: item.name });
    if (who !== asked) {
      outbox.drop(item.id);
      if (canHear(member(who))) { outbox.add({ to: who, kind: 'buy', id: item.id, name: item.name }); toast(t('askDone', { name: L.shortName(member(who).name) })); }
    }
    closeSheet();
  };
  paint();
}

function itemEdit(item) {
  const s = openSheet(t('editItem'), `<form class="stack">
    <label>${t('name')}<input name="item" autocapitalize="words" maxlength="80" value="${esc(item.name)}" required></label>
    <label>${t('qty')}<input name="qty" maxlength="40" value="${esc(item.qty)}"></label>
    <p class="label">${t('category')}</p>${choice('cat', SHOP_CATS.map((c) => [c, t(c)]), item.cat)}
    <label class="switch"><input type="checkbox" name="staple" ${item.staple ? 'checked' : ''}> ${t('regular')}</label>
    <button class="btn primary">${t('save')}</button>
    <button class="btn danger" type="button" id="del">${t('remove')}</button></form>`);
  onSubmit(s, (f) => {
    const name = L.cap(f.item.value);
    if (!name) return;
    act(actions.editItem(item, { name, qty: f.qty.value.trim(), cat: f.cat.value, staple: f.staple.checked, who: item.who, urgent: item.urgent }));
    closeSheet();
  });
  $('#del', s).onclick = () => {
    act(actions.removeItem(item));
    outbox.drop(item.id);
    closeSheet();
    toast(item.name + ' ×', () => act(actions.restoreItem(item)));
  };
}

// A smaller copy of a photo: { img, w, h }. `limit` is the longest the saved text may be.
async function shrink(file, most = 1280, limit = 300000) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let max = most, quality = most > 1500 ? 0.8 : 0.65, out = '';
    for (let i = 0; i < 9; i++) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', quality);
      if (out.length < limit) return { img: out, w: c.width, h: c.height };
      max = Math.round(max * 0.85);
      quality = Math.max(0.4, quality - 0.07);
    }
    throw new Error('photo too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The middle of a picture as a small square, for lists and faces.
async function thumb(src, size) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
  c.width = c.height = size;
  // faces sit a little above the middle of an upright photo
  c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * (img.naturalHeight > img.naturalWidth ? 0.35 : 0.5), side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.75);
}

const photoInput = (label = t('receiptAdd'), big = '') => `<label class="btn filebtn ${big}"><input type="file" accept="image/*" name="photo"><span><i class="em">📷</i>${label}</span></label><img class="preview" alt="${t('receipt')}" hidden>`;

function spendSheet() {
  let img = null, busy = null;
  const s = openSheet(t('recordSpend'), `<form class="stack" novalidate>
    ${photoInput(t('snap'), 'snap')}
    <label>${t('amount')}<input name="amount" class="amount" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
    <p class="label">${t('category')}</p>${choice('cat', SPEND_CATS.map((c) => [c, t(c), SPEND_PIC[c]]), 'groceries')}
    <label>${t('note')}<input name="note" maxlength="200"></label>
    <p class="label">${t('paidFrom')}</p>${choice('own', [['', t('fromBox')], ['1', t('ownMoney')]], '')}
    <label>${t('date')}<input name="date" type="date" value="${S.today}" max="${S.today}"></label>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>`);
  $('input[type=file]', s).addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    busy = shrink(file).then(({ img: data }) => {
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
      if (file) shrink(file).then(({ img }) => { act(actions.addReceipt(e, img)); closeSheet(); toast(t('saved')); }).catch(() => toast(t('receiptBad')));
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

// The sheet opens at the first tap, whatever the connection is like. Up to 99 records are already on the phone;
// with more than that the rest are asked for, and if they do not come in time, what is here is offered instead.
async function exportSheet() {
  const s = openSheet(t('export'), `<div class="stack" id="exportbox"><p class="muted">${t('loading')}</p></div>`), box = $('#exportbox', s);
  let rows = S.entries, part = false;
  if (rows.length >= 100) {
    try { rows = await Promise.race([store.all('cashEntries'), new Promise((_, no) => setTimeout(() => no(new Error('export: too slow')), 12000))]); }
    catch (err) { console.error(err); rows = S.entries; part = true; }
  }
  if (!box.isConnected) return; // closed while waiting
  if (!rows.length) { box.innerHTML = `<p class="muted">${t('noHistory')}</p>`; return; }
  const text = L.toCSV(rows, S.members), file = new File(['\ufeff' + text], `petty-cash-${S.today}.csv`, { type: 'text/csv' });
  box.innerHTML = `<p><b>${t(rows.length === 1 ? 'exportOne' : 'exportMany', { n: rows.length })}</b><br><span class="muted small">${esc(file.name)}</span></p>
    ${part ? `<p class="muted small">${t('exportPart')}</p>` : ''}
    <button class="btn primary wide" id="savefile">${t('saveFile')}</button>
    <div class="stack" id="exportcopy" hidden><p class="muted small">${t('exportBlocked')}</p><button class="btn wide" id="copyfile">${t('copy')}</button></div>`;
  $('#savefile', s).onclick = async () => {
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (err) {
      if (err.name === 'AbortError') return; // they closed the share sheet themselves
      console.error('export', err);
      $('#exportcopy', s).hidden = false;
    }
  };
  $('#copyfile', s).onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast(t('copied')); } catch { toast(t('copyFailed')); }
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

// The version number sits unseen beside the name until that spot is tapped three times.
let versionShown = false;
function hiddenVersion() {
  const spot = $('#appver');
  let taps = 0, last = 0;
  spot.onclick = () => {
    const now = Date.now();
    taps = now - last < 800 ? taps + 1 : 1;
    last = now;
    if (taps < 3) return;
    versionShown = true;
    spot.classList.add('shown');
  };
}

// Settings is a short list of groups, each closed until wanted. A repaint keeps open what was open.
const openGroups = new Set();
const group = (id, name, body, value = '') => `<details class="setgroup" data-group="${id}" ${openGroups.has(id) ? 'open' : ''}><summary><span class="name">${name}</span><span class="muted small" id="val-${id}">${esc(value)}</span></summary><div class="stack">${body}</div></details>`;

function settingsSheet() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const langs = `<div class="chips">${LANGS.map(([k, label]) => `<button class="chip ${getLang() === k ? 'on' : ''}" data-act="lang" data-id="${k}">${label}</button>`).join('')}</div>`;
  const people = isAdmin() ? `<ul class="card list">${S.members.map((m) => `<li class="row"><button class="main" data-act="person" data-id="${esc(m.id)}"><span class="title">${esc(m.name)}</span><span class="sub">${t(S.owner && m.id === S.user ? 'role_super' : 'role_' + m.role)} · ${esc(m.id)}</span></button></li>`).join('')}</ul>
    <button class="btn wide" data-act="person" data-id=""><i class="em">＋</i>${t('addPerson')}</button>` : '';
  const looks = isScreen() ? '' : `<p class="label">${t('facePhotos')}</p><div class="faces">${(isParent() ? ctx.people() : [S.me]).map((p) => `<label class="face"><input type="file" accept="image/*" data-face="${esc(p.id)}">${initial(ctx, p.id, 'big')}<span>${esc(L.shortName(p.name))}</span></label>`).join('')}</div><p class="muted small">${t('faceHint')}</p>
    ${isParent() ? `<p class="label">${t('colours')}</p><div id="colourpick"></div>` : ''}`;
  const house = isAdmin() ? `<button class="btn" data-act="house">${t('usualTimes')}</button>` : '';
  const admin = `${isParent() ? `<button class="btn" data-act="kidsSetup">${t('manage')}</button>` : ''}
    ${isParent() && !isPeek() ? `<button class="btn" data-act="peek">${t('peek')}</button>` : ''}
    ${S.owner ? `<button class="btn" data-act="log">${t('activityLog')}</button>${isScreen() ? '' : `<button class="btn" data-act="usage">${t('usage')}</button><div id="senderbox"></div>`}` : ''}`;
  openSheet(t('settings'), `<div class="whoami"><p><b>${esc(S.me.name)}</b> · ${t('role_' + S.me.role)}<br><span class="muted small">${esc(S.user)}</span></p>
    <button type="button" id="appver" class="appver muted small ${versionShown ? 'shown' : ''}">v${VERSION}</button></div>
    <div class="setlist">${isScreen() ? '' : group('notif', t('notif'), `<div id="notif" class="stack"></div>${house}`)}
    ${group('lang', t('language'), langs, LANGS.find(([k]) => k === getLang())?.[1])}
    ${people ? group('family', t('family'), people, String(S.members.length)) : ''}
    ${looks ? group('looks', t(isParent() ? 'setLooks' : 'facePhotos'), looks) : ''}
    ${isScreen() ? '' : group('window', t('winPage'), `<p class="muted small">${t('winHint')}</p><div class="chips">${['on', 'off'].map((k) => `<button class="chip ${windowOn() === (k === 'on') ? 'on' : ''}" data-act="windowSet" data-id="${k}">${t(k === 'on' ? 'winOn' : 'winOff')}</button>`).join('')}</div><button class="btn" data-act="windowNow">${t('winNow')}</button>`, t(windowOn() ? 'winOn' : 'winOff'))}
    ${feedOn() && !demo && !isScreen() && isParent() ? group('calendar', t('calendar'), `<button class="btn" data-act="addToCalendar">${t('feedAdd')}</button>`) : ''}
    ${admin.trim() ? group('admin', t('setAdmin'), admin) : ''}</div>
    <button class="btn wide gap" data-act="signOut">${t(demo ? 'switchPerson' : 'signOut')}</button>
    ${demo ? `<button class="btn danger wide" data-act="resetSample">${t('resetSample')}</button>` : ''}
    ${standalone ? '' : `<p class="muted small center">${t('install')}</p>`}`);
  document.querySelectorAll('#sheet .setgroup').forEach((d) => {
    d.ontoggle = () => { openGroups[d.open ? 'add' : 'delete'](d.dataset.group); };
  });
  document.querySelectorAll('#sheet [data-face]').forEach((i) => {
    i.onchange = async () => {
      if (!i.files[0]) return;
      try {
        const img = await thumb((await shrink(i.files[0], 700)).img, 200);
        act(actions.setFace(i.dataset.face, img));
        S.faces = [...S.faces.filter((x) => x.id !== i.dataset.face), { id: i.dataset.face, img }];
        schedule(); settingsSheet(); toast(t('saved'));
      } catch (err) { console.error(err); toast(t('receiptBad')); }
    };
  });
  hiddenVersion();
  paintColours();
  if (!isScreen()) notifSection();
}
// Choosing a colour someone else has swaps the two, so no two people ever look the same.
function paintColours() {
  const box = $('#colourpick');
  if (!box) return;
  const map = colours();
  box.innerHTML = ctx.people().map((p) => `<div class="colourline">${initial(ctx, p.id)}<span class="nm">${esc(p.name)}</span><span class="swatches">${L.COLOURS.map((c) => `<button type="button" class="swatch p-${c} ${map[p.id] === c ? 'on' : ''}" data-p="${esc(p.id)}" data-c="${c}" aria-label="${esc(p.name)}: ${c}" aria-pressed="${map[p.id] === c}"></button>`).join('')}</span></div>`).join('');
  box.querySelectorAll('.swatch').forEach((b) => {
    b.onclick = () => {
      const { p, c } = b.dataset, next = { ...map };
      const other = Object.keys(next).find((id) => next[id] === c && id !== p);
      if (other) next[other] = next[p];
      next[p] = c;
      S.colourCfg = { people: next };
      act(actions.setColours(next));
      paintColours(); schedule();
    };
  });
}

async function notifSection() {
  const show = (html) => { const box = $('#notif'); if (box) box.innerHTML = html; return box; };
  const value = (text) => { const v = $('#val-notif'); if (v) v.textContent = text; };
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
    off: `<button class="btn primary" id="on"><i class="em">🔔</i>${t('notifOn')}</button>`,
    on: `<p class="small">${t('notifIsOn')}</p><label class="switch"><input type="checkbox" id="solat" ${recall('homeos-solat-off') === '1' ? '' : 'checked'}><span><b>${t('prayerAlerts')}</b></span></label><button class="btn" id="test">${t('notifTest')}</button><button class="btn" id="off">${t('notifOff')}</button>`,
  }[state];
  const box = show(body + (problem ? `<p class="error">${esc(problem)}</p>` : ''));
  if (!box) return;
  value(state === 'on' || state === 'off' || state === 'blocked' ? t(state === 'on' ? 'on' : 'off') : '');
  // the sender's address is set once, so it lives with the other rarely used things
  const senderbox = $('#senderbox');
  if (senderbox) senderbox.innerHTML = sender;
  const fail = (err) => { console.error(err); toast(t('notifFail', { why: err.message })); };
  const on = $('#on', box), off = $('#off', box), test = $('#test', box), form = $('#sender');
  if (on) on.onclick = () => push.enable().then(notifSection, fail);
  const solat = $('#solat', box);
  if (solat) solat.onchange = () => { remember('homeos-solat-off', solat.checked ? null : '1'); push.refresh().then(() => toast(t('saved')), fail); };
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
    <label class="switch" id="mayphotos"><input type="checkbox" name="photos" ${person?.photos ? 'checked' : ''}> ${t('mayPhotos')}</label>
    <label class="switch"><input type="checkbox" name="active" ${person && !person.active ? '' : 'checked'}> ${t('activeAccount')}</label></div>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button></form>${person && S.owner ? `
    <form class="stack pwform" id="pw" novalidate>
      <label>${t('newPassword')}<input name="pw" type="password" autocomplete="new-password" autocapitalize="off" maxlength="128"></label>
      <label class="switch"><input type="checkbox" id="pwshow"> ${t('showPassword')}</label>
      <p class="error" role="alert"></p>
      <button class="btn"><i class="em">🔑</i>${t('setPassword')}</button>
      <button class="link" type="button" id="pwmail">${t('resetLink')}</button></form>` : ''}`);
  // parents can always add photos, and the big screen never can, so this is only a question for a helper
  const showPhotos = () => { $('#mayphotos', s).hidden = $('form', s).elements.role.value !== 'helper'; };
  $('form', s).addEventListener('change', showPhotos);
  showPhotos();
  if (person && S.owner) passwordForm($('#pw', s), person);
  onSubmit(s, (f) => {
    const email = f.email.value.trim().toLowerCase();
    const name = f.who.value.trim();
    if (!/^[^@\s/]+@[^@\s/]+$/.test(email) || !name) { $('.error', s).textContent = `${t('email')} + ${t('name')}`; return; }
    act(actions.saveMember(email, {
      name, role: f.role.value, lang: person?.lang || 'en',
      money: f.role.value !== 'screen' && (f.role.value === 'admin' || f.money.checked), active: f.active.checked,
      photos: f.role.value === 'helper' && f.photos.checked,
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
  tab: (id) => {
    if (id === 'inbox' && S.tab === 'inbox') id = S.before || 'today'; // the bell again closes it
    else if (id === 'inbox') S.before = S.tab;
    if (id === 'calendar' && S.tab !== 'inbox') resetCalendar(S.today); // coming back keeps the day you were on
    S.tab = id; $('#app').scrollTop = 0; schedule();
  },
  calendar: () => (isScreen() ? setPage(ctx, 'calendar') : handlers.tab('calendar')),
  newEvent: () => eventSheet(ctx, null, isScreen() || S.tab === 'calendar' ? pickedDay(ctx) : S.today),
  olderNotices: () => { S.inboxLimit += 100; startData(); },
  // tapping a person shows just their tasks; tapping again shows everyone
  filter: (id) => { S.filter = id; schedule(); },
  close: () => closeSheet(),
  homeInfo: () => { if (isParent()) openHome(ctx); },
  settings: () => { versionShown = false; openGroups.clear(); settingsSheet(); },
  turn: () => turnScreen(),
  addNote: () => noteSheet(),
  plus: () => {
    if (S.tab === 'calendar') return handlers.newEvent(); // there is only one thing to add to a calendar
    const tile = (act_, pic, label) => `<button class="tile" data-act="${act_}"><span class="pic">${pic}</span><span>${label}</span></button>`;
    openSheet(t('plusTitle'), `<div class="tiles three">${tile('newEvent', '📅', t('fEvent'))}${isParent() ? tile('addTask', '✅', t('fTask')) : ''}${tile('addNote', '📝', t('fNote'))}
      ${tile('pBuy', '🛒', t('fBuy'))}${canMoney() && S.box ? tile('spend', '💵', t('fSpent')) : ''}${tile('magic', '✨', t('magic'))}</div>`);
  },
  pBuy: () => quickBuy(),
  browseItems: () => {
    closeSheet();
    openPicker({ add: (name, qty, cat) => addByName(name, qty, false, cat), onList: (name) => !!onList(name) });
  },
  usual: (id) => {
    const i = byId(S.shopping, id);
    if (!i.gone && i.status === 'need') {
      outbox.drop(i.id); act(actions.unlist(i));
      toast(t('removedItem', { name: i.name }), () => act(actions.addAgain(i)));
    } else { act(actions.addAgain(i)); offerAsk(i.name); }
  },
  newUsual: (name) => { if (addByName(name, '', true)) offerAsk(name); },
  addUsual: () => {
    const s = openSheet(t('addUsual'), `<form class="stack" autocomplete="off"><label>${t('name')}<input name="item" autocapitalize="words" maxlength="80" required></label><button class="btn primary">${t('save')}</button></form>`);
    $('input', s).focus();
    onSubmit(s, (f) => { const v = f.item.value.trim(); if (!v) return; addByName(v, '', true); closeSheet(); });
  },
  // On a phone: tell the others, then show the list. On the family screen: ask who is going first.
  goShopping: () => {
    const last = Number(recall('homeos-told')) || 0;
    const say = (id) => {
      if (isPeek()) return onlyLooking();
      if (Date.now() - last < 1800000 && !isScreen()) return; // once is enough for one trip
      remember('homeos-told', String(Date.now()));
      tell(S.members.filter((m) => m.id !== id), '🛒', 'n_shopping', { name: nameOf(id) });
      toast(t('shopTold'));
    };
    if (!isScreen()) { say(S.user); return openShop(ctx); }
    const s = openSheet(t('whoGoing'), `<div class="gowho">${L.household(S.members, []).map((m) => `<button class="tile ${shade(ctx, m.id)}" data-go="${esc(m.id)}">${initial(ctx, m.id, 'big')}<span>${esc(m.name)}</span></button>`).join('')}</div>`);
    s.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { say(b.dataset.go); closeSheet(); }; });
  },
  page: (id) => setPage(ctx, id),
  holiday: (both) => { const [day, i] = both.split('|'); openHoliday(ctx, day, Number(i)); },
  event: (both) => { const [id, day] = both.split('|'); openEvent(ctx, id, day); },
  wallNotes: () => openSheet(t('notes'), `${[...S.notes].sort((a, b) => b.at - a.at).map((n) => `<div class="card">${esc(n.text)}<p class="muted small">${esc(nameOf(n.by))} · ${fmtDate(L.dayOf(n.at))}</p></div>`).join('')}<button class="btn primary wide" data-act="addNote"><i class="em">＋</i>${t('addNote')}</button>`),
  reply: (both) => reply(ctx, both),
  replyOpen: (id) => openReplies(ctx, id),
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
  prayers: () => prayersSheet(ctx),
  testAzan: () => { closeSheet(); testAzan(ctx); },
  tonight: () => tonightSheet(ctx),
  house: () => houseSheet(ctx),
  photos: () => { closeSheet(); if (!photosWanted && !isScreen()) listenPhotos(); openPhotos(ctx); },
  showPhotos: () => {
    closeSheet();
    if (!S.photos.length) return toast(t('photosFromPhone'));
    setTimeout(() => { startNow(); saverTick(ctx, false); }, 400);
  },
  magic: () => { closeSheet(); openMagic(ctx); },
  weather: () => openWeather(),
  meal: (id) => mealSheet(ctx, id),
  planDinner: () => planSheet(ctx, S.today, 'dinner'),
  planWeek: () => openWeek(ctx),
  recipes: () => recipesSheet(ctx),
  kids: () => (isScreen() ? setPage(ctx, 'stars') : openKids(ctx)),
  kidsSetup: () => kidsSheet(ctx),
  lowSet: () => amountSheet(t('change'), t('lowAsk'), (sen) => { act(actions.setLow(sen)); toast(t('saved')); }),
  editNote: (id) => noteSheet(byId(S.notes, id)),
  editTask: (id) => taskSheet(null, byId(S.tasks, id)),
  hideNote: (id) => act(actions.hideNote(byId(S.notes, id))),
  addTask: () => taskSheet(),
  taskMenu: (id) => {
    const task = byId(S.tasks, id);
    const s = openSheet(task.title, `<div class="stack"><button class="btn primary wide" id="edit">${t('editTask')}</button><button class="btn danger wide" id="del">${t('remove')}</button></div>`);
    $('#edit', s).onclick = () => taskSheet(null, task);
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
  toggleStar: (key) => toggleStar(ctx, ...key.split('|')),
  toggleItem: (id) => {
    const item = byId(S.shopping, id);
    const buy = item.status !== 'bought';
    act(actions.setBought(item, buy));
    if (buy) outbox.drop(item.id);
    if (buy) toast('✓ ' + item.name, () => act(actions.setBought(item, false)));
  },
  editItem: (id) => itemSheet(byId(S.shopping, id)),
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
  usage: () => usageSheet(ctx),
  pettyOpen: () => { S.tab = 'money'; S.moneyView = 'petty'; schedule(); },
  moneyView: (id) => { S.moneyView = id; schedule(); },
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
  windowSet: (id) => { remember('homeos-window', id); settingsSheet(); },
  windowNow: () => { closeSheet(); openWindow({ play: true }); },
  peek: () => { outbox.flush(); try { sessionStorage.setItem('homeos-peek', '1'); } catch { return; } setTimeout(() => location.reload(), 500); },
  peekEnd: () => { try { sessionStorage.removeItem('homeos-peek'); } catch { /* nothing kept */ } location.reload(); },
  demoAs: (id) => { remember('homeos-demo-user', id); signedIn(id); },
  forgot: async () => {
    const email = $('#signin input[name=email]').value.trim();
    if (!email) return $('#signin input[name=email]').focus();
    try { await fb.sendPasswordResetEmail(auth, email); } catch (err) { console.error(err.code || err); }
    $('#err').textContent = t('resetSent');
  },
  addToCalendar: () => calendarSheet(),
  signOut: async () => {
    forgetFeed();
    closeSheet();
    outbox.flush();
    if (atWall()) await forgetPhotos();
    if (demo) { remember('homeos-demo-user', null); return showPicker(); }
    // a signed-out phone should stop getting this person's notifications
    await Promise.race([push.disable(), new Promise((done) => setTimeout(done, 3000))]).catch(() => {});
    fb.signOut(auth);
  },
  resetSample: () => { remember('homeos-demo-v2', null); remember('homeos-demo-user', null); location.reload(); },
};

document.addEventListener('click', (e) => {
  const ev = e.target.closest('#schedule [data-ev]');
  if (ev) return openEvent(ctx, ev.dataset.ev, ev.dataset.on);
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) handlers[el.dataset.act]?.(el.dataset.id);
});

// What the other screens (shop mode, missions, dinner wheel, family screen) need from here.
const ctx = {
  S, isParent, canMoney, nameOf, fmtDate, fmtTime, act, armed, saveEvent, removeEvent, saveOccurrence, removeOccurrence, colours, family, toast,
  // notifications list and phone, the list alone, or the phone alone
  deliver: (messages) => deliver(messages),
  keep: (messages) => actions.keepNotices(messages).catch((err) => console.error('notice', err)),
  ring: (messages) => { if (push.ready()) push.send(messages).catch((err) => console.error('notify', err)); },
  removeNotice: (n) => act(actions.dropNotices([n])),
  seen: (list) => actions.seenNotices(list).catch((err) => console.error('notice', err)),
  usuals: () => usualTiles(false),
  people: () => L.household(S.members, kids()),
  addTask: (date) => taskSheet(date),
  canAddTask: () => isParent() || isScreen(),
  actions: () => actions,
  repaint: () => schedule(),
  spend: () => spendSheet(),
  note: (text) => postNote(text),
  canTell: () => push.ready(),
  tell, demo, byWhom, isAdmin, isScreen, isPeek, onlyLooking, kids, house, tonight, shrink, thumb, tellSender, addEvents,
  face: (id) => S.faces.find((x) => x.id === id)?.img || '',
  dayOf: L.dayOf,
  newId: (col) => store.newId(col),
  getDoc: (col, id) => store.get(col, id),
  senderUrl: () => (demo ? '' : S.pushCfg?.url || ''),
  setTonight: (v) => setTonight(ctx, v),
  saveHouse: (v) => { S.houseCfg = { ...house(), ...v }; const { id, ...h } = S.houseCfg; act(actions.setHouse(h)); tellSender(); schedule(); },
  houseSheet: () => houseSheet(ctx),
  clockRange: (from, to) => fmtClock(from) + ' – ' + fmtClock(to),
  // reading letters and recipes happens on the sender, which only answers people in this house
  canImport: () => !isScreen() && push.ready(),
  askSender: (path, body) => push.call(path, body, false),
  readRecipe: (done) => readRecipe(ctx, done),
};

// Keep bottom sheets above the iPhone keyboard.
if (window.visualViewport) {
  const lift = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px');
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
}

initSwipe(ctx);
initPull(() => outbox.flush(), newest);
initTimers();
const lookOutside = () => { if (S.me && !document.hidden) onceBack(weatherNow); };
const weatherNow = () => refreshWeather(() => schedule());
setInterval(lookOutside, 60000);
document.addEventListener('visibilitychange', lookOutside);
setTimeout(lookOutside, 1500);
initTabSwipe(() => !!S.me, {
  peek(tab) {
    const page = $('#scr-' + tab);
    page.dataset.peek = '1';
    page.hidden = false;
    if (tab === 'calendar') resetCalendar(S.today);
    paintTab(tab);
    return titleOf(tab);
  },
  drop(tab) {
    const page = $('#scr-' + tab);
    delete page.dataset.peek;
    page.hidden = S.tab !== tab;
  },
  go: (tab) => handlers.tab(tab),
});

// A start that fails is usually a passing hiccup just after an update or on a weak signal, and loading the page
// again clears it. It is tried once by itself; if that fails too, say so and show what went wrong.
const retried = (v) => {
  try {
    if (v === undefined) return !!sessionStorage.getItem('homeos-retry');
    if (v) sessionStorage.setItem('homeos-retry', '1'); else sessionStorage.removeItem('homeos-retry');
    return true;
  } catch { return v === undefined; } // nothing can be kept: never reload in a loop
};
boot().then(() => retried(false)).catch((err) => {
  console.error(err);
  // a mended version, if there is one, is fetched first: the saved copy would only fail the same way
  const again = (ms) => Promise.all([new Promise((done) => setTimeout(done, ms)), Promise.race([newest().catch(() => {}), new Promise((done) => setTimeout(done, 6000))])]).then(() => location.reload());
  if (!retried() && retried(true)) return again(800);
  retried(false);
  closeWindow();
  screen(`${logo}<p>${t('startFailed')}</p><button class="btn primary" id="startagain">${t('tryAgain')}</button><p class="muted small">${esc(String(err?.message || err).slice(0, 160))}</p>`);
  $('#startagain').onclick = () => again(0);
});
