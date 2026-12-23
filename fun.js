// The house that lights up, and the dinner wheel.
import { t } from './i18n.js';
import { $, esc, openSheet, closeSheet, toast, reduceMotion } from './ui.js';
import { houseWindows } from './logic.js';

export function houseCard(done, total) {
  const { n, lit } = houseWindows(done, total);
  const cols = Math.min(3, n);
  const rows = Math.ceil(n / 3);
  const h = 34 + rows * 18;
  let panes = '';
  for (let i = 0; i < n; i++) {
    const inRow = Math.min(cols, n - Math.floor(i / 3) * 3);
    const x = 45 - (inRow * 18 - 6) / 2 + (i % 3) * 18;
    panes += `<rect x="${x}" y="${34 + Math.floor(i / 3) * 18}" width="12" height="12" rx="2" class="${i < lit ? 'lit' : 'dark'}"/>`;
  }
  const all = done >= total;
  return `<div class="card house ${all ? 'all' : ''}">
    <svg viewBox="0 0 90 ${h + 4}" width="90" height="${h + 4}" aria-hidden="true"><path class="roof" d="M5 30 45 5l40 25"/><path class="walls" d="M13 27v${h - 25}h64V27"/>${panes}</svg>
    <p><b>${esc(all ? t('houseAll') : t('houseSome', { done, total }))}</b></p></div>`;
}

const STARTERS = ['dish_1', 'dish_2', 'dish_3', 'dish_4', 'dish_5', 'dish_6', 'dish_7'];
const COLORS = ['#e3efea', '#fbeed5', '#f6e1da', '#e4ebf6'];

function wheel(list) {
  const slice = 360 / list.length;
  const at = (deg, r) => [100 + r * Math.sin((deg * Math.PI) / 180), 100 - r * Math.cos((deg * Math.PI) / 180)].map((v) => v.toFixed(2)).join(' ');
  return `<svg viewBox="0 0 200 208" class="wheel" role="img" aria-label="${esc(list.join(', '))}">
    <g transform="translate(0 8)"><g id="spinner">${list.map((dish, i) => {
      const from = i * slice, to = from + slice;
      const label = dish.length > 13 ? dish.slice(0, 12) + '…' : dish;
      const mid = from + slice / 2, flip = mid > 180; // keep the left half readable
      return `<path d="M100 100L${at(from, 96)}A96 96 0 0 1 ${at(to, 96)}Z" fill="${COLORS[i === list.length - 1 && i % COLORS.length === 0 ? 1 : i % COLORS.length]}" stroke="#fff"/>
        <text transform="rotate(${flip ? mid + 90 : mid - 90} 100 100)" x="${flip ? 12 : 188}" y="103" text-anchor="${flip ? 'start' : 'end'}">${esc(label)}</text>`;
    }).join('')}</g></g>
    <path d="M100 20 91 1h18z" fill="#a8322d"/></svg>`;
}

export function dinnerSheet(app, current) {
  const list = (current || app.S.dinner?.list || []).slice(0, 12);
  const ideas = STARTERS.map((k) => t(k)).filter((d) => !list.includes(d));
  const s = openSheet(t('dinner'), `
    ${list.length > 1 ? `${wheel(list)}<button class="btn primary wide" id="spin">🎡 ${t('spin')}</button>
      <div id="result" aria-live="polite"></div>` : `<p class="card muted">${t('dinnerNeed')}</p>`}
    <h3>${t('dinnerList')}</h3>
    <div class="chips">${list.map((d, i) => `<button class="chip" data-drop="${i}" aria-label="${t('remove')}: ${esc(d)}">${esc(d)} ×</button>`).join('')}</div>
    <form class="addrow" autocomplete="off"><input name="dish" autocapitalize="words" maxlength="40" placeholder="${t('dinnerAdd')}" aria-label="${t('dinnerAdd')}"><button class="btn">${t('add')}</button></form>
    ${ideas.length && list.length < 12 ? `<div class="chips">${ideas.map((d) => `<button class="chip add" data-idea="${esc(d)}">＋ ${esc(d)}</button>`).join('')}</div>` : ''}`);
  const save = (next) => { app.act(app.actions().setDinners(next)); dinnerSheet(app, next); };
  const addDish = (d) => {
    if (!d || list.includes(d)) return;
    if (list.length >= 12) return toast(t('dinnerFull'));
    save([...list, d]);
  };
  s.querySelectorAll('[data-idea]').forEach((b) => { b.onclick = () => addDish(b.dataset.idea); });
  s.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => save(list.filter((_, i) => i !== Number(b.dataset.drop))); });
  $('form', s).addEventListener('submit', (e) => { e.preventDefault(); addDish(e.target.dish.value.trim()); });

  const spin = $('#spin', s);
  if (!spin) return;
  let turns = 0;
  spin.onclick = () => {
    const pick = Math.floor(Math.random() * list.length);
    turns += 5;
    const g = $('#spinner', s);
    g.style.transition = reduceMotion() ? 'none' : 'transform 3.2s cubic-bezier(.15,.7,.2,1)';
    g.style.transform = `rotate(${turns * 360 - (pick + 0.5) * (360 / list.length)}deg)`;
    spin.disabled = true;
    $('#result', s).innerHTML = '';
    setTimeout(() => {
      spin.disabled = false;
      const box = $('#result', s);
      if (!box) return;
      box.innerHTML = `<p class="dinnerpick">${esc(t('dinnerIs', { dish: list[pick] }))}</p><button class="btn wide" id="tell">📣 ${t('dinnerTell')}</button>`;
      $('#tell', box).onclick = () => {
        app.note(t('dinnerNote', { dish: list[pick] }));
        closeSheet();
        toast(t('saved'));
      };
    }, reduceMotion() ? 0 : 3300);
  };
}
