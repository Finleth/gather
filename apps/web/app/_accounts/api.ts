import { accountStatus, type AccountStatus } from '@gather/shared';

export class ApiError extends Error {
  constructor(public status: number, public code?: string) {
    super(status === 429 ? 'Too many requests. Try again in a minute.' : 'Something went wrong. Please try again.');
  }
}

export function message(error: unknown) {
  return error instanceof ApiError ? error.message : 'Unable to reach Gather. Please try again.';
}

function send(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', idempotencyKey?: string) {
  const multipart = body instanceof FormData;
  return fetch('/api/' + path, {
    method, cache: 'no-store',
    ...(method === 'GET' ? {} : {
      headers: { 'X-Gather-Request': '1',
        ...(body !== undefined && !multipart && { 'Content-Type': 'application/json' }),
        ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }) },
      body: multipart ? body : JSON.stringify(body),
    }),
  });
}

let refreshing: Promise<Response> | undefined;
async function refresh() {
  // Refresh credentials rotate once. Serialize refreshes across tabs when supported.
  const rotate = async () => {
    if ((await send('me')).ok) return new Response();
    return send('auth/refresh', {});
  };
  return navigator.locks ? navigator.locks.request('gather-refresh', rotate) : send('auth/refresh', {});
}

function expireSession(): never {
  window.dispatchEvent(new Event('gather-expired'));
  throw new ApiError(401);
}

export async function api(path: string, body?: unknown, method?: 'PATCH' | 'DELETE', idempotencyKey?: string) {
  let response = await send(path, body, method, idempotencyKey);
  if (response.status === 401 && !path.startsWith('auth/')) {
    refreshing ??= refresh().finally(() => { refreshing = undefined; });
    const renewed = await refreshing.catch(() => null);
    // Access is already unauthorized. A failed renewal requires a new sign-in.
    if (!renewed?.ok) return expireSession();
    response = await send(path, body, method, idempotencyKey);
    if (response.status === 401) return expireSession();
  }
  if (!response.ok) {
    const details = response.status === 409 ? await response.json().catch(() => null) : null;
    throw new ApiError(response.status, typeof details?.code === 'string' ? details.code : undefined);
  }
  return response.status === 204 || path === 'auth/refresh' ? undefined : response.json();
}

export async function me(): Promise<AccountStatus | null> {
  try {
    return accountStatus.parse(await api('me'));
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return null;
    throw error;
  }
}

// Reuse the local listener when posting so only other tabs receive the message.
let identityChannel: BroadcastChannel | undefined;

export function listenForIdentityChanges(onChange: () => void) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('gather-identity');
  identityChannel = channel;
  channel.onmessage = onChange;
  return () => {
    channel.close();
    if (channel === identityChannel) identityChannel = undefined;
  };
}

export function notifyIdentityChange() {
  if (identityChannel) return identityChannel.postMessage('changed');
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('gather-identity');
  channel.postMessage('changed');
  channel.close();
}
