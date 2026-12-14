/* Notificaciones push de la PWA (se importa desde el service worker generado por Workbox). */
self.addEventListener('push', (event) => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch {
    datos = { titulo: 'KIT FINANCIERO', mensaje: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(datos.titulo || 'KIT FINANCIERO', {
      body: datos.mensaje || '',
      icon: '/iconos/icono-192.png',
      badge: '/iconos/icono-192.png',
      data: { url: datos.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if ('focus' in v) {
          v.navigate(url);
          return v.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
