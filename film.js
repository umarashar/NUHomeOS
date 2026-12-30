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
  if (!img) return;
  const r = el.getBoundingClientRect(), css = getComputedStyle(el);
  const fit = css.backgroundSize === 'contain' ? Math.min : Math.max;
  const s = fit(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
  g.save();
  g.beginPath(); g.rect(r.left - box.left, r.top - box.top, r.width, r.height); g.clip();
  if (css.filter !== 'none') g.filter = css.filter;
  g.drawImage(img, r.left - box.left + (r.width - w) / 2, r.top - box.top + (r.height - h) / 2, w, h);
  g.restore();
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

function paint(g, room) {
  const box = room.getBoundingClientRect();
  g.fillStyle = '#000'; g.fillRect(0, 0, box.width, box.height);
  const night = room.classList.contains('night');
  for (const shot of room.querySelectorAll('.shot')) {
    g.globalAlpha = Number(getComputedStyle(shot).opacity);
    if (g.globalAlpha) for (const el of shot.children) paintPhoto(g, el, box);
  }
  g.globalAlpha = 1;
  if (night) { g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(0, 0, box.width, box.height); }
  const shade = room.querySelector('.shade');
  if (shade) {
    const r = shade.getBoundingClientRect(), fade = g.createLinearGradient(0, r.top - box.top, 0, r.bottom - box.top);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,.62)');
    g.fillStyle = fade; g.fillRect(0, r.top - box.top, box.width, r.height);
  }
  g.textBaseline = 'alphabetic';
  const info = room.querySelector('.info');
  if (info) paintWords(g, info, box);
}

export function stopFilm() {
  clearTimeout(timer); timer = 0;
  video?.srcObject?.getTracks().forEach((track) => track.stop());
  video?.remove(); video = null;
}
export function startFilm(room) {
  stopFilm();
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g || !canvas.captureStream) return;
  canvas.width = room.offsetWidth; canvas.height = room.offsetHeight;
  video = document.createElement('video');
  video.className = 'film';
  video.muted = true; video.playsInline = true;
  const shown = video;
  const frame = () => {
    if (video !== shown) return;
    if (!room.isConnected) return stopFilm();
    if (canvas.width !== room.offsetWidth || canvas.height !== room.offsetHeight) { canvas.width = room.offsetWidth; canvas.height = room.offsetHeight; }
    try { paint(g, room); } catch (err) { console.error('film', err); return stopFilm(); }
    // quicker while one photo is fading into the next
    const fading = [...room.querySelectorAll('.shot')].some((s) => { const o = Number(getComputedStyle(s).opacity); return o > 0 && o < 1; });
    timer = setTimeout(frame, fading ? 80 : 250);
  };
  video.addEventListener('playing', () => shown.classList.add('on'), { once: true });
  room.append(video);
  frame();
  if (video !== shown) return;
  video.srcObject = canvas.captureStream();
  video.play().catch((err) => { console.error('film', err); if (video === shown) stopFilm(); });
}
