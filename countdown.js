// The days left to the things worth waiting for, as a row of small cards on Home and the Family screen.
import { t } from './i18n.js';
import { esc, say } from './ui.js';
import { eventPic } from './pictures.js';
import { shadeOf } from './people.js';
import * as L from './logic.js';

const left = (n) => (n === 0 ? t('today') : n === 1 ? t('tomorrow') : t('inDays', { n }));

export function countdownRow(app) {
  const list = L.countdowns(app.S.events, app.S.today);
  return list.length ? `<div class="countdowns">${list.map(({ e, day, days }) => `<button type="button" class="countdown ${shadeOf(app, e.who)}" data-act="event" data-id="${esc(e.id)}|${day}">
    <span class="pic">${eventPic(e.title)}</span><span><b>${esc(left(days))}</b><small>${say(e.title)}</small></span></button>`).join('')}</div>` : '';
}
