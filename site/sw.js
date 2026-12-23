self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('push', e => {
  const a = e.data?.json() || {};
  const url = new URL('/', self.location.origin);
  if (a.data) url.searchParams.set('dia',a.data);
  if (a.id) url.hash = a.id;
  e.waitUntil(self.registration.showNotification(a.titulo || 'Dá Pra Cair', {
    body:a.texto || 'Veja como tá o mar.', icon:'/icone.svg', requireInteraction:!!a.teste, tag:'mar-'+(a.data || 'teste'), data:url.href
  }).then(async()=>{
    if (a.teste) {
      const c=await caches.open('avisos-v1');
      await c.put('/ultimo-teste',new Response(String(Date.now())));
    }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data));
});
