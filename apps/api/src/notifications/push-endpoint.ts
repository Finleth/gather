// Only send to known browser push services. Subscription URLs are supplied by clients.
export function isPushEndpoint(endpoint: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.search) return false;
  switch (url.hostname) {
    case 'fcm.googleapis.com': return /^\/(fcm\/send|wp)\/[\w:~-]+$/.test(url.pathname);
    case 'web.push.apple.com': return /^\/[\w-]+$/.test(url.pathname);
    case 'updates.push.services.mozilla.com': return /^\/wpush\/v\d+\/[\w=-]+$/.test(url.pathname);
    default: return false;
  }
}
