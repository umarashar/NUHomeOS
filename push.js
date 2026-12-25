// Phone notifications. The sender is a small Cloudflare Worker (notifications-worker.js).
// Until its address is saved in the app, everything here stays quiet.
import { remember, recall } from './ui.js';

const toBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

export function createPush({ url, token, lang }) {
  let reg = null, key = '', keyFrom = '';
  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  // `brief` messages may finish after the app is closed; that only works for small ones.
  async function call(path, body, brief = true) {
    const file = body instanceof Blob;
    const res = await fetch(url() + path, {
      method: 'POST',
      keepalive: brief,
      headers: { 'content-type': file ? 'application/pdf' : 'application/json', authorization: 'Bearer ' + (await token()) },
      body: file ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'error ' + res.status);
    return data;
  }
  // Done ahead of the tap: the iPhone only asks permission straight from a button press.
  async function prepare() {
    reg = await navigator.serviceWorker.ready;
    if (keyFrom !== url()) {
      const res = await fetch(url() + '/key');
      key = (await res.json()).key;
      if (!key) throw new Error('the sender gave no key');
      keyFrom = url();
    }
    return reg.pushManager.getSubscription();
  }
  return {
    ready: () => !!url(),
    call,
    async state() {
      if (!url()) return 'unset';
      if (!supported()) return 'unsupported';
      if (Notification.permission === 'denied') return 'blocked';
      const sub = await prepare();
      return sub && recall('homeos-push') === '1' ? 'on' : 'off';
    },
    async enable() {
      const options = { userVisibleOnly: true, applicationServerKey: toBytes(key) };
      let sub;
      try { sub = await reg.pushManager.subscribe(options); }
      catch (err) {
        const old = await reg.pushManager.getSubscription(); // made with an earlier key
        if (!old) throw err;
        await old.unsubscribe();
        sub = await reg.pushManager.subscribe(options);
      }
      await call('/subscribe', { sub: sub.toJSON(), lang: lang(), solat: recall('homeos-solat-off') !== '1' });
      remember('homeos-push', '1');
    },
    async disable() {
      if (recall('homeos-push') !== '1' || !supported()) return;
      remember('homeos-push', null);
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (!sub) return;
      if (url()) await call('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    },
    // Re-registers this phone on start-up, so the sender's list stays right.
    async refresh() {
      if (!url() || recall('homeos-push') !== '1' || !supported() || Notification.permission !== 'granted') return;
      const sub = await prepare();
      if (sub) await call('/subscribe', { sub: sub.toJSON(), lang: lang(), solat: recall('homeos-solat-off') !== '1' });
    },
    send: (messages) => (url() && messages.length ? call('/send', { messages }) : Promise.resolve({ sent: 0 })),
    setPassword: (email, password) => call('/password', { email, password }),
    forget: (email) => (url() ? call('/forget', { email }) : Promise.resolve()),
  };
}
