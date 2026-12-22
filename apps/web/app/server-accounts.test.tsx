import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
const publicPerson = ({ id, firstName, lastName, isAdmin }: typeof member) => ({ id, firstName, lastName, isAdmin, status: 'active' });
const publicMember = publicPerson(member);
const publicAdmin = { ...publicMember, id: 'ad3d4523-345f-4d4f-9469-e00adfd55dae', firstName: 'Kai', isAdmin: true };
const memberDirectory = { canManageAccess: false, items: [publicMember, publicAdmin] };
const defaultTeams = [
  { id: '41f0cac0-557e-49d4-b2db-a7170eec2801', name: 'Hospitality', shortName: 'Hospitality', color: '#688573' },
  { id: '41f0cac0-557e-49d4-b2db-a7170eec2802', name: 'Music', shortName: 'Music', color: '#8682a1' },
];
const teamRows = defaultTeams.map(team => ({ ...team, description: null, revision: 1, memberCount: 0, joined: false }));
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
    reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : path === '/api/people' ? memberDirectory : member));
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
    if (url === '/api/people') return reply({ canManageAccess: true, items: [] });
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
    .mockResolvedValueOnce(reply({ timezone: 'America/Los_Angeles' })).mockResolvedValueOnce(reply(memberDirectory));
  render(<Dashboard />);
  expect(await screen.findByText(/Welcome, Cleo/)).toBeInTheDocument();
  expect(http.mock.calls.map(call => call[0])).toEqual(['/api/me', '/api/auth/refresh', '/api/me', '/api/settings', '/api/people']);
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

