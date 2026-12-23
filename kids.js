// Star missions for the children: picture tiles, a rocket, levels, badges and rewards.
// Children have no login; they play on a parent's (or the helper's) phone.
import { t } from './i18n.js';
import { $, esc, openOverlay, closeOverlay, openSheet, toast, confetti, armed } from './ui.js';
import { kidProgress, BADGES } from './logic.js';
import { taskPic } from './pictures.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const starting = () => ({
  kids: [],
  missions: ['mis_toys', 'mis_tidy', 'mis_books', 'mis_bed'].map((k) => ({ id: k.slice(4), name: t(k), pic: { mis_toys: '🧸', mis_tidy: '🧺', mis_books: '📚', mis_bed: '🌙' }[k] })),
  rewards: [['rew_story', 5], ['rew_activity', 10], ['rew_dessert', 15], ['rew_treat', 20]].map(([k, cost]) => ({ id: k.slice(4), name: t(k), cost })),
});
const config = (app) => (app.S.kidsCfg ? { kids: app.S.kidsCfg.kids || [], missions: app.S.kidsCfg.missions || [], rewards: app.S.kidsCfg.rewards || [] } : starting());

export function openKids(app) {
  if (!app.S.kidsCfg?.kids?.length) return app.isParent() ? kidsSheet(app) : toast(t('kidsAsk'));
  let current = null;
  const level = {};
  const pending = new Set();
  openOverlay('kids', (box) => {
    const cfg = config(app);
    const kid = cfg.kids.find((k) => k.id === current) || cfg.kids[0];
    if (!kid) return closeOverlay();
    const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
    const done = new Set(app.S.stars.map((x) => x.id));
    const key = (m) => kid.id + '__' + m.id + '__' + app.S.today;
    box.innerHTML = `<div class="fullin">
      <div class="fullhead"><div class="chips">${cfg.kids.length > 1 ? cfg.kids.map((k) => `<button class="chip ${k.id === kid.id ? 'on' : ''}" data-kid="${esc(k.id)}">${esc(k.name)}</button>`).join('') : ''}</div>
        <button class="btn holdbtn" id="exit">🔒 ${t('holdExit')}</button></div>
      <h1 class="kidname">${esc(kid.name)}</h1>
      <p class="kidstars">⭐ ${p.stars}</p><p class="center">${t('level', { n: p.level })}</p>
      <div class="track" role="img" aria-label="${p.step} / 10"><span class="rocket" style="left:${p.step * 8.5}%">🚀</span><span class="moon">🌙</span></div>
      <div class="tiles large">${cfg.missions.map((m) => `<button class="tile ${done.has(key(m)) ? 'on' : ''}" data-mission="${esc(m.id)}" aria-pressed="${done.has(key(m))}">
        <span class="pic">${esc(m.pic || taskPic(m.name))}</span><span>${esc(m.name)}</span><span class="earned">${done.has(key(m)) ? '⭐' : ''}</span></button>`).join('')}</div>
      <div class="badges">${BADGES.map(([k]) => `<span class="${p.badges.includes(k) ? 'got' : ''}">🏅 ${t(k)}</span>`).join('')}</div>
      <h3>${t('rewards')}</h3>
      <ul class="card list">${cfg.rewards.map((r) => `<li class="row"><div class="main"><span class="title">🎁 ${esc(r.name)}</span>
        <span class="sub">${p.balance >= r.cost ? t('canGet') : t('moreStars', { n: r.cost - p.balance })}</span></div><span class="amt">${r.cost} ⭐</span></li>`).join('')}</ul></div>`;
    if (level[kid.id] !== undefined && p.level > level[kid.id]) { confetti(['🚀', '⭐', '🎉']); toast(t('levelUp')); }
    level[kid.id] = p.level;
    box.querySelectorAll('[data-kid]').forEach((b) => { b.onclick = () => { current = b.dataset.kid; app.repaint(); }; });
    box.querySelectorAll('[data-mission]').forEach((b) => {
      b.onclick = () => {
        const mission = cfg.missions.find((m) => m.id === b.dataset.mission);
        const id = key(mission);
        if (pending.has(id)) return; // a double tap must not count twice
        pending.add(id);
        setTimeout(() => pending.delete(id), 900);
        if (done.has(id)) {
          if (app.isParent() || app.S.stars.find((x) => x.id === id)?.by === app.S.user) app.act(app.actions().removeStar(kid, mission));
        } else {
          app.act(app.actions().addStar(kid, mission));
          confetti(['⭐']);
        }
      };
    });
    // Press and hold, so a small finger cannot wander off into the grown-up pages.
    const exit = $('#exit', box);
    let timer;
    const stop = () => { clearTimeout(timer); exit.classList.remove('holding'); };
    exit.onpointerdown = () => { exit.classList.add('holding'); timer = setTimeout(closeOverlay, 1200); };
    exit.onpointerup = exit.onpointerleave = exit.onpointercancel = stop;
    exit.oncontextmenu = (e) => e.preventDefault();
    exit.onkeydown = (e) => { if (e.key === 'Enter') closeOverlay(); };
  });
}

