export function pushSupport({ ios, standalone, supported }: { ios: boolean; standalone: boolean; supported: boolean }) {
  if (ios && !standalone) return 'install';
  return supported ? 'supported' : 'unsupported';
}

export function standalone() {
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone));
}

export function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function subscribeToPush(manager: PushManager, publicKey: string) {
  const base64 = publicKey.replace(/-/g, '+').replace(/_/g, '/');
  const applicationServerKey = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
  // Calling subscribe directly from the click lets the browser request permission.
  return manager.subscribe({ userVisibleOnly: true, applicationServerKey });
}

export async function subscriptionFingerprint(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