it('shows real teams and sample schedules without preview users, assignments or admin actions', async () => {
  const user = userEvent.setup();
  const previewKey = 'community-scheduler-v8-people';
  const saved = JSON.stringify([{ name: 'Demo Volunteer' }]);
  localStorage.setItem(previewKey, saved);
  window.history.replaceState(null, '', '/#approvals');
  http.mockImplementation(async path => reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' }
    : path === '/api/people' ? memberDirectory : path === '/api/teams' ? { items: teamRows } : member));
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
  expect(await screen.findByText('Kai Lee')).toBeVisible();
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
  const table = await screen.findByRole('table');
  for (const column of ['Person', 'Events', 'Teams', 'Unavailable', 'Role', 'Status']) {
    expect(within(table).getByRole('columnheader', { name: column })).toBeInTheDocument();
  }
  expect(within(table).getByText('Kai Lee')).toBeVisible();
  expect(within(table).getByText('Admin')).toBeVisible();
  expect(screen.getByText('2 people')).toBeVisible();
  expect(screen.queryByText(/^\d+ active admins?$/)).toBeNull();
  expect(screen.queryByText(/^\d+ active$/)).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Edit profile' })).toBeNull();
  expect(screen.queryByText(member.email)).toBeNull();
  expect(within(table).queryByRole('button')).toBeNull();
  expect(screen.queryByRole('button', { name: /View profile for/ })).toBeNull();
  expect(screen.queryByText(/Demo Volunteer|Invite someone|Emily Chen|Sample data/i)).toBeNull();
  await user.click(nav.getByText('Teams'));
  expect(await screen.findByRole('heading', { name: 'Hospitality' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Music' })).toBeInTheDocument();
  expect(screen.queryByText(/Emily Chen|Add a team/i)).toBeNull();
  expect(screen.getByRole('button', { name: 'Join Music' })).toBeEnabled();
  expect(localStorage.getItem(previewKey)).toBe(saved);
  expect(http.mock.calls.some(([path]) => path.startsWith('/api/admin'))).toBe(false);
});

it('lets a member join a real team, browse filtered People and leave with confirmation', async () => {
  const user = userEvent.setup();
  const music = defaultTeams[1];
  let joined = false;
  let revision = 1;
  const musicView = () => ({ ...teamRows[1], joined, memberCount: joined ? 1 : 0, revision });
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply(member);
    if (path === '/api/teams') return reply({ items: [teamRows[0], musicView()] });
    if (path === `/api/teams/${music.id}/join` && options.method === 'POST') {
      joined = true;
      revision++;
      return reply(musicView());
    }
    if (path === `/api/teams/${music.id}/leave` && options.method === 'POST') {
      joined = false;
      revision++;
      return reply(musicView());
    }
    if (path === '/api/people') return reply({ canManageAccess: false, teams: defaultTeams, items: [
      { ...publicMember, teamIds: joined ? [music.id] : [] }, { ...publicAdmin, teamIds: [] },
    ] });
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#teams');
  render(<Dashboard />);
  expect(await screen.findByRole('heading', { name: 'Music' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Join Music' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Leave Music' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'View people in Music' }));
  expect(await screen.findByRole('table')).toBeVisible();
  expect(screen.getByLabelText('Filter people by team')).toHaveValue(music.id);
  expect(within(screen.getByRole('row', { name: /Cleo Lee/ })).getByText('Music')).toBeVisible();
  expect(screen.queryByRole('row', { name: /Kai Lee/ })).toBeNull();
  await user.selectOptions(screen.getByLabelText('Filter people by team'), 'all');
  expect(screen.getByRole('row', { name: /Kai Lee/ })).toBeVisible();
  await user.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Teams' }));
  await user.click(await screen.findByRole('button', { name: 'Leave Music' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(joined).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Leave Music' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm leave' }));
  expect(await screen.findByRole('button', { name: 'Join Music' })).toBeEnabled();
  expect(joined).toBe(false);
});

it('lets admins create a team and edit it through the existing card layout', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const createdId = '41f0cac0-557e-49d4-b2db-a7170eec2803';
  let created: (typeof teamRows)[number] | undefined;
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/teams' && options.method === 'POST') {
      created = { ...JSON.parse(options.body), id: createdId, revision: 1, joined: false, memberCount: 0 };
      return reply(created, 201);
    }
    if (path === '/api/teams') return reply({ items: [...teamRows, ...(created ? [created] : [])] });
    if (path === `/api/teams/${createdId}` && options.method === 'PATCH') {
      const { name, shortName, color, description, expectedRevision } = JSON.parse(options.body);
      if (expectedRevision !== created?.revision) return reply({ code: 'STALE_REVISION' }, 409);
      created = { ...created!, name, shortName, color, description, revision: 2 };
      return reply(created);
    }
    if (path === `/api/teams/${createdId}`) return reply({ ...created, members: created?.memberCount ? [publicAdmin] : [] });
    if (path === `/api/admin/teams/${createdId}/members/${publicAdmin.id}/remove`) {
      created = { ...created!, memberCount: 0, revision: 4 };
      return reply(created);
    }
    if (path === `/api/teams/${createdId}?expectedRevision=4` && options.method === 'DELETE') {
      created = undefined;
      return reply(undefined, 204);
    }
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#teams');
  render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'Add team' }));
  const form = within(screen.getByRole('dialog'));
  await user.type(form.getByLabelText('Team name'), 'Choir');
  await user.click(form.getByRole('button', { name: 'Create team' }));
  expect(await screen.findByRole('heading', { name: 'Choir' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Edit Choir' }));
  const edit = within(screen.getByRole('dialog'));
  await user.clear(await edit.findByLabelText('Team name'));
  await user.type(edit.getByLabelText('Team name'), 'Choir Group');
  await user.click(edit.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('heading', { name: 'Choir Group' })).toBeVisible();
  created = { ...created!, memberCount: 1, revision: 3 };
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await user.click(screen.getByRole('button', { name: 'Edit Choir Group' }));
  const manage = within(await screen.findByRole('dialog'));
  await user.click(await manage.findByRole('button', { name: 'Remove Kai Lee' }));
  await user.click(manage.getByRole('button', { name: 'Confirm removal' }));
  await waitFor(() => expect(manage.getByRole('button', { name: 'Delete team' })).toBeEnabled());
  await user.click(manage.getByRole('button', { name: 'Delete team' }));
  await user.click(manage.getByRole('button', { name: 'Delete team' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Choir Group' })).toBeNull());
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
    return reply(path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : path === '/api/people' ? memberDirectory : member);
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

it('keeps one profile action per directory row and manages access inside the profile', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const { id, firstName, lastName, email, revision } = member;
  const subject = { id: 'ad3d4523-345f-4d4f-9469-e00adfd55dae', firstName: 'Kai', lastName, email,
    status: 'active', isAdmin: false, revision };
  const row = { ...subject };
  const ownerRow = { id, firstName, lastName, email, status: 'active', isAdmin: true, revision };
  const endpoint = `/api/admin/users/${row.id}/access`;
  http.mockImplementation(async (path: string, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') return reply({ canManageAccess: true, items: [ownerRow, row] });
    if (path.endsWith('/profile')) return reply({ ...(path.includes(ownerRow.id) ? ownerRow : row), phone: null });
    if (path === endpoint) {
      const input = JSON.parse(options.body);
      if (input.status === 'suspended') {
        row.revision++;
        return reply({ code: 'STALE_REVISION' }, 409);
      }
      Object.assign(row, { status: input.status, isAdmin: input.isAdmin, revision: row.revision + 1 });
      return reply(row);
    }
    if (path === '/api/settings') return reply({ timezone: 'America/Los_Angeles' });
    return reply({ items: [] });
  });
  render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'Account approvals' }));
  expect(screen.queryByRole('button', { name: 'Manage account access' })).toBeNull();
  expect(http.mock.calls.some(([url]) => url === '/api/admin/users')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'People' }));
  expect(await screen.findByRole('heading', { name: 'People' })).toBeVisible();
  const directory = await screen.findByRole('table');
  // Keep the visually hidden profile header inside the scrollable table on mobile.
  expect(directory.parentElement).toHaveClass('relative', 'overflow-x-auto');
  for (const column of ['Person', 'Events', 'Teams', 'Unavailable', 'Role', 'Status', 'Edit profile']) {
    expect(within(directory).getByRole('columnheader', { name: column })).toBeInTheDocument();
  }
  expect(await screen.findByText('Kai Lee')).toBeVisible();
  const kai = within(directory).getByRole('row', { name: /Kai Lee/ });
  expect(within(kai).getByText('Member')).toBeVisible();
  expect(within(kai).getByText('Active')).toBeVisible();
  expect(within(kai).getAllByText('—')).toHaveLength(2);
  expect(within(kai).getByText('None')).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Filter people by team' })).toBeDisabled();
  expect(screen.getByText('2 people')).toBeVisible();
  expect(screen.queryByText(/^\d+ active$/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Invite someone' })).toBeVisible();
  expect(screen.getByText('1 active admin')).toBeVisible();
  const rowButtons = within(directory).getAllByRole('button');
  expect(rowButtons).toHaveLength(2);
  for (const button of rowButtons) expect(button.querySelector('svg')).toBeInTheDocument();
  expect(within(directory).queryByRole('button', { name: /Make .*|Suspend |Reactivate / })).toBeNull();
  await user.click(within(directory).getByRole('button', { name: 'View profile for Cleo Lee' }));
  const ownerProfile = within(await screen.findByRole('dialog'));
  expect(await ownerProfile.findByRole('button', { name: 'Make Cleo Lee a member' })).toBeDisabled();
  expect(ownerProfile.getByRole('button', { name: 'Suspend Cleo Lee' })).toBeDisabled();
  await user.click(ownerProfile.getByRole('button', { name: 'Cancel' }));
  await user.click(within(kai).getByRole('button', { name: 'View profile for Kai Lee' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(await dialog.findByLabelText('Phone'), '555-0100');
  await user.click(dialog.getByRole('button', { name: 'Make Kai Lee an admin' }));
  expect(dialog.getByRole('heading', { name: 'Make an admin' })).toBeVisible();
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(http.mock.calls.some(([url]) => url === endpoint)).toBe(false);
  expect(dialog.getByLabelText('Phone')).toHaveValue('555-0100');
  await user.click(dialog.getByRole('button', { name: 'Make Kai Lee an admin' }));
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(dialog.getByLabelText('Phone')).toHaveValue('555-0100');
  expect(http.mock.calls.some(([url]) => url === endpoint)).toBe(false);
  await user.click(dialog.getByRole('button', { name: 'Make Kai Lee an admin' }));
  await user.click(dialog.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText('2 active admins')).toBeVisible();
  expect(within(kai).getByText('Admin')).toBeVisible();
  expect(http).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'active', isAdmin: true, expectedRevision: 1 }) }));
  // Admins are protected at two. A real race can still cause a stale response.
  expect(await dialog.findByRole('button', { name: 'Suspend Kai Lee' })).toBeDisabled();
  expect(dialog.getByLabelText('Phone')).toHaveValue('555-0100');
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  Object.assign(row, { isAdmin: false, revision: 3 });
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await user.click(within(kai).getByRole('button', { name: 'View profile for Kai Lee' }));
  const editing = within(await screen.findByRole('dialog'));
  const suspend = await editing.findByRole('button', { name: 'Suspend Kai Lee' });
  expect(suspend).toBeEnabled();
  await user.click(suspend);
  await user.click(editing.getByRole('button', { name: 'Confirm' }));
  expect(await editing.findByRole('alert')).toHaveTextContent(/account changed/i);
  expect(editing.getByRole('button', { name: 'Suspend Kai Lee' })).toBeDisabled();
  await user.click(editing.getByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(editing.getByRole('button', { name: 'Suspend Kai Lee' })).toBeEnabled());
});

