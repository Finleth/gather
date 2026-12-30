/* global self, URL, Response, fetch */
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
