// Swipe sideways to move between the pages on the bottom bar: the page follows the finger, the next one comes
// in beside it, and the bar's highlight travels with them.
// Events (to the left), the day's timeline, form fields and sideways lists keep their own swipes.
const GAP = 12; // the dark seam between two pages
const EDGE = 24; // the screen's very edges belong to the phone
const OWN = '.loanchart, .swipetray, .tlscroll, input, textarea, select';
const EVENT = '[data-ev], .next[data-act="event"], .notice[data-nid]';
const EASE = '0.28s cubic-bezier(0.2, 0.8, 0.2, 1)';

const scrolled = () => document.querySelector('#app').scrollTop; // on a phone the app scrolls, not the window

const buttons = () => [...document.querySelectorAll('#tabs [data-id]')];
const scrollsSideways = (el) => {
  for (; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
};

// Turning the phone can report the new size before the bar has been laid out again, which left the highlight
// at its sideways width. Watching the bar itself measures it only once it has settled.
const watched = new WeakSet();
const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => placePill()) : null;
function watch(nav) {
  if (!sizes || watched.has(nav)) return;
  watched.add(nav);
  sizes.observe(nav);
}

// The highlight behind the page's button. `towards` and `share` place it part of the way to another.
export function placePill(towards = null, share = 0) {
  const nav = document.querySelector('#tabs');
  if (!nav) return;
  watch(nav);
  const on = nav.querySelector('button.on');
  nav.classList.toggle('nopill', !on);
  if (!on) return;
  const to = towards || on;
  nav.style.setProperty('--px', on.offsetLeft + (to.offsetLeft - on.offsetLeft) * share + 'px');
  nav.style.setProperty('--pw', on.offsetWidth + (to.offsetWidth - on.offsetWidth) * share + 'px');
}

// `pages` paints a neighbouring page (peek), puts it away (drop) and moves to it (go).
export function initTabSwipe(allowed, pages) {
  let from = null, drag = null, busy = false, points = [];

  const movers = () => [document.querySelector('#app > .top'), document.querySelector('#app > main'), drag?.head].filter(Boolean);
  // not innerWidth, which grows while the neighbouring page sticks out past the screen
  const wide = () => document.documentElement.clientWidth;
  const step = () => wide() + GAP;

  function clearNeighbour() {
    if (!drag?.id) return;
    const section = document.querySelector('#scr-' + drag.id);
    section?.removeAttribute('style');
    pages.drop(drag.id);
    drag.head?.remove();
    drag.seam?.remove();
    drag.id = drag.head = drag.seam = null;
  }

  // side is 1 for the page on the right, -1 for the one on the left
  function setNeighbour(side) {
    const all = buttons(), next = all[all.findIndex((b) => b.classList.contains('on')) + side];
    if ((next?.dataset.id || null) === drag.id) return;
    clearNeighbour();
    if (!next) return;
    const id = next.dataset.id, title = pages.peek(id);
    const main = document.querySelector('#app > main'), top = document.querySelector('#app > .top');
    const style = getComputedStyle(main);
    const section = document.querySelector('#scr-' + id);
    // beside the page that is leaving, and starting where its own top would be
    Object.assign(section.style, {
      position: 'absolute', top: scrolled() + 'px', left: side * step() + parseFloat(style.paddingLeft) + 'px',
      width: main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 'px',
    });
    const head = top.cloneNode(true);
    head.querySelector('h1').textContent = title;
    head.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    head.setAttribute('aria-hidden', 'true');
    Object.assign(head.style, {
      position: 'absolute', margin: '0', top: top.offsetTop + scrolled() + 'px', left: top.offsetLeft + side * step() + 'px', width: top.offsetWidth + 'px',
    });
    document.querySelector('#app').append(head);
    const seam = document.createElement('div');
    seam.className = 'swipeseam';
    // inside the page, so the two move as one: moved on its own, the line trailed behind a quick swipe
    seam.style.cssText = `left:${(side > 0 ? wide() : -GAP) - main.offsetLeft}px;top:${scrolled() - main.offsetTop}px;height:${innerHeight}px`;
    main.append(seam);
    Object.assign(drag, { id, head, seam, button: next, side });
  }

  function place(x, eased) {
    for (const el of movers()) {
      el.style.transition = eased ? `translate ${EASE}` : '';
      el.style.translate = `${x}px 0`;
    }
    const nav = document.querySelector('#tabs');
    nav.classList.toggle('dragging', !eased);
    placePill(drag.id ? drag.button : null, Math.min(1, Math.abs(x) / step()));
  }

  function finish() {
    for (const el of movers()) { el.style.transition = ''; el.style.translate = ''; }
    clearNeighbour();
    document.documentElement.classList.remove('swiping');
    document.querySelector('#tabs')?.classList.remove('dragging');
    drag = null;
    busy = false;
    placePill();
  }

  document.addEventListener('touchstart', (e) => {
    const x = e.touches[0].clientX, el = e.target;
    if (drag) return;
    // anywhere on the page counts, the empty space under a short page too; the bars and sheets do not
    from = !busy && e.touches.length === 1 && allowed() && !document.documentElement.classList.contains('tv') && !document.body.classList.contains('locked')
      && x > EDGE && x < wide() - EDGE && document.querySelector('#tabs button.on') && !el.closest?.('#tabs, .fab, #sheet, #toast') && !el.closest?.(OWN)
      && !document.querySelector('.swipetray') && !scrollsSideways(el)
      ? { x, y: e.touches[0].clientY, event: !!el.closest?.(EVENT) } : null;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!from || busy) return;
    const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
    if (e.touches.length > 1) return release(true);
    if (!drag) {
      // settle which way the finger is going early, before the phone takes it as a scroll
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { from = null; return; }
      if (Math.abs(dx) <= 10) return;
      if (from.event && dx < 0) { from = null; return; } // an event's own Edit and Delete
      drag = { id: null, head: null, seam: null, x: 0 };
      points = [];
      document.documentElement.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    if (dx) setNeighbour(dx < 0 ? 1 : -1);
    // past the first or last page it gives only a little
    drag.x = drag.id ? Math.max(-step(), Math.min(step(), dx)) : dx * 0.25;
    points.push({ x: dx, at: e.timeStamp });
    while (points.length > 2 && e.timeStamp - points[0].at > 100) points.shift();
    place(drag.x);
  }, { passive: false });

  function release(cancelled, at = 0) {
    from = null;
    if (!drag || busy) return;
    const first = points[0], last = points.at(-1);
    // a quick flick turns the page however short it was
    const speed = first && last && last.at > first.at && at - last.at < 80 ? (last.x - first.x) / (last.at - first.at) : 0;
    const ahead = drag.id ? -drag.side * speed : 0; // positive when flicking on towards the neighbour
    const go = !cancelled && !!drag.id && (ahead > 0.3 || (Math.abs(drag.x) > wide() * 0.4 && ahead > -0.3));
    busy = true;
    place(go ? -drag.side * step() : 0, true);
    setTimeout(() => {
      if (!go) return finish();
      pages.go(drag.id);
      requestAnimationFrame(finish); // after the new page has been drawn, in the same frame
    }, 290);
  }
  document.addEventListener('touchend', (e) => release(false, e.timeStamp));
  document.addEventListener('touchcancel', () => release(true));
  addEventListener('resize', () => placePill());
}
