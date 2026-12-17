/* La Colla del Tractor — service worker PWA.
 * Solo se precachea el shell público (manifest, iconos, logo, tractor).
 * NUNCA se cachean respuestas de la API ni datos de usuarios.
 * Navegación network-first con página offline inline ES/CA sin datos. */
'use strict';
var CACHE = 'colla-shell-v6';
var SHELL = ['/manifest.webmanifest', '/icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (SHELL.indexOf(url.pathname) >= 0) {
    e.respondWith(caches.match(e.request).then(function (hit) { return hit || fetch(e.request); }));
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(function () {
      return new Response('<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>La Colla del Tractor</title><body style="margin:0;font:18px system-ui;padding:40px 24px;background:#14100c;color:#f5ead9;text-align:center"><img src="/icon.svg" width="96" height="96" style="border-radius:20px"><h1>La Colla del Tractor</h1><p>Sense connexió / Sin conexión</p><button onclick="location.reload()" style="font:inherit;padding:12px 22px;border:0;border-radius:10px;background:#f26d00;color:#fff">Torna-ho a provar / Reintentar</button>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }));
  }
});

// Push: aviso + número (badge) en el icono de la app instalada.
self.addEventListener('push', function (e) {
  var data = {}; try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data && e.data.text() }; }
  var title = data.title || 'La Colla del Tractor';
  e.waitUntil((async function () {
    var count = typeof data.badge === 'number' ? data.badge : null;
    if (count === null) {
      try {
        var cache = await caches.open('colla-badge');
        var hit = await cache.match('/badge-count');
        count = (hit ? parseInt(await hit.text(), 10) || 0 : 0) + 1;
        await cache.put('/badge-count', new Response(String(count)));
      } catch (err) { count = 1; }
    }
    try { if (navigator.setAppBadge) await navigator.setAppBadge(count); } catch (err) {}
    await self.registration.showNotification(title, {
      body: data.body || '', icon: '/icon.svg', badge: '/icon.svg', data: { url: data.url || '/' }
    });
  })());
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil((async function () {
    try { var cache = await caches.open('colla-badge'); await cache.delete('/badge-count'); } catch (err) {}
    try { if (navigator.clearAppBadge) await navigator.clearAppBadge(); } catch (err) {}
    var url = (e.notification.data && e.notification.data.url) || '/';
    var wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (var i = 0; i < wins.length; i++) { if ('focus' in wins[i]) { wins[i].navigate(url); return wins[i].focus(); } }
    return clients.openWindow(url);
  })());
});
