import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pushDevices } from '@gather/shared';
import { api, ApiError } from '../_accounts/api';
import { isIOS, pushSupport, standalone, subscribeToPush, subscriptionFingerprint } from './push-browser';
import { PushAlertPreferences } from './PushAlertPreferences';

type BrowserPush = {
  permission: NotificationPermission;
  manager: PushManager;
  subscription: PushSubscription | null;
  fingerprint?: string;
};

export function PushSettings({ userId, account = false }: { userId: string; account?: boolean }) {
  const heading = useId();
  const client = useQueryClient();
  const [browser, setBrowser] = useState<BrowserPush>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [dismissed, setDismissed] = useState(false);
  const [workerError, setWorkerError] = useState(false);
  const [retryWorker, setRetryWorker] = useState(0);
  const ios = isIOS();
  const installed = standalone();
  const support = pushSupport({ ios, standalone: installed,
    supported: window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window });
  const showOverview = installed;
  const queryKey = ['push-devices', userId];
  const { data, isError, refetch } = useQuery({
    queryKey,
    queryFn: async () => pushDevices.parse(await api('me/push-subscriptions')),
    enabled: account || (showOverview && support === 'supported'),
  });
  const publicKey = data?.publicKey;
  const devices = data?.devices ?? [];
  const thisDevice = devices.find(device => device.fingerprint === browser?.fingerprint && device.currentSession);
  const dismissalKey = 'gather-push-dismissed-' + userId;

  useEffect(() => {
    try { setDismissed(localStorage.getItem(dismissalKey) === '1'); } catch { /* Storage is optional. */ }
  }, [dismissalKey]);

  useEffect(() => {
    if (!publicKey || support !== 'supported') return;
    let active = true;
    let check = 0;
    async function refresh() {
      const request = ++check;
      try {
        // The root layout registers this in production. Register here as well to support
        // testing with locally configured Web Push on localhost.
        await navigator.serviceWorker.register('/sw.js');
        const { pushManager: manager } = await navigator.serviceWorker.ready;
        const subscription = await manager.getSubscription();
        const fingerprint = subscription ? await subscriptionFingerprint(subscription.endpoint) : undefined;
        if (active && request === check) {
          setWorkerError(false);
          setBrowser({ manager, permission: Notification.permission, subscription, fingerprint });
        }
      } catch {
        if (active && request === check) setWorkerError(true);
      }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [publicKey, support, retryWorker]);

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(dismissalKey, '1'); } catch { /* Still hidden for this visit. */ }
  }

  async function enable() {
    if (!browser || !publicKey || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      // Keep the permission request in this click. The worker and key are ready.
      const subscription = browser.subscription ?? await subscribeToPush(browser.manager, publicKey);
      const fingerprint = await subscriptionFingerprint(subscription.endpoint);
      setBrowser({ ...browser, subscription, fingerprint, permission: Notification.permission });
      const label = ios ? (/iPad|Macintosh/.test(navigator.userAgent) ? 'iPad' : 'iPhone')
        : /Android/.test(navigator.userAgent) ? 'Android' : 'Browser';
      await api('me/push-subscriptions', { ...subscription.toJSON(), userId, label });
      await client.invalidateQueries({ queryKey });
      setFeedback({ text: 'Notifications are enabled on this device.' });
    } catch {
      setBrowser(current => current && { ...current, permission: Notification.permission });
      if (Notification.permission === 'granted') {
        setFeedback({ error: true, text: 'Unable to register this device. Try again.' });
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setFeedback(undefined);
    try {
      await api('me/push-subscriptions/' + id, undefined, 'DELETE');
      if (id === thisDevice?.id) dismiss();
      await client.invalidateQueries({ queryKey });
      setFeedback({ text: 'Device removed.' });
    } catch {
      setFeedback({ error: true, text: 'Unable to remove the device. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    if (!thisDevice) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await api('me/push-subscriptions/' + thisDevice.id + '/test', {});
      setFeedback({ text: 'Test notification sent. Check your notifications.' });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        await client.invalidateQueries({ queryKey });
        setFeedback({ error: true, text: 'This subscription expired. Enable notifications again to reconnect.' });
        const subscription = browser?.subscription;
        if (subscription && await subscription.unsubscribe().catch(() => false)) {
          setBrowser(current => current && { ...current, subscription: null, fingerprint: undefined });
        }
      } else setFeedback({ error: true, text: 'Unable to send a test notification. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  const canEnable = browser && browser.permission !== 'denied' && !thisDevice;
  if (!account && (!showOverview || !publicKey || dismissed || !canEnable)) return null;

  return <><section className={account ? 'settings-card' : 'panel mb-5'} aria-labelledby={heading}>
    <h2 id={heading}>{account ? 'Device notifications' : 'Stay up to date'}</h2>
    <p>{account ? 'Manage schedule alerts for your devices.' : 'Get alerts for new assignments and changes to your services.'}</p>
    {account && isError && <p role="alert">Unable to load your devices. <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></p>}
    {account && data && !publicKey && <p>Push notifications are currently unavailable.</p>}
    {publicKey && support === 'install' && <p>In Safari, choose Share, then Add to Home Screen. Open Gather from its icon to enable notifications.</p>}
    {publicKey && support === 'unsupported' && <p>Push notifications are unavailable in this browser.</p>}
    {publicKey && support === 'supported' && !browser && !workerError && <p role="status">Checking this device…</p>}
    {workerError && <p role="alert">Unable to prepare notifications. <button type="button" className="text-button"
      onClick={() => setRetryWorker(value => value + 1)}>Try again</button></p>}
    {browser?.permission === 'denied' && <p>{ios
      ? 'Notifications are blocked. Turn them on under Settings → Notifications → Gather.'
      : 'Notifications are blocked. Allow them in this site’s browser settings and check your device’s notification settings.'}</p>}
    <div className="flex flex-wrap items-center gap-3">
      {canEnable && <button type="button" className="button primary" disabled={busy} onClick={enable}>Enable notifications</button>}
      {!account && <button type="button" className="button secondary" disabled={busy} onClick={dismiss}>Maybe later</button>}
      {account && publicKey && thisDevice && browser?.permission === 'granted' &&
        <button type="button" className="button secondary" disabled={busy} onClick={sendTest}>Send test notification</button>}
    </div>
    {account && devices.length > 0 && <ul className="mt-4 space-y-2 p-0">
      {devices.map(device => <li className="flex flex-wrap items-center justify-between gap-x-4" key={device.id}>
        <span>{device.label}{device.id === thisDevice?.id ? ' · This device' : ''}</span>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void remove(device.id)}
          aria-label={device.id === thisDevice?.id ? 'Remove this device' : 'Remove device ' + device.label}>Remove</button>
      </li>)}
    </ul>}
    {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </section>
    {account && <PushAlertPreferences userId={userId} />}
  </>;
}
