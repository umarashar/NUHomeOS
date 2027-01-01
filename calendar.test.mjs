import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { ics, tidy } from './calendar-worker.js';

test('times are sent as UTC and all-day events end the day after', () => {
  const out = ics(tidy([{ id: 'a', day: '2027-01-04', time: '09:00', until: '10:30', title: 'Call, London' }, { id: 'b', day: '2027-01-10', end: '2027-01-12', title: 'Trip' }]), 0);
  for (const line of ['DTSTART:20270104T010000Z', 'DTEND:20270104T023000Z', 'SUMMARY:Call\\, London', 'DTSTART;VALUE=DATE:20270110', 'DTEND;VALUE=DATE:20270113']) assert.ok(out.includes(line + '\r\n'), line);
});

test('only members send events or get the link, and the link needs its key', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k' };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
  const b64 = (x) => Buffer.from(x).toString('base64url');
  const token = async (email) => {
    const body = b64(JSON.stringify({ alg: 'RS256', kid: 'k' })) + '.' + b64(JSON.stringify({ aud: 'nuhome-os', iss: 'https://securetoken.google.com/nuhome-os', exp: Date.now() / 1000 + 600, sub: 'x', email }));
    return body + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body))));
  };
  const kv = new Map();
  const env = { MEMBERS: 'dad@x.com', CAL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  const ask = async (path, email, init = {}) => worker.fetch(new Request('https://w.example' + path, { ...init, headers: email ? { authorization: 'Bearer ' + (await token(email)) } : {} }), env);
  try {
    assert.equal((await ask('/link', 'stranger@x.com')).status, 401);
    const { url } = await (await ask('/link', 'dad@x.com')).json();
    const path = url.replace('webcal://w.example', '');
    assert.equal((await ask(path)).status, 503); // nothing sent yet
    const sent = await ask('/events', 'dad@x.com', { method: 'POST', body: JSON.stringify({ events: [{ id: 'a', day: '2027-01-04', title: 'Swim' }] }) });
    assert.equal(sent.status, 200);
    assert.match(await (await ask(path)).text(), /SUMMARY:Swim/);
    assert.equal((await ask('/family.ics?key=wrong')).status, 404);
  } finally { globalThis.fetch = real; }
});