it('opens private profiles for admins, preserves a stale draft and refreshes the directory after editing', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const { id, firstName, lastName, email, revision } = owner;
  const ownerRow = { id, firstName, lastName, email, status: 'active', isAdmin: true, revision };
  let profile = { ...ownerRow, id: publicAdmin.id, firstName: 'Kai', isAdmin: false, phone: '555-0100' as string | null };
  const endpoint = `/api/admin/users/${profile.id}/profile`;
  http.mockImplementation(async (path: string, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') {
      const { id, firstName, lastName, email, status, isAdmin, revision } = profile;
      return reply({ canManageAccess: true, items: [ownerRow, { id, firstName, lastName, email, status, isAdmin, revision }] });
    }
    if (path === endpoint) {
      if (options.method === 'GET') return reply(profile);
      const input = JSON.parse(options.body);
      if (input.expectedRevision !== profile.revision) return reply({ code: 'STALE_REVISION' }, 409);
      profile = { ...profile, firstName: input.firstName, lastName: input.lastName, phone: input.phone || null, revision: profile.revision + 1 };
      return reply(profile);
    }
    if (path === '/api/settings') return reply({ timezone: 'America/Los_Angeles' });
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#people');
  render(<Dashboard />);
  const viewProfile = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
  expect(screen.queryByText('555-0100')).toBeNull();
  expect(http.mock.calls.some(([path]) => path === endpoint)).toBe(false);
  await user.click(viewProfile);
  const dialog = within(await screen.findByRole('dialog'));
  const first = await dialog.findByLabelText('First name');
  expect(first).toHaveValue('Kai');
  expect(dialog.getByLabelText('Last name')).toHaveValue('Lee');
  expect(dialog.getByLabelText('Phone')).toHaveValue('555-0100');
  expect(dialog.getByLabelText('Email')).toHaveAttribute('readonly');
  expect(dialog.getByText('Member')).toBeVisible();
  expect(dialog.getByText('Active')).toBeVisible();
  await user.clear(first);
  await user.type(first, 'Unsaved');
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(http.mock.calls.filter(([path, options]) => path === endpoint && options.method === 'PATCH')).toHaveLength(0);

  await user.click(viewProfile);
  const editing = within(await screen.findByRole('dialog'));
  const editableName = await editing.findByLabelText('First name');
  expect(editableName).toHaveValue('Kai');
  await user.clear(editableName);
  await user.type(editableName, 'Draft');
  profile = { ...profile, firstName: 'Updated elsewhere', revision: 2 };
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(editableName).toHaveValue('Draft');
  await user.click(editing.getByRole('button', { name: 'Save changes' }));
  expect(await editing.findByRole('alert')).toHaveTextContent(/profile changed/i);
  expect(editableName).toHaveValue('Draft');
  await user.click(editing.getByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(editing.getByLabelText('First name')).toHaveValue('Updated elsewhere'));
  await user.clear(editing.getByLabelText('First name'));
  await user.type(editing.getByLabelText('First name'), 'Kim');
  await user.clear(editing.getByLabelText('Phone'));
  await user.click(editing.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Profile updated.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await screen.findByRole('button', { name: 'View profile for Kim Lee' })).toBeVisible();
  expect(http).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({
    firstName: 'Kim', lastName: 'Lee', phone: '', expectedRevision: 2, teamIds: [],
  }) }));
});

