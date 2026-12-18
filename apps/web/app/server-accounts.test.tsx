import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from './login/page';
import Dashboard from './page';
import Join from './join/page';
import Account from './account/page';
import Forgot from './forgot-password/page';
import Reset from './reset-password/page';

const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace, push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('./_accounts/mode', () => ({ serverAccounts: true }));

const originalFetch = global.fetch;
const http = jest.fn();
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const member = {
  id: '7e1eda60-2952-4777-b578-a3969d99d3dc', status: 'active', isAdmin: false,
  firstName: 'Cleo', lastName: 'Lee', email: 'family@example.test', phone: null, username: 'cleo', revision: 1, googleLinked: false,
};
const token = 'g'.repeat(43);

beforeEach(() => {
  global.fetch = http.mockReset();
  mockReplace.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  global.fetch = originalFetch;
  window.history.replaceState(null, '', '/');
});

it.each([
  ['sign-in', Login],
  ['invited signup', Join],
  ['password recovery', Forgot],
] as const)('shows a disabled Google option on %s without opening the preview chooser', async (_, Page) => {
  const user = userEvent.setup();
  if (Page === Join) window.history.replaceState(null, '', '/join#invite=' + token);
  render(<Page />);
  const google = await screen.findByRole('button', { name: 'Continue with Google' });
  expect(google).toBeDisabled();
  expect(google).toHaveAccessibleDescription('Unavailable');
  expect(screen.getByText('Unavailable')).toBeVisible();
  await user.click(google);
  expect(screen.queryByRole('group', { name: 'Sample Google accounts' })).toBeNull();
  expect(http).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

it('signs in with the actual password and never selects a preview user', async () => {
  http.mockResolvedValueOnce(reply({}, 401)).mockResolvedValueOnce(reply(member));
  const user = userEvent.setup();
  render(<Login />);
  expect(screen.queryByText(/sample password/i)).toBeNull();
  await user.type(screen.getByLabelText('Username'), 'cleo');
  const field = screen.getByLabelText('Password') as HTMLInputElement;
  await user.type(field, 'realpassword');
  expect(new FormData(field.form!).has('password')).toBe(false);
  await user.click(screen.getByRole('button', { name: /Sign in/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/username or password/i);
  await user.click(screen.getByRole('button', { name: /Sign in/ }));
  expect(http).toHaveBeenLastCalledWith('/api/auth/login', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ username: 'cleo', password: 'realpassword' }),
  }));
  expect(mockReplace).toHaveBeenCalledWith('/');
  expect(localStorage).toHaveLength(0);
  expect(sessionStorage).toHaveLength(0);
});

it('requires an invitation and submits its fragment with the password', async () => {
  const user = userEvent.setup();
  const view = render(<Join />);
  expect(await screen.findByText(/ask an admin/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Google/i })).toBeNull();
  view.unmount();
  window.history.replaceState(null, '', '/join#invite=' + token);
  http.mockResolvedValue(reply({ status: 'unverified' }, 201));
  render(<Join />);
  await user.type(await screen.findByLabelText('Username'), 'cleo');
  await user.type(screen.getByLabelText('First name'), 'Cleo');
  await user.type(screen.getByLabelText('Last name'), 'Lee');
  await user.type(screen.getByLabelText('Email'), member.email);
  const field = screen.getByLabelText('Password') as HTMLInputElement;
  await user.type(field, 'realpassword');
  expect(new FormData(field.form!).has('password')).toBe(false);
  await user.click(screen.getByRole('button', { name: /Create account/ }));
  expect(JSON.parse(http.mock.calls[0][1].body)).toMatchObject({ inviteToken: token, password: 'realpassword' });
  expect(mockReplace).toHaveBeenCalledWith('/account');
});

it('rechecks approval on focus and keeps invitations and approvals admin-only', async () => {
  http.mockResolvedValueOnce(reply({ status: 'pending' })).mockImplementation(async path =>
    reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : member));
  const view = render(<Account />);
  expect(await screen.findByText('Awaiting approval')).toBeInTheDocument();
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  view.unmount();
  render(<Dashboard />);
  expect(await screen.findByText('Upcoming schedule')).toBeInTheDocument();
  expect(screen.queryByText(/invite someone|account approvals|reset demo/i)).toBeNull();
});

