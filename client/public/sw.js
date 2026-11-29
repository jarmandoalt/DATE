self.addEventListener('push', (event) => {
  const payload = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(payload.title || 'La Cita Perfecta', {
    body: payload.body || 'Llegó un nuevo evento a tu cita.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: payload.url || '/' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existingWindow = windows.find((client) => new URL(client.url).origin === target.origin);
    if (existingWindow) {
      const focusedWindow = await existingWindow.navigate(target.href) || existingWindow;
      await focusedWindow.focus();
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