it('lets admins select and clear memberships with the team checkboxes in a person profile', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const ownerRow = { ...publicPerson(owner), email: owner.email, revision: 1, teamIds: [] };
  let subject = { ...publicAdmin, isAdmin: false, email: 'kai@example.test', revision: 1, teamIds: [defaultTeams[1].id] };
  const endpoint = `/api/admin/users/${subject.id}/profile`;
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') return reply({ canManageAccess: true, teams: defaultTeams, items: [ownerRow, subject] });
    if (path === endpoint && options.method === 'PATCH') {
      const input = JSON.parse(options.body);
      subject = { ...subject, firstName: input.firstName, lastName: input.lastName, teamIds: input.teamIds, revision: subject.revision + 1 };
    }
    if (path === endpoint) return reply({ ...subject, phone: null, teams: defaultTeams });
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#people');
  render(<Dashboard />);
  const open = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
  await user.click(open);
  const dialog = within(await screen.findByRole('dialog'));
  const teams = within(await dialog.findByRole('group', { name: 'Teams' }));
  expect(teams.getByRole('checkbox', { name: 'Music' })).toBeChecked();
  expect(teams.getByRole('checkbox', { name: 'Hospitality' })).not.toBeChecked();
  await user.click(teams.getByRole('checkbox', { name: 'Hospitality' }));
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(http.mock.calls.some(([path, options]) => path === endpoint && options.method === 'PATCH')).toBe(false);
  await user.click(open);
  const editing = within(await screen.findByRole('dialog'));
  const selection = within(await editing.findByRole('group', { name: 'Teams' }));
  expect(selection.getByRole('checkbox', { name: 'Hospitality' })).not.toBeChecked();
  await user.click(selection.getByRole('checkbox', { name: 'Hospitality' }));
  await user.click(selection.getByRole('checkbox', { name: 'Music' }));
  await user.click(editing.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const row = within(screen.getByRole('row', { name: /Kai Lee/ }));
  const hospitalityBadge = await row.findByText('Hospitality');
  expect(hospitalityBadge).toBeVisible();
  expect(hospitalityBadge).toHaveClass('team-tag-chip');
  expect(hospitalityBadge).toHaveStyle({ backgroundColor: `${defaultTeams[0].color}20` });
  expect(hospitalityBadge.style.borderColor).toBe('');
  expect(row.queryByText('Music')).toBeNull();
  expect(http).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({
    firstName: 'Kai', lastName: 'Lee', phone: '', expectedRevision: 1, teamIds: [defaultTeams[0].id],
  }) }));
});

