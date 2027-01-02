// Pull down from the very top to load the app afresh. A home screen app has no reload button of its own.
// Not on the Family screen, which has one, and never while a sheet or full page is open.
// The app moves the page itself: with the phone's own bounce, the arrow rode up and off the screen on letting go.
const FAR = 120; // how far the finger travels before letting go reloads
const REST = 60; // how far the page stays down while it loads

const parts = () => [...document.querySelectorAll('#app > .banner, #app > .top, #app > main')];
const shift = (y, eased) => parts().forEach((el) => {
  el.style.transition = eased ? 'translate 0.25s ease-out' : '';
  el.style.translate = y ? `0 ${y}px` : '';
});

export function initPull(before, newest) {
  let from = null, pulled = 0, mark = null, going = false;
  const drop = () => {
    from = null; pulled = 0;
    if (!mark) return;
    const old = mark;
    mark = null;
    shift(0, true);
    old.classList.add('away'); // it fades where it is
    setTimeout(() => old.remove(), 250);
  };
  const blocked = (el) => going || document.documentElement.classList.contains('tv') || document.body.classList.contains('locked')
    || document.querySelector('#app').scrollTop > 0 || !document.querySelector('#tabs') || !!el.closest?.('.tlscroll, .loanchart, #tabs'); // the day's timeline scrolls by itself

  document.addEventListener('touchstart', (e) => {
    drop();
    if (e.touches.length === 1 && !blocked(e.target)) from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!from) return;
    const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
    // sideways, upwards or a second finger: this is something else
    if (e.touches.length > 1 || (!mark && (dy < 0 || Math.abs(dx) > Math.max(dy, 0)))) return drop();
    if (e.cancelable) e.preventDefault(); // holds the phone's bounce back
    pulled = Math.max(0, dy);
    if (!mark) {
      if (pulled < 10) return;
      mark = document.createElement('div');
      mark.className = 'pullmark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '↻';
      document.body.append(mark);
    }
    const share = Math.min(1, pulled / FAR);
    shift(Math.min(90, pulled * 0.5));
    mark.style.rotate = `${share * 300}deg`;
    mark.style.scale = 0.5 + share / 2;
    mark.style.opacity = share;
    mark.classList.toggle('ready', pulled >= FAR);
  }, { passive: false });
  document.addEventListener('touchend', () => {
    if (!mark || pulled < FAR) return drop();
    from = null; going = true;
    shift(REST, true);
    mark.style.rotate = ''; mark.style.scale = '';
    mark.classList.add('going');
    before?.();
    // a moment for anything just tapped to be saved, and for a new version to arrive, but never a long wait
    const pause = (ms) => new Promise((done) => setTimeout(done, ms));
    Promise.all([pause(450), Promise.race([Promise.resolve(newest?.()).catch(() => {}), pause(6000)])]).then(() => location.reload());
  });
  document.addEventListener('touchcancel', drop);
}
