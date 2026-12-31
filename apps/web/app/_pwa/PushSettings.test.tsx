import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
let disabledKinds: string[];
let failPreferenceSave: boolean;
let reminderMinutes: number[];
let remindersEnabled: boolean;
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
  disabledKinds = [];
  failPreferenceSave = false;
  reminderMinutes = [];
  remindersEnabled = false;
  localStorage.clear();
  jest.mocked(isIOS).mockReturnValue(true);
  jest.mocked(standalone).mockReturnValue(true);
  jest.mocked(subscriptionFingerprint).mockResolvedValue(device.fingerprint);
  jest.mocked(api).mockImplementation(async (path, _body, method) => {
    if (path === 'me/serving-reminder-preferences') {
      if (method === 'PATCH') {
        if (failPreferenceSave) throw new Error('Unable to save');
        const update = _body as { reminderMinutes: number[] } | { enabled: boolean };
        if ('reminderMinutes' in update) reminderMinutes = [...update.reminderMinutes].sort((a, b) => b - a);
        else {
          remindersEnabled = update.enabled;
          if (remindersEnabled && !reminderMinutes.length) reminderMinutes = [60];
        }
      }
      return { enabled: remindersEnabled, reminderMinutes };
    }
    if (path === 'me/push-preferences') {
      if (method === 'PATCH') {
        if (failPreferenceSave) throw new Error('Unable to save');
        const { kind, enabled } = _body as { kind: string; enabled: boolean };
        disabledKinds = enabled ? disabledKinds.filter(value => value !== kind) : [...disabledKinds, kind];
        return undefined;
      }
      return { disabledKinds };
    }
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

it('controls and remembers the push categories independently of device permission', async () => {
  const overview = mount();
  expect(await screen.findByRole('button', { name: 'Enable notifications' })).toBeVisible();
  expect(api).not.toHaveBeenCalledWith('me/push-preferences');
  overview.unmount();
  const account = mount(true);
  const notes = await screen.findByRole('switch', { name: 'Service note updates' });
  const preferences = within(screen.getByRole('region', { name: 'Push alert preferences' }));
  expect(await preferences.findByRole('switch', { name: 'Assignment reminders' })).not.toBeChecked();
  expect(preferences.getAllByRole('switch')).toHaveLength(7);
  expect(notes).toBeChecked();
  fireEvent.click(notes);
  expect(await screen.findByText('Push preferences saved.')).toBeVisible();
  expect(notes).not.toBeChecked();
  expect(api).toHaveBeenCalledWith('me/push-preferences', { userId, kind: 'service.notes', enabled: false }, 'PATCH');
  expect(screen.getByRole('switch', { name: 'Service cancellations' })).toBeChecked();
  expect(subscribe).not.toHaveBeenCalled();
  account.unmount();
  mount(true);
  const saved = await screen.findByRole('switch', { name: 'Service note updates' });
  expect(saved).not.toBeChecked();
  fireEvent.click(saved);
  await screen.findByText('Push preferences saved.');
  expect(saved).toBeChecked();
});

it('restores the saved preference when a write fails', async () => {
  failPreferenceSave = true;
  mount(true);
  const changes = await screen.findByRole('switch', { name: 'Assignment changes' });
  fireEvent.click(changes);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save push preferences');
  expect(changes).toBeChecked();
  expect(changes).toBeEnabled();
});

it('defaults to one hour when assignment reminders are enabled and saves edits and removals', async () => {
  const account = mount(true);
  const preferences = within(screen.getByRole('region', { name: 'Push alert preferences' }));
  const toggle = await preferences.findByRole('switch', { name: 'Assignment reminders' });
  expect(toggle).not.toBeChecked();
  expect(preferences.queryByRole('region', { name: 'Reminder times' })).not.toBeInTheDocument();
  fireEvent.click(toggle);
  const times = await preferences.findByRole('region', { name: 'Reminder times' });
  expect(toggle.nextElementSibling).toBe(times);
  expect(times).not.toContainElement(toggle);
  fireEvent.click(within(times).getByRole('button', { name: 'Edit 1 hour before' }));
  expect(toggle).toBeChecked();
  const timing = within(times).getByRole('group', { name: 'Time before assignment' });
  const amount = within(timing).getByRole('spinbutton', { name: 'Amount' });
  const unit = within(timing).getByRole('combobox', { name: 'Unit' });
  const before = within(timing).getByText('before');
  expect(within(timing).queryByText(/^(Amount|Unit)$/)).not.toBeInTheDocument();
  expect(amount.compareDocumentPosition(unit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(unit.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(amount).toHaveFocus();
  expect(unit).toHaveDisplayValue('hour');
  fireEvent.change(unit, { target: { value: 'minutes' } });
  expect(amount).toHaveValue(5);
  expect(unit).toHaveDisplayValue('minutes');
  expect(amount).toHaveAttribute('min', '5');
  expect(amount).toHaveAttribute('max', '4320');
  expect(amount).toHaveAttribute('step', '5');
  fireEvent.change(amount, { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a multiple of 5 minutes');
  fireEvent.change(unit, { target: { value: 'hours' } });
  expect(amount).toHaveValue(7);
  expect(amount).toHaveAttribute('step', '1');
  fireEvent.change(unit, { target: { value: 'minutes' } });
  expect(amount).toHaveValue(5);
  fireEvent.change(unit, { target: { value: 'hours' } });
  fireEvent.change(amount, { target: { value: '8' } });
  fireEvent.change(unit, { target: { value: 'minutes' } });
  expect(amount).toHaveValue(10);
  fireEvent.change(unit, { target: { value: 'hours' } });
  fireEvent.change(amount, { target: { value: '' } });
  fireEvent.change(unit, { target: { value: 'minutes' } });
  expect(amount).toHaveValue(5);
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  expect(await screen.findByText('5 minutes before')).toBeVisible();
  expect(api).toHaveBeenCalledWith('me/serving-reminder-preferences', { userId, reminderMinutes: [5] }, 'PATCH');

  const add = within(times).getByRole('button', { name: 'Add reminder' });
  expect(add).toHaveClass('button', 'secondary');
  expect(add.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(add);
  fireEvent.change(screen.getByRole('combobox', { name: 'Unit' }), { target: { value: 'days' } });
  expect(screen.getByRole('spinbutton', { name: 'Amount' })).toHaveAttribute('max', '3');
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  expect(await screen.findByText('3 days before')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Add reminder' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Unit' }), { target: { value: 'hours' } });
  expect(screen.getByRole('spinbutton', { name: 'Amount' })).toHaveAttribute('max', '72');
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '72' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Unit' }), { target: { value: 'days' } });
  expect(screen.getByRole('spinbutton', { name: 'Amount' })).toHaveValue(3);
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('A reminder is already set for this time');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByRole('button', { name: 'Remove 3 days before' }));
  await waitFor(() => expect(screen.queryByText('3 days before')).not.toBeInTheDocument());
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).not.toBeChecked());
  expect(times).not.toBeInTheDocument();
  account.unmount();
  mount(true);
  const savedToggle = await screen.findByRole('switch', { name: 'Assignment reminders' });
  expect(savedToggle).not.toBeChecked();
  fireEvent.click(savedToggle);
  expect(await screen.findByText('5 minutes before')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Remove 5 minutes before' }));
  expect(await screen.findByText('No reminders scheduled.')).toBeVisible();
  expect(savedToggle).toBeChecked();
  expect(subscribe).not.toHaveBeenCalled();
});

it('keeps the reminder editor open with the entered time if saving fails', async () => {
  remindersEnabled = true;
  reminderMinutes = [60];
  mount(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 1 hour before' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '2' } });
  failPreferenceSave = true;
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save reminder preferences');
  expect(screen.getByRole('spinbutton', { name: 'Amount' })).toHaveValue(2);
  expect(screen.getByText('1 hour before')).toBeVisible();
});