it('opens admin profiles from responsive cards and switches back to the desktop table', async () => {
  const original = window.matchMedia;
  const listeners = new Set<() => void>();
  let compact = true;
  window.matchMedia = jest.fn().mockReturnValue({
    get matches() { return compact; }, addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  });
  try {
    const user = userEvent.setup();
    const owner = { ...member, isAdmin: true };
    const ownerRow = { ...publicPerson(owner), email: owner.email, revision: 1 };
    const subject = { ...publicAdmin, isAdmin: false, status: 'suspended', email: 'kai@example.test', revision: 2 };
    http.mockImplementation(async path => reply(path === '/api/me' ? owner : path === '/api/people'
      ? { canManageAccess: true, items: [ownerRow, subject] } : path.endsWith('/profile') ? { ...subject, phone: '555-0100' } : { items: [] }));
    window.history.replaceState(null, '', '/#people');
    render(<Dashboard />);
    const card = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(card).toHaveTextContent('kai@example.test');
    expect(card).toHaveTextContent('Member');
    expect(card).toHaveTextContent('Suspended');
    expect(within(card).getByText('Events')).toBeVisible();
    expect(within(card).getByText('Teams')).toBeVisible();
    expect(within(card).getAllByText('—')).toHaveLength(1);
    expect(within(card).getByText('None')).toBeVisible();
    expect(within(card).queryByRole('button')).toBeNull();
    await user.click(card);
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByLabelText('Phone')).toHaveValue('555-0100');
    expect(dialog.getByRole('button', { name: 'Reactivate Kai Lee' })).toBeEnabled();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    act(() => { compact = false; listeners.forEach(listener => listener()); });
    expect(await screen.findByRole('table')).toBeVisible();
    expect(card).not.toBeInTheDocument();
  } finally { window.matchMedia = original; }
});

