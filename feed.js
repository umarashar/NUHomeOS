// Sends the family calendar to the calendar Worker, which iPhone Calendar subscribes to. One way only.
import * as config from './config.js';
import * as L from './logic.js';
import { remember, recall } from './ui.js';

const KEY = 'homeos-feed';
const base = () => (config.calendarUrl || '').replace(/\/+$/, '');
export const feedOn = () => !!base();
export const forgetFeed = () => remember(KEY, null);

let waiting = 0;
// a few seconds' pause, so a burst of changes goes as one
export function sendFeed(events, today, token) {
  if (!base()) return;
  clearTimeout(waiting);
  waiting = setTimeout(async () => {
    const body = JSON.stringify({ events: L.feedEvents(events, today) });
    const stamp = today + body;
    if (recall(KEY) === stamp) return;
    try {
      const res = await fetch(base() + '/events', { method: 'POST', body, headers: { authorization: 'Bearer ' + (await token()), 'content-type': 'application/json' } });
      if (res.ok) remember(KEY, stamp);
    } catch { /* no signal: goes with the next look */ }
  }, 4000);
}

export async function feedLink(token) {
  try {
    const res = await fetch(base() + '/link', { headers: { authorization: 'Bearer ' + (await token()) } });
    return res.ok ? (await res.json()).url : '';
  } catch { return ''; }
}
