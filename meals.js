// Meal planning: what is for dinner, who is cooking, and everything it needs on the shopping list.
import { fmtClock } from './calendar.js';
import { t, locale } from './i18n.js';
import { $, esc, say, openSheet, closeSheet, openOverlay, closeOverlay, onSubmit, choice, toast, armed, remember, recall } from './ui.js';
import * as L from './logic.js';
import * as M from './mealplan.js';
import { itemIcon, guessCat, dishPic } from './pictures.js';
import { initial, shade } from './people.js';
import { starterRecipes } from './starters.js';

const SLOT_PIC = { breakfast: '🥐', lunch: '🥪', dinner: '🍽️', snack: '🍪' };
export const mealOn = (app, day, slot) => app.S.meals.find((m) => m.id === M.mealId(day, slot));
const recipeOf = (app, m) => app.S.recipes.find((r) => r.id === m?.recipe);
const book = (app) => app.S.recipes.filter((r) => r.live).sort((a, b) => a.name.localeCompare(b.name));
const picture = (img) => (String(img || '').startsWith('data:image/') ? esc(img) : '');
// a real photo when the family has added one, a picture otherwise
export const art = (x, cls = '') => (picture(x?.img) ? `<span class="pic photo ${cls}" style="background-image:url(${picture(x.img)})"></span>` : `<span class="pic ${cls}">${esc(x?.pic || dishPic(x?.name || ''))}</span>`);
const artOf = (app, m, cls) => art({ name: m.name, pic: m.pic, img: recipeOf(app, m)?.img }, cls);
const dayWord = (app, day) => (day === app.S.today ? t('today') : day === L.addDays(app.S.today, 1) ? t('tomorrow') : app.fmtDate(day, { weekday: 'long' }));
const shortDay = (app, day) => app.fmtDate(day, { weekday: 'short', day: 'numeric' });
const cookLine = (app, m, cls = '') => (m.cook && app.nameOf(m.cook) ? `<span class="cook ${cls}">${initial(app, m.cook)}<span>${esc(t('isCooking', { name: L.shortName(app.nameOf(m.cook)) }))}</span></span>` : '');
const rowsFor = (app, meals) => M.ingredientsFor(meals, app.S.recipes, app.S.shopping);
const toCheck = (rows) => rows.filter((r) => r.state === 'need').length;

// what is left to buy for one meal, as pictures
function buyChips(app, m, most) {
  const left = M.stillToBuy(m.id, app.S.shopping), rows = rowsFor(app, [m]);
  const fresh = toCheck(rows);
  if (fresh) return `<div class="tobuy"><button class="btn small light" data-meal="${esc(m.id)}"><i class="em">🛒</i>${t('checkNeeds', { n: fresh })}</button></div>`;
  if (!rows.length) return '';
  if (!left.length) return `<p class="ready"><i class="em">✅</i>${t('haveAll')}</p>`;
  const shown = left.slice(0, left.length > most ? most - 1 : most);
  return `<div class="tobuy"><h3>${t('stillToBuy')}</h3><div class="buychips">${shown.map((i) => `<span><span class="pic">${itemIcon(i.name, i.cat)}</span><span class="t">${esc(i.name)}</span></span>`).join('')}${left.length > shown.length ? `<span><span class="pic more">+${left.length - shown.length}</span><span class="t">${t('more')}</span></span>` : ''}</div></div>`;
}
function hero(app, day, most) {
  const m = mealOn(app, day, 'dinner');
  const title = day === app.S.today ? t('tonightDinner') : t('dayDinner', { day: dayWord(app, day) });
  return m ? `<section class="mealhero p-sand"><button class="mealmain" data-meal="${esc(m.id)}"><span class="words"><small>${esc(title)}</small><b class="${m.name.length > 20 ? 'long' : ''}">${say(m.name)}</b>${cookLine(app, m)}</span>${artOf(app, m, 'huge')}</button>${buyChips(app, m, most)}</section>`
    : `<section class="mealhero p-sand none"><button class="mealmain" data-plan="${day}|dinner"><span class="words"><small>${esc(title)}</small><b>${t('planDinner')}</b><span class="cook">${t('tapToChoose')}</span></span><span class="pic huge">🍽️</span></button></section>`;
}
const SIDE = { breakfast: 'p-peach', lunch: 'p-blue', snack: 'p-rose' };
function side(app, day) {
  return ['breakfast', 'lunch', 'snack'].map((slot) => {
    const m = mealOn(app, day, slot);
    return `<button class="mealside ${SIDE[slot]} ${m ? '' : 'none'}" ${m ? `data-meal="${esc(m.id)}"` : `data-plan="${day}|${slot}"`}>${m ? artOf(app, m) : `<span class="pic faint">${SLOT_PIC[slot]}</span>`}<span class="words">${m ? `<small>${t('sl_' + slot)}</small><b>${esc(m.name)}</b>` : `<b>${t('sl_' + slot)}</b>`}</span></button>`;
  }).join('');
}
function wire(app, box) {
  box.querySelectorAll('[data-meal]').forEach((b) => { b.onclick = () => mealSheet(app, b.dataset.meal); });
  box.querySelectorAll('[data-plan]').forEach((b) => { b.onclick = () => { const [day, slot] = b.dataset.plan.split('|'); planSheet(app, day, slot); }; });
}

