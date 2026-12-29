import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../_accounts/api';
import { NotificationButton } from './NotificationButton';

jest.mock('../_accounts/api', () => ({ api: jest.fn() }));
const request = jest.mocked(api);
const id = '676fbc45-cc56-4cb2-a6be-788fc2d00053';
const now = '2027-01-10T18:00:00.000Z';
const item = { id, title: 'Schedule published', body: 'Sunday worship', read: false, target: 'schedule',
  date: '2027-01-10', time: '10:00', visibleAt: now, expiresAt: '2027-01-10T18:00:05.000Z' };
function mount() {
  const open = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <NotificationButton userId="member" admin={false} onOpen={open} />
  </QueryClientProvider>);
  return open;
}

afterEach(() => {
  request.mockReset();
  jest.useRealTimers();
});

it('keeps a read notice until dismissed and navigates to the service day', async () => {
  let items = [item];
  request.mockImplementation(async path => {
    if (path.endsWith('/read')) items = [{ ...item, read: true }];
    if (path.endsWith('/dismiss')) items = [];
    return { now, items };
  });
  const open = mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
  expect(request).not.toHaveBeenCalledWith('notifications/' + id + '/read', {});
  fireEvent.click(screen.getByText('Schedule published'));
  await waitFor(() => expect(open).toHaveBeenCalledWith('schedule', item.date));
  expect(request).toHaveBeenCalledWith('notifications/' + id + '/read', {});
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Dismiss Schedule published/ }));
  expect(await screen.findByText('No notifications.')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('notifications/' + id + '/dismiss', {});
});

it('counts one publication and drops its services at server deadlines despite device clock skew', async () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T12:00Z') });
  const groupTemplate = { title: 'New rosters', body: '{serviceCount} upcoming rosters for {dateRange}' };
  const first = { ...item, groupTemplate };
  request.mockResolvedValue({ now, items: [first, { ...first, body: 'Evening worship', time: '18:00',
    expiresAt: '2027-01-10T18:00:10.000Z' }] });
  mount();
  expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
  expect(screen.getByText('New rosters')).toBeInTheDocument();
  expect(screen.getByText(/2 upcoming rosters for Jan 10/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Dismiss New rosters, 2 upcoming rosters/ })).toBeInTheDocument();
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(screen.getByText('Schedule published')).toBeInTheDocument();
  expect(screen.getByText(/Evening worship/)).toBeInTheDocument();
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(screen.getByText('No notifications.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
});

it('opens the exact dated service for a notes notification', async () => {
  const occurrenceId = id + '~2027-01-10';
  request.mockResolvedValue({ now, items: [{ ...item, title: 'Service notes updated', occurrenceId, read: true }] });
  const open = mount();
  fireEvent.click(await screen.findByText('Service notes updated'));
  expect(open).toHaveBeenCalledWith('schedule', item.date, occurrenceId);
});

it('restores the unread count and reports failed read-all updates', async () => {
  request.mockImplementation(async path => {
    if (path === 'notifications/read-all') throw new Error();
    return { now, items: [item] };
  });
  mount();
  fireEvent.click(await screen.findByText('Mark all as read'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to update notifications');
  expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
});

it('expires a distant deadline while polling is idle, beyond the browser timer limit', async () => {
  jest.useFakeTimers({ now: new Date(now) });
  request.mockResolvedValue({ now, items: [{ ...item, expiresAt: '2027-02-10T18:00:00.000Z' }] });
  mount();
  await screen.findByText('Schedule published');
  await act(async () => { jest.advanceTimersByTime(2147483647); });
  expect(screen.getByText('Schedule published')).toBeInTheDocument();
  await act(async () => { jest.advanceTimersByTime(31 * 86400000 - 2147483647); });
  expect(screen.getByText('No notifications.')).toBeInTheDocument();
});
