// Keeps the app opening with no signal. Newest files when online, saved copy otherwise.
const CACHE = 'homeos-v7';
const FILES = ['./', './index.html', './styles.css', './app.js', './i18n.js', './logic.js', './actions.js',
  './store-firebase.js', './store-demo.js', './config.js', './firebase.js', './manifest.webmanifest',
  './ui.js', './pictures.js', './push.js', './fun.js', './shop.js', './kids.js', './bigscreen.js', './calendar.js', './daylight.js', './outbox.js', './holidays.js',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('homeos-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    if (!saved) return fresh;
    // A weak connection should not leave the screen blank: use the saved copy after 3 seconds.
    const slow = new Promise((resolve) => setTimeout(() => resolve(saved), 3000));
    return Promise.race([fresh.then((res) => (res.ok ? res : saved)).catch(() => saved), slow]);
  })());
});

// Notifications. An iPhone withdraws permission if a push arrives and nothing is shown.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { /* show the plain title */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(data.title || 'NUHomeOS', { body: data.body || '', icon: './icon-192.png' }),
    self.navigator.setAppBadge?.().catch(() => {}),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((open) => {
      if (!open.length) return self.clients.openWindow('./#inbox');
      open[0].postMessage('inbox');
      return open[0].focus();
    }));
});