/* ---------- the Meals tab on a phone ---------- */
export function paintMeals(app, box) {
  const S = app.S;
  // the dinners already chosen, then the days still open: once, as a row of days to tap
  const ahead = [1, 2, 3, 4, 5, 6].map((n) => L.addDays(S.today, n));
  const set = ahead.map((day) => [day, mealOn(app, day, 'dinner')]).filter(([, m]) => m), open = ahead.filter((day) => !mealOn(app, day, 'dinner'));
  box.innerHTML = `${hero(app, S.today, 4)}<div class="mealsides">${side(app, S.today)}</div>
    <h2 class="gap">${t('comingUp')}</h2>${set.map(([day, m]) => `<button class="pillrow mealrow p-lavender" data-meal="${esc(m.id)}">${artOf(app, m)}<span class="title">${say(m.name)}</span><span class="rside">${esc(shortDay(app, day))}</span></button>`).join('')}
    ${open.length ? `<div class="card opendays"><b>${t('planFor')}</b><div>${open.map((day) => `<button type="button" data-plan="${day}|dinner" aria-label="${esc(t('planDinner') + ', ' + app.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' }))}"><small>${esc(app.fmtDate(day, { weekday: 'short' }))}</small><b>${Number(day.slice(8))}</b></button>`).join('')}</div></div>` : ''}
    <div class="stack gap"><button class="btn primary" data-act="planWeek"><i class="em">🗓️</i>${t('planWeek')}</button><button class="btn" data-act="recipes"><i class="em">📖</i>${t('ourRecipes')}</button></div>`;
  wire(app, box);
}

/* ---------- the Meals page on the big screen ---------- */
let wallDay = '';
export const resetMeals = () => { wallDay = ''; };
export function mealsPage(app, box) {
  const S = app.S, day = wallDay || S.today, monday = L.mondayOf(day);
  const week = Array.from({ length: 7 }, (_, i) => L.addDays(monday, i));
  const html = `<div class="mealtop">${hero(app, day, 5)}<div class="mealsides">${side(app, day)}</div></div>
    <div class="mealweek"><button class="btn round" data-week="-7" aria-label="${t('back')}" ${monday <= L.mondayOf(S.today) ? 'disabled' : ''}>‹</button>${week.map((d) => {
      const m = mealOn(app, d, 'dinner');
      return `<button class="mealday ${d === day ? 'on' : ''}" data-day="${d}" aria-pressed="${d === day}" aria-label="${esc(shortDay(app, d) + ': ' + (m?.name || t('notPlanned')))}"><small>${esc(shortDay(app, d))}</small>${m ? artOf(app, m) : `<span class="pic faint">${d < S.today ? '–' : '＋'}</span>`}${m ? `<span class="t">${esc(m.name)}</span>` : ''}</button>`;
    }).join('')}<button class="btn round" data-week="7" aria-label="${t('forward')}">›</button></div>`;
  if (box.lastHtml === html) return;
  box.innerHTML = html; box.lastHtml = html;
  wire(app, box);
  box.querySelectorAll('[data-day]').forEach((b) => {
    b.onclick = () => {
      const d = b.dataset.day;
      if (d === day && !mealOn(app, d, 'dinner')) return planSheet(app, d, 'dinner');
      wallDay = d; app.repaint();
    };
  });
  box.querySelectorAll('[data-week]').forEach((b) => {
    b.onclick = () => { const d = L.addDays(monday, Number(b.dataset.week)); wallDay = d <= S.today && L.addDays(d, 6) >= S.today ? S.today : d; app.repaint(); };
  });
}

