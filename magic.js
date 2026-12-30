// Magic Import: a letter, screenshot, PDF or message becomes calendar events, checked by a person before anything is saved.
import { t, locale } from './i18n.js';
import { $, esc, say, openOverlay, closeOverlay, openSheet, closeSheet, onSubmit, toast } from './ui.js';
import * as L from './logic.js';
import { eventPic } from './pictures.js';
import { initials, shadeOf } from './people.js';
import { eventSheet, fmtHours } from './calendar.js';

const PROBLEMS = { 'no ai': 'mgNoAi', 'not found': 'mgOld', 'too many': 'mgTooMany', 'nothing': 'mgNothing', 'pdf': 'mgPdf' };
const problem = (err) => (PROBLEMS[err.message] ? t(PROBLEMS[err.message]) : t('mgFailed', { why: err.message }));
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && L.addDays(d, 0) === d;
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');

// What came back is only ever used after these checks, whatever the letter said.
export function cleanEvents(list, people, today) {
  return (Array.isArray(list) ? list : []).slice(0, 25).map((e) => {
    const title = L.cap(String(e?.title || '').replace(/\s+/g, ' ')).slice(0, 80), day = String(e?.day || '');
    if (!title || !isDay(day) || day < L.addDays(today, -31) || day > L.addDays(today, 800)) return null;
    const end = isDay(e.end) && e.end > day && L.daysBetween(day, e.end) <= L.MAX_SPAN ? e.end : '';
    const time = isTime(e.time) ? e.time : '';
    const names = (Array.isArray(e.who) ? e.who : []).map((n) => String(n).trim().toLowerCase());
    const place = String(e?.place || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return { title, day, end, time, ...(place ? { place } : {}), until: time && isTime(e.until) && e.until > time ? e.until : '', who: people.filter((p) => names.includes(p.name.toLowerCase())).map((p) => p.id), repeat: ['week', 'year'].includes(e.repeat) ? e.repeat : 'none', pick: true };
  }).filter(Boolean);
}

let state = null;
export function openMagic(app) {
  if (!app.canImport()) return toast(t(app.demo ? 'notifDemo' : 'pwNoSender'));
  state = { step: 'choose', photo: '', error: '' };
  openOverlay('magic', (box) => {
    const html = state.step === 'choose' ? choose() : state.step === 'reading' ? reading() : found(app);
    if (box.lastHtml === html) return;
    box.innerHTML = html; box.lastHtml = html;
    const back = $('#mback', box);
    if (back) back.onclick = () => { if (state.step === 'choose') closeOverlay(); else { state = { step: 'choose', photo: '', error: '' }; app.repaint(); } };
    box.querySelectorAll('input[type=file]').forEach((i) => { i.onchange = () => { if (i.files[0]) read(app, i.files[0]); }; });
    const paste = $('#paste', box);
    if (paste) paste.onclick = () => pasteSheet(app);
    box.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { const e = state.events[b.dataset.pick]; e.pick = !e.pick; app.repaint(); }; });
    box.querySelectorAll('[data-change]').forEach((b) => { b.onclick = () => change(app, Number(b.dataset.change)); });
    const add = $('#madd', box);
    if (add) add.onclick = () => save(app);
  });
}
const pickRow = (cls, pic, label, note, input) => `<label class="bigpick ${cls}">${input}<span class="pic">${pic}</span><span class="words"><b>${label}</b><small>${note}</small></span></label>`;
const choose = () => `<div class="fullin"><div class="fullhead"><button class="btn round" id="mback" aria-label="${t('back')}">‹</button><h1 class="grow">${t('magic')}</h1></div><p class="muted lead">${t('mgIntro')}</p>
  ${state.error ? `<p class="card alert">${esc(state.error)}</p>` : ''}
  ${pickRow('p-blue', '📷', t('mgPhoto'), t('mgPhotoHint'), '<input type="file" accept="image/*" capture="environment">')}
  ${pickRow('p-lavender', '🖼️', t('mgPicture'), t('mgPictureHint'), '<input type="file" accept="image/*">')}
  ${pickRow('p-peach', '📄', t('mgPdfPick'), t('mgPdfHint'), '<input type="file" accept="application/pdf,.pdf">')}
  <button class="bigpick p-green" id="paste"><span class="pic">✏️</span><span class="words"><b>${t('mgText')}</b><small>${t('mgTextHint')}</small></span></button>
  <p class="muted small">${t('mgPrivacy')}</p></div>`;
