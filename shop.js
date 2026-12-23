// Shop mode: big rows for one hand, and the screen stays on.
import { t } from './i18n.js';
import { $, esc, openOverlay, closeOverlay, openSheet, closeSheet, toast } from './ui.js';
import { itemPic } from './pictures.js';
import { SHOP_CATS } from './actions.js';

export function openShop(app) {
  const bought = new Set();
  let lock = null, open = true, told = false;
  const stayAwake = async () => {
    if (!open || document.hidden) return;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: the screen may sleep */ }
  };
  document.addEventListener('visibilitychange', stayAwake);
  stayAwake();

  const row = (i) => {
    const got = i.status === 'bought';
    return `<button class="shoprow ${got ? 'got' : ''}" data-item="${esc(i.id)}" aria-pressed="${got}">
      <span class="pic">${itemPic(i.name, i.cat)}</span><span class="title">${esc(i.name)}${i.qty ? ` <em>${esc(i.qty)}</em>` : ''}${i.who ? `<span class="sub">${esc(t('forWho', { name: app.nameOf(i.who) }))}</span>` : ''}</span><span class="tick">${got ? '✓' : ''}</span></button>`;
  };
  openOverlay('shopmode', (box) => {
    const items = app.S.shopping.filter((i) => !i.gone).sort((a, b) => SHOP_CATS.indexOf(a.cat) - SHOP_CATS.indexOf(b.cat) || a.name.localeCompare(b.name));
    const need = items.filter((i) => i.status === 'need');
    const got = items.filter((i) => i.status === 'bought');
    box.innerHTML = `<div class="fullin">
      <div class="fullhead"><h1>${t('shopping')} <span class="muted">${need.length || ''}</span></h1><button class="btn primary" id="shopdone">${t('shopDone')}</button></div>
      ${app.canTell() ? `<button class="btn wide" id="tellshop" ${told ? 'disabled' : ''}>🔔 ${t(told ? 'shopTold' : 'shopTell')}</button>` : ''}
      ${need.length ? need.map(row).join('') : `<p class="card">${t('allGot')}</p>`}
      ${got.map(row).join('')}</div>`;
    box.querySelectorAll('[data-item]').forEach((b) => {
      b.onclick = () => {
        const item = app.S.shopping.find((i) => i.id === b.dataset.item);
        const buy = item.status !== 'bought';
        buy ? bought.add(item.id) : bought.delete(item.id);
        app.act(app.actions().setBought(item, buy));
      };
    });
    $('#shopdone', box).onclick = () => closeOverlay();
    const tell = $('#tellshop', box);
    if (tell) tell.onclick = () => { if (told) return; told = true; tell.disabled = true; app.tellShopping(); toast(t('shopTold')); };
  }, () => {
    open = false;
    document.removeEventListener('visibilitychange', stayAwake);
    lock?.release().catch(() => {});
    if (!bought.size || !app.canMoney() || !app.S.me) return;
    const s = openSheet(t('shopAsk'), `<div class="stack"><button class="btn primary" id="yes">📷 ${t('recordSpend')}</button><button class="btn" id="no">${t('notNow')}</button></div>`);
    $('#yes', s).onclick = () => app.spend();
    $('#no', s).onclick = () => closeSheet();
  });
}
