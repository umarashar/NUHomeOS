// The loan on the Salary screen: a gauge of what is paid back, the balance month by month, and its setup.
import { t } from './i18n.js';
import * as L from './logic.js';
import { $, esc, openSheet, closeSheet, onSubmit, toast, armed } from './ui.js';
import { nextMonth } from './loan.js';

const short = (app, ym) => app.fmtDate(ym + '-01', { month: 'short', year: '2-digit' });
const long = (app, ym) => app.fmtDate(ym + '-01', { month: 'long', year: 'numeric' });
const W = 320, H = 132, TOP = 10, BASE = 118;

// A half circle: what is paid back is one band running from teal into peach, what is left is fine ticks.
function gauge(share) {
  const R = 106, at = (k, r) => [(130 - r * Math.cos(Math.PI * k)).toFixed(1), (128 - r * Math.sin(Math.PI * k)).toFixed(1)];
  const lit = Math.max(0, Math.min(1, share));
  const ticks = Array.from({ length: 49 }, (_, i) => i / 48).filter((k) => k > lit + 0.015)
    .map((k) => `<line class="off" x1="${at(k, 95)[0]}" y1="${at(k, 95)[1]}" x2="${at(k, 117)[0]}" y2="${at(k, 117)[1]}"/>`).join('');
  const [x, y] = at(lit, R), [a, b] = at(lit, 89), [c, d] = at(lit, 124);
  return `<defs><linearGradient id="loanarc" gradientUnits="userSpaceOnUse" x1="24" y1="128" x2="${Math.max(60, Number(x))}" y2="${y}"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs>
    ${ticks}${lit ? `<path class="arc" pathLength="1" d="M${130 - R} 128A${R} ${R} 0 0 1 ${x} ${y}"/>` : ''}<line class="needle" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;
}

const pointX = (i, n) => (n < 2 ? 0 : (i / (n - 1)) * W);
// the start, then what is left after each month
const series = (s) => [{ month: '', leftSen: s.paidSen + s.leftSen, kind: 'paid' }, ...s.rows];

function chart(app, s) {
  const pts = series(s), max = pts[0].leftSen || 1;
  const xy = pts.map((p, i) => [pointX(i, pts.length), BASE - (p.leftSen / max) * (BASE - TOP)]);
  // what has happened is a solid line, what is still to come is dashed
  let cut = 0;
  pts.forEach((p, i) => { if (p.kind !== 'due') cut = i; });
  const path = (list) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const done = xy.slice(0, cut + 1), ahead = xy.slice(cut);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="loanfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="f0"/><stop offset="1" class="f1"/></linearGradient></defs>
    ${[0, 0.5, 1].map((k) => `<line class="grid" x1="0" x2="${W}" y1="${BASE - k * (BASE - TOP)}" y2="${BASE - k * (BASE - TOP)}"/>`).join('')}
    <path class="area" d="${path(done)}L${done.at(-1)[0].toFixed(1)} ${BASE}L0 ${BASE}Z"/>
    <path class="done" d="${path(done)}"/><path class="ahead" d="${path(ahead)}"/></svg>
    <span class="band" hidden></span><span class="dot" hidden></span><span class="tip" hidden></span>`;
}

export function loanView(app, loan, s) {
  if (!loan || !s) return '';
  const total = loan.amountSen, pct = Math.floor(s.share * 100);
  const rows = [...s.rows].map((r) => `<li class="loanrow ${r.kind}"><span class="mark"></span><span class="main"><span class="title">${esc(long(app, r.month))}</span><span class="sub">${t('loanK_' + r.kind)}</span></span>
    <span class="amt">${r.sen ? L.fmtRM(r.sen) : '—'}<small>${esc(t('loanAtLeft', { amount: L.fmtRM(r.leftSen) }))}</small></span></li>`).join('');
  const ends = s.leftSen ? esc(t('loanEnds', { month: long(app, s.end || s.rows.at(-1).month), n: s.toGo })) : t('loanDone');
  // small until asked: what is left, a bar, and when it ends
  return `<section class="card loan"><details class="loanmore"><summary>
      <span class="loanhead"><h2>${t('loanTitle')}</h2><b>${esc(t('loanAtLeft', { amount: L.fmtRM(s.leftSen) }))}</b></span>
      <span class="loanbar"><span style="width:${pct}%"></span></span>
      <span class="loansmall muted small"><span>${ends}</span><span class="chev" aria-hidden="true">▾</span></span></summary>
    <div class="loangauge"><svg viewBox="0 0 260 134" aria-hidden="true">${gauge(s.share)}</svg>
      <div><p class="muted small">${t('loanLeft')}</p><p class="loanbig">${L.fmtRM(s.leftSen)}</p><p class="muted small">${esc(t('loanOf', { pct, total: L.fmtRM(total) }))}</p></div></div>
    <div class="loanpills"><p><span class="muted small">${t('loanPaid')}</span><b>${L.fmtRM(s.paidSen)}</b></p><p><span class="muted small">${t('loanMonthly')}</span><b>${L.fmtRM(loan.monthlySen)}</b></p></div>
    <p class="muted small">${t('loanChart')}</p>
    <div class="loanchart">${chart(app, s)}</div>
    <div class="loanaxis muted small"><span>${esc(short(app, s.rows[0].month))}</span><span>${esc(short(app, s.rows.at(-1).month))}</span></div>
    <details class="salmore loanall"><summary>${t('loanMonths')}</summary><ul>${rows}</ul></details>
  </details></section>`;
}

