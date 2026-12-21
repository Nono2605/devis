// Notifications push : chargé par le service worker de l'app (vite.config.ts → workbox.importScripts).
self.addEventListener('push', (event) => {
  let msg = {}
  try {
    msg = event.data ? event.data.json() : {}
  } catch {
    msg = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || 'Devis Ginier', {
      body: msg.body || '',
      tag: msg.tag || undefined,
      icon: '/pwa-192.png',
      badge: '/pwa-192.png',
      lang: 'fr-CH',
      data: { url: msg.url || '#/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash = (event.notification.data && event.notification.data.url) || '#/'
  const target = new URL('/' + (hash.startsWith('#') ? hash : '#/'), self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin)
      if (win) {
        // l'app ouverte change d'écran elle-même (src/lib/push.ts), sans recharger
        win.postMessage({ type: 'open-hash', hash })
        return win.focus()
      }
      return self.clients.openWindow(target)
    }),
  )
})
