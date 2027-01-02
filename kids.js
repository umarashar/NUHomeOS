// Star missions for the children: picture tiles, a rocket, levels, badges and rewards.
// Children have no login; they play on a parent's (or the helper's) phone.
import { t } from './i18n.js';
import { $, esc, say, openOverlay, closeOverlay, openSheet, toast, confetti, armed, choice } from './ui.js';
import { kidProgress, BADGES, shortName, cap, PERIODS, periodOf, periodNow, minuteOfDay } from './logic.js';
import { taskPic } from './pictures.js';
import { initial, shade } from './people.js';
import { hold } from './ping.js';
import { fmtClock } from './calendar.js';
import { withSteps } from './bulk.js';

const uid = () => Math.random().toString(36).slice(2, 10);
// [id, words, picture, part of the day, time]
const ROUTINES = [
  ['r_teeth', 'mis_teeth', '🪥', 'morning'], ['r_dress', 'mis_dress', '👕', 'morning'], ['r_makebed', 'mis_makebed', '🛏️', 'morning'],
  ['r_shoes', 'mis_shoes', '👟', 'afternoon'], ['r_hands', 'mis_hands', '🧼', 'afternoon'], ['r_read', 'mis_read', '📚', 'afternoon'],
  ['b_shower', 'mis_shower', '🚿', 'bed'], ['b_pyjamas', 'mis_pyjamas', '👕', 'bed'], ['b_story', 'mis_story', '📖', 'bed'], ['b_teeth', 'mis_teeth', '🪥', 'bed'],
];
const CHORES = [['toys', 'mis_toys', '🧸', 'chores', '17:00'], ['plants', 'mis_plants', '🪴', 'chores', '18:00']];
const made = ([id, key, pic, when, time = '']) => ({ id, name: t(key), pic, when, time });
const starting = () => ({
  kids: [],
  missions: [...ROUTINES, ...CHORES].map(made),
  rewards: [['rew_story', 5], ['rew_activity', 10], ['rew_dessert', 15], ['rew_treat', 20]].map(([k, cost]) => ({ id: k.slice(4), name: t(k), cost })),
});
// Missions saved before there were parts of the day stay as chores, and the routines join them.
// The old "Bedtime Routine" star gives way to its four steps.
export function config(app) {
  const saved = app.S.kidsCfg;
  if (!saved) return starting();
  const missions = saved.missions || [], sorted = missions.some((m) => m.when);
  return { kids: saved.kids || [], rewards: saved.rewards || [], missions: sorted ? missions : [...ROUTINES.map(made), ...missions.filter((m) => m.id !== 'bed').map((m) => ({ ...m, when: 'chores' }))] };
}
export const PERIOD_PIC = { morning: '⛅', afternoon: '☀️', bed: '🌙', chores: '🧹' };
// The children who do routines: a little one can be in the family before starting them.
export const routineKids = (cfg) => cfg.kids.filter((k) => !k.off);
const inPeriod = (cfg, p) => cfg.missions.filter((m) => periodOf(m) === p).sort((x, y) => (p === 'chores' ? (x.time || '99').localeCompare(y.time || '99') : 0));
const gotSet = (app) => new Set(app.S.stars.map((x) => x.id));
// One child's four bedtime steps, for the bedtime page.
export function bedList(app, kidId) {
  const cfg = config(app), done = gotSet(app);
  const rows = inPeriod(cfg, 'bed').map((m) => ({ ...m, pic: m.pic || taskPic(m.name), done: done.has(starKey(app, { id: kidId }, m)) }));
  return { rows, done: rows.filter((r) => r.done).length };
}

