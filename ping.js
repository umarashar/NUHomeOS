// Reaching a grown-up from the family screen: picture messages, quick replies, and the help button.
// Everything travels through each person's own notifications list, so nothing is lost if a phone does not ring.
import { t, tIn } from './i18n.js';
import { $, esc, say, remember, recall, openOverlay, closeOverlay } from './ui.js';
import { initial, shade } from './people.js';
import { household, shortName } from './logic.js';

const PINGS = [['ping_come', '🙋'], ['ping_home', '🏠'], ['ping_hungry', '🍎'], ['ping_call', '📞'], ['ping_miss', '❤️'], ['ping_look', '✨']];
const REPLIES = [['re_coming', '🏃'], ['re_ten', '⏰'], ['re_hour', '🚗'], ['re_call', '📞'], ['re_love', '❤️']];
// The first mark of a message's title says what kind it is.
const PING = '👋', HELP = '🆘', OKAY = '✅', ANSWER = '💬', SEEN = '👀', COMING = '🏃';
const is = (n, mark) => String(n.title || '').startsWith(mark);
const FRESH = 30 * 60000, AGAIN = 20000, MOST = 9; // help rings again every 20 seconds, for 3 minutes
const grownUps = (app) => household(app.S.members, []);
const isScreenMember = (app, id) => app.S.members.find((m) => m.id === id)?.role === 'screen';

/* ---------- a gentle sound, made here so no file has to load ---------- */
let audio;
globalThis.document?.addEventListener('pointerdown', () => { // sound is only allowed once someone has touched the screen
  if (!audio) document.querySelector('.pillbox.plain')?.remove();
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { /* no sound here */ }
}, true);
export const soundReady = () => !!audio;
// A recording played the same way as the beeps, for screens that refuse the ordinary player.
export async function playRecording(url, ended) {
  if (!audio) throw new Error('not touched yet');
  await audio.resume?.();
  const data = await (await fetch(url)).arrayBuffer();
  const buffer = await new Promise((ok, no) => audio.decodeAudioData(data, ok, no));
  const source = audio.createBufferSource();
  source.buffer = buffer; source.connect(audio.destination); source.onended = ended;
  source.start();
  return () => { source.onended = null; source.stop(); };
}
export function chime(notes = [660, 880]) {
  if (!audio) return;
  try {
    notes.forEach((hz, i) => {
      const osc = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + i * 0.28;
      osc.type = 'sine'; osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.35, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
      osc.connect(gain); gain.connect(audio.destination);
      osc.start(at); osc.stop(at + 1);
    });
  } catch { /* no sound here */ }
}

/* ---------- press and hold, for things that must not happen by accident ---------- */
export function hold(btn, ms, done) {
  if (!btn) return;
  let timer;
  const stop = () => { clearTimeout(timer); btn.classList.remove('holding'); };
  btn.style.setProperty('--hold', ms + 'ms');
  btn.onpointerdown = () => { stop(); btn.classList.add('holding'); timer = setTimeout(() => { stop(); done(); }, ms); };
  btn.onpointerup = btn.onpointerleave = btn.onpointercancel = stop;
  btn.oncontextmenu = (e) => e.preventDefault();
  btn.onkeydown = (e) => { if (e.key === 'Enter') done(); };
}

/* ---------- on the family screen ---------- */
let me = '', to = '';
export function resetPing() { to = ''; }
function sendPing(app, target, key) {
  if (app.isPeek()) return app.onlyLooking();
  const pic = PINGS.find(([k]) => k === key)[1];
  app.deliver([{ to: target.id, title: `${PING} ${whoAmI(app).name}`.slice(0, 80), body: pic + ' ' + tIn(target.lang, key) }]);
  app.toast(t('pingSent', { name: target.name }));
}