// Parents: names, missions, rewards, and handing a reward over.
export function kidsSheet(app, draft) {
  const cfg = draft || config(app);
  const line = (list, x, label) => `<li class="row"><div class="main"><span class="title">${label}</span></div><button class="iconbtn" data-drop="${list}" data-id="${esc(x.id)}" aria-label="${t('remove')}: ${esc(x.name)}">×</button></li>`;
  const adder = (list, hint, extra = '') => `<form class="addrow" data-list="${list}" autocomplete="off"><input name="name" autocapitalize="words" maxlength="40" placeholder="${t(hint)}" aria-label="${t(hint)}">${extra}<button class="btn">${t('add')}</button></form>`;
  const give = cfg.kids.map((kid) => {
    const p = kidProgress(app.S.kidStats.find((x) => x.id === kid.id));
    const can = cfg.rewards.filter((r) => r.cost <= p.balance);
    return `<div class="card"><p><b>${esc(kid.name)}</b> · ${t('starsLeft', { n: p.balance })}</p>
      <div class="chips">${can.map((r) => `<button class="chip add" data-give="${esc(r.id)}" data-kid="${esc(kid.id)}">🎁 ${t('giveReward')}: ${esc(r.name)} (${r.cost}⭐)</button>`).join('')}</div></div>`;
  }).join('');
  const s = openSheet(t('stars'), `${give}
    <h3>${t('kidNames')}</h3><ul class="card list">${cfg.kids.map((k) => line('kids', k, esc(k.name))).join('')}</ul>${adder('kids', 'kidNameHint')}
    <h3>${t('missions')}</h3><ul class="card list">${cfg.missions.map((m) => line('missions', m, `${esc(m.pic || '')} ${esc(m.name)}`)).join('')}</ul>${adder('missions', 'missionHint')}
    <h3>${t('rewards')}</h3><ul class="card list">${cfg.rewards.map((r) => line('rewards', r, `${esc(r.name)} · ${r.cost} ⭐`)).join('')}</ul>
    ${adder('rewards', 'rewardHint', `<input name="cost" class="qty" inputmode="numeric" placeholder="⭐" aria-label="${t('cost')}">`)}
    ${cfg.kids.length ? `<button class="btn primary wide" id="play">⭐ ${t('play')}</button>` : ''}`);
  const save = (next) => { app.act(app.actions().setKids(next)); kidsSheet(app, next); };
  const room = { kids: 6, missions: 12, rewards: 12 };
  s.querySelectorAll('form[data-list]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const list = form.dataset.list;
    const name = form.elements.name.value.trim();
    if (!name) return;
    if (cfg[list].length >= room[list]) return toast(t('listFull'));
    const item = { id: uid(), name };
    if (list === 'missions') item.pic = taskPic(name);
    if (list === 'rewards') item.cost = Math.min(1000, Math.max(1, parseInt(form.elements.cost.value, 10) || 10));
    save({ ...cfg, [list]: [...cfg[list], item] });
  }));
  s.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => save({ ...cfg, [b.dataset.drop]: cfg[b.dataset.drop].filter((x) => x.id !== b.dataset.id) }); });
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