// A child's steps for this part of the day, then the chores: what sits beside their tasks on Home.
export function routineRows(app, kidId) {
  const cfg = config(app), done = gotSet(app), kid = { id: kidId };
  if (!routineKids(cfg).some((k) => k.id === kidId)) return { part: '', now: [], anytime: [] };
  const part = periodNow(minuteOfDay(new Date()));
  const rows = (p) => inPeriod(cfg, p).map((m) => ({ id: m.id, name: m.name, pic: m.pic || taskPic(m.name), done: done.has(starKey(app, kid, m)) }));
  return { part, now: rows(part), anytime: rows('chores') };
}
export function toggleStar(app, kidId, missionId) {
  const cfg = config(app);
  const kid = cfg.kids.find((k) => k.id === kidId), mission = cfg.missions.find((m) => m.id === missionId);
  if (!kid || !mission) return;
  const id = starKey(app, kid, mission), star = app.S.stars.find((x) => x.id === id);
  if (pending.has(id)) return; // a double tap must not count twice
  pending.add(id);
  setTimeout(() => pending.delete(id), 900);
  if (star) {
    if (app.isParent() || star.by === app.S.user) app.act(app.actions().removeStar(kid, mission));
    else toast(t('notYours'));
  } else {
    app.act(app.actions().addStar(kid, mission));
    confetti(['⭐']);
  }
}

// Which part of the day each page is showing: the present one, until someone taps another.
let chosen = '';
export const resetPeriod = () => { chosen = ''; };
function current(cfg) {
  if (chosen && inPeriod(cfg, chosen).length) return chosen;
  const now = periodNow(minuteOfDay(new Date()));
  return inPeriod(cfg, now).length ? now : PERIODS.find((p) => inPeriod(cfg, p).length) || now;
}

// From Add Several: the steps for a part of the day, as pasted. Without the family's own set-up loaded, nothing is touched.
export const stepNames = (app, when) => (app.S.kidsCfg ? inPeriod(config(app), when).map((m) => m.name) : null);
export function saveSteps(app, steps) {
  if (!app.S.kidsCfg) return toast(t('offline'));
  const cfg = config(app), missions = withSteps(cfg.missions, steps, periodOf, (name, when) => ({ id: uid(), name: cap(name), pic: taskPic(name), when, time: '' }));
  if (missions.length > 40) return toast(t('listFull'));
  app.act(app.actions().setKids({ ...cfg, missions }));
}