// Along the bottom of the bedtime screen: one held button for each grown-up, then help.
export const bedCalls = (app) => `<div class="bedfoot">${grownUps(app).map((p) => `<button class="btn holdbtn" data-call="${esc(p.id)}">${initial(app, p.id)}<span>${esc(t('callName', { name: shortName(p.name) }))}</span></button>`).join('')}<button class="btn holdbtn sosbtn" id="bedhelp"><i class="em">🆘</i>${t('helpHold')}</button></div>`;
export function wireBedCalls(app, box) {
  box.querySelectorAll('[data-call]').forEach((b) => {
    hold(b, 1200, () => sendPing(app, grownUps(app).find((p) => p.id === b.dataset.call), 'ping_come'));
  });
  hold($('#bedhelp', box), 2000, () => startHelp(app));
}
const callers = (app) => app.S.kidsCfg?.kids?.map((k) => ({ id: 'kid:' + k.id, name: k.name })) || [];
function whoAmI(app) {
  const all = callers(app);
  return all.find((k) => k.id === me) || { id: '', name: t('someone') };
}

export function pingPage(app, box) {
  const people = grownUps(app), kids = callers(app), self = whoAmI(app);
  const target = people.find((p) => p.id === to);
  box.innerHTML = target ? `<div class="wallhead"><button class="btn round" id="pback" aria-label="${t('back')}">‹</button>${initial(app, target.id, 'mid')}<h1>${esc(t('tellThem', { name: target.name }))}</h1></div>
    <div class="pinggrid">${PINGS.map(([k, pic], i) => `<button class="pingmsg p-${['blue', 'green', 'peach', 'teal', 'rose', 'lavender'][i]}" data-say="${k}"><span class="pic">${pic}</span><span>${t(k)}</span></button>`).join('')}</div>`
    // small children can only reach the lower part: everything they tap, help included, sits at the bottom
    : `<div class="wallhead"><h1>${t('pingWho')}</h1></div>
    ${app.canTell() ? '' : `<p class="card alert">${t('pingNoPush')}</p>`}
    ${kids.length ? `<div class="iam"><span>${t('iAm')}</span>${kids.map((k) => `<button class="chip ${shade(app, k.id)} ${self.id === k.id ? 'on' : ''}" data-me="${esc(k.id)}" aria-pressed="${self.id === k.id}">${initial(app, k.id)}${esc(k.name)}</button>`).join('')}</div>` : ''}
    <div class="pingwho">${people.map((p) => `<button class="pingcard ${shade(app, p.id)}" data-to="${esc(p.id)}">${initial(app, p.id, 'huge')}<b>${esc(shortName(p.name))}</b><span><i class="em">👋</i>${t('pingTap')}</span></button>`).join('')}</div>
    <button class="helpbtn" id="help"><span class="pic">🆘</span><span><b>${t('helpHold')}</b><small>${esc(t('helpAll', { names: people.map((p) => shortName(p.name)).join(', ') }))}</small></span></button>`;
  box.querySelectorAll('[data-me]').forEach((b) => { b.onclick = () => { me = me === b.dataset.me ? '' : b.dataset.me; app.repaint(); }; });
  box.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { to = b.dataset.to; app.repaint(); }; });
  box.querySelectorAll('[data-say]').forEach((b) => {
    b.onclick = () => {
      sendPing(app, target, b.dataset.say);
      if (app.isPeek()) return;
      to = '';
      app.repaint();
    };
  });
  const backBtn = $('#pback', box);
  if (backBtn) backBtn.onclick = () => { to = ''; app.repaint(); };
  hold($('#help', box), 2000, () => startHelp(app));
}