const reading = () => `<div class="fullin readingpage"><button class="btn round" id="mback" aria-label="${t('back')}">‹</button><div class="readingin"><span class="pic wand">✨</span><h1>${t('mgReading')}</h1><p class="muted">${t('mgWait')}</p></div></div>`;
function found(app) {
  const n = state.events.filter((e) => e.pick).length;
  // the date and the time each stay whole when the line is full
  const when = (e) => [app.fmtDate(e.day, { weekday: 'short', day: 'numeric', month: 'short' }) + (e.end ? ' – ' + app.fmtDate(e.end, { day: 'numeric', month: 'short' }) : ''), e.time ? fmtHours(e) : ''].filter(Boolean).map((x, i, all) => `<span class="nb">${esc(x)}${i < all.length - 1 ? ',' : ''}</span>`).join(' ');
  return `<div class="fullin"><div class="fullhead"><button class="btn round" id="mback" aria-label="${t('back')}">‹</button><h1 class="grow">${t(state.events.length === 1 ? 'mgFoundOne' : 'mgFound', { n: state.events.length })}</h1></div>
    ${state.photo ? `<img class="letter" alt="" src="${esc(state.photo)}">` : ''}<p class="muted lead">${t('mgCheck')}</p>
    ${state.events.map((e, i) => `<div class="foundev ${shadeOf(app, e.who)} ${e.pick ? '' : 'off'}"><div class="line"><button class="main" data-change="${i}"><span class="pic">${eventPic(e.title)}</span><span class="words"><b>${say(e.title)}</b><small>${when(e)}${e.place ? ' <i class="em">📍</i><span>' + esc(e.place) + '</span>' : ''}</small></span>${initials(app, e.who)}</button><button class="check" data-pick="${i}" aria-pressed="${e.pick}" aria-label="${esc(e.title)}"></button></div>
      ${e.time || !e.pick ? '' : `<div class="notime"><span>${t('mgNoTime')}</span><button class="btn small primary" data-change="${i}">${t('mgSetTime')}</button></div>`}</div>`).join('')}
    ${n ? `<div class="stickyfoot"><button class="btn primary wide" id="madd">${t(n === 1 ? 'mgAddOne' : 'mgAdd', { n })}</button></div>` : ''}</div>`;
}
function change(app, i) {
  const e = state.events[i];
  eventSheet(app, { ...e, id: 'draft' }, e.day, e.time, (v) => { state.events[i] = { ...v, pick: true }; app.repaint(); });
}
function pasteSheet(app) {
  const s = openSheet(t('mgText'), `<form class="stack"><textarea name="text" rows="9" maxlength="8000" placeholder="${esc(t('mgPasteHere'))}" aria-label="${t('mgText')}"></textarea><button class="btn primary"><i class="em">✨</i>${t('mgFind')}</button></form>`);
  $('textarea', s).focus();
  onSubmit(s, (f) => { const text = f.text.value.trim(); if (!text) return; closeSheet(); send(app, { text }); });
}
async function read(app, file) {
  const mine = state;
  state.step = 'reading'; app.repaint();
  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      if (file.size > 6000000) throw new Error('pdf');
      return await send(app, { pdf: file }, mine);
    }
    // small print needs more detail than a photo for the wall
    const { img } = await app.shrink(file, 1600, 900000);
    mine.photo = img;
    await send(app, { image: img }, mine);
  } catch (err) { fail(app, mine, err); }
}
function fail(app, mine, err) {
  console.error('import', err);
  if (state !== mine) return; // they went back meanwhile
  state = { step: 'choose', photo: '', error: err.message === 'photo too large' || err.name === 'EncodingError' ? t('receiptBad') : problem(err) };
  app.repaint();
}
async function send(app, what, mine = state) {
  mine.step = 'reading'; app.repaint();
  try {
    const people = app.people().map((p) => ({ id: p.id, name: p.name }));
    const names = people.map((p) => p.name);
    const data = what.pdf ? await app.askSender('/import?' + new URLSearchParams([['today', app.S.today], ...names.map((n) => ['p', n])]), what.pdf)
      : await app.askSender('/import', { kind: 'events', today: app.S.today, people: names, ...what });
    const events = cleanEvents(data.events, people, app.S.today);
    if (!events.length) throw new Error('nothing');
    if (state !== mine) return;
    mine.events = events; mine.step = 'found';
    app.repaint();
    $('#full')?.scrollTo?.(0, 0);
  } catch (err) { fail(app, mine, err); }
}
function save(app) {
  const list = state.events.filter((e) => e.pick).map(({ pick, ...e }) => ({ ...e, id: app.newId('events') }));
  if (!list.length || state.saved) return;
  state.saved = true;
  app.addEvents(list);
  closeOverlay();
}

// A recipe from a photo of a page or a screenshot, for the recipe form.
export function readRecipe(app, done) {
  const s = openSheet(t('readRecipe'), `<p class="muted">${t('readRecipeHint')}</p><div class="stack"><label class="btn primary filebtn"><input type="file" accept="image/*" id="rphoto"><span><i class="em">📷</i>${t('mgPhoto')}</span></label>
    <form class="stack"><textarea name="text" rows="5" maxlength="8000" placeholder="${esc(t('orPaste'))}" aria-label="${t('orPaste')}"></textarea><button class="btn">${t('mgFind')}</button></form><p class="error" role="alert"></p><p class="muted small">${t('mgPrivacy')}</p></div>`);
  const go = async (get) => {
    const box = $('.error', s);
    box.textContent = '';
    s.classList.add('waiting');
    toast(t('mgReading'));
    try {
      const { recipe } = await app.askSender('/import', { kind: 'recipe', today: app.S.today, people: [], ...(await get()) });
      if (!recipe?.name) throw new Error('nothing');
      done({ name: L.cap(String(recipe.name)).slice(0, 60), serves: Math.min(50, Math.max(0, parseInt(recipe.serves, 10) || 0)),
        items: (Array.isArray(recipe.items) ? recipe.items : []).slice(0, 40).map((x) => ({ name: L.cap(String(x?.name || '')).slice(0, 60), qty: String(x?.qty || '').slice(0, 30) })).filter((x) => x.name), steps: String(recipe.steps || '').slice(0, 4000) });
    } catch (err) { console.error('recipe', err); s.classList.remove('waiting'); box.textContent = problem(err).replace(/\u00a0/g, ' '); }
  };
  $('#rphoto', s).onchange = (e) => { const file = e.target.files[0]; if (file) go(async () => ({ image: (await app.shrink(file, 1600, 900000)).img })); };
  onSubmit(s, (f) => { const text = f.text.value.trim(); if (text) go(async () => ({ text })); });
}
