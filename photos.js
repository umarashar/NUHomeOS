// The photo frame, looked after from a phone. Photos stay in the family's private database, never on the public website.
import { t } from './i18n.js';
import { $, esc, say, openOverlay, closeOverlay, openSheet, closeSheet, toast, armed, choice } from './ui.js';
import { photoUrl } from './saver.js';
import { initial } from './people.js';

export const MOST_PHOTOS = 400;
export const mayAdd = (app) => app.isParent() || (app.S.me?.role === 'helper' && !!app.S.me.photos);
const mayRemove = (app, p) => app.isAdmin() || (mayAdd(app) && p.by === app.S.user);
let progress = null;

export function openPhotos(app) {
  openOverlay('photospage', (box) => {
    const photos = [...app.S.photos].sort((a, b) => b.at - a.at), h = app.house();
    const every = h.frameEvery < 60 ? t('seconds', { n: h.frameEvery }) : t('minutes', { n: h.frameEvery / 60 });
    const row = (id, pic, label, value) => `<button class="pillrow p-none setrow" data-set="${id}"><span class="pic">${pic}</span><span class="title">${label}</span><span class="rside">${esc(value)}</span></button>`;
    const html = `<div class="fullin"><div class="fullhead"><button class="btn round" id="pback" aria-label="${t('back')}">‹</button><h1 class="grow">${t('photoFrame')}</h1></div>
      <p class="muted lead">${t('photosPrivate')}</p>
      ${mayAdd(app) ? `<label class="btn primary filebtn wide ${progress ? 'busy' : ''}"><input type="file" accept="image/*" multiple id="pfiles" ${progress ? 'disabled' : ''}><span><i class="em">📷</i>${progress ? esc(t('addingPhotos', progress)) : t('addPhotos')}</span></label>` : ''}
      ${photos.length ? `<div class="photogrid">${photos.map((p) => `<button data-photo="${esc(p.id)}" aria-label="${t('photo')}" style="background-image:url(${String(p.thumb).startsWith('data:image/') ? esc(p.thumb) : ''})"></button>`).join('')}</div><p class="muted small">${t('photoCount', { n: photos.length, most: MOST_PHOTOS })}</p>` : `<div class="card emptyphotos"><span class="pic">🖼️</span><p>${say(t('noPhotos'))}</p></div>`}
      ${app.isAdmin() ? `<h2 class="gap">${t('onBigScreen')}</h2>${row('after', '⏱️', t('startAfter'), h.frameAfter ? t('minutes', { n: h.frameAfter }) : t('never'))}${row('every', '🔄', t('changeEvery'), every)}${row('info', '🕐', t('showInfo'), t(h.frameInfo ? 'on' : 'off'))}${row('night', '🌙', t('nightClock'), h.nightOn ? app.clockRange(h.nightFrom, h.nightTo) : t('off'))}` : ''}</div>`;
    if (box.lastHtml === html) return;
    box.innerHTML = html; box.lastHtml = html;
    $('#pback', box).onclick = () => closeOverlay();
    const files = $('#pfiles', box);
    if (files) files.onchange = () => add(app, [...files.files]);
    box.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = () => look(app, photos.find((p) => p.id === b.dataset.photo)); });
    box.querySelectorAll('[data-set]').forEach((b) => { b.onclick = () => setting(app, b.dataset.set); });
  });
}
async function add(app, files) {
  const room = MOST_PHOTOS - app.S.photos.length;
  const list = files.slice(0, Math.max(0, room));
  if (list.length < files.length) toast(t('photosFull', { most: MOST_PHOTOS }));
  let added = 0, bad = 0;
  for (const [i, file] of list.entries()) {
    progress = { n: i + 1, total: list.length };
    app.repaint();
    try {
      const full = await app.shrink(file, 1920, 620000), thumb = await app.thumb(full.img, 260);
      // waits for each one to arrive, so a long batch on a slow connection does not pile up
      const sent = app.actions().addPhoto({ thumb, img: full.img, wide: full.w >= full.h });
      await Promise.race([sent, new Promise((ok) => setTimeout(ok, 20000))]);
      sent.catch((err) => console.error('photo', err));
      added++;
    } catch (err) { console.error('photo', err); bad++; }
  }
  progress = null;
  app.repaint();
  if (added || bad) toast(bad ? t('photosSome', { n: added, bad }) : t(added === 1 ? 'photoAdded' : 'photosAdded', { n: added }));
}
function look(app, p) {
  if (!p) return;
  const s = openSheet(t('photo'), `<img class="receipt" alt="" src="${String(p.thumb).startsWith('data:image/') ? esc(p.thumb) : ''}"><p class="photoby">${initial(app, p.by)}<span>${esc(app.nameOf(p.by))} · ${esc(app.fmtDate(app.dayOf(p.at), { day: 'numeric', month: 'long', year: 'numeric' }))}</span></p>
    ${mayRemove(app, p) ? `<button class="btn danger wide" id="del">${t('takeOut')}</button>` : ''}`);
  photoUrl(app, p.id).then((url) => { const img = $('img.receipt', s); if (img && url) img.src = url; }).catch(() => {});
  const del = $('#del', s);
  if (del) del.onclick = () => { if (!armed(del)) return; app.act(app.actions().removePhoto(p)); closeSheet(); toast(t('photoGone')); };
}
function setting(app, id) {
  const h = app.house();
  if (id === 'info') return app.saveHouse({ frameInfo: !h.frameInfo });
  if (id === 'night') return app.houseSheet();
  const [key, title, list] = id === 'after'
    ? ['frameAfter', t('startAfter'), [...[2, 5, 10, 20, 30].map((n) => [String(n), t('minutes', { n })]), ['0', t('never')]]]
    : ['frameEvery', t('changeEvery'), [[15, t('seconds', { n: 15 })], [30, t('seconds', { n: 30 })], [60, t('minutes', { n: 1 })], [300, t('minutes', { n: 5 })]].map(([n, l]) => [String(n), l])];
  const s = openSheet(title, choice('pick', list, String(h[key])));
  s.addEventListener('change', (e) => { app.saveHouse({ [key]: Number(e.target.value) }); setTimeout(closeSheet, 150); });
}