/* ---------- a whole week ---------- */
export function openWeek(app, from) {
  // near the end of the week, people are planning the next one
  let monday = from || L.mondayOf(L.addDays(app.S.today, [0, 5, 6].includes(L.weekday(app.S.today)) ? 7 : 0));
  openOverlay('week', (box) => {
    const days = Array.from({ length: 7 }, (_, i) => L.addDays(monday, i)).filter((d) => d >= app.S.today);
    const planned = days.flatMap((d) => M.SLOTS.map((s) => mealOn(app, d, s)).filter(Boolean));
    const n = toCheck(rowsFor(app, planned));
    const now = L.mondayOf(app.S.today);
    box.innerHTML = `<div class="fullin"><div class="fullhead"><button class="btn round" id="wback" aria-label="${t('back')}">‹</button><h1 class="grow">${monday === now ? t('thisWeek') : monday === L.addDays(now, 7) ? t('nextWeek') : esc(app.fmtDate(monday, { day: 'numeric', month: 'long' }))}</h1>
        <button class="btn small" id="wmove">${monday === now ? t('nextWeek') : t('thisWeek')}</button></div>
      ${days.map((d) => `<section class="dayplan ${d === app.S.today ? 'today' : ''}"><h2>${esc(app.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' }))}</h2><div class="slots">${M.SLOTS.map((s) => {
        const m = mealOn(app, d, s);
        return `<button class="slot ${m ? '' : 'none'}" ${m ? `data-meal="${esc(m.id)}"` : `data-plan="${d}|${s}"`}>${m ? artOf(app, m) : '<span class="pic plus">＋</span>'}<span class="words"><small>${t('sl_' + s)}</small>${m ? `<b>${esc(m.name)}</b>` : ''}</span></button>`;
      }).join('')}</div></section>`).join('')}
      <div class="stickyfoot">${n ? `<button class="btn primary wide" id="wlist"><i class="em">🛒</i>${t('checkNeeds', { n })}</button>` : planned.length ? `<p class="ready"><i class="em">✅</i>${t('weekListed')}</p>` : ''}</div></div>`;
    wire(app, box);
    $('#wback', box).onclick = () => closeOverlay();
    $('#wmove', box).onclick = () => { monday = monday === now ? L.addDays(now, 7) : now; box.scrollTop = 0; app.repaint(); };
    const list = $('#wlist', box);
    if (list) list.onclick = () => needsSheet(app, planned);
  });
}

