// Pull down from the very top to load the app afresh. A home screen app has no reload button of its own.
// Not on the Family screen, which has one, and never while a sheet or full page is open.
const FAR = 120; // how far the finger travels before letting go reloads

export function initPull(before) {
  let from = null, pulled = 0, mark = null;
  const drop = () => { from = null; pulled = 0; mark?.remove(); mark = null; };
  const blocked = (el) => document.documentElement.classList.contains('tv') || document.body.classList.contains('locked')
    || window.scrollY > 0 || !!el.closest?.('.tlscroll'); // the day's timeline scrolls by itself

  document.addEventListener('touchstart', (e) => {
    drop();
    if (e.touches.length === 1 && !blocked(e.target)) from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!from) return;
    const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
    // sideways, upwards or a second finger: this is something else
    if (e.touches.length > 1 || window.scrollY > 0 || dy < -10 || (!mark && Math.abs(dx) > 12 && Math.abs(dx) > dy)) return drop();
    pulled = dy;
    if (pulled < 24) { mark?.remove(); mark = null; return; }
    if (!mark) {
      mark = document.createElement('div');
      mark.className = 'pullmark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '↻';
      document.body.append(mark);
    }
    const share = Math.min(1, pulled / FAR);
    mark.style.transform = `translate(-50%, ${share * 56}px) rotate(${share * 300}deg)`;
    mark.style.opacity = share;
    mark.classList.toggle('ready', pulled >= FAR);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!mark || pulled < FAR) return drop();
    from = null;
    mark.classList.add('going');
    before?.();
    setTimeout(() => location.reload(), 300); // a moment for anything just tapped to be saved
  });
  document.addEventListener('touchcancel', drop);
}
