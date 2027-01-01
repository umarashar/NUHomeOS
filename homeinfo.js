// Home Info: the Wi-Fi to show a guest, the address to copy, and where to park.
// Nothing about the home lives in this code; it is all typed in and kept in the private database.
import { qrcode } from './qr.js';
import { t } from './i18n.js';
import { $, esc, openSheet, closeSheet, onSubmit, toast } from './ui.js';

const NETS = [['guest', 'wifiGuest'], ['home', 'wifiHome']];
const ROWS = [['parking', 'parkingLot'], ['unit', 'unitNo'], ['guestParking', 'guestParking']];
const FIELDS = [['guestSsid', 'wifiGuest', 'wifiName', 32], ['guestPass', 'wifiGuest', 'wifiPass', 63], ['homeSsid', 'wifiHome', 'wifiName', 32], ['homePass', 'wifiHome', 'wifiPass', 63],
  ['address', '', 'address', 300], ['unit', '', 'unitNo', 40], ['parking', '', 'parkingLot', 40], ['guestParking', '', 'guestParking', 80]];

// The text a phone camera reads as "join this network".
export function wifiText(ssid, pass) {
  const q = (v) => String(v).replace(/([\\;,:"])/g, '\\$1');
  return `WIFI:T:${pass ? 'WPA' : 'nopass'};S:${q(ssid)};${pass ? `P:${q(pass)};` : ''};`;
}

function qrSvg(text) {
  qrcode.stringToBytes = (v) => [...new TextEncoder().encode(v)]; // names and passwords can hold any character
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  // always black on white, with a quiet border, or cameras struggle at night
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="${t('wifiScan')}"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(t('copied')); } catch { toast(t('copyFailed')); }
}

let shown = 'guest'; // guests should not need the home network
let revealed = false;

const EYE = '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>';
const eye = (off) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EYE}${off ? '<path d="M4 4l16 16"/>' : ''}</svg>`;

// every time the page is opened, everything but the address starts blurred
export function openHome(app) {
  revealed = false;
  homeSheet(app);
}

function homeSheet(app) {
  const info = app.S.homeInfo || {};
  const nets = NETS.filter(([k]) => info[k + 'Ssid']);
  const net = nets.find(([k]) => k === shown) || nets[0];
  const ssid = net && info[net[0] + 'Ssid'], pass = net && info[net[0] + 'Pass'];
  const rows = ROWS.filter(([k]) => info[k]);
  const empty = !nets.length && !info.address && !rows.length;
  // a blurred thing cannot be tapped, selected or read aloud either
  const secret = revealed ? '' : ' secret" inert aria-hidden="true';
  openSheet(t('homeInfo'), `<div class="homeinfo">
    ${nets.length || rows.length ? `<button type="button" class="btn wide" id="homeeye" aria-pressed="${revealed}">${eye(revealed)}${t(revealed ? 'hideDetails' : 'showDetails')}</button>` : ''}
    ${net ? `<div class="card wificard">
      ${nets.length > 1 ? `<div class="chips">${nets.map(([k, label]) => `<button type="button" class="chip ${k === net[0] ? 'on' : ''}" data-net="${k}" aria-pressed="${k === net[0]}">${t(label)}</button>`).join('')}</div>` : ''}
      <div class="qr${secret}">${qrSvg(wifiText(ssid, pass))}</div>
      <p class="muted small">${t('wifiScan')}</p>
      <p class="ssid${secret}">${esc(ssid)}</p>
      ${pass ? `<button type="button" class="link${secret}" data-copy="${esc(pass)}">${esc(pass)} · ${t('copy')}</button>` : ''}</div>` : ''}
    ${info.address ? `<div class="card"><p class="muted small">${t('address')}</p><p class="addr">${esc(info.address)}</p><button type="button" class="btn wide" data-copy="${esc(info.address)}">${t('copyAddress')}</button></div>` : ''}
    ${rows.length ? `<ul class="card list">${rows.map(([k, label]) => `<li class="row"><span class="main muted">${t(label)}</span><b class="${secret}">${esc(info[k])}</b></li>`).join('')}</ul>` : ''}
    ${empty ? `<p class="card muted">${t('noHomeInfo')}</p>` : ''}
    ${app.isParent() ? `<button type="button" class="btn wide" id="homeedit">${t('editDetails')}</button>` : ''}</div>`);
  const box = $('#sheet .homeinfo');
  box.querySelectorAll('[data-net]').forEach((b) => { b.onclick = () => { shown = b.dataset.net; homeSheet(app); }; });
  box.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = () => copy(b.dataset.copy); });
  const toggle = $('#homeeye', box);
  if (toggle) toggle.onclick = () => { revealed = !revealed; homeSheet(app); };
  const edit = $('#homeedit', box);
  if (edit) edit.onclick = () => editSheet(app);
}

function editSheet(app) {
  const info = app.S.homeInfo || {};
  let group = null;
  const fields = FIELDS.map(([name, head, label, max]) => {
    const title = head && head !== group ? `<h3>${t(head)}</h3>` : !head && group ? `<h3>${t('homeInfo')}</h3>` : '';
    group = head;
    const value = esc(info[name] || '');
    return `${title}<label>${t(label)}${name === 'address' ? `<textarea name="${name}" rows="3" maxlength="${max}">${value}</textarea>` : `<input name="${name}" maxlength="${max}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${value}">`}</label>`;
  }).join('');
  const s = openSheet(t('editDetails'), `<form class="stack" autocomplete="off">${fields}<button class="btn primary wide">${t('save')}</button></form>`);
  onSubmit(s, (form) => {
    const next = Object.fromEntries(FIELDS.map(([name]) => [name, form.elements[name].value.trim()]));
    app.S.homeInfo = next;
    app.act(app.actions().setHomeInfo(next));
    closeSheet();
    homeSheet(app);
  });
}
