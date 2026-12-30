/* global self, URL, Response, fetch */
// This worker has no caches to migrate. Activate the push handler on update.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

// Leave API requests, assets and client-side navigation to the browser.
// Never store a user's pages, credentials or schedules in a service worker cache.
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline | Gather</title>
<style>
  body{margin:0;display:grid;place-items:center;min-height:100svh;background:#f8f9f6;color:#26362e;font:1rem/1.5 system-ui}
  main{padding:2rem;text-align:center}h1{font-size:1.5rem}
  button{font:inherit;border:none;display:inline-block;padding:.75rem 1rem;background:#456750;color:white;border-radius:.5rem;text-decoration:none}
</style></head>
<body><main><h1>Gather is offline</h1><p>Check your connection and try again.</p>
<button onclick="location.reload()">Try again</button></main></body></html>`, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })));
});

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { return; }
  if (payload?.kind !== 'gather.push-test') return;
  event.waitUntil(self.registration.showNotification('Gather test notification', {
    body: 'Push notifications are working on this device.',
    icon: '/icon-192.png',
    badge: '/notification-badge.png',
    tag: 'gather-push-test',
  }));
});

self.addEventListener('notificationclick', event => {
  if (event.notification.tag !== 'gather-push-test') return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) await existing.focus();
    else await self.clients.openWindow('/');
  })());
});
