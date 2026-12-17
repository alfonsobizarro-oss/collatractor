/* La Colla del Tractor — service worker PWA.
 * Solo se precachea el shell público (manifest, iconos, logo, tractor).
 * NUNCA se cachean respuestas de la API ni datos de usuarios.
 * Navegación network-first con página offline inline ES/CA sin datos. */
'use strict';
var CACHE = 'colla-shell-v1';
var SHELL = ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/logo.png', '/tractor.png'];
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
      return new Response('<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>La Colla del Tractor</title><body style="margin:0;font:18px system-ui;padding:40px 24px;background:#14100c;color:#f5ead9;text-align:center"><img src="/icon-192.png" width="96" height="96" style="border-radius:20px"><h1>La Colla del Tractor</h1><p>Sense connexió / Sin conexión</p><button onclick="location.reload()" style="font:inherit;padding:12px 22px;border:0;border-radius:10px;background:#f26d00;color:#fff">Torna-ho a provar / Reintentar</button>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }));
  }
});
