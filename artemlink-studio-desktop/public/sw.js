self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  const title = typeof data.title === 'string' ? data.title.slice(0, 80) : 'ARTEMLINK STUDIO';
  const body = typeof data.body === 'string' ? data.body.slice(0, 500) : 'У тебя новое уведомление.';
  const url = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    data: { url },
    tag: data.id || 'artemlink-studio',
    renotify: true,
    badge: '/favicon.ico'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data && typeof event.notification.data.url === 'string' ? event.notification.data.url : '/';
  const destination = new URL(path, self.location.origin).href;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.navigate(destination);
        return client.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(destination);
  })());
});
