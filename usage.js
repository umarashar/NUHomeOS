// Firebase and Cloudflare usage against the free limits, for the owner only. The sender on Cloudflare
// fetches the numbers, and it checks for itself that the person asking is listed as an owner.
import { t, locale } from './i18n.js';
import { $, esc, openSheet } from './ui.js';

// free plan limits; daily ones unless said
const FIREBASE = [['reads', 'uReads', 50000], ['writes', 'uWrites', 20000], ['deletes', 'uDeletes', 20000], ['storage', 'uStorage', 1073741824]];
const CLOUDFLARE = [['requests', 'uRequests', 100000], ['kvReads', 'uKvReads', 100000], ['kvWrites', 'uKvWrites', 1000], ['kvDeletes', 'uKvDeletes', 1000], ['kvLists', 'uKvLists', 1000]];

export const level = (used, limit) => (used >= limit * 0.9 ? 'high' : used >= limit * 0.7 ? 'mid' : '');
const num = (n) => new Intl.NumberFormat(locale()).format(n);
const amount = (key, n) => (key === 'storage' ? (n >= 1073741824 ? +(n / 1073741824).toFixed(2) + ' GB' : +(n / 1048576).toFixed(1) + ' MB') : num(n));
const clock = (ms) => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

function card(name, part, rows, link) {
  const head = `<h3>${name}</h3>`;
  const open = `<a class="link" href="${link}" target="_blank" rel="noopener">${t('uOpen', { name })}</a>`;
  if (!part || part.setup) return `${head}<div class="card"><p class="muted">${t('uSetup')}</p>${open}</div>`;
  if (part.error) return `${head}<div class="card"><p class="error">${esc(part.error)}</p>${open}</div>`;
  const lines = rows.map(([key, label, limit]) => {
    const used = part[key];
    if (used === null || used === undefined) return '';
    const share = Math.min(100, (used / limit) * 100);
    return `<div class="usage ${level(used, limit)}"><p><b>${t(label)}</b><span>${t('uOf', { used: amount(key, used), limit: amount(key, limit) })}</span></p>
      <div class="meter" role="meter" aria-label="${t(label)}" aria-valuemin="0" aria-valuemax="${limit}" aria-valuenow="${used}"><i style="width:${used ? Math.max(2, share) : 0}%"></i></div></div>`;
  }).join('');
  return `${head}<div class="card">${lines}<p class="muted small">${t('uResets', { time: clock(part.resets) })}</p>${open}</div>`;
}

let timer = 0;
export async function usageSheet(app) {
  clearInterval(timer);
  const s = openSheet(t('usage'), `<div id="usage" aria-live="polite"><p class="muted">${t('uLoading')}</p></div><button class="btn wide" id="again">${t('uRefresh')}</button>`);
  const box = $('#usage', s);
  const load = async () => {
    if (!box.isConnected) return clearInterval(timer); // the sheet was closed
    try {
      const d = await app.askSender('/usage', {});
      box.innerHTML = card('Firebase', d.firebase, FIREBASE, 'https://console.firebase.google.com/project/nuhome-os/firestore/usage')
        + card('Cloudflare', d.cloudflare, CLOUDFLARE, 'https://dash.cloudflare.com/?to=/:account/workers-and-pages')
        + `<p class="muted small">${t('uUpdated', { time: clock(d.at) })}</p>`;
    } catch (err) {
      console.error('usage', err);
      box.innerHTML = `<p class="error">${t(err.message === 'not found' ? 'uOld' : 'uFail')}</p>${err.message === 'not found' ? '' : `<p class="muted small">${esc(err.message)}</p>`}`;
    }
  };
  $('#again', s).onclick = load;
  timer = setInterval(load, 60000);
  await load();
}
