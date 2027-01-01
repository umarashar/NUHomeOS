// A separate Cloudflare Worker that lets iPhone Calendar subscribe to the family calendar.
// The home app sends the events here; phones read them from a private link. Nothing goes back into the app.
// It is pasted into Cloudflare, not run from GitHub. Set on the Worker:
//   CAL      a KV namespace binding, where the events are kept
//   MEMBERS  a secret: the sign-in emails that may send events and see the link, separated by commas
const PROJECT = 'nuhome-os';
const ORIGIN = 'https://umarashar.github.io';
const HOURS_AHEAD = 8; // Malaysia is this far ahead of UTC all year
const NAME = 'Family Home';

/* ---------- the calendar file ---------- */

const text = (s) => String(s || '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// long lines have to be folded
const fold = (line) => Array.from(line).reduce((out, ch, i) => out + (i && i % 60 === 0 ? '\r\n ' : '') + ch, '');
const date = (day) => day.replace(/-/g, '');
const utc = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const moment = (day, time) => Date.parse(`${day}T${time}:00Z`) - HOURS_AHEAD * 3600000;
const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);

export function ics(events, sentAt) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NUHomeOS//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + NAME,
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}-${e.day}@nuhomeos`, 'DTSTAMP:' + utc(sentAt));
    if (e.time) {
      const from = moment(e.day, e.time);
      let to = e.until || e.end ? moment(e.end || e.day, e.until || e.time) : from + 3600000;
      if (to <= from) to = !e.end && e.until ? to + 86400000 : from + 3600000; // past midnight
      lines.push('DTSTART:' + utc(from), 'DTEND:' + utc(to));
    } else lines.push('DTSTART;VALUE=DATE:' + date(e.day), 'DTEND;VALUE=DATE:' + date(nextDay(e.end || e.day)));
    lines.push('SUMMARY:' + text(e.title));
    if (e.place) lines.push('LOCATION:' + text(e.place));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

const DAY = /^\d{4}-\d\d-\d\d$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// only what the calendar file needs is kept
export const tidy = (list) => list.slice(0, 3000).filter((e) => e && DAY.test(e.day)).map((e) => ({
  id: String(e.id || '').replace(/[^\w-]/g, '').slice(0, 60), day: e.day, end: DAY.test(e.end) && e.end > e.day ? e.end : '',
  time: TIME.test(e.time) ? e.time : '', until: TIME.test(e.until) ? e.until : '',
  title: String(e.title || '').slice(0, 120), place: String(e.place || '').slice(0, 160),
}));

/* ---------- who may ask ---------- */

const decode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(decode(s)));
let keys = null, keysAt = 0;
async function signedIn(token) {
  const [h, p, sig] = (token || '').split('.');
  if (!sig) return null;
  const head = json(h), claim = json(p), now = Date.now() / 1000;
  if (head.alg !== 'RS256' || claim.aud !== PROJECT || claim.iss !== 'https://securetoken.google.com/' + PROJECT || claim.exp < now || !claim.sub) return null;
  if (!keys || Date.now() - keysAt > 3600000) {
    keys = (await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()).keys;
    keysAt = Date.now();
  }
  const jwk = keys.find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(sig), new TextEncoder().encode(h + '.' + p));
  return ok ? String(claim.email || '').toLowerCase() : null;
}

export default {
  async fetch(req, env) {
    const here = new URL(req.url);
    const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST' };
    const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    // the phones' calendars: no sign-in, so the long random key in the link is what keeps it private
    if (req.method === 'GET' && here.pathname === '/family.ics') {
      const key = await env.CAL.get('key');
      if (!key || here.searchParams.get('key') !== key) return new Response('Not found', { status: 404 });
      const saved = JSON.parse((await env.CAL.get('events')) || 'null');
      // an error keeps what the phone already has; an empty calendar would wipe it
      if (!saved) return new Response('Nothing yet. Open the home app first.', { status: 503 });
      return new Response(ics(saved.events, saved.at), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
    }

    let email = null;
    try { email = await signedIn((req.headers.get('authorization') || '').replace(/^Bearer /i, '')); } catch { email = null; }
    const members = String(env.MEMBERS || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (!email || !members.includes(email)) return answer({ error: 'not allowed' }, 401);

    if (req.method === 'POST' && here.pathname === '/events') {
      let list = null;
      try { list = (await req.json()).events; } catch { list = null; }
      if (!Array.isArray(list)) return answer({ error: 'no events' }, 400);
      const events = tidy(list);
      const old = JSON.parse((await env.CAL.get('events')) || 'null');
      // saved only when something changed, to stay within the free daily allowance
      if (!old || JSON.stringify(old.events) !== JSON.stringify(events)) await env.CAL.put('events', JSON.stringify({ at: Date.now(), events }));
      return answer({ count: events.length });
    }
    if (req.method === 'GET' && here.pathname === '/link') {
      let key = await env.CAL.get('key');
      if (!key) { key = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, ''); await env.CAL.put('key', key); }
      return answer({ url: `webcal://${here.host}/family.ics?key=${key}` });
    }
    return answer({ error: 'not found' }, 404);
  },
};