// One child's page: how far today, their stars, the parts of the day, a picture for each step, and the chores.
function panel(app, cfg, kid, more = '') {
  const id = 'kid:' + kid.id;
  const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
  const done = gotSet(app), got = (m) => done.has(starKey(app, kid, m));
  const count = cfg.missions.filter(got).length;
  const ready = cfg.rewards.filter((r) => r.cost <= p.balance).sort((x, y) => y.cost - x.cost)[0];
  const next = cfg.rewards.filter((r) => r.cost > p.balance).sort((x, y) => x.cost - y.cost)[0];
  const part = current(cfg), cards = inPeriod(cfg, part), chores = part === 'chores' ? [] : inPeriod(cfg, 'chores');
  const attrs = (m) => `data-kidid="${esc(kid.id)}" data-mission="${esc(m.id)}" aria-pressed="${got(m)}"`;
  const ring = (k) => {
    const list = inPeriod(cfg, k), n = list.filter(got).length;
    if (!list.length) return '';
    return `<button class="part ${k === part ? 'on' : ''}" data-part="${k}" aria-pressed="${k === part}" aria-label="${t('pd_' + k)}: ${esc(t('doneOf', { done: n, total: list.length }))}"><span class="ring"><svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27"/>${n ? `<circle class="go" cx="30" cy="30" r="27" stroke-dasharray="${((n / list.length) * 169.6).toFixed(1)} 170" transform="rotate(-90 30 30)"/>` : ''}</svg><span class="pic">${PERIOD_PIC[k]}</span></span><span class="nm">${t('pd_' + k)}</span></button>`;
  };
  return `<section class="kidpanel ${shade(app, id)}" aria-label="${esc(kid.name)}">
    <header>${initial(app, id, 'big')}<div><h1>${esc(shortName(kid.name))}</h1><div class="kidbar"><span class="prog"><i style="width:${cfg.missions.length ? (count / cfg.missions.length) * 100 : 0}%"></i><b>${t('doneOf', { done: count, total: cfg.missions.length })}</b></span><span class="starpill"><i class="em">⭐</i>${p.balance}</span></div></div></header>
    <div class="parts">${PERIODS.map(ring).join('')}</div>
    <div class="missions ${cards.length > 3 || cfg.kids.length > 2 ? 'compact' : ''} ${cfg.kids.length <= 2 && cards.length <= 4 && !chores.length ? 'roomy' : ''}" style="--m:${cfg.kids.length > 2 ? 1 : cards.length === 3 || cards.length > 6 ? 3 : cards.length === 1 ? 1 : 2}" data-keep>${cards.map((m) => `<button class="mission ${got(m) ? 'on' : ''}" ${attrs(m)}><span class="pic">${esc(m.pic || taskPic(m.name))}</span><span class="mfoot"><span class="title">${esc(m.name)}<small><i class="em">⭐</i>1${m.time ? `<i class="dotsep">·</i>${esc(fmtClock(m.time).replace(/ /g, '\u00a0'))}` : ''}</small></span><span class="tick">${got(m) ? '✓' : ''}</span></span></button>`).join('')}</div>
    ${chores.length ? `<div class="chores ${cfg.kids.length > 2 ? 'one' : ''}"><h2>${t('pd_chores')}</h2><div class="chorelist" data-keep>${chores.map((m) => `<button class="chore ${got(m) ? 'on' : ''}" ${attrs(m)}><span class="pic">${esc(m.pic || taskPic(m.name))}</span><span class="title">${esc(m.name)}${m.time ? `<small>${esc(fmtClock(m.time).replace(/ /g, '\u00a0'))}</small>` : ''}</span><span class="tick">${got(m) ? '✓' : ''}</span></button>`).join('')}</div></div>` : ''}
    <div class="goals">${ready ? `<p><i class="em">🎁</i>${esc(t('starsReady', { reward: ready.name }))}</p>` : ''}${next && !(ready && chores.length) ? `<p><i class="em">🎯</i>${esc(t('starsReward', { reward: next.name, cost: next.cost, n: next.cost - p.balance }))}</p>` : ''}</div>${more}</section>`;
}
function starKey(app, kid, m) { return kid.id + '__' + m.id + '__' + app.S.today; }
const pending = new Set(), level = {};
export const wireStars = (app, box) => wire(app, box, config(app));
function wire(app, box, cfg) {
  box.querySelectorAll('[data-part]').forEach((b) => { b.onclick = () => { chosen = b.dataset.part; app.repaint(); }; });
  for (const kid of cfg.kids) {
    const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
    if (level[kid.id] !== undefined && p.level > level[kid.id]) { confetti(['🚀', '⭐', '🎉']); toast(t('levelUp')); }
    level[kid.id] = p.level;
  }
  box.querySelectorAll('[data-mission]').forEach((b) => { b.onclick = () => toggleStar(app, b.dataset.kidid, b.dataset.mission); });
}

// On the family screen: every child side by side.
export function starsPage(app, box) {
  const cfg = config(app);
  const on = routineKids(cfg);
  const html = on.length ? `<div class="kidpanels" style="--n:${Math.min(on.length, 3)}">${on.map((k) => panel(app, cfg, k)).join('')}</div>` : `<p class="card calm"><i class="em">⭐</i>${t('kidsAsk')}</p>`;
  if (box.lastHtml === html) return;
  const at = [...box.querySelectorAll('[data-keep]')].map((x) => x.scrollTop);
  box.innerHTML = html;
  box.lastHtml = html;
  box.querySelectorAll('[data-keep]').forEach((x, i) => { x.scrollTop = at[i] || 0; });
  wire(app, box, cfg);
}

