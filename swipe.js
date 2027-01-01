// Slide an event to the left for Edit and Delete. One gesture for every place an event shows:
// the phone's Home and Calendar, and the Family screen's Home cards and calendar.
import { t } from './i18n.js';
import { esc } from './ui.js';
import { lineIcon } from './pictures.js';
import { canChange, eventSheet } from './calendar.js';
import * as L from './logic.js';

const ITEM = '[data-ev], .next[data-act="event"], .notice[data-nid]';
const GAP = 8;
let app, open = null, drag = null, swallow = false;

const turned = () => {
  const c = document.documentElement.classList;
  return !c.contains('turned') ? 0 : c.contains('turn-cw') ? 1 : -1;
};
// where the finger is in the app's own directions, also when the Family screen is turned on its side
export const point = (e) => {
  const way = turned();
  return way ? { x: way * e.clientY, y: -way * e.clientX } : { x: e.clientX, y: e.clientY };
};
const idOf = (el) => (el.dataset.nid ? [el.dataset.nid] : el.dataset.ev ? [el.dataset.ev, el.dataset.on] : el.dataset.id.split('|'));
// enough to find the same event again after the screen repaints itself
const keyOf = (el) => {
  const [id, day] = idOf(el);
  const kind = ['notice', 'next', 'evrow', 'tlev', 'bar'].find((c) => el.classList.contains(c));
  return { id, day, kind };
};
const find = (key) => [...document.querySelectorAll(ITEM)].find((el) => {
  const k = keyOf(el);
  return k.id === key.id && k.day === key.day && k.kind === key.kind;
});

// Builds the buttons just behind the item, in its own parent, so they scroll along with it.
function build(el, armed) {
  const [id] = idOf(el);
  // a notification has one button; an event has two
  const notice = el.dataset.nid ? app.S.inbox.find((x) => x.id === id) : null;
  const event = notice ? null : app.S.events.find((x) => x.id === id);
  if (!notice && !event) return null;
  const may = !notice && canChange(app, event);
  const tray = document.createElement('div');
  tray.className = `swipetray ${notice ? 'one' : may ? '' : 'locked'}`;
  tray.innerHTML = notice ? `<button type="button" class="swipedel">${lineIcon('Rubbish bin')}<span>${t('remove')}</span></button>`
    : may
    ? `<button type="button" class="swipeedit">${lineIcon('Edit')}<span>${t('swipeEdit')}</span></button>
       <button type="button" class="swipedel">${lineIcon('Rubbish bin')}<span>${t('remove')}</span></button>`
    : `<p>${lineIcon('Lock')}<span>${esc(t('swipeBy', { name: app.nameOf(event.addedBy) }))}</span></p>`;

  const parent = el.parentElement;
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  parent.classList.add('swipehost');
  parent.append(tray);
  const height = Math.min(Math.max(el.offsetHeight, 56), el.classList.contains('next') ? el.offsetHeight : 76);
  tray.style.height = height + 'px';
  tray.style.top = Math.max(0, el.offsetTop + (el.offsetHeight - height) / 2) + 'px';
  // stay inside the screen when the item sits near the right edge, as a timeline block can
  const page = el.closest('.tlbody, .tlbars') || parent;
  const right = el.offsetLeft + el.offsetWidth;
  const start = page === parent ? 0 : -parent.offsetLeft;
  const left = Math.max(start, Math.min(right, start + page.clientWidth) - tray.offsetWidth);
  tray.style.left = left + 'px';
  tray.dataset.reach = Math.max(0, right - left + GAP);

  // swiping and then tapping is already two steps, so no second question
  if (notice) tray.querySelector('.swipedel').onclick = () => { close(); app.removeNotice(notice); };
  if (may) {
    const del = tray.querySelector('.swipedel');
    const arm = () => {
      del.dataset.armed = '1';
      del.querySelector('span').textContent = t('swipeSure');
    };
    if (armed) arm();
    tray.querySelector('.swipeedit').onclick = () => { close(); eventSheet(app, event, el.dataset.on || el.dataset.id?.split('|')[1] || event.day); };
    // a second tap, as everywhere else in the app; the Undo message follows
    del.onclick = () => {
      if (!del.dataset.armed) return arm();
      close();
      // in a series only the date swiped goes; the whole series is removed from Edit
      const on = el.dataset.on || el.dataset.id?.split('|')[1];
      const span = event.repeat && event.repeat !== 'none' && on ? L.eventSpan(event, on) : null;
      if (span) app.removeOccurrence(event, span.from); else app.removeEvent(event);
    };
  }
  return tray;
}