it('opens read-only member profiles from cards without requesting private account data', async () => {
  const original = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  try {
    const user = userEvent.setup();
    http.mockImplementation(async path => reply(path === '/api/people' ? { ...memberDirectory, teams: defaultTeams,
      items: [{ ...publicMember, teamIds: [] }, { ...publicAdmin, teamIds: defaultTeams.map(team => team.id) }] } : member));
    window.history.replaceState(null, '', '/#people');
    render(<Dashboard />);
    const card = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(card).toHaveTextContent('Admin');
    expect(card).toHaveTextContent('Active');
    expect(within(card).getByText('Events')).toBeVisible();
    expect(within(card).getByText('Teams')).toBeVisible();
    expect(within(card).getAllByText('—')).toHaveLength(1);
    for (const team of defaultTeams) {
      const badge = within(card).getByText(team.shortName);
      expect(badge).toBeVisible();
      expect(badge).toHaveClass('team-tag-chip');
      expect(badge).toHaveStyle({ backgroundColor: `${team.color}20` });
      expect(badge.style.borderColor).toBe('');
    }
    expect(screen.queryByText(member.email)).toBeNull();
    await user.click(card);
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'Profile for Kai Lee' })).toBeVisible();
    expect(dialog.getByText('Admin')).toBeVisible();
    expect(dialog.queryByLabelText('Phone')).toBeNull();
    expect(dialog.queryByText('Account access')).toBeNull();
    await user.click(dialog.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'View profile for Cleo Lee' }));
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: 'Account settings' })).toHaveAttribute('href', '/account');
    expect(http.mock.calls.some(([path]) => path.startsWith('/api/admin/'))).toBe(false);
  } finally { window.matchMedia = original; }
});

