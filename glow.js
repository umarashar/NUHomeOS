// The soft patches of colour behind the page, on phones. They are nothing but blur, so each of the two sheets is drawn
// once as a tiny picture and stretched: it looks the same, and the phone has almost nothing to redraw when the app
// comes back to the front. (As page-sized gradients they were about 34 MB each on a large iPhone.)
// Same patches, sizes and order as the stylesheet had: [colour, x%, y%, width%, height%, where it ends].
const WARM = [['glow-warm', 70, 74, 60, 28, 0.72], ['glow-soft', 82, 30, 48, 24, 0.72], ['glow-warm', 28, 20, 70, 34, 0.7]];
const COOL = [['glow-cool', 78, 18, 44, 18, 0.72], ['glow-cool', 30, 84, 54, 22, 0.72], ['glow-soft', 80, 62, 52, 24, 0.72], ['glow-cool', 18, 54, 56, 26, 0.72]];
const W = 120, H = 260;

// '#rrggbbaa' or 'rgb(r g b / a)' as [r, g, b, a]
export function parts(colour) {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour.trim());
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(hex[2] ? parseInt(hex[2], 16) / 255 : 1);
  const n = (colour.match(/[\d.]+/g) || []).map(Number);
  return n.length >= 3 ? [n[0], n[1], n[2], n[3] ?? 1] : null;
}

function draw(patches, colours) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  for (const [name, x, y, w, h, end] of patches) {
    const [r, gr, b, a] = colours[name];
    g.setTransform((w / 100) * W, 0, 0, (h / 100) * H, (x / 100) * W, (y / 100) * H);
    const fade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, `rgba(${r},${gr},${b},${a})`);
    fade.addColorStop(end, `rgba(${r},${gr},${b},0)`);
    g.fillStyle = fade;
    g.fillRect(-1, -1, 2, 2);
  }
  return canvas.toDataURL('image/png');
}

let now = '', sheets = [];
// Called with the day's colours. A new sheet takes over exactly where the old one had drifted to.
export async function paintGlow(set) {
  const key = ['glow-warm', 'glow-soft', 'glow-cool'].map((n) => set[n]).join();
  if (key === now) return;
  now = key;
  try {
    const colours = Object.fromEntries(['glow-warm', 'glow-soft', 'glow-cool'].map((n) => [n, parts(set[n])]));
    const next = await Promise.all([['warm', WARM], ['cool', COOL]].map(async ([name, patches]) => {
      const img = new Image();
      img.className = 'glow ' + name; img.alt = ''; img.setAttribute('aria-hidden', 'true');
      img.src = draw(patches, colours);
      await img.decode();
      return img;
    }));
    if (key !== now) return; // the colours moved on while these were being drawn
    const at = sheets.map((s) => s.getAnimations?.()[0]?.currentTime);
    document.body.prepend(...next);
    next.forEach((s, i) => { const a = s.getAnimations?.()[0]; if (a && at[i] != null) a.currentTime = at[i]; });
    sheets.forEach((s) => s.remove());
    sheets = next;
    document.documentElement.classList.add('glowing');
  } catch (err) { now = ''; console.error('glow', err); } // the stylesheet's own gradients stay
}