export function openKids(app) {
  resetPeriod();
  if (!app.S.kidsCfg?.kids?.some((k) => !k.off)) return app.isParent() ? kidsSheet(app) : toast(t('kidsAsk'));
  let current = null;
  openOverlay('kids', (box) => {
    const cfg = config(app);
    const on = routineKids(cfg);
    const kid = on.find((k) => k.id === current) || on[0];
    if (!kid) return; // the last one was switched off on another phone
    if (!kid) return closeOverlay();
    const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
    box.innerHTML = `<div class="fullin ${shade(app, 'kid:' + kid.id)}">
      <div class="fullhead"><div class="chips">${on.length > 1 ? on.map((k) => `<button class="chip ${shade(app, 'kid:' + k.id)} ${k.id === kid.id ? 'on' : ''}" data-kid="${esc(k.id)}" aria-pressed="${k.id === kid.id}">${esc(k.name)}</button>`).join('') : ''}</div>
        <button class="btn holdbtn" id="exit"><i class="em">🔒</i>${t('holdExit')}</button></div>
      ${panel(app, cfg, kid, `<div class="track" role="img" aria-label="${p.step} / 10"><span class="rocket" style="left:${p.step * 8.5}%">🚀</span><span class="moon">🌙</span></div><p class="center">${t('level', { n: p.level })}</p>
      <div class="badges">${BADGES.map(([k]) => `<span class="${p.badges.includes(k) ? 'got' : ''}"><i class="em">🏅</i>${t(k)}</span>`).join('')}</div>`)}
      <h3>${t('rewards')}</h3>
      <ul class="card list">${cfg.rewards.map((r) => `<li class="row"><div class="main"><span class="title"><i class="em">🎁</i>${esc(r.name)}</span>
        <span class="sub">${p.balance >= r.cost ? t('canGet') : t('moreStars', { n: r.cost - p.balance })}</span></div><span class="amt">${r.cost} <i class="em">⭐</i></span></li>`).join('')}</ul></div>`;
    wire(app, box, cfg);
    box.querySelectorAll('[data-kid]').forEach((b) => { b.onclick = () => { current = b.dataset.kid; app.repaint(); }; });
    // Press and hold, so a small finger cannot wander off into the grown-up pages.
    hold($('#exit', box), 1200, closeOverlay);
  });
}

// One more child, from wherever a parent happens to be. Returns the new id, or '' when the list is full.
export function addKid(app, typed) {
  const cfg = config(app), name = cap(typed);
  if (!name) return '';
  const same = cfg.kids.find((k) => k.name.toLowerCase() === name.toLowerCase());
  if (same) return same.id;
  if (cfg.kids.length >= 6) { toast(t('listFull')); return ''; }
  const kid = { id: uid(), name }, next = { ...cfg, kids: [...cfg.kids, kid] };
  app.S.kidsCfg = next;
  app.act(app.actions().setKids(next));
  return kid.id;
}