it('refreshes expired access and redirects when the session is revoked', async () => {
  http.mockResolvedValue(reply({}, 401));
  render(<Dashboard />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
  expect(http.mock.calls.map(call => call[0])).toContain('/api/auth/refresh');
});

it.each([401, 403, 429, 503, 'network'] as const)(
  'redirects from account settings when an expired session cannot be renewed (%s)',
  async failure => {
    http.mockResolvedValue(reply(member));
    render(<Account />);
    expect(await screen.findByRole('heading', { name: 'Account settings' })).toBeVisible();

    http.mockImplementation(async path => {
      if (path === '/api/auth/refresh') {
        if (failure === 'network') throw new Error('Network unavailable');
        return reply({}, failure);
      }
      return reply({}, 401);
    });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('Unable to load your account')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Account settings' })).toBeNull();
    expect(http.mock.calls.map(call => call[0])).toContain('/api/auth/refresh');
  },
);

it('offers a retry when loading account settings fails without an authentication error', async () => {
  http.mockResolvedValue(reply({}, 503));
  render(<Account />);
  expect(await screen.findByText('Unable to load your account')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(http.mock.calls.map(call => call[0])).not.toContain('/api/auth/refresh');
});

it('allows admins to issue an invitation and approve a verified request', async () => {
  const user = userEvent.setup();
  http.mockImplementation(async (url: string) => {
    if (url === '/api/me') return reply({ ...member, isAdmin: true });
    if (url === '/api/settings') return reply({ timezone: 'America/Los_Angeles' });
    if (url.endsWith('rotate')) return reply({ inviteToken: token }, 201);
    if (url.endsWith('/approve')) return reply({ status: 'active' });
    return reply({ items: [{ id: member.id, firstName: 'Kai', lastName: 'Lee', email: member.email }] });
  });
  render(<Dashboard />);
  const approvals = await screen.findByRole('button', { name: 'Account approvals' });
  await waitFor(() => expect(approvals).toHaveTextContent('1'));
  await user.click(screen.getByRole('button', { name: 'Services' }));
  expect(await screen.findByRole('heading', { name: 'Services' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Wednesday evening' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show segments for Sunday morning service' }));
  expect(screen.getByText('Greeter')).toBeInTheDocument();
  expect(screen.getByText('Prelude')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Edit service|Add segment/ })).toBeNull();
  await user.selectOptions(screen.getByLabelText('Filter service segments by team'), 'music');
  expect(screen.queryByText('Greeter')).toBeNull();
  expect(screen.getByText('Prelude')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'People' }));
  await user.click(screen.getByRole('button', { name: 'Invite someone' }));
  expect(http.mock.calls.some(([url]) => url.endsWith('rotate'))).toBe(false);
  await user.click(screen.getByRole('button', { name: /Create invitation link/ }));
  expect(await screen.findByLabelText('Invitation link')).toHaveValue(window.location.origin + '/join#invite=' + token);
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(approvals);
  expect(screen.getByRole('heading', { name: 'Account approvals' })).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Approve Kai Lee' }));
  expect(http).toHaveBeenCalledWith('/api/admin/approvals/' + member.id + '/approve', expect.objectContaining({ method: 'POST' }));
});

it('requests recovery without exposing a preview link and resets using the email token', async () => {
  http.mockResolvedValueOnce(reply({}, 202)).mockResolvedValueOnce(reply(null, 204));
  const user = userEvent.setup();
  const view = render(<Forgot />);
  await user.type(screen.getByLabelText('Username'), 'cleo');
  await user.click(screen.getByRole('button', { name: 'Send reset link' }));
  expect(await screen.findByText('Check your email')).toBeInTheDocument();
  expect(screen.queryByText('Preview reset link')).toBeNull();
  window.history.replaceState(null, '', '/reset-password#token=' + token);
  view.rerender(<Reset />);
  expect(window.location.hash).toBe('');
  await user.type(await screen.findByLabelText('New password'), 'new-password');
  await user.type(screen.getByLabelText('Confirm password'), 'new-password');
  await user.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(await screen.findByText('Password reset')).toBeInTheDocument();
  expect(http.mock.calls.map(call => call[0])).toEqual(['/api/auth/forgot-password', '/api/auth/reset-password']);
  expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ token, newPassword: 'new-password' });
});