/* ---------- ticking what to buy ---------- */
// One row for each thing the meals need. Ticked means "put it on the list".
function needsBlock(app, s, meals, done) {
  const picked = new Map();
  const box = $('#needs', s);
  const paint = () => {
    const rows = rowsFor(app, meals);
    // for a whole week, what still needs deciding comes first
    if (meals.length > 1) rows.sort((a, b) => ['need', 'home', 'bought', 'listed'].indexOf(a.state) - ['need', 'home', 'bought', 'listed'].indexOf(b.state));
    for (const r of rows) if (!picked.has(r.key)) picked.set(r.key, r.state === 'need');
    const names = (r) => (meals.length > 1 ? [...new Set(r.meals.map((id) => meals.find((m) => m.id === id)?.name))].filter(Boolean).join(', ') : '');
    const chosen = rows.filter((r) => r.state !== 'listed' && picked.get(r.key)), spare = rows.filter((r) => r.state === 'need' && !picked.get(r.key));
    box.innerHTML = `<div class="needs">${rows.map((r) => {
      const on = r.state === 'listed' || picked.get(r.key);
      const note = r.state === 'listed' ? t('onList') : on ? t('needBuy') : r.state === 'bought' ? t('bought') : t('atHome');
      return `<button type="button" class="pillrow need ${on ? 'p-green' : 'p-none'}" data-key="${esc(r.key)}" aria-pressed="${on}" ${r.state === 'listed' ? 'disabled' : ''}><span class="pic">${itemIcon(r.name, guessCat(r.name))}</span><span class="main"><span class="title">${say(r.name + (r.qty ? ', ' + r.qty : ''))}</span><span class="sub">${esc(note)}${names(r) ? ' · ' + esc(names(r)) : ''}</span></span><span class="tick">${on ? '✓' : ''}</span></button>`;
    }).join('')}</div>${chosen.length ? `<button type="button" class="btn primary wide" id="tolist"><i class="em">🛒</i>${t(chosen.length === 1 ? 'addOneThing' : 'addThings', { n: chosen.length })}</button>` : spare.length ? `<button type="button" class="btn primary wide" id="tolist"><i class="em">✅</i>${t('haveIt')}</button>` : ''}`;
    box.querySelectorAll('[data-key]').forEach((b) => { b.onclick = () => { picked.set(b.dataset.key, !picked.get(b.dataset.key)); paint(); }; });
    const go = $('#tolist', box);
    if (go) go.onclick = () => {
      go.disabled = true;
      // remember what was unticked, so nobody is asked again
      const skip = rows.filter((r) => !picked.get(r.key) && r.state !== 'listed').map((r) => r.key);
      for (const m of meals) {
        const mine = skip.filter((k) => !m.have?.includes(k) && rows.find((r) => r.key === k).meals.includes(m.id));
        if (mine.length) { m.have = [...(m.have || []), ...mine].slice(0, 40); app.act(app.actions().haveIngredients(m, m.have)); }
      }
      if (!chosen.length) { toast(t('haveAll')); return done(); }
      app.act(app.actions().listIngredients(M.toList(chosen, app.S.shopping), guessCat));
      toast(t(chosen.length === 1 ? 'addedOne' : 'addedThings', { n: chosen.length }));
      done();
    };
  };
  paint();
}
function needsSheet(app, meals) {
  const s = openSheet(t('whatToBuy'), `<p class="muted small">${t('untickHint')}</p><div id="needs"></div>`);
  needsBlock(app, s, meals, closeSheet);
}