// Kept on the screen itself, so a reload in the middle does not lose the call for help.
let help = null, helpTimer = 0;
const saveHelp = () => remember('homeos-help', help ? JSON.stringify(help) : null);
export const helpOn = () => !!help;
export function resumeHelp(app) {
  if (app.isPeek()) return;
  try { const kept = JSON.parse(recall('homeos-help')); if (kept && Date.now() - kept.at < FRESH) help = kept; else saveHelp(); } catch { help = null; }
  if (help) helpLoop(app);
}
const helpMessages = (app, people) => people.map((p) => ({ to: p.id, title: `${HELP} ${help.name}`.slice(0, 80), body: tIn(p.lang, 'n_help', { name: help.name }) }));
export function startHelp(app) {
  if (help) return;
  if (app.isPeek()) return app.onlyLooking(); // never a false alarm from a preview
  help = { name: whoAmI(app).name, at: Date.now(), got: {}, rings: 0 };
  saveHelp();
  app.deliver(helpMessages(app, grownUps(app)));
  chime([880, 660, 880]);
  helpLoop(app);
  app.repaint();
}
const coming = () => Object.keys(help.got).filter((id) => help.got[id] === 'coming');
function helpLoop(app) {
  clearInterval(helpTimer);
  helpTimer = setInterval(() => {
    if (!help || help.rings >= MOST || coming().length) return clearInterval(helpTimer);
    help.rings++; saveHelp();
    app.ring(helpMessages(app, grownUps(app)));
  }, AGAIN);
}
function stopHelp(app) {
  if (!help) return;
  const { name } = help;
  clearInterval(helpTimer);
  help = null; saveHelp();
  app.deliver(grownUps(app).map((p) => ({ to: p.id, title: `${OKAY} ${name}`.slice(0, 80), body: tIn(p.lang, 'n_okay', { name }) })));
  app.repaint();
}
export function helpPage(app, box) {
  const people = grownUps(app), on = coming();
  box.innerHTML = `<div class="helpwall"><div class="helptop"><span class="pic">🆘</span><div><h1>${esc(on.length ? t('helpComing', { name: on.map((id) => shortName(app.nameOf(id))).join(', ') }) : t('helpSent'))}</h1><p>${esc(t('helpAt', { name: help.name, time: app.fmtTime(help.at) }))}</p>${navigator.onLine ? '' : `<p><b><i class="em">⚠️</i>${t('helpOffline')}</b></p>`}</div></div>
    <div class="helpwho">${people.map((p) => { const s = help.got[p.id] || 'sent'; return `<div class="${shade(app, p.id)}">${initial(app, p.id, 'mid')}<span><b>${esc(shortName(p.name))}</b><small><i class="em">${{ sent: '🔔', seen: '👀', coming: '✅' }[s]}</i>${t('hs_' + s)}</small></span></div>`; }).join('')}</div>
    <div class="danger"><span class="pic">📞</span><div><p>${t('dangerAsk')}</p><h2>${t('danger999')}</h2><p>${t('dangerNote')}</p></div></div>
    <button class="btn holdbtn" id="stop">${t('helpStop')}</button></div>`;
  hold($('#stop', box), 1500, () => stopHelp(app));
}

// Answers coming back to the screen. Anything old is put away quietly.
const queue = [];
export function receive(app) {
  if (!app.S.members.length) return; // names and colours first
  const news = app.S.inbox.filter((n) => !n.seen && !receive.done.has(n.id));
  if (!news.length) return;
  for (const n of [...news].reverse()) {
    receive.done.add(n.id);
    if (Date.now() - n.at > FRESH) continue;
    if (is(n, ANSWER)) queue.push(n);
    else if (help && n.at > help.at - 120000 && (is(n, SEEN) || is(n, COMING))) {
      if (help.got[n.from] !== 'coming') help.got[n.from] = is(n, COMING) ? 'coming' : 'seen';
      if (is(n, COMING)) chime([660, 880, 990]);
      saveHelp();
    }
  }
  app.seen(news);
  showAnswer(app);
}
receive.done = new Set();
function showAnswer(app) {
  if ($('#answer') || !queue.length) return;
  const n = queue.shift(), [pic, ...words] = n.body.split(' ');
  const box = document.createElement('button');
  box.id = 'answer';
  box.className = shade(app, n.from);
  box.innerHTML = `<span class="pic">${esc(pic)}</span><span class="from">${initial(app, n.from, 'mid')}<b>${esc(app.nameOf(n.from))}</b></span><span class="say">${say(words.join(' '))}</span><small>${t('tapClose')}</small>`;
  document.body.append(box);
  chime();
  const close = () => { clearTimeout(timer); box.remove(); showAnswer(app); };
  const timer = setTimeout(close, 90000);
  box.onclick = close;
}

