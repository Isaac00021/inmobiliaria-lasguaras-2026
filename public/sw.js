/* Guarda lo último que se vio para mostrarlo sin internet. Siempre intenta primero la red. */
const CACHE = 'guaras-v7';
const FOTOS = 'guaras-fotos-v1';
const MAX_FOTOS = 150;
const BASE = ['/', '/estilos.css', '/principal.js', '/manifest.json', '/chat.css', '/responsive.css', '/chat.js', '/extras.js', '/mas.js', '/panel.js', '/actualizar.js',
  '/toques.js', '/expedientes.js', '/clientes.js', '/informe.js', '/app.js', '/finanzas.js', '/logo.jpg', '/logo-mini.jpg', '/intro.webp', '/whatsapp.svg', '/api/properties'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // nunca se guarda nada con sesión de administrador, ni chats ni otros datos personales
  if(req.method !== 'GET' || url.origin !== location.origin || req.headers.has('x-admin-password')) return;

  const foto = url.pathname === '/api/properties' && (url.searchParams.has('img') || url.searchParams.has('photo'));
  if(foto){
    e.respondWith(caches.open(FOTOS).then(async c => {
      const hit = await c.match(req);
      if(hit) return hit;
      const res = await fetch(req);
      if(res.ok){
        await c.put(req, res.clone());
        const keys = await c.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_FOTOS)).map(k => c.delete(k)));
      }
      return res;
    }));
    return;
  }

  const home = req.mode === 'navigate' && url.pathname === '/';
  const guardable = home || BASE.includes(url.pathname) && (url.pathname !== '/api/properties' || !url.search);
  if(!guardable) return;
  const key = home ? '/' : url.pathname;
  e.respondWith(fetch(req).then(res => {
    if(res.ok){ const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
    return res;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