it('keeps local server account cards ready for events and teams without example assignments', async () => {
  const original = window.matchMedia;
  const environment = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development' });
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  try {
    http.mockImplementation(async path => reply(path === '/api/people' ? memberDirectory : member));
    window.history.replaceState(null, '', '/#people');
    render(<Dashboard />);
    const first = within(await screen.findByRole('button', { name: 'View profile for Cleo Lee' }));
    const second = within(screen.getByRole('button', { name: 'View profile for Kai Lee' }));
    expect(screen.queryByText('Example badges')).toBeNull();
    for (const card of [first, second]) {
      expect(card.getByText('Events')).toBeVisible();
      expect(card.getByText('Teams')).toBeVisible();
      expect(card.getAllByText('—')).toHaveLength(1);
      expect(card.getByText('None')).toBeVisible();
      expect(card.queryByText(/Orchestra|Room setup|Pick up donuts|Welcome|Music|Operations/)).toBeNull();
    }
    expect(first.queryByRole('button')).toBeNull();
    expect(http.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true);
  } finally {
    environment.restore();
    window.matchMedia = original;
  }
});

it('reactivates suspended accounts and removes admin controls after self-demotion', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const ownerRow = { id: owner.id, firstName: owner.firstName, lastName: owner.lastName, email: owner.email,
    status: 'active', isAdmin: true, revision: 1 };
  const other = { ...ownerRow, id: '0dca0208-9350-49fa-8bb3-a5019a5059fc', firstName: 'Kai' };
  const third = { ...ownerRow, id: 'fc66399f-c594-40f2-9c48-da5ccd9cc024', firstName: 'Jo' };
  const subject = { ...ownerRow, id: 'ad3d4523-345f-4d4f-9469-e00adfd55dae', firstName: 'Pat', isAdmin: false, status: 'suspended' };
  const rows = [ownerRow, other, third, subject];
  http.mockImplementation(async (path: string, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') return reply(owner.isAdmin ? { canManageAccess: true, items: rows }
      : { canManageAccess: false, items: rows.filter(row => row.status === 'active').map(({ id, firstName, lastName, isAdmin }) =>
        ({ id, firstName, lastName, isAdmin, status: 'active' })) });
    if (path === '/api/settings') return reply({ timezone: 'America/Los_Angeles' });
    if (path.endsWith('/profile')) return reply({ ...rows.find(account => path.includes(account.id)), phone: null });
    if (path.endsWith('/access')) {
      const row = rows.find(account => path.includes(account.id))!;
      const input = JSON.parse(options.body);
      if (input.expectedRevision !== row.revision) return reply({ code: 'STALE_REVISION' }, 409);
      Object.assign(row, { status: input.status, isAdmin: input.isAdmin, revision: row.revision + 1 });
      if (row.id === owner.id) Object.assign(owner, { isAdmin: row.isAdmin, revision: row.revision });
      return reply(row);
    }
    return reply({ items: [] });
  });
  render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'People' }));
  await user.click(await screen.findByRole('button', { name: 'View profile for Pat Lee' }));
  const profile = within(await screen.findByRole('dialog'));
  await user.click(await profile.findByRole('button', { name: 'Reactivate Pat Lee' }));
  await user.click(profile.getByRole('button', { name: 'Confirm' }));
  expect(await profile.findByRole('button', { name: 'Suspend Pat Lee' })).toBeEnabled();
  await user.click(profile.getByRole('button', { name: 'Suspend Pat Lee' }));
  await user.click(profile.getByRole('button', { name: 'Confirm' }));
  expect(await profile.findByRole('button', { name: 'Reactivate Pat Lee' })).toBeEnabled();
  await user.click(profile.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'View profile for Cleo Lee' }));
  const ownerProfile = within(await screen.findByRole('dialog'));
  await user.click(await ownerProfile.findByRole('button', { name: 'Make Cleo Lee a member' }));
  await user.click(ownerProfile.getByRole('button', { name: 'Confirm' }));
  const directory = await screen.findByRole('table');
  expect(within(directory).getByText('Kai Lee')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'People' })).toBeVisible();
  expect(screen.queryByRole('navigation', { name: 'Admin navigation' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Edit profile' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText(/^\d+ active admins?$/)).toBeNull();
  expect(screen.queryByText(owner.email)).toBeNull();
  expect(screen.queryByText('Pat Lee')).toBeNull();
});
