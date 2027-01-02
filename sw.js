// Keeps the app opening with no signal. Newest files when online, saved copy otherwise.
const CACHE = 'homeos-v94';
const FILES = ['./', './index.html', './styles.css', './app.js', './boot.js', './timers.js', './weather.js', './countdown.js', './feed.js', './i18n.js', './logic.js', './actions.js',
  './store-firebase.js', './store-demo.js', './config.js', './firebase.js', './manifest.webmanifest',
  './ui.js', './salary.js', './salary-ui.js', './homeinfo.js', './qr.js', './statement.js', './loan.js', './loan-ui.js', './pdf.js', './pictures.js', './icons.js', './emoji-icons.js', './picker.js', './push.js', './fun.js', './shop.js', './kids.js', './bigscreen.js', './calendar.js', './swipe.js', './reminders.js', './usage.js', './version.js', './pull.js', './tabswipe.js', './daylight.js', './outbox.js', './holidays.js', './people.js', './ping.js', './solat.js', './prayers.js', './mealplan.js', './meals.js', './starters.js', './tonight.js', './saver.js', './film.js', './photos.js', './magic.js', './windowpage.js', './windowscene.js', './window-fabric.jpg', './nunito.woff2', './emoji.woff2',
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
  // a player asking for part of a file goes straight to the server: a saved whole copy would be refused
  if (e.request.method !== 'GET' || url.origin !== location.origin || e.request.headers.has('range')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.status === 200) cache.put(e.request, res.clone());
      return res;
    });
    if (!saved) return fresh;
    // A weak connection should not leave the screen blank: use the saved copy after 3 seconds.
    const slow = new Promise((resolve) => setTimeout(() => resolve(saved), 3000));
    return Promise.race([fresh.then((res) => (res.ok ? res : saved)).catch(() => saved), slow]);
  })());
});

// no full stop at the end of a notification (an ellipsis stays)
const noStop = (text) => String(text || '').trim().replace(/(?<!\.)\.$/, '');

// Notifications. An iPhone withdraws permission if a push arrives and nothing is shown.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { /* show the plain title */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(data.title || 'NUHomeOS', { body: noStop(data.body), icon: './icon-192.png', data: { open: data.open || 'inbox' }, ...(data.tag ? { tag: data.tag } : {}) }),
    self.navigator.setAppBadge?.().catch(() => {}),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const open_ = e.notification.data?.open || 'inbox';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((open) => {
      if (!open.length) return self.clients.openWindow(open_ === 'home' ? './' : './#inbox');
      open[0].postMessage(open_);
      return open[0].focus();
    }));
});
