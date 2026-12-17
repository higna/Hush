const CACHE_NAME = 'hush-app-shell-v1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/app-icon.svg', '/app-icon-192.png', '/app-icon-512.png', '/app-icon-512-maskable.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const shellResponse = await fetch('/');
      if (!shellResponse.ok) throw new Error('Could not cache the Hush app shell.');
      const html = await shellResponse.clone().text();
      await cache.put('/', shellResponse);
      const assetUrls = Array.from(html.matchAll(/(?:src|href)=["']([^"']+\/assets\/[^"']+)["']/g))
        .map((match) => match[1]);
      await cache.addAll([...new Set(APP_SHELL.filter((url) => url !== '/').concat(assetUrls))]);
    })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('hush-app-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(async () => (await caches.match('/')) || Response.error()),
    );
    return;
  }

  const isAppAsset = url.pathname.startsWith('/assets/')
    || ['/manifest.webmanifest', '/favicon.svg', '/app-icon.svg', '/app-icon-192.png', '/app-icon-512.png', '/app-icon-512-maskable.png'].includes(url.pathname);
  if (!isAppAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof payload.title === 'string' ? payload.title : 'Hush';
  const body = typeof payload.body === 'string' ? payload.body : 'There is an update in your room.';
  const target = typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const roomPath = target.split('?')[0];
      const alreadyVisible = windows.some((client) => client.visibilityState === 'visible' && new URL(client.url).pathname === roomPath);
      if (alreadyVisible) return undefined;
      return self.registration.showNotification(title, {
        body,
        icon: '/app-icon-512.png',
        badge: '/app-icon-192.png',
        tag: typeof payload.tag === 'string' ? payload.tag : `hush-${Date.now()}`,
        data: { url: target },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data && typeof event.notification.data.url === 'string'
    ? event.notification.data.url
    : '/';
  const absoluteTarget = new URL(target, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        return existing.navigate(absoluteTarget).then(() => existing.focus());
      }
      return self.clients.openWindow(absoluteTarget);
    }),
  );
});