// Rows and blocks slide. The Family screen's wide Home cards give up room instead, so they never cover their neighbour.
const slide = (el, x) => {
  if (el.classList.contains('next')) el.style.marginRight = x ? -x + 'px' : '';
  else el.style.transform = x ? `translateX(${x}px)` : '';
};
// measured once, before the item has moved
const reachOf = (tray) => Number(tray.dataset.reach);

function close() {
  if (!open) return;
  const { el, tray } = open;
  open = null;
  el.classList.remove('swiping', 'swiped');
  slide(el, 0);
  tray.parentElement?.classList.remove('swipehost');
  tray.remove();
}

function show(el, tray) {
  el.classList.remove('swiping');
  el.classList.add('swiped');
  slide(el, -reachOf(tray));
  open = { el, tray, key: keyOf(el) };
}

function down(e) {
  swallow = false;
  if (open) {
    if (open.tray.contains(e.target)) return;
    // a touch anywhere else only closes the buttons, it does not also open something
    swallow = true;
    const same = open.el.contains(e.target);
    close();
    if (!same && !e.target.closest(ITEM)) return;
  }
  const el = e.target.closest(ITEM);
  if (!el || e.button > 0) return;
  drag = { el, id: e.pointerId, from: point(e), tray: null, moved: 0 };
}

function move(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const at = point(e), dx = at.x - drag.from.x, dy = at.y - drag.from.y;
  if (!drag.tray) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // scrolling
    if (-dx < 12 || -dx < Math.abs(dy) * 1.4) return;
    drag.tray = build(drag.el);
    if (!drag.tray) { drag = null; return; }
    drag.el.classList.add('swiping');
    try { drag.el.setPointerCapture(e.pointerId); } catch { /* an old browser */ }
  }
  swallow = true;
  const full = reachOf(drag.tray);
  drag.moved = Math.max(0, Math.min(-dx, full + 16)); // how far to the left
  slide(drag.el, -drag.moved);
}

function up(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { el, tray, moved } = drag;
  drag = null;
  if (!tray) return;
  if (e.type === 'pointerup' && moved > Math.min(56, reachOf(tray) / 2)) return show(el, tray);
  el.classList.remove('swiping');
  slide(el, 0);
  tray.parentElement?.classList.remove('swipehost');
  tray.remove();
}

// The app redraws itself when data or the time changes: put the buttons back on the new copy.
function restore() {
  if (drag && !drag.el.isConnected) { drag.tray?.remove(); drag = null; }
  if (!open || (open.el.isConnected && open.tray.isConnected)) return;
  const { key, tray: old } = open;
  const armed = !!old.querySelector('.swipedel')?.dataset.armed;
  old.remove();
  open.el.classList.remove('swiped');
  slide(open.el, 0);
  open = null;
  const el = find(key);
  const tray = el && build(el, armed);
  if (!tray) return;
  el.classList.add('swiping'); // no second slide-in
  show(el, tray);
}

export function initSwipe(context) {
  app = context;
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('click', (e) => {
    if (!swallow || e.target.closest('.swipetray')) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('resize', close);
  new MutationObserver(restore).observe(document.getElementById('app'), { childList: true, subtree: true });
}
