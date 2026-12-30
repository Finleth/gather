import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PushSettings } from './PushSettings';
import { api } from '../_accounts/api';
import { isIOS, standalone, subscriptionFingerprint } from './push-browser';

jest.mock('../_accounts/api');
jest.mock('./push-browser', () => ({
  ...jest.requireActual('./push-browser'), isIOS: jest.fn(), standalone: jest.fn(), subscriptionFingerprint: jest.fn(),
}));

const device = { id: '87586991-b661-43a0-a91f-57002033d73c', label: 'iPhone', fingerprint: 'current-endpoint', currentSession: true };
const userId = 'f6dd9728-bba4-49b7-96bf-18cbf559323b';
const toJSON = () => ({ endpoint: 'https://web.push.apple.com/Qexample', keys: { p256dh: 'a', auth: 'b' } });
const subscribe = jest.fn();
let permission: NotificationPermission;
let listed: (typeof device)[];
const descriptors = [
  [window, 'isSecureContext'], [window, 'PushManager'], [window, 'Notification'], [navigator, 'serviceWorker'],
] as const;
const originals = descriptors.map(([target, name]) => Object.getOwnPropertyDescriptor(target, name));

function mount(account = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PushSettings account={account} userId={userId} /></QueryClientProvider>);
}

beforeEach(() => {
  permission = 'default';
  listed = [];
  localStorage.clear();
  jest.mocked(isIOS).mockReturnValue(true);
  jest.mocked(standalone).mockReturnValue(true);
  jest.mocked(subscriptionFingerprint).mockResolvedValue(device.fingerprint);
  jest.mocked(api).mockImplementation(async (path, _body, method) => {
    if (method === 'DELETE') listed = [];
    else if (path === 'me/push-subscriptions' && _body) listed = [device];
    else if (path === 'me/push-subscriptions') return { publicKey: 'AQID', devices: listed };
  });
  subscribe.mockReset().mockImplementation(async () => {
    permission = 'granted';
    return { toJSON, endpoint: toJSON().endpoint };
  });
  const pushManager = { getSubscription: jest.fn().mockResolvedValue(null), subscribe };
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(window, 'PushManager', { configurable: true, value: jest.fn() });
  Object.defineProperty(window, 'Notification', { configurable: true, value: { get permission() { return permission; } } });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
    register: jest.fn().mockResolvedValue({ pushManager }), ready: Promise.resolve({ pushManager }),
  } });
});

afterEach(() => {
  jest.clearAllMocks();
  descriptors.forEach(([target, name], index) => {
    const old = originals[index];
    if (old) Object.defineProperty(target, name, old);
    else Reflect.deleteProperty(target, name);
  });
});

it('requests permission on tap and then registers, tests and removes the current device', async () => {
  mount(true);
  const enable = await screen.findByRole('button', { name: 'Enable notifications' });
  expect(subscribe).not.toHaveBeenCalled();
  fireEvent.click(enable);
  expect(subscribe).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole('button', { name: 'Send test notification' }));
  expect(await screen.findByText('Test notification sent. Check your notifications.')).toBeVisible();
  expect(api).toHaveBeenCalledWith('me/push-subscriptions', { ...toJSON(), userId, label: 'iPhone' });
  expect(api).toHaveBeenCalledWith('me/push-subscriptions/' + device.id + '/test', {});
  fireEvent.click(screen.getByRole('button', { name: 'Remove this device' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Send test notification' })).toBeNull());
  expect(api).toHaveBeenCalledWith('me/push-subscriptions/' + device.id, undefined, 'DELETE');
});

it('leaves permission untouched when the Overview invitation is dismissed', async () => {
  const overview = mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Maybe later' }));
  expect(subscribe).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Enable notifications' })).toBeNull();
  overview.unmount();
  mount(true);
  expect(await screen.findByRole('button', { name: 'Enable notifications' })).toBeVisible();
});

it('shows recovery instructions after iOS denies permission without registering the device', async () => {
  subscribe.mockImplementation(async () => {
    permission = 'denied';
    throw new DOMException('Denied', 'NotAllowedError');
  });
  mount(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Enable notifications' }));
  expect(await screen.findByText(/Notifications are blocked/)).toBeVisible();
  expect(api).not.toHaveBeenCalledWith('me/push-subscriptions', expect.anything());
});

it('shows the iOS installation instructions in a browser tab', async () => {
  jest.mocked(standalone).mockReturnValue(false);
  mount(true);
  expect(await screen.findByText(/Add to Home Screen/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Enable notifications' })).toBeNull();
  expect(subscribe).not.toHaveBeenCalled();
});