// Parents: names, missions, rewards, and handing a reward over.
export function kidsSheet(app, draft) {
  const cfg = draft || config(app);
  const line = (list, x, label, extra = '') => `<li class="row"><div class="main"><span class="title">${label}</span></div>${extra}<button class="iconbtn" data-drop="${list}" data-id="${esc(x.id)}" aria-label="${t('remove')}: ${esc(x.name)}">×</button></li>`;
  const adder = (list, hint, extra = '') => `<form class="addrow" data-list="${list}" autocomplete="off"><input name="name" autocapitalize="words" maxlength="40" placeholder="${t(hint)}" aria-label="${t(hint)}">${extra}<button class="btn">${t('add')}</button></form>`;
  const give = cfg.kids.map((kid) => {
    const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
    const can = cfg.rewards.filter((r) => r.cost <= p.balance);
    return `<div class="card"><p><b>${esc(kid.name)}</b> · ${t('starsLeft', { n: p.balance })}</p>
      <div class="chips">${can.map((r) => `<button class="chip add" data-give="${esc(r.id)}" data-kid="${esc(kid.id)}"><i class="em">🎁</i>${t('giveReward')}: ${esc(r.name)} (${r.cost} <i class="em">⭐</i>)</button>`).join('')}</div></div>`;
  }).join('');
  const s = openSheet(t('stars'), `${give}
    <h3>${t('kidNames')}</h3><ul class="card list">${cfg.kids.map((k) => line('kids', k, esc(k.name), `<button class="chip ${k.off ? '' : 'on'}" data-routines="${esc(k.id)}" aria-pressed="${!k.off}">${t(k.off ? 'routinesOff' : 'routinesOn')}</button>`)).join('')}</ul>${adder('kids', 'kidNameHint')}
    <h3>${t('stars')}</h3>${PERIODS.map((p) => { const list = inPeriod(cfg, p); return list.length ? `<p class="label partname"><i class="em">${PERIOD_PIC[p]}</i>${t('pd_' + p)}</p><ul class="card list">${list.map((m) => line('missions', m, `<i class="em">${esc(m.pic || taskPic(m.name))}</i>${esc(m.name)}${m.time ? ` · ${esc(fmtClock(m.time))}` : ''}`)).join('')}</ul>` : ''; }).join('')}
    <form class="stack card" data-list="missions" autocomplete="off"><input name="name" autocapitalize="words" maxlength="40" placeholder="${t('missionHint')}" aria-label="${t('missionHint')}">
      ${choice('when', PERIODS.map((p) => [p, t('pd_' + p)]), 'morning')}<label id="mtime" hidden>${t('timeOptional')}<input type="time" name="time"></label><button class="btn primary">${t('add')}</button></form>
    <h3>${t('rewards')}</h3><ul class="card list">${cfg.rewards.map((r) => line('rewards', r, `${esc(r.name)} · ${r.cost} <i class="em">⭐</i>`)).join('')}</ul>
    ${adder('rewards', 'rewardHint', `<input name="cost" class="qty" inputmode="numeric" placeholder="${t('cost')}" aria-label="${t('cost')}">`)}
    ${routineKids(cfg).length ? `<button class="btn primary wide" id="play"><i class="em">⭐</i>${t('play')}</button>` : ''}`);
  const save = (next) => { app.act(app.actions().setKids(next)); kidsSheet(app, next); };
  const room = { kids: 6, missions: 40, rewards: 12 };
  $('form[data-list=missions]', s).addEventListener('change', (e) => { if (e.target.name === 'when') $('#mtime', s).hidden = e.target.value !== 'chores'; });
  s.querySelectorAll('form[data-list]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const list = form.dataset.list;
    const name = cap(form.elements.name.value);
    if (!name) return;
    if (cfg[list].length >= room[list]) return toast(t('listFull'));
    const item = { id: uid(), name };
    if (list === 'missions') Object.assign(item, { pic: taskPic(name), when: form.elements.when.value, time: form.elements.when.value === 'chores' ? form.elements.time.value.slice(0, 5) : '' });
    if (list === 'rewards') item.cost = Math.min(1000, Math.max(1, parseInt(form.elements.cost.value, 10) || 10));
    save({ ...cfg, [list]: [...cfg[list], item] });
  }));
  // taking one off can always be undone, and a child needs a second tap
  s.querySelectorAll('[data-drop]').forEach((b) => {
    b.onclick = () => {
      const list = b.dataset.drop, gone = cfg[list].find((x) => x.id === b.dataset.id);
      if (list === 'kids' && !armed(b)) return;
      save({ ...cfg, [list]: cfg[list].filter((x) => x !== gone) });
      toast(gone.name + ' ×', () => save(cfg));
    };
  });
  s.querySelectorAll('[data-routines]').forEach((b) => {
    b.onclick = () => save({ ...cfg, kids: cfg.kids.map((k) => (k.id === b.dataset.routines ? { ...k, off: !k.off } : k)) });
  });
  s.querySelectorAll('[data-give]').forEach((b) => {
    b.onclick = () => {
      if (!armed(b)) return;
      b.disabled = true;
      app.act(app.actions().redeem(cfg.kids.find((k) => k.id === b.dataset.kid), cfg.rewards.find((r) => r.id === b.dataset.give)));
      confetti(['🎁', '⭐']);
      setTimeout(() => kidsSheet(app, cfg), 50);
    };
  });
  const play = $('#play', s);
  if (play) play.onclick = () => { $('#sheet').innerHTML = ''; app.S.kidsCfg = cfg; openKids(app); };
}
