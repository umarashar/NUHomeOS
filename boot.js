// Paints the last used background before anything else loads, so a reload at night does not flash white.
try {
  const [colour, night] = JSON.parse(localStorage.getItem('homeos-bg'));
  if (/^#[0-9a-f]{6}$/i.test(colour)) {
    document.documentElement.style.background = colour;
    document.documentElement.style.colorScheme = night ? 'dark' : 'light';
  }
} catch { /* first visit, or storage is off */ }
