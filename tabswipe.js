// Swipe sideways across the page to go to the next or previous one on the bottom bar. A trial: only the
// owner's login has it. Events, the day's timeline, form fields and sideways lists keep their own swipes.
const FAR = 55; // how far the finger travels
const EDGE = 24; // the screen's very edges belong to the phone
const OWN = '[data-ev], .next, .swipetray, .tlscroll, input, textarea, select';

const scrollsSideways = (el) => {
  for (; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
};

export function initTabSwipe(allowed) {
  let from = null, across = false;
  document.addEventListener('touchstart', (e) => {
    const x = e.touches[0].clientX, el = e.target;
    across = false;
    // anywhere on the page counts, the empty space under a short page too; the bars and sheets do not
    from = e.touches.length === 1 && allowed() && !document.documentElement.classList.contains('tv') && !document.body.classList.contains('locked')
      && x > EDGE && x < innerWidth - EDGE && document.querySelector('#tabs') && !el.closest?.('#tabs, .fab, #sheet, #toast') && !el.closest?.(OWN)
      && !document.querySelector('.swipetray') && !scrollsSideways(el)
      ? { x, y: e.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!from) return;
    const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
    if (e.touches.length > 1) from = null;
    else if (!across) {
      // settle which way the finger is going early, before the phone takes it as a scroll
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) from = null;
      else if (Math.abs(dx) > 10) across = true;
    }
    if (from && across && e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', (e) => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from.x;
    from = null;
    if (!across || Math.abs(dx) < FAR) return;
    const tabs = [...document.querySelectorAll('#tabs [data-id]')];
    const next = tabs[tabs.findIndex((b) => b.classList.contains('on')) + (dx < 0 ? 1 : -1)];
    if (!next || !tabs.some((b) => b.classList.contains('on'))) return; // the ends do not wrap round
    next.click();
    window.scrollTo(0, 0);
    const main = document.querySelector('main');
    main.classList.remove('from-left', 'from-right');
    void main.offsetWidth; // start the slide again
    main.classList.add(dx < 0 ? 'from-right' : 'from-left');
  });
  document.addEventListener('touchcancel', () => { from = null; });
}