/* ---------- on a grown-up's phone ---------- */
const kept = () => { try { return JSON.parse(recall('homeos-answered')) || []; } catch { return []; } };
const answered = (id) => kept().includes(id);
const mark = (id) => remember('homeos-answered', JSON.stringify([...kept().filter((x) => x !== id), id].slice(-60)));

const opened = new Set();
export const openReplies = (app, id) => { opened.add(id); app.repaint(); };
// Buttons under a message from the family screen.
export function replyRow(app, n) {
  if (!isScreenMember(app, n.from) || !(is(n, PING) || is(n, HELP)) || Date.now() - n.at > 12 * 3600000) return '';
  if (answered(n.id)) return `<p class="small muted"><i class="em">✓</i>${t('replied')}</p>`;
  const list = is(n, HELP) ? REPLIES.slice(0, 1) : REPLIES;
  // a call for help keeps its one answer in reach; other messages show the answers only when asked
  if (!is(n, HELP) && !opened.has(n.id)) return `<div class="chips replyask"><button class="chip" data-act="replyOpen" data-id="${esc(n.id)}"><i class="em">↩️</i>${t('reply')}</button></div>`;
  return `<div class="chips replies">${list.map(([k, pic]) => `<button class="chip" data-act="reply" data-id="${esc(n.id)}|${k}"><i class="em">${pic}</i>${t(k)}</button>`).join('')}</div>`;
}
export function reply(app, both) {
  const [id, key] = both.split('|');
  const n = app.S.inbox.find((x) => x.id === id);
  if (!n || answered(id)) return;
  mark(id);
  const lang = app.S.members.find((m) => m.id === n.from)?.lang || 'en';
  const pic = REPLIES.find(([k]) => k === key)[1];
  app.keep([{ to: n.from, title: `${is(n, HELP) ? COMING : ANSWER} ${app.S.me.name}`.slice(0, 80), body: pic + ' ' + tIn(lang, key) }]);
  app.toast(t('replied'));
  app.repaint();
}
// A call for help fills the phone until it is answered, or the child says they are okay.
const seenHelp = new Set();
export function watchHelp(app) {
  const n = app.S.inbox.find((x) => is(x, HELP) && Date.now() - x.at < FRESH && !answered(x.id) && isScreenMember(app, x.from)
    && !app.S.inbox.some((y) => is(y, OKAY) && y.from === x.from && y.at >= x.at));
  const open = $('#full.sos');
  if (!n) { if (open) closeOverlay(); return; }
  if (!seenHelp.has(n.id)) {
    seenHelp.add(n.id);
    app.keep([{ to: n.from, title: `${SEEN} ${app.S.me.name}`.slice(0, 80), body: SEEN }]);
  }
  if (open) return;
  const name = n.title.slice(HELP.length).trim();
  openOverlay('sos', (box) => {
    box.innerHTML = `<div class="sosin"><div class="center"><span class="pic">🆘</span><h1>${esc(t('helpNeeds', { name }))}</h1><p>${esc(t('helpFrom', { time: app.fmtTime(n.at) }))}</p></div>
      <div class="stack"><button class="btn" id="go"><i class="em">🏃</i>${t('helpGo')}</button><a class="btn" href="tel:999"><i class="em">📞</i>${t('helpCall')}</a><button class="btn ghost" id="other">${t('helpClose')}</button></div></div>`;
    $('#go', box).onclick = () => { reply(app, n.id + '|re_coming'); closeOverlay(); };
    $('#other', box).onclick = () => { mark(n.id); closeOverlay(); app.repaint(); };
  });
}