/* ---------- one planned meal ---------- */
export function mealSheet(app, id) {
  const m = app.S.meals.find((x) => x.id === id);
  if (!m) return;
  const r = recipeOf(app, m), can = !app.isScreen();
  const s = openSheet(t('sl_' + m.slot), `<div class="mealhead p-sand"><span class="words"><h1>${say(m.name)}</h1><small>${esc([dayWord(app, m.date) + (m.date > L.addDays(app.S.today, 1) ? ', ' + app.fmtDate(m.date) : ''), r?.serves ? t('serves', { n: r.serves }) : ''].filter(Boolean).join(' · '))}</small>${cookLine(app, m)}</span>${artOf(app, m, 'big')}</div>
    ${r?.items?.length ? `<h3>${t('ingredients')}</h3><div id="needs"></div>` : `<p class="card muted">${t('noIngredients')}</p>${can ? `<button class="btn wide" id="edit"><i class="em">✏️</i>${t('addIngredients')}</button>` : ''}`}
    ${r?.steps ? `<h3>${t('howToCook')}</h3><ol class="steps">${r.steps.split('\n').filter((x) => x.trim()).map((x) => `<li>${say(x)}</li>`).join('')}</ol>` : ''}
    <div class="two"><button class="btn" id="swap">${t('changeMeal')}</button>${can && r?.items?.length ? `<button class="btn" id="edit">${t('editRecipe')}</button>` : ''}</div>
    <button class="btn danger wide" id="drop">${t('removeMeal')}</button>`);
  if (r?.items?.length) needsBlock(app, s, [m], closeSheet);
  $('#swap', s).onclick = () => planSheet(app, m.date, m.slot);
  const edit = $('#edit', s);
  if (edit) edit.onclick = () => recipeSheet(app, r || { name: m.name, pic: m.pic }, (saved) => plan(app, m.date, m.slot, saved, m.cook));
  $('#drop', s).onclick = () => { drop(app, m); closeSheet(); };
}
function drop(app, m) {
  const off = M.offList(m.id, app.S.shopping);
  app.act(app.actions().dropMeal(m));
  if (off.length) app.act(app.actions().unlistIngredients(off));
  toast(t('mealGone', { name: m.name }), () => {
    app.act(app.actions().planMeal(m));
    if (off.length) app.act(app.actions().listIngredients(off.map((x) => ({ item: x.item, again: !!x.off, name: x.item.name, qty: x.item.qty, parts: x.item.parts })), guessCat));
  });
}
function plan(app, date, slot, dish, cook) {
  const old = mealOn(app, date, slot);
  // a different dish no longer needs what the last one did
  if (old && old.recipe !== (dish.id || '')) {
    const off = M.offList(old.id, app.S.shopping);
    if (off.length) app.act(app.actions().unlistIngredients(off));
  }
  const meal = { id: M.mealId(date, slot), date, slot, name: dish.name, pic: dish.pic || dishPic(dish.name), recipe: dish.id || '', cook: cook || '' };
  app.act(app.actions().planMeal(meal));
  // shown straight away: the store sends the same thing back a moment later
  app.S.meals = [...app.S.meals.filter((x) => x.id !== meal.id), meal];
  app.repaint();
  return meal;
}

