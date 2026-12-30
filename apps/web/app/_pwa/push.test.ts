import { pushSupport, subscribeToPush } from './push-browser';

it('requires a Home Screen launch on iOS', () => {
  expect(pushSupport({ ios: true, standalone: false, supported: true })).toBe('install');
  expect(pushSupport({ ios: true, standalone: true, supported: false })).toBe('unsupported');
  expect(pushSupport({ ios: false, standalone: false, supported: true })).toBe('supported');
});

it('starts the browser permission flow immediately using the prepared registration', async () => {
  const subscription = { endpoint: 'https://web.push.apple.com/sample' } as PushSubscription;
  const subscribe = jest.fn().mockResolvedValue(subscription);
  const manager = { subscribe } as unknown as PushManager;
  const result = subscribeToPush(manager, 'AQID');
  expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: Uint8Array.of(1, 2, 3) });
  await expect(result).resolves.toBe(subscription);
});
