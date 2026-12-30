// Pick things by category, say how much of each, then add them all to the shopping list at once.
import { t, getLang } from './i18n.js';
import { $, esc, say, openOverlay, closeOverlay, toast } from './ui.js';
import { GROUPS, PICKS } from './icons.js';
import { lineIcon, itemIcon, pickOf } from './pictures.js';
import * as L from './logic.js';

const UNITS = ['pcs', 'kg', 'g', 'pack', 'bottle'];
const STEP = { g: 100 };

// add(name, qty, category) puts one thing on the list. onList(name) says whether it is there already.
export function openPicker({ add, onList }) {
  const at = { en: 0, ms: 1, id: 2 }[getLang()] ?? 0;
  const basket = new Map(); // name shown -> { qty, unit, cat }
  let group = GROUPS[0][0], query = '', active = null;

  const unitOf = (name) => { const p = pickOf(name); return GROUPS.find(([id]) => id === p?.g)?.[2] || 'pcs'; };
  const pick = (name) => {
    if (onList(name)) return toast(t('alreadyOn'));
    if (!basket.has(name)) {
      const unit = unitOf(name);
      basket.set(name, { unit, qty: unit === 'g' ? '100' : '1', cat: pickOf(name)?.c });
    }
    active = name;
    paint();
  };
  const tile = (name) => {
    const b = basket.get(name), listed = onList(name);
    return `<button type="button" class="picktile ${b ? 'on' : ''} ${name === active ? 'now' : ''} ${listed ? 'listed' : ''}" data-pick="${esc(name)}" aria-pressed="${!!b}">
      ${itemIcon(name)}<span>${say(name)}</span>${b ? `<small>${esc((b.qty || '1') + ' ' + t('unit_' + b.unit))}</small>` : listed ? `<small>✓ ${t('pickListed')}</small>` : ''}</button>`;
  };

  let box;
  function paint() {
    if (!box || !$('.pickgrid', box)) return;
    const q = query.trim().toLowerCase();
    const found = PICKS.filter((p) => (q ? p[4].some((n) => n.toLowerCase().includes(q)) || (p[5] || '').includes(q) : p[1] === group)).map((p) => p[4][at]);
    const typed = L.cap(query.trim());
    const names = [...new Set(found)];
    $('.pickgrid', box).innerHTML = names.map(tile).join('')
      + (typed && !names.some((n) => n.toLowerCase() === typed.toLowerCase()) ? `<button type="button" class="picknew" data-pick="${esc(typed)}">${say(t('pickNew', { name: typed }))}</button>` : '');
    box.querySelectorAll('[data-group]').forEach((c) => c.setAttribute('aria-pressed', !q && c.dataset.group === group));
    const b = active && basket.get(active);
    $('.pickamount', box).innerHTML = b ? `<div class="pickname"><b>${say(active)}</b><button type="button" class="link" data-do="remove">${t('pickRemove')}</button></div>
      <div class="pickqty"><button type="button" data-do="less" aria-label="${t('pickLess')}">−</button><input inputmode="decimal" maxlength="7" value="${esc(b.qty)}" aria-label="${t('qty')}"><button type="button" data-do="more" aria-label="${t('pickMore')}">+</button></div>
      <div class="pickunits">${UNITS.map((u) => `<button type="button" data-unit="${u}" aria-pressed="${b.unit === u}">${t('unit_' + u)}</button>`).join('')}</div>` : '';
    $('.pickamount', box).hidden = !b;
    $('.pickadd', box).textContent = t('pickAdd', { n: basket.size });
    $('.pickfoot', box).hidden = !basket.size;
  }
  // a typed amount is kept as it is typed, so the box is not redrawn under the finger
  const typedQty = (input) => {
    input.value = input.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    const b = basket.get(active);
    b.qty = input.value;
    const small = box.querySelector('.picktile.now small');
    if (small) small.textContent = (b.qty || '1') + ' ' + t('unit_' + b.unit);
  };
  const done = () => {
    let n = 0;
    for (const [name, b] of basket) if (add(name, `${parseFloat(b.qty) || 1} ${t('unit_' + b.unit)}`, b.cat)) n++;
    closeOverlay();
    if (n) toast(t('pickDone', { n }));
  };

  // The page is built once. New data only redraws the parts, so typing is never interrupted.
  openOverlay('picker', (el) => {
    box = el;
    if ($('.pickgrid', el)) return paint();
    el.innerHTML = `<div class="pickpage">
      <div class="pickhead"><h1>${t('pickTitle')}</h1><button type="button" class="iconbtn" data-do="close" aria-label="${t('close')}">×</button></div>
      <input class="picksearch" type="search" autocomplete="off" autocapitalize="words" enterkeyhint="search" maxlength="80" placeholder="${t('pickSearch')}" aria-label="${t('pickSearch')}">
      <div class="pickcats">${GROUPS.map(([id, names]) => `<button type="button" data-group="${id}">${esc(names[at])}</button>`).join('')}</div>
      <div class="pickscroll"><div class="pickgrid"></div></div>
      <div class="pickamount" hidden></div>
      <div class="pickfoot" hidden><button type="button" class="btn primary wide pickadd" data-do="add"></button></div></div>`;
    paint();
    el.addEventListener('input', (e) => {
      if (e.target.matches('.picksearch')) { query = e.target.value; paint(); $('.pickscroll', el).scrollTop = 0; } else typedQty(e.target);
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pick) return pick(b.dataset.pick);
      if (b.dataset.group) {
        group = b.dataset.group; query = ''; $('.picksearch', el).value = '';
        paint(); $('.pickscroll', el).scrollTop = 0;
        return b.scrollIntoView({ inline: 'center', block: 'nearest' });
      }
      const now = basket.get(active);
      if (b.dataset.unit) {
        // 100 grams is a sensible start, 100 kilos is not
        if (b.dataset.unit === 'g' && now.qty === '1') now.qty = '100'; else if (now.unit === 'g' && now.qty === '100') now.qty = '1';
        now.unit = b.dataset.unit;
      } else if (b.dataset.do === 'less' || b.dataset.do === 'more') {
        const step = STEP[now.unit] || 1;
        now.qty = String(Math.max(step, (parseFloat(now.qty) || 0) + (b.dataset.do === 'more' ? step : -step)));
      } else if (b.dataset.do === 'remove') {
        basket.delete(active); active = [...basket.keys()].pop() || null;
      } else if (b.dataset.do === 'close') return closeOverlay();
      else if (b.dataset.do === 'add') return done();
      paint();
    });
  });
}