/* ---------- choosing a dish ---------- */
export function planSheet(app, date, slot) {
  const recipes = book(app), old = mealOn(app, date, slot);
  const wheel = (app.S.dinner?.list || []).filter((d) => !recipes.some((r) => r.name.toLowerCase() === d.toLowerCase())); // dishes from the old dinner wheel
  let cook = old ? old.cook : recall('homeos-cook') || '';
  const cooks = L.household(app.S.members, []);
  if (!cooks.some((p) => p.id === cook)) cook = '';
  const s = openSheet(`${t('sl_' + slot)}, ${app.fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}`, `
    <form class="addrow" autocomplete="off"><input name="dish" autocapitalize="words" maxlength="60" placeholder="${t('whatEating')}" aria-label="${t('whatEating')}" enterkeyhint="done"><button class="btn primary">${t('add')}</button></form>
    <p class="label">${t('whoCooks')}</p><div class="chips" id="cooks">${[['', t('notSureYet')], ...cooks.map((p) => [p.id, L.shortName(p.name)])].map(([id, name]) => `<button type="button" class="chip ${id === cook ? 'on' : ''}" data-cook="${esc(id)}" aria-pressed="${id === cook}">${esc(name)}</button>`).join('')}</div>
    <p class="label">${t('quickPicks')}</p><div class="chips"><button type="button" class="chip" data-quick="eatOut"><i class="em">🍴</i>${t('eatOut')}</button><button type="button" class="chip" data-quick="leftovers"><i class="em">🥡</i>${t('leftovers')}</button>${recipes.length + wheel.length > 1 ? `<button type="button" class="chip" id="surprise"><i class="em">🎲</i>${t('surprise')}</button>` : ''}</div>
    ${recipes.length || wheel.length ? `<p class="label">${t('ourRecipes')}</p><div class="dishes">${recipes.map((r) => `<button type="button" class="dish" data-recipe="${esc(r.id)}">${art(r)}<span class="t">${esc(r.name)}</span></button>`).join('')}${wheel.map((d) => `<button type="button" class="dish" data-wheel="${esc(d)}">${art({ name: d })}<span class="t">${esc(d)}</span></button>`).join('')}</div>` : ''}
    ${!recipes.length && !app.isScreen() ? `<div class="card p-sand starter"><p><b>${t('noRecipes')}</b></p><p class="small">${say(t('starterHint'))}</p><button type="button" class="btn primary wide" id="starters"><i class="em">✨</i>${t('addStarters')}</button></div>` : ''}`);
  const choose = (dish) => {
    if (cook) remember('homeos-cook', cook);
    const m = plan(app, date, slot, dish, cook);
    if (dish.items?.length) mealSheet(app, m.id); else { closeSheet(); toast(t('saved')); }
  };
  s.querySelectorAll('[data-cook]').forEach((b) => { b.onclick = () => { cook = b.dataset.cook; s.querySelectorAll('[data-cook]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); }; });
  s.querySelectorAll('[data-quick]').forEach((b) => { b.onclick = () => choose({ name: t(b.dataset.quick).replace(/\u00a0/g, ' '), pic: b.dataset.quick === 'eatOut' ? '🍴' : '🥡' }); });
  s.querySelectorAll('[data-recipe]').forEach((b) => { b.onclick = () => choose(recipes.find((r) => r.id === b.dataset.recipe)); });
  s.querySelectorAll('[data-wheel]').forEach((b) => { b.onclick = () => choose({ name: b.dataset.wheel }); });
  onSubmit(s, (f) => {
    const name = L.cap(f.dish.value);
    if (!name) return f.dish.focus();
    choose(recipes.find((r) => r.name.toLowerCase() === name.toLowerCase()) || { name });
  });
  const surprise = $('#surprise', s);
  if (surprise) surprise.onclick = () => {
    // not something already planned this week, when there is a choice
    const near = new Set(app.S.meals.filter((m) => Math.abs(L.daysBetween(m.date, date)) < 7).map((m) => m.name));
    const all = [...recipes, ...wheel.map((name) => ({ name }))], fresh = all.filter((d) => !near.has(d.name));
    const from = fresh.length ? fresh : all;
    choose(from[Math.floor(Math.random() * from.length)]);
  };
  const starters = $('#starters', s);
  if (starters) starters.onclick = () => { starters.disabled = true; addStarters(app); setTimeout(() => planSheet(app, date, slot), 400); };
}
function addStarters(app) {
  const have = new Set(app.S.recipes.filter((r) => r.live).map((r) => r.name.toLowerCase()));
  for (const r of starterRecipes()) if (!have.has(r.name.toLowerCase())) app.act(app.actions().saveRecipe({ ...r, name: r.name }));
  toast(t('startersAdded'));
}

/* ---------- the family's recipes ---------- */
export function recipesSheet(app) {
  const recipes = book(app);
  const s = openSheet(t('ourRecipes'), `<div class="stack"><button class="btn primary" id="new"><i class="em">＋</i>${t('newRecipe')}</button>${recipes.length ? '' : `<button class="btn" id="starters"><i class="em">✨</i>${t('addStarters')}</button><p class="muted small">${t('starterHint')}</p>`}</div>
    <div class="dishes gap">${recipes.map((r) => `<button type="button" class="dish" data-recipe="${esc(r.id)}">${art(r)}<span class="t">${esc(r.name)}</span></button>`).join('')}</div>`);
  $('#new', s).onclick = () => recipeSheet(app, null, () => setTimeout(() => recipesSheet(app), 300));
  s.querySelectorAll('[data-recipe]').forEach((b) => { b.onclick = () => recipeSheet(app, recipes.find((r) => r.id === b.dataset.recipe), () => setTimeout(() => recipesSheet(app), 300)); });
  const starters = $('#starters', s);
  if (starters) starters.onclick = () => { addStarters(app); setTimeout(() => recipesSheet(app), 400); };
}
export function recipeSheet(app, r, done = () => {}) {
  let img = picture(r?.img) ? r.img : '', busy = null;
  const s = openSheet(t(r?.id ? 'editRecipe' : 'newRecipe'), `<form class="stack" novalidate>
    ${app.canImport() && !r?.id ? `<button type="button" class="btn" id="magic"><i class="em">✨</i>${t('readRecipe')}</button>` : ''}
    <label>${t('dishName')}<input name="dish" autocapitalize="words" maxlength="60" value="${esc(r?.name || '')}"></label>
    <div class="recipephoto"><img class="preview" alt="" ${img ? `src="${esc(img)}"` : 'hidden'}><label class="btn filebtn"><input type="file" accept="image/*" name="photo"><span><i class="em">📷</i>${t('addPhoto')}</span></label></div>
    <label>${t('servesHow')}<input name="serves" inputmode="numeric" maxlength="2" value="${esc(r?.serves || 5)}"></label>
    <label>${t('ingredients')}<textarea name="items" rows="6" autocapitalize="words" placeholder="${esc(t('ingredientsHint'))}">${esc(M.writeIngredients(r?.items))}</textarea></label>
    <p class="muted small">${t('oneEach')}</p>
    <label>${t('howToCook')}<textarea name="steps" rows="5" maxlength="4000">${esc(r?.steps || '')}</textarea></label>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button>
    ${r?.id ? `<button class="btn danger" type="button" id="del">${t('remove')}</button>` : ''}</form>`);
  const f = $('form', s), show = () => { const p = $('.preview', s); p.src = img; p.hidden = !img; };
  f.elements.photo.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) busy = app.shrink(file, 720, 150000).then((x) => { img = x.img; show(); }).catch(() => { $('.error', s).textContent = t('receiptBad'); });
  });
  const magic = $('#magic', s);
  if (magic) magic.onclick = () => app.readRecipe((found) => recipeSheet(app, { ...found, img }, done));
  let saved = false;
  onSubmit(s, async () => {
    const name = L.cap(f.elements.dish.value);
    if (!name) { $('.error', s).textContent = t('nameFirst'); return f.elements.dish.focus(); }
    if (saved) return;
    saved = true;
    await busy;
    const recipe = { id: r?.id || app.newId('recipes'), by: r?.by, name, pic: r?.name === name && r?.pic ? r.pic : dishPic(name), serves: Math.min(50, Math.max(0, parseInt(f.elements.serves.value, 10) || 0)),
      items: M.readIngredients(f.elements.items.value), steps: f.elements.steps.value.trim(), img, live: true };
    app.act(app.actions().saveRecipe(recipe));
    app.S.recipes = [...app.S.recipes.filter((x) => x.id !== recipe.id), recipe];
    closeSheet();
    toast(t('saved'));
    done(recipe);
    app.repaint();
  });
  const del = $('#del', s);
  if (del) del.onclick = () => { if (!armed(del)) return; app.act(app.actions().removeRecipe(r)); closeSheet(); toast(r.name + ' ×', () => app.act(app.actions().saveRecipe(r))); };
}

// A plain "Dinner" event today says the same thing as the dinner card, so the card carries its time instead.
export const dinnerEvent = (app) => (mealOn(app, app.S.today, 'dinner') ? L.eventsOn(app.S.events, app.S.today).find((e) => e.time && /^(dinner|makan malam)$/i.test(e.title.trim())) : null);

// Tonight's dinner as the big card on a quiet Home, or the small one beside an event.
export function dinnerCard(app, big) {
  const m = mealOn(app, app.S.today, 'dinner');
  if (!m) return `<button class="next ${big ? 'big' : ''} p-peach" data-act="planDinner"><span class="pic">🍽️</span><span class="words"><small>${t('tonightDinner')}</small><b>${t('planDinner')}</b><span class="when">${t('tapToChoose')}</span></span></button>`;
  const left = M.stillToBuy(m.id, app.S.shopping), at = dinnerEvent(app);
  return `<button class="next ${big ? 'big' : ''} p-peach" data-act="meal" data-id="${esc(m.id)}">${artOf(app, m)}<span class="words"><small>${t('tonightDinner')}</small><b>${say(m.name)}</b><span class="when">${at ? `<span>${esc(fmtClock(at.time))}</span>` : ''}${left.length ? `<span>${t(left.length === 1 ? 'oneToBuy' : 'nToBuy', { n: left.length })}</span>` : m.cook ? cookLine(app, m) : ''}</span></span></button>`;
}
