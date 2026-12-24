/* Push and notification click handlers imported by the generated service worker. */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'DukaanHub';
  const url = typeof payload.url === 'string' && payload.url ? payload.url : '/';
  const orderMatch = /^\/dashboard\/orders\/([^/?#]+)/.exec(url);
  // Same tag as the open-page socket alert, so one order replaces, not doubles.
  const tag = orderMatch ? `order-${orderMatch[1]}` : undefined;

  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof payload.body === 'string' ? payload.body : '',
      icon: typeof payload.icon === 'string' && payload.icon ? payload.icon : '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = typeof data.url === 'string' && data.url ? data.url : '/';

  event.waitUntil(
    (async () => {
      const target = new URL(url, self.location.origin).href;
      const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) await client.navigate(target).catch(() => undefined);
          return;
        }
      }
      await clients.openWindow(target);
    })(),
  );
});
