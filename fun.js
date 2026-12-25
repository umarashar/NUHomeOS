// The house that lights up as the day's tasks are done.
import { t } from './i18n.js';
import { esc } from './ui.js';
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