it('rotates only once when a workspace session has expired', async () => {
  http.mockResolvedValueOnce(reply({}, 401)).mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply(member))
    .mockResolvedValueOnce(reply({ timezone: 'America/Los_Angeles' }));
  render(<Dashboard />);
  expect(await screen.findByText(/Welcome, Cleo/)).toBeInTheDocument();
  expect(http.mock.calls.map(call => call[0])).toEqual(['/api/me', '/api/auth/refresh', '/api/me', '/api/settings']);
  expect(mockReplace).not.toHaveBeenCalled();
});

it('keeps profile edits when another session has saved a newer revision', async () => {
  const user = userEvent.setup();
  http.mockResolvedValueOnce(reply(member)).mockResolvedValueOnce(reply({}, 409));
  render(<Account />);
  await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
  await user.type(screen.getByLabelText('First name'), 'patra');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/another session/);
  expect(screen.getByLabelText('First name')).toHaveValue('Cleopatra');
  expect(JSON.parse(http.mock.calls[1][1].body)).toMatchObject({ expectedRevision: 1, firstName: 'Cleopatra' });
  expect(screen.queryByText(/sample password/i)).toBeNull();
});

it('shows Google linking as unavailable under Sign-in details for server accounts', async () => {
  const user = userEvent.setup();
  http.mockResolvedValue(reply(member));
  render(<Account />);
  const details = within(await screen.findByRole('region', { name: 'Sign-in details' }));
  expect(details.getByText('Google')).toBeVisible();
  const link = details.getByRole('button', { name: 'Link Google' });
  expect(link).toBeDisabled();
  expect(link).toHaveAccessibleDescription('Unavailable');
  expect(details.getByText('Unavailable')).toBeVisible();
  await user.click(link);
  expect(screen.queryByRole('group', { name: 'Sample Google accounts' })).toBeNull();
  expect(http.mock.calls.map(([url]) => url)).toEqual(['/api/me']);
});

it('preserves the password change confirmation when notifying other tabs', async () => {
  const original = global.BroadcastChannel;
  const channels = new Set<Channel>();
  class Channel {
    onmessage?: (event: { data: unknown }) => void;
    constructor() { channels.add(this); }
    postMessage(data: unknown) {
      for (const channel of channels) if (channel !== this) channel.onmessage?.({ data });
    }
    close() { channels.delete(this); }
  }
  global.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;
  try {
    const user = userEvent.setup();
    http.mockImplementation(async (url: string) => url === '/api/me/password' ? reply(null, 204) : reply(member));
    render(<Account />);
    await user.click(await screen.findByRole('button', { name: 'Change password' }));
    await user.type(screen.getByLabelText('Current password'), 'old-password');
    await user.type(screen.getByLabelText('New password'), 'new-password');
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    await screen.findByRole('button', { name: 'Change password' });
    expect(screen.getByRole('status')).toHaveTextContent(/Password updated/);
    expect(http.mock.calls.filter(([url]) => url === '/api/me')).toHaveLength(2);
  } finally {
    global.BroadcastChannel = original;
  }
});

