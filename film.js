// The LG Swing puts its own screensaver over anything that is not a video. So while the photos are up, what is on
// the saver is painted onto a canvas and played back as a video on top of it. If the screen cannot do that, the
// video never appears and the ordinary photos stay.
let video = null, timer = 0;
const pictures = new Map(); // address -> Image
function picture(url) {
  let img = pictures.get(url);
  if (!img) {
    img = new Image(); img.src = url; pictures.set(url, img);
    if (pictures.size > 8) pictures.delete(pictures.keys().next().value);
  }
  return img.complete && img.naturalWidth ? img : null;
}

function paintPhoto(g, el, box) {
  const url = /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage)?.[1], img = url && picture(url);
  if (!img) return false;
  const r = el.getBoundingClientRect(), css = getComputedStyle(el);
  const fit = css.backgroundSize === 'contain' ? Math.min : Math.max;
  const s = fit(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
  g.save();
  g.beginPath(); g.rect(r.left - box.left, r.top - box.top, r.width, r.height); g.clip();
  if (css.filter !== 'none') g.filter = css.filter;
  const down = parseFloat(css.backgroundPositionY) / 100;
  g.drawImage(img, r.left - box.left + (r.width - w) / 2, r.top - box.top + (r.height - h) * (Number.isFinite(down) ? down : 0.5), w, h);
  g.restore();
  return true;
}

// the words are read off the page word by word, so they land where the page put them
function paintWords(g, root, box) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const css = getComputedStyle(node.parentElement);
    g.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    g.fillStyle = css.color;
    if ('letterSpacing' in g) g.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 10; g.shadowOffsetY = 1;
    for (const word of node.data.matchAll(/\S+/g)) {
      range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const size = g.measureText(word[0]), up = size.fontBoundingBoxAscent, down = size.fontBoundingBoxDescent;
      g.fillText(word[0], r.left - box.left, r.top - box.top + (r.height - up - down) / 2 + up);
    }
  }
  g.shadowColor = 'transparent';
}

// The Swing is slow at drawing, so each photo (blur and all) and the words are drawn once and kept.
// A fade then only has to lay the finished pictures over each other.
const FADE = 1800;
let kept = new WeakMap(); // element -> { key, canvas }
function layer(el, size, draw, also = '') {
  const key = also + el.innerHTML + size.width + 'x' + size.height;
  const have = kept.get(el);
  if (have?.key === key) return have.canvas;
  const canvas = have?.canvas || document.createElement('canvas');
  canvas.width = size.width; canvas.height = size.height;
  const g = canvas.getContext('2d');
  g.scale(size.k, size.k);
  if (draw(g) !== false) kept.set(el, { key, canvas });
  else kept.set(el, { key: '', canvas });
  return canvas;
}

function paint(g, room, size, shown) {
  const box = room.getBoundingClientRect(), now = performance.now();
  let fading = false;
  g.globalAlpha = 1;
  g.fillStyle = '#000'; g.fillRect(0, 0, size.width, size.height);
  const shots = [...room.querySelectorAll('.shot')].sort((a) => (a.classList.contains('in') ? 1 : -1));
  for (const shot of shots) {
    if (!shot.children.length) continue;
    const on = shot.classList.contains('in');
    let state = shown.get(shot);
    if (!state || state.on !== on) shown.set(shot, state = { on, since: now });
    const part = Math.min(1, (now - state.since) / FADE);
    if (part < 1) fading = true;
    // the new photo fades in over the old one, which stays solid underneath until it is covered
    if (!on && part >= 1) continue;
    let ready = true;
    const picture = layer(shot, size, (c) => { for (const el of shot.children) ready = paintPhoto(c, el, box) && ready; return ready; });
    if (!ready) { shown.delete(shot); fading = true; continue; }
    g.globalAlpha = on ? part : 1;
    g.drawImage(picture, 0, 0);
  }
  g.globalAlpha = 1;
  const info = room.querySelector('.info');
  if (info) {
    g.drawImage(layer(info, size, (c) => {
      if (room.classList.contains('night')) { c.fillStyle = 'rgba(0,0,0,.75)'; c.fillRect(0, 0, box.width, box.height); }
      const shade = info.querySelector('.shade');
      if (shade) {
        const r = shade.getBoundingClientRect(), fade = c.createLinearGradient(0, r.top - box.top, 0, r.bottom - box.top);
        fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,.62)');
        c.fillStyle = fade; c.fillRect(0, r.top - box.top, box.width, r.height);
      }
      c.textBaseline = 'alphabetic';
      paintWords(c, info, box);
      return document.fonts.status === 'loaded';
      // the clock is brighter once a photo is behind it, so that redraws the words too
    }, room.querySelector('.shot.in') ? 'photo' : ''), 0, 0);
  }
  return fading;
}

export function stopFilm() {
  clearTimeout(timer); timer = 0;
  video?.parentElement?.classList.remove('filmed');
  kept = new WeakMap();
  video?.srcObject?.getTracks().forEach((track) => track.stop());
  video?.remove(); video = null;
}
export function startFilm(room) {
  stopFilm();
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g || !canvas.captureStream) return;
  // drawn no wider than 1280, and stretched to fill: much less work, and hard to tell apart on a photo
  const size = {};
  const fit = () => {
    size.k = Math.min(1, 1280 / room.offsetWidth);
    size.width = Math.round(room.offsetWidth * size.k); size.height = Math.round(room.offsetHeight * size.k);
    if (canvas.width !== size.width || canvas.height !== size.height) { canvas.width = size.width; canvas.height = size.height; }
  };
  const states = new WeakMap();
  fit();
  video = document.createElement('video');
  video.className = 'film';
  video.muted = true; video.playsInline = true;
  const shown = video;
  const frame = () => {
    if (video !== shown) return;
    if (!room.isConnected) return stopFilm();
    fit();
    let fading = false;
    try { fading = paint(g, room, size, states); } catch (err) { console.error('film', err); return stopFilm(); }
    // quicker while one photo is fading into the next
    timer = setTimeout(frame, fading ? 40 : 250);
  };
  video.addEventListener('playing', () => { shown.classList.add('on'); room.classList.add('filmed'); }, { once: true });
  room.append(video);
  frame();
  if (video !== shown) return;
  video.srcObject = canvas.captureStream();
  video.play().catch((err) => { console.error('film', err); if (video === shown) stopFilm(); });
}
