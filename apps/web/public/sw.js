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
  const test = payload?.kind === 'gather.push-test';
  const schedule = payload?.kind === 'gather.schedule' && uuid.test(payload.batchId) && scheduleDestination(payload);
  if (!test && !schedule) return;
  const title = test ? 'Gather test notification' : typeof payload.title === 'string' ? payload.title : 'Gather schedule updated';
  const body = test ? 'Push notifications are working on this device.'
    : typeof payload.body === 'string' ? payload.body : 'Open Gather to review your schedule.';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/icon-192.png',
    badge: '/notification-badge.png',
    tag: test ? 'gather-push-test' : 'gather-schedule-' + payload.batchId,
    ...(schedule && { data: { date: payload.date, occurrenceId: payload.occurrenceId } }),
  }));
});

const uuidPattern = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const datePattern = '[0-9]{4}-[0-9]{2}-[0-9]{2}';
const uuid = new RegExp('^' + uuidPattern + '$', 'i');
const dateOnly = new RegExp('^' + datePattern + '$');
const serviceReference = new RegExp('^' + uuidPattern + '(?:~' + datePattern + ')?$', 'i');

function scheduleDestination(data) {
  if (typeof data?.date !== 'string' || !dateOnly.test(data.date) ||
    typeof data.occurrenceId !== 'string' || !serviceReference.test(data.occurrenceId)) return;
  return '/?date=' + data.date + '&occurrence=' + data.occurrenceId + '#schedule';
}

self.addEventListener('notificationclick', event => {
  const test = event.notification.tag === 'gather-push-test';
  const path = test ? '/' : event.notification.tag.startsWith('gather-schedule-') && scheduleDestination(event.notification.data);
  if (!path) return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing && test) { await existing.focus(); return; }
    const destination = existing && await existing.navigate?.(path).catch(() => null);
    if (destination) await destination.focus();
    else await self.clients.openWindow(path);
  })());
});