it('shows sample teams and schedules without preview users, assignments or admin actions', async () => {
  const user = userEvent.setup();
  const previewKey = 'community-scheduler-v8-people';
  const saved = JSON.stringify([{ name: 'Demo Volunteer' }]);
  localStorage.setItem(previewKey, saved);
  window.history.replaceState(null, '', '/#approvals');
  http.mockImplementation(async path => reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : member));
  render(<Dashboard />);
  const nav = within(await screen.findByRole('navigation', { name: 'Main navigation' }));
  expect(nav.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  const accountLink = screen.getByRole('link', { name: 'Cleo Lee account settings' });
  expect(accountLink).toHaveAttribute('href', '/account');
  expect(accountLink).not.toHaveTextContent('•••');
  expect(accountLink).not.toHaveAttribute('aria-haspopup');
  expect(screen.getByRole('button', { name: 'Account menu' })).toHaveTextContent('CL');
  expect(screen.getByText('Need a hand?')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notifications' })).toHaveAttribute('popovertarget', 'notifications');
  expect(screen.getByText('Sample notification').closest('[popover]')).toHaveAttribute('popover', 'auto');
  expect(screen.queryByRole('navigation', { name: 'Admin navigation' })).toBeNull();
  expect(nav.queryByText('Services')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Upcoming schedule' })).toBeInTheDocument();
  expect(screen.queryByText(/workspace preview|reset demo|saved just now|demo volunteer|generate schedule/i)).toBeNull();
  expect(screen.getByText('Sample data')).toBeInTheDocument();
  const services = await screen.findAllByRole('button', { name: /Sunday morning service/ });
  expect(services[0]).toHaveTextContent('Unassigned');
  const wednesday = screen.getAllByRole('button', { name: /Wednesday evening/ })[0];
  expect(within(wednesday).getByText(/1 segment$/)).toBeInTheDocument();
  expect(wednesday).not.toHaveTextContent('0 people assigned');
  expect(screen.queryByText(/Emily Chen|Noah Williams|Demo Volunteer/)).toBeNull();
  await user.click(services[0]);
  expect(nav.getByRole('button', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: /service scheduled/, pressed: true })).toBeInTheDocument();
  expect(screen.getByText('Pick up donuts')).toBeInTheDocument();
  expect(screen.getByText('Room setup')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Filter schedule by team'), 'welcome');
  expect(screen.getByText('Pick up donuts')).toBeInTheDocument();
  expect(screen.queryByText('Room setup')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Next month' }));
  await user.click(screen.getByRole('button', { name: 'Today' }));
  expect(document.querySelector('[aria-current=date]')).toHaveAttribute('aria-pressed', 'true');
  await user.click(nav.getByText('People'));
  expect(screen.getByText(/directory isn’t available yet/i)).toBeInTheDocument();
  expect(screen.queryByText(/Demo Volunteer|Invite someone|Emily Chen|Sample data/i)).toBeNull();
  await user.click(nav.getByText('Teams'));
  expect(screen.getByText('Welcome team')).toBeInTheDocument();
  expect(screen.getByText('Operations team')).toBeInTheDocument();
  expect(screen.getByText('Music team')).toBeInTheDocument();
  expect(screen.queryByText(/Emily Chen|Add a team/i)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'View schedule for Music team' }));
  expect(screen.getByLabelText('Filter schedule by team')).toHaveValue('music');
  expect(screen.getByText('Prelude')).toBeInTheDocument();
  expect(screen.queryByText('Greeter')).toBeNull();
  expect(localStorage.getItem(previewKey)).toBe(saved);
  expect(http.mock.calls.some(([path]) => path.startsWith('/api/admin'))).toBe(false);
});

it('lets members retry the calendar when workspace settings are unavailable', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/#schedule');
  http.mockResolvedValueOnce(reply(member)).mockResolvedValueOnce(reply({}, 503))
    .mockResolvedValueOnce(reply({ timezone: 'America/Los_Angeles' }));
  render(<Dashboard />);
  const retry = await screen.findByRole('button', { name: 'Retry calendar' });
  expect(screen.queryByText(/no sample services for this day/i)).toBeNull();
  await user.click(retry);
  expect(await screen.findByRole('button', { name: 'Today' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /service scheduled/, pressed: true })).toBeInTheDocument();
});

it('groups account settings and sign out in the avatar dropdown and dismisses it without logging out', async () => {
  const user = userEvent.setup();
  http.mockImplementation(async path => {
    if (path === '/api/auth/logout') return reply(null, 204);
    return reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : member);
  });
  render(<Dashboard />);
  const toggle = await screen.findByRole('button', { name: 'Account menu', expanded: false });
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Account settings' })).toBeNull();
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const settings = screen.getByRole('link', { name: 'Account settings' });
  expect(settings).toHaveAttribute('href', '/account');
  await user.tab();
  expect(settings).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await user.click(toggle);
  await user.click(screen.getByRole('heading', { name: 'Upcoming schedule' }));
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
  await user.click(toggle);
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
  expect(http).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
});

it('keeps settings in the workspace and sends navigation back to the dashboard', async () => {
  const user = userEvent.setup();
  http.mockResolvedValue(reply(member));
  render(<Account />);
  expect(await screen.findByRole('heading', { name: 'Account settings' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  expect(screen.getByRole('link', { name: 'Account settings' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Cleo Lee account settings' })).toHaveAttribute('aria-current', 'page');
  await user.click(screen.getByRole('button', { name: 'Teams' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/#teams');
});