let open = false, wide = false, grown = false; // what was opened stays open, and the gauge grows only once
export function wireLoan(app, box, s, edit) {
  const set = $('#loanset', box);
  if (set) set.onclick = edit;
  const more = $('.loanmore', box);
  if (more) { more.open = wide; more.ontoggle = () => { wide = more.open; }; }
  const all = $('.loanall', box);
  if (all) { all.open = open; all.ontoggle = () => { open = all.open; }; }
  if (grown) $('.loangauge .arc', box)?.style.setProperty('animation', 'none');
  else if (wide && box.offsetParent) grown = true;
  const plot = $('.loanchart', box);
  if (!plot || !s) return;
  const pts = series(s), max = pts[0].leftSen || 1, tip = $('.tip', plot), dot = $('.dot', plot), band = $('.band', plot);
  function show(i) {
    const p = pts[i], x = pointX(i, pts.length) / W, y = (BASE - (p.leftSen / max) * (BASE - TOP)) / H;
    tip.hidden = dot.hidden = band.hidden = false;
    band.style.left = x * 100 + '%';
    dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
    tip.style.left = Math.min(78, Math.max(22, x * 100)) + '%';
    tip.innerHTML = `<span>${esc(long(app, p.month))}</span><b>${esc(t('loanAtLeft', { amount: L.fmtRM(p.leftSen) }))}</b>`;
  }
  const at = (e) => {
    const r = plot.getBoundingClientRect();
    show(Math.max(1, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1)))));
  };
  plot.onpointerdown = at;
  plot.onpointermove = (e) => { if (e.buttons || e.pointerType === 'mouse') at(e); };
  // starts where the paying has got to, so it agrees with the gauge
  let reached = 0;
  pts.forEach((p, i) => { if (p.kind !== 'due') reached = i; });
  if (reached) show(reached);
}

export function loanSheet(app, to, loan, salaries) {
  const today = app.S.today, now = today.slice(0, 7);
  const val = (sen) => (sen ? (sen / 100).toFixed(2) : '');
  const money = (n, label, sen) => `<label>${label}<input name="${n}" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${val(sen)}"></label>`;
  const recorded = new Map(salaries.map((e) => [e.month, e.deductSen || 0]));
  const ticked = new Set(loan?.before || []);
  const s = openSheet(t('loanDetails'), `<form class="stack" novalidate>
    ${money('amount', t('loanAmount'), loan?.amountSen)}
    ${money('monthly', t('loanEach'), loan?.monthlySen)}
    <label>${t('loanFirst')}<input name="first" type="month" value="${loan?.first || now}"></label>
    <div id="loanpast" class="stack"></div>
    <p class="error" role="alert"></p>
    <button class="btn primary">${t('save')}</button>
    ${loan ? `<button type="button" class="btn danger" id="loandrop">${t('loanRemove')}</button>` : ''}</form>`);
  const f = $('form', s), past = $('#loanpast', s);
  const draw = () => {
    const months = [];
    for (let m = f.first.value; /^\d{4}-\d{2}$/.test(m) && m <= now && months.length < 60; m = nextMonth(m)) if (m < now || ticked.has(m)) months.push(m);
    past.innerHTML = months.length ? `<p class="label">${t('loanBefore')}</p><p class="muted small">${t('loanBeforeHelp')}</p><div class="card">${months.map((m) => (recorded.has(m)
      ? `<p class="pickrow loanpick"><span class="main">${esc(long(app, m))}</span><b>${L.fmtRM(recorded.get(m))}</b></p>`
      : `<label class="pickrow loanpick"><input type="checkbox" data-month="${m}" ${!loan || ticked.has(m) ? 'checked' : ''}><span class="main">${esc(long(app, m))}</span></label>`)).join('')}</div>` : '';
  };
  f.first.addEventListener('input', draw);
  draw();
  onSubmit(s, () => {
    const amountSen = L.parseRM(f.amount.value), monthlySen = L.parseRM(f.monthly.value), first = f.first.value;
    if (!amountSen || !monthlySen || !/^\d{4}-\d{2}$/.test(first)) { $('.error', s).textContent = t('badAmount'); return; }
    const before = [...past.querySelectorAll('[data-month]:checked')].map((c) => c.dataset.month);
    app.act(app.actions().saveLoan(to, { amountSen, monthlySen, first, before }));
    closeSheet();
    toast(t('saved'));
  });
  if (loan) $('#loandrop', s).onclick = (e) => { if (armed(e.currentTarget)) { app.act(app.actions().removeLoan(to)); closeSheet(); } };
}
