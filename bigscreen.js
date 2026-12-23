// The family screen (LG Swing): a calm board readable across the room, with big touch targets.
// Money never appears here, because anyone in the house can see and touch it.
import { t, locale } from './i18n.js';
import { $, esc, remember, recall } from './ui.js';
import * as L from './logic.js';
import { itemPic, taskPic } from './pictures.js';
import { houseCard } from './fun.js';
import { SHOP_CATS } from './actions.js';
import { whatsOn } from './calendar.js';

// Some screens pivot on their stand but their browser never turns the page, so the app can turn itself.
// Each tap goes: normal, turned one way, turned the other way. The screen remembers the choice.
const TURNS = ['', 'cw', 'ccw'];
function applyTurn(turn) {
  const c = document.documentElement.classList;
  c.toggle('turned', !!turn);
  c.toggle('turn-cw', turn === 'cw');
  c.toggle('turn-ccw', turn === 'ccw');
}
export function turnScreen() {
  const next = TURNS[(TURNS.indexOf(recall('homeos-turn') || '') + 1) % TURNS.length];
  remember('homeos-turn', next || null);
  applyTurn(next);
}

export function buildBig(demo) {
  applyTurn(recall('homeos-turn') || '');
  $('#app').innerHTML = `<div class="board">
    ${demo ? `<div class="banner">${t('sample')}</div>` : ''}
    <header class="boardtop"><div class="clock" id="clock"></div><div><p class="boarddate" id="date"></p><span class="pill" id="status" hidden></span></div>
      <button class="btn turnbtn" data-act="turn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9M18 2.5v4h-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>${t('turnScreen')}</button>
      <button class="iconbtn" data-act="settings" aria-label="${t('settings')}">⚙︎</button></header>
    <button type="button" class="onstrip" id="bon" data-act="calendar" hidden></button>
    <div class="boardcols">
    <section class="col" aria-label="${t('tasks')}"><h2>✅ ${t('tasks')}</h2><div id="btasks"></div></section>
    <section class="col" aria-label="${t('shopping')}"><h2>🛒 ${t('shopping')}</h2><div id="bshop"></div></section>
    <section class="col" aria-label="${t('notes')}"><h2>📌 ${t('notes')}</h2><div id="bnotes"></div><div id="bhouse"></div><div id="bkids"></div></section></div>
    <footer class="boardbar">
      <button class="btn" data-act="addTask">✅ ${t('addTask')}</button>
      <button class="btn primary" data-act="pBuy">🛒 ${t('pBuy')}</button>
      <button class="btn" data-act="addNote">📝 ${t('pNote')}</button>
      <button class="btn" data-act="calendar">📅 ${t('calendar')}</button>
      <button class="btn" data-act="kids">⭐ ${t('stars')}</button>
      <button class="btn" data-act="dinner">🎡 ${t('dinner')}</button>
    </footer></div>`;
}

export function renderBig(app) {
  const S = app.S;
  const now = new Date();
  $('#clock').textContent = new Intl.DateTimeFormat(locale(), { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' }).format(now);
  $('#date').textContent = app.fmtDate(S.today, { weekday: 'long', day: 'numeric', month: 'long' });

  const on = whatsOn(app);
  $('#bon').hidden = !on;
  $('#bon').innerHTML = on;

  const { due, later } = L.tasksForToday(S.tasks, S.done, S.today);
  $('#btasks').innerHTML = (due.length ? due.map((r) => `<button class="shoprow ${r.done ? 'got' : ''}" data-act="toggleTask" data-id="${esc(r.task.id)}" aria-pressed="${r.done}">
      <span class="pic">${taskPic(r.task.title)}</span><span class="title">${esc(r.task.title)}<span class="sub">${r.overdue ? `<b class="late">${t('overdue')}</b> · ` : ''}${esc(r.task.who ? app.nameOf(r.task.who) : t('anyone'))}</span></span><span class="tick">${r.done ? '✓' : ''}</span></button>`).join('')
    : `<p class="card muted">${t('noTasks')}</p>`) +
    (later.length ? `<h3>${t('comingUp')}</h3><ul class="card list">${later.slice(0, 4).map((r) => `<li class="row"><div class="main"><span class="title">${taskPic(r.task.title)} ${esc(r.task.title)}</span></div><span class="amt">${app.fmtDate(r.date)}</span></li>`).join('')}</ul>` : '');

  const items = S.shopping.filter((i) => !i.gone).sort((a, b) => Number(a.status === 'bought') - Number(b.status === 'bought') || SHOP_CATS.indexOf(a.cat) - SHOP_CATS.indexOf(b.cat) || a.name.localeCompare(b.name));
  $('#bshop').innerHTML = items.length ? items.map((i) => `<button class="shoprow ${i.status === 'bought' ? 'got' : ''}" data-act="toggleItem" data-id="${esc(i.id)}" aria-pressed="${i.status === 'bought'}">
      <span class="pic">${itemPic(i.name, i.cat)}</span><span class="title">${esc(i.name)}${i.qty ? ` <em>${esc(i.qty)}</em>` : ''}${i.who ? `<span class="sub">${esc(t('forWho', { name: app.nameOf(i.who) }))}</span>` : ''}</span><span class="tick">${i.status === 'bought' ? '✓' : ''}</span></button>`).join('')
    : `<p class="card muted">${t('listEmpty')}</p>`;

  $('#bhouse').innerHTML = due.length ? houseCard(due.filter((r) => r.done).length, due.length) : '';
  const notes = [...S.notes].sort((a, b) => b.at - a.at).slice(0, 4);
  $('#bnotes').innerHTML = notes.length ? `<div class="card">${notes.map((n) => `<div class="note"><div><p>${esc(n.text)}</p><p class="muted small">${esc(app.nameOf(n.by))} · ${app.fmtDate(L.dayOf(n.at))}</p></div></div>`).join('')}</div>`
    : `<p class="card muted">${t('noNotes')}</p>`;
  const kids = S.kidsCfg?.kids || [];
  $('#bkids').innerHTML = kids.map((kid) => {
    const p = L.kidProgress(S.kidStats.find((x) => x.id === kid.id));
    return `<button class="card kidcard" data-act="kids"><b>${esc(kid.name)}</b><span>⭐ ${p.stars} · ${t('level', { n: p.level })}</span>
      <span class="track"><span class="rocket" style="left:${p.step * 8.5}%">🚀</span><span class="moon">🌙</span></span></button>`;
  }).join('');
}
