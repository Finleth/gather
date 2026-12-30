import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SegmentView, TeamView } from '@gather/shared';
import Login from './login/page';
import Dashboard from './page';
import Join from './join/page';
import Account from './account/page';
import Forgot from './forgot-password/page';
import Reset from './reset-password/page';
import { ServerWorkspace } from './_workspace/ServerWorkspace';
import PersonPage from './people/[id]/page';
import { dateLabel, fullDate, localDate, monthDate } from './_scheduling/schedule';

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
const eventBadges = ['Pick up donuts', 'Greeter', 'Prelude', 'Orchestra: Hymns 1–3'].map((name, index) => ({
  id: `41f0cac0-557e-49d4-b2db-a7170eec281${index}`, name,
}));
const defaultTeams = [
  { id: '41f0cac0-557e-49d4-b2db-a7170eec2801', name: 'Hospitality', shortName: 'Hospitality', color: '#688573' },
  { id: '41f0cac0-557e-49d4-b2db-a7170eec2802', name: 'Music', shortName: 'Music', color: '#8682a1' },
];
const teamRows = defaultTeams.map(team => ({ ...team, description: null, revision: 1, memberCount: 0, joined: false }));
const token = 'g'.repeat(43);

beforeEach(() => {
  http.mockReset();
  global.fetch = (url, options) => url === '/api/notifications'
    ? Promise.resolve(reply({ now: new Date().toISOString(), items: [] }) as Response)
    : http(url, options);
  mockReplace.mockReset();
  mockRouter.push.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  global.fetch = originalFetch;
  window.history.replaceState(null, '', '/');
});

it('crops a rectangular photo before upload, shows it in People and lets the member remove it', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/account');
  const photo = `/api/people/${member.id}/avatar/41f0cac0-557e-49d4-b2db-a7170eec2801`;
  let avatarUrl: string | null = null;
  let rejectFirstUpload = true;
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me/avatar') {
      if (options.method === 'POST' && rejectFirstUpload) {
        rejectFirstUpload = false;
        return reply(null, 503);
      }
      avatarUrl = options.method === 'DELETE' ? null : photo;
      return reply({ avatarUrl });
    }
    if (path === '/api/people') return reply({ ...memberDirectory, items: [{ ...publicMember, avatarUrl }, publicAdmin] });
    return reply({ ...member, ...(avatarUrl && { avatarUrl }) });
  });
  let view = render(<Account />);
  const photoSettings = within(await screen.findByRole('region', { name: 'Profile photo' }));
  expect(photoSettings.getByText('CL')).toBeVisible();
  const photoFile = new File([new Uint8Array(5 * 1024 * 1024)], 'portrait.png', { type: 'image/png' });
  const bitmap = { width: 800, height: 400, close: jest.fn() };
  const decode = jest.fn().mockResolvedValue(bitmap);
  const originalDecode = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: decode });
  const drawImage = jest.fn();
  const clearRect = jest.fn();
  const getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect, drawImage } as unknown as CanvasRenderingContext2D);
  const cropped = new Blob(['cropped image'], { type: 'image/png' });
  const toBlob = jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(cropped));
  try {
    const picker = photoSettings.getByLabelText('Upload photo');
    await user.upload(picker, photoFile);
    let editor = within(await screen.findByRole('dialog', { name: 'Crop profile photo' }));
    expect(http.mock.calls.some(([path]) => path === '/api/me/avatar')).toBe(false);
    await user.click(editor.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Crop profile photo' })).toBeNull();
    expect(picker).toHaveFocus();
    expect(http.mock.calls.some(([path]) => path === '/api/me/avatar')).toBe(false);

    await user.upload(picker, photoFile);
    editor = within(await screen.findByRole('dialog', { name: 'Crop profile photo' }));
    const preview = editor.getByLabelText('Photo crop preview');
    await waitFor(() => expect(drawImage).toHaveBeenLastCalledWith(bitmap, 200, 0, 400, 400, 0, 0, 256, 256));
    fireEvent.change(editor.getByRole('slider', { name: 'Zoom' }), { target: { value: '200' } });
    expect(clearRect).toHaveBeenLastCalledWith(0, 0, 256, 256);
    expect(clearRect.mock.invocationCallOrder.at(-1)).toBeLessThan(drawImage.mock.invocationCallOrder.at(-1)!);
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, 300, 100, 200, 200, 0, 0, 256, 256);
    preview.focus();
    await user.keyboard('{ArrowLeft}');
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, expect.closeTo(310), 100, 200, 200, 0, 0, 256, 256);
    await user.click(editor.getByRole('button', { name: 'Upload photo' }));
    expect(await editor.findByRole('alert')).toHaveTextContent('Photo storage is temporarily unavailable.');
    await user.click(editor.getByRole('button', { name: 'Upload photo' }));
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
    expect(toBlob).toHaveBeenCalledTimes(2);
    expect(decode.mock.calls).toEqual([[photoFile], [photoFile]]);
    await waitFor(() => expect(bitmap.close).toHaveBeenCalledTimes(2));
  } finally {
    if (originalDecode) Object.defineProperty(globalThis, 'createImageBitmap', originalDecode);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
    getContext.mockRestore();
    toBlob.mockRestore();
  }
  expect(await photoSettings.findByRole('status')).toHaveTextContent('Profile photo updated.');
  expect(await photoSettings.findByLabelText('Replace photo')).toBeEnabled();
  await waitFor(() => expect(view.container.querySelector('.avatar-photo')).toHaveAttribute('src', expect.stringContaining(photo)));
  const upload = http.mock.calls.find(([path]) => path === '/api/me/avatar')![1];
  expect(upload).toMatchObject({ method: 'POST', headers: { 'X-Gather-Request': '1' } });
  expect(upload.body.get('photo')).toMatchObject({ name: 'profile-photo.png', type: 'image/png', size: cropped.size });
  expect(upload.headers).not.toHaveProperty('Content-Type');

  view.unmount();
  window.history.replaceState(null, '', '/#people');
  view = render(<Dashboard />);
  const person = await screen.findByRole('row', { name: /Cleo Lee/ });
  const image = person.querySelector('.avatar-photo');
  expect(image).toHaveAttribute('src', expect.stringContaining(photo));
  expect(image).toHaveAttribute('alt', '');
  expect(within(person).queryByText('CL')).toBeNull();
  fireEvent.error(image!);
  expect(within(person).getByText('CL')).toBeVisible();
  expect(within(screen.getByRole('row', { name: /Kai Lee/ })).getByText('KL')).toBeVisible();

  view.unmount();
  window.history.replaceState(null, '', '/account');
  view = render(<Account />);
  const updatedSettings = within(await screen.findByRole('region', { name: 'Profile photo' }));
  await user.click(updatedSettings.getByRole('button', { name: 'Remove photo' }));
  expect(await updatedSettings.findByRole('status')).toHaveTextContent('Profile photo removed.');
  expect(updatedSettings.getByText('CL')).toBeVisible();
  expect(http).toHaveBeenCalledWith('/api/me/avatar', expect.objectContaining({
    method: 'DELETE', headers: expect.objectContaining({ 'X-Gather-Request': '1' }),
  }));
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
  expect(await screen.findByText('My upcoming assignments')).toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeVisible();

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
    expect(screen.queryByRole('heading', { name: 'My account' })).toBeNull();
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
    if (url === '/api/teams') return reply({ items: teamRows });
    if (url === '/api/services') return reply({ items: [{ id: 'eaac35ee-4212-4761-a917-3bdcf4e51171', name: 'Sunday morning service',
      time: '11:00', repeatMode: 'weekday', day: 0, weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: null, revision: 1,
      segments: ['Greeter', 'Prelude'].map((name, index) => ({ id: `eaac35ee-4212-4761-a917-3bdcf4e5117${index + 2}`, name,
        teamId: defaultTeams[index].id, startOffsetMinutes: -15, durationMinutes: 5,
        weeksOfMonth: [1, 2, 3, 4, 5], staffing: { mode: 'count', count: 1 } })),
    }] });
    if (url.endsWith('rotate')) return reply({ inviteToken: token }, 201);
    if (url.endsWith('/approve')) return reply({ status: 'active' });
    return reply({ items: [{ id: member.id, firstName: 'Kai', lastName: 'Lee', email: member.email }] });
  });
  render(<Dashboard />);
  const approvals = await screen.findByRole('button', { name: 'Account approvals' });
  await waitFor(() => expect(approvals).toHaveTextContent('1'));
  expect(screen.queryByText('Pending approvals')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Services' }));
  expect(await screen.findByRole('heading', { name: 'Services' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Sunday morning service' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Wednesday evening' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Show segments for Sunday morning service' }));
  expect(screen.getByText('Greeter')).toBeInTheDocument();
  expect(screen.getByText('Prelude')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Edit service:/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /^Add segment:/ })).toBeEnabled();
  await user.selectOptions(screen.getByLabelText('Filter service segments by team'), defaultTeams[1].id);
  expect(screen.queryByText('Greeter')).toBeNull();
  expect(screen.getByText('Prelude')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'People' }));
  const invite = screen.getByRole('button', { name: 'Invite someone' });
  await user.click(invite);
  const invitation = screen.getByRole('dialog', { name: 'Invite someone' });
  await user.pointer({ keys: '[MouseLeft]', target: invitation, coords: { clientX: 20, clientY: 20 } });
  expect(invitation).not.toBeInTheDocument();
  expect(invite).toHaveFocus();
  await user.click(invite);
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
  await user.click(await screen.findByRole('button', { name: 'Sign-in & security' }));
  const details = within(await screen.findByRole('region', { name: 'Sign-in details' }));
  expect(details.getByText('Google')).toBeVisible();
  const link = details.getByRole('button', { name: 'Link Google' });
  expect(link).toBeDisabled();
  expect(link).toHaveAccessibleDescription('Unavailable');
  expect(details.getByText('Unavailable')).toBeVisible();
  await user.click(link);
  expect(screen.queryByRole('group', { name: 'Sample Google accounts' })).toBeNull();
  expect(http.mock.calls.every(([url]) => url === '/api/me')).toBe(true);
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
    await user.click(await screen.findByRole('button', { name: 'Sign-in & security' }));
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

it.each([false, true])('shows commitment start times and keeps them until their service ends (admin: %s)', async isAdmin => {
  jest.useFakeTimers({ now: new Date('2027-02-02T02:10:35Z') });
  try {
    const date = '2027-02-01';
    const commitments = [
      { id: eventBadges[2].id, name: 'Closing music', startAt: '2027-02-02T02:20:00.000Z', endAt: '2027-02-02T02:30:00.000Z', serviceEndAt: '2027-02-02T02:30:00.000Z' },
      { id: eventBadges[0].id, name: 'Welcome table', startAt: '2027-02-02T02:00:00.000Z', endAt: '2027-02-02T02:11:00.000Z', serviceEndAt: '2027-02-02T02:30:00.000Z' },
      { id: eventBadges[1].id, name: 'Room setup', startAt: '2027-02-02T01:45:00.000Z', endAt: '2027-02-02T02:10:00.000Z', serviceEndAt: '2027-02-02T02:10:00.000Z', serviceName: 'Earlier service' },
    ].map(item => ({ serviceName: 'Evening service', teamName: 'Hospitality', ...item }));
    http.mockImplementation(async path => {
      if (path === '/api/settings') return reply({ timezone: 'America/Los_Angeles' });
      if (path === '/api/people') return reply(isAdmin ? { canManageAccess: true, items: [] } : memberDirectory);
      if (path === '/api/me/commitments?date=' + date) return reply({ items: commitments });
      if (path.startsWith('/api/schedules?') || path.startsWith('/api/admin/approvals')) return reply({ items: [] });
      return reply({ ...member, isAdmin });
    });
    render(<Dashboard />);
    const region = await screen.findByRole('region', { name: /today’s commitments/i });
    const agenda = within(region);
    await agenda.findByText('Welcome table');
    const upcoming = screen.getByRole('heading', { name: 'My upcoming assignments' });
    expect(region.compareDocumentPosition(upcoming) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryAllByText(/^(Active people|My upcoming services|Pending approvals)$/)).toHaveLength(0);
    expect(agenda.getAllByRole('listitem')).toHaveLength(2);
    expect(agenda.getAllByRole('listitem')[0]).toHaveTextContent('Welcome table');
    expect(agenda.getAllByRole('listitem')[1]).toHaveTextContent('Closing music');
    expect(agenda.getAllByRole('listitem')[0]).toHaveTextContent('6:00 PM');
    expect(agenda.getAllByRole('listitem')[0]).not.toHaveTextContent('6:11 PM');
    expect(agenda.getAllByRole('listitem')[0]).toHaveTextContent('Evening service');
    expect(agenda.getAllByRole('listitem')[0]).toHaveTextContent('Hospitality');

    await act(async () => { jest.advanceTimersByTime(25_000); });
    expect(agenda.getByText('Welcome table')).toBeVisible();
    expect(agenda.getByText('Closing music')).toBeVisible();
    await act(async () => { jest.advanceTimersByTime(19 * 60_000); });
    expect(agenda.getByText('No more commitments today.')).toBeVisible();
  } finally {
    jest.useRealTimers();
  }
});

it('shows real unstaffed services to members without assignment controls', async () => {
  const user = userEvent.setup();
  const previewKey = 'community-scheduler-v8-people';
  const saved = JSON.stringify([{ name: 'Demo Volunteer' }]);
  localStorage.setItem(previewKey, saved);
  window.history.replaceState(null, '', '/#approvals');
  const timezone = 'America/Los_Angeles';
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(new Date());
  const service = { id: publicAdmin.id, date, originalDate: date, time: '11:00', timezone, revision: 0, status: 'unassigned',
    name: 'Sunday morning service', segments: defaultTeams.map((team, index) => ({
      id: eventBadges[index].id, teamId: team.id, teamName: team.name,
      name: index === 0 ? 'Pick up donuts' : 'Room setup', startOffsetMinutes: index * 10, endOffsetMinutes: index * 10 + 5,
      staffing: { mode: 'count', count: 1 }, canceled: false, people: [],
    })) };
  http.mockImplementation(async path => reply(path === '/api/settings' ? { timezone }
    : path === '/api/people' ? memberDirectory : path === '/api/teams' ? { items: teamRows }
      : path.startsWith('/api/schedules?') ? { items: [service] } : member));
  render(<Dashboard />);
  const nav = within(await screen.findByRole('navigation', { name: 'Main navigation' }));
  expect(nav.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  const teamsIcon = nav.getByRole('button', { name: 'Teams' }).querySelector('svg');
  const peopleIcon = nav.getByRole('button', { name: 'People' }).querySelector('svg');
  expect(teamsIcon).toBeInTheDocument();
  expect(peopleIcon).toBeInTheDocument();
  expect(teamsIcon?.innerHTML).not.toBe(peopleIcon?.innerHTML);
  const overview = within(screen.getByRole('main'));
  expect(overview.queryByText('Teams')).not.toBeInTheDocument();
  expect(overview.queryByRole('button', { name: 'View teams' })).not.toBeInTheDocument();
  const accountLink = screen.getByRole('link', { name: 'Cleo Lee My account' });
  expect(accountLink).toHaveAttribute('href', '/account');
  expect(accountLink).not.toHaveTextContent('•••');
  expect(accountLink).not.toHaveAttribute('aria-haspopup');
  expect(screen.getByRole('button', { name: 'Account menu' })).toHaveTextContent('CL');
  expect(screen.getByText('Need a hand?')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notifications' })).toHaveAttribute('popovertarget', 'notifications');
  expect((await screen.findByText('No notifications.')).closest('[popover]')).toHaveAttribute('popover', 'auto');
  expect(screen.queryByRole('navigation', { name: 'Admin navigation' })).toBeNull();
  expect(nav.queryByText('Services')).toBeNull();
  expect(screen.getByRole('heading', { name: 'My upcoming assignments' })).toBeInTheDocument();
  expect(await screen.findByText('Kai Lee')).toBeVisible();
  expect(screen.queryByText(/workspace preview|reset demo|saved just now|demo volunteer|generate schedule/i)).toBeNull();
  expect(screen.queryByText('Sample data')).toBeNull();
  expect(await screen.findByText('No upcoming assignments.')).toBeVisible();
  expect(nav.getByRole('button', { name: 'Schedule' })).toHaveTextContent(/^Schedule$/);
  expect(screen.queryByText(/Emily Chen|Noah Williams|Demo Volunteer/)).toBeNull();
  await user.click(nav.getByRole('button', { name: /Schedule/ }));
  expect(nav.getByRole('button', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('button', { name: /service scheduled/, pressed: true })).toBeInTheDocument();
  await user.selectOptions(await screen.findByLabelText('Filter schedule by team'), defaultTeams[0].id);
  const printSchedule = screen.getByRole('button', { name: 'Print schedule' });
  await user.click(printSchedule);
  const printDialog = within(screen.getByRole('dialog', { name: 'Print schedule' }));
  expect(await printDialog.findByText('No published assignments or vacancies in this date range.')).toBeVisible();
  expect(printDialog.queryByRole('link', { name: 'Download PDF' })).toBeNull();
  await user.click(printDialog.getByRole('button', { name: 'Close' }));
  expect(printSchedule).toHaveFocus();
  const row = screen.getByRole('button', { name: /Sunday morning service/ });
  expect(row).toHaveTextContent('Unassigned');
  expect(row).toHaveTextContent('1 segment');
  await user.click(row);
  const serviceDialog = within(screen.getByRole('dialog'));
  expect(serviceDialog.getByText('Pick up donuts')).toBeVisible();
  expect(serviceDialog.getByText('Room setup')).toBeVisible();
  expect(serviceDialog.queryByRole('button', { name: /edit assignments|publish/i })).toBeNull();
  await user.click(serviceDialog.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Next month' }));
  await user.click(screen.getByRole('button', { name: 'Today' }));
  expect(document.querySelector('[aria-current=date]')).toHaveAttribute('aria-pressed', 'true');
  await user.click(nav.getByText('People'));
  const table = await screen.findByRole('table');
  for (const column of ['Person', 'Serving', 'Teams', 'Unavailable', 'Role', 'Status']) {
    expect(within(table).getByRole('columnheader', { name: column })).toBeInTheDocument();
  }
  expect(within(table).getByText('Kai Lee')).toBeVisible();
  expect(within(table).getByText('Admin')).toBeVisible();
  expect(screen.getByText('2 people')).toBeVisible();
  expect(screen.queryByText(/^\d+ active admins?$/)).toBeNull();
  expect(screen.queryByText(/^\d+ active$/)).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Edit profile' })).toBeNull();
  expect(screen.queryByText(member.email)).toBeNull();
  const expand = within(table).getByRole('button', { name: 'Serving details for Kai Lee' });
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  expect(expand.closest('td')).toBe(expand.closest('tr')?.lastElementChild);
  expect(expand).toHaveClass('directory-action');
  expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveClass('w-px');
  expect(screen.queryByRole('button', { name: /View profile for/ })).toBeNull();
  expect(screen.queryByText(/Demo Volunteer|Invite someone|Emily Chen|Sample data/i)).toBeNull();
  await user.click(nav.getByText('Teams'));
  expect(await screen.findByRole('heading', { name: 'Hospitality' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Music' })).toBeInTheDocument();
  for (const card of screen.getAllByRole('article')) {
    expect(card.querySelector('.slot-glyph svg')?.innerHTML).toBe(teamsIcon?.innerHTML);
  }
  expect(screen.queryByText(/Emily Chen|Add a team/i)).toBeNull();
  expect(screen.getByRole('button', { name: 'Join Music' })).toBeEnabled();
  expect(localStorage.getItem(previewKey)).toBe(saved);
  expect(http.mock.calls.some(([path]) => path.startsWith('/api/admin'))).toBe(false);
});

it('shows only my published assignments on Overview and keeps all services on Schedule', async () => {
  const user = userEvent.setup();
  const timezone = 'UTC';
  const date = new Date().toISOString().slice(0, 10);
  const label = fullDate.format(new Date(date));
  const segments = defaultTeams.map((team, index) => ({
    id: eventBadges[index].id, teamId: team.id, teamName: team.name,
    name: index === 0 ? 'Welcome' : 'Prelude', startOffsetMinutes: index * 10, endOffsetMinutes: index * 10 + 5,
    staffing: { mode: 'count', count: 1 }, canceled: false, people: [],
  }));
  const avatarUrl = `/api/people/${publicAdmin.id}/avatar/41f0cac0-557e-49d4-b2db-a7170eec2801`;
  const mine = { ...segments[1], isMyAssignment: true, people: [
    { id: publicAdmin.id, firstName: 'Kai', lastName: 'Lee', avatarUrl },
    { id: member.id, firstName: 'Cleo', lastName: 'Lee' },
  ] };
  const base = { date, originalDate: date, time: '11:00', timezone, revision: 1 };
  const service = { ...base, id: publicAdmin.id, name: 'Morning service' };
  const unassigned = { ...base, id: eventBadges[2].id, name: 'Evening service', status: 'unassigned', segments };
  http.mockImplementation(async path => {
    if (path.startsWith('/api/schedules?')) {
      const drafts = String(path).includes('includeDrafts=true');
      return reply({ items: [{ ...service, status: drafts ? 'draft' : 'published', segments: [segments[0], mine] }, unassigned] });
    }
    if (path === '/api/settings') return reply({ timezone });
    if (path === '/api/teams') return reply({ items: teamRows });
    if (path === '/api/people') return reply(memberDirectory);
    if (path.startsWith('/api/me/commitments') || path.startsWith('/api/admin/approvals')) return reply({ items: [] });
    return reply({ ...member, isAdmin: true });
  });

  render(<Dashboard />);
  const overviewRow = await screen.findByRole('button', { name: /Morning service.*You’re serving.*Prelude/i });
  expect(screen.queryByRole('button', { name: /Evening service/i })).not.toBeInTheDocument();
  const overviewDate = screen.getByRole('button', { name: label + ', You’re serving' });
  expect(overviewDate.querySelector('[data-status]')).toBeNull();
  await user.click(overviewRow);
  const dailyServices = await screen.findByRole('region', { name: label });
  const row = await within(dailyServices).findByRole('button', { name: /Morning service.*Draft.*You’re serving.*Prelude/i });
  expect(row).toBeVisible();
  const photo = row.querySelector('.assigned-avatars img');
  expect(photo).toHaveAttribute('src', expect.stringContaining(avatarUrl));
  expect(within(row).getByText('CL')).toBeVisible();
  expect(within(row).queryByText('KL')).toBeNull();
  fireEvent.error(photo!);
  expect(within(row).getByText('KL')).toBeVisible();
  expect(screen.getByRole('button', { name: /Evening service/i })).toBeVisible();
  expect(screen.getByRole('button', { name: label + ', Unassigned, Draft, You’re serving', pressed: true })).toBeVisible();

  await user.selectOptions(screen.getByLabelText('Filter schedule by team'), defaultTeams[0].id);
  expect(screen.getByRole('button', { name: /Morning service/ })).not.toHaveTextContent('You’re serving');
  expect(screen.getByRole('button', { name: label + ', Unassigned, Draft', pressed: true })).toBeVisible();
});

it('lets a member join a real team, browse filtered People and leave with confirmation', async () => {
  const user = userEvent.setup();
  const music = defaultTeams[1];
  let joined = false;
  let revision = 1;
  let finishLeave!: () => void;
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
      await new Promise<void>(resolve => { finishLeave = resolve; });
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
  const leave = screen.getByRole('button', { name: 'Leave Music' });
  await user.click(leave);
  const backdropClick = { keys: '[MouseLeft]', coords: { clientX: 20, clientY: 20 } };
  const confirmation = screen.getByRole('dialog', { name: 'Leave Music?' });
  await user.pointer({ ...backdropClick, target: confirmation });
  expect(confirmation).not.toBeInTheDocument();
  expect(leave).toHaveFocus();
  expect(joined).toBe(true);
  await user.click(leave);
  const pendingDialog = screen.getByRole('dialog', { name: 'Leave Music?' });
  const confirm = within(pendingDialog).getByRole('button', { name: 'Confirm leave' });
  await user.click(confirm);
  expect(confirm).toBeDisabled();
  await user.pointer({ ...backdropClick, target: pendingDialog });
  expect(pendingDialog).toBeInTheDocument();
  finishLeave();
  expect(await screen.findByRole('button', { name: 'Join Music' })).toBeEnabled();
  expect(joined).toBe(false);
});

it('lets admins create a team and edit it through the existing card layout', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const createdId = '41f0cac0-557e-49d4-b2db-a7170eec2803';
  let created: TeamView | undefined;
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
      created = { ...created!, name, shortName, color, description, revision: expectedRevision + 1 };
      return reply(created);
    }
    if (path === `/api/teams/${createdId}?expectedRevision=3` && options.method === 'DELETE') {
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
  created = { ...created!, description: 'Sings on Sundays', revision: 2 };
  await user.click(edit.getByRole('button', { name: 'Save changes' }));
  await user.click(await edit.findByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(edit.getByLabelText('Description')).toHaveValue('Sings on Sundays'));
  await user.clear(await edit.findByLabelText('Team name'));
  await user.type(edit.getByLabelText('Team name'), 'Choir Group');
  await user.click(edit.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('heading', { name: 'Choir Group' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Edit Choir Group' }));
  const manage = within(await screen.findByRole('dialog'));
  const deleteButton = manage.getByRole('button', { name: 'Delete team' });
  expect(deleteButton.parentElement).toBe(manage.getByRole('button', { name: 'Cancel' }).parentElement);
  expect(deleteButton.parentElement).toBe(manage.getByRole('button', { name: 'Save changes' }).parentElement);
  expect(deleteButton).toHaveAttribute('type', 'button');
  expect(deleteButton).toBeEnabled();
  await user.click(deleteButton);
  expect(manage.getByText('Delete Choir Group?')).toBeVisible();
  await user.click(manage.getByRole('button', { name: 'Delete team' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Choir Group' })).toBeNull());
});

it('keeps members in the filtered People directory and out of the team editor', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const music = { ...teamRows[1], memberCount: 1 };
  http.mockImplementation(async path => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/teams') return reply({ items: [music] });
    if (path === `/api/teams/${music.id}`) return reply({ ...music, members: [publicAdmin] });
    if (path === '/api/people') return reply({ canManageAccess: true, teams: defaultTeams, items: [
      { ...publicPerson(owner), email: owner.email, revision: owner.revision, teamIds: [] },
      { ...publicAdmin, email: 'kai@example.test', revision: 1, teamIds: [music.id] },
    ] });
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#teams');
  render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'Edit Music' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit Music' }));
  expect(dialog.queryByRole('heading', { name: 'Members' })).not.toBeInTheDocument();
  expect(dialog.queryByText('Kai Lee')).not.toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Delete team' })).toBeDisabled();
  expect(http).not.toHaveBeenCalledWith(`/api/teams/${music.id}`, expect.anything());
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'View people in Music' }));
  expect(await screen.findByRole('row', { name: /Kai Lee/ })).toBeVisible();
  expect(screen.queryByRole('row', { name: /Cleo Lee/ })).not.toBeInTheDocument();
});

it('lets members retry the calendar when workspace settings are unavailable', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/#schedule');
  http.mockResolvedValueOnce(reply(member)).mockResolvedValueOnce(reply({}, 503))
    .mockResolvedValueOnce(reply({ timezone: 'America/Los_Angeles' })).mockResolvedValue(reply({ items: [] }));
  render(<Dashboard />);
  const retry = await screen.findByRole('button', { name: 'Retry calendar' });
  expect(screen.queryByText(/no sample services for this day/i)).toBeNull();
  await user.click(retry);
  expect(await screen.findByRole('button', { name: 'Today' })).toBeInTheDocument();
  expect(document.querySelector('[aria-current=date]')).toHaveAttribute('aria-pressed', 'true');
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
  expect(screen.queryByRole('link', { name: 'My account' })).toBeNull();
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const settings = screen.getByRole('link', { name: 'My account' });
  expect(settings).toHaveAttribute('href', '/account');
  await user.tab();
  expect(settings).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await user.click(toggle);
  await user.click(screen.getByRole('heading', { name: 'My upcoming assignments' }));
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
  expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  expect(screen.getByRole('link', { name: 'My account' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Cleo Lee My account' })).toHaveAttribute('aria-current', 'page');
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
    if (path === '/api/people') return reply({ canManageAccess: true, items: [ownerRow, { ...row, unavailableDateCount: 1 }] });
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
  const view = render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'Account approvals' }));
  expect(screen.queryByRole('button', { name: 'Manage account access' })).toBeNull();
  expect(http.mock.calls.some(([url]) => url === '/api/admin/users')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'People' }));
  expect(await screen.findByRole('heading', { name: 'People' })).toBeVisible();
  const directory = await screen.findByRole('table');
  // Keep the visually hidden profile header inside the scrollable table on mobile.
  expect(directory.parentElement).toHaveClass('relative', 'overflow-x-auto');
  for (const column of ['Person', 'Serving', 'Teams', 'Unavailable', 'Role', 'Status', 'Edit profile']) {
    expect(within(directory).getByRole('columnheader', { name: column })).toBeInTheDocument();
  }
  expect(await screen.findByText('Kai Lee')).toBeVisible();
  const kai = within(directory).getByRole('row', { name: /Kai Lee/ });
  expect(within(kai).getByText('Member')).toBeVisible();
  expect(within(kai).getByText('Active')).toBeVisible();
  expect(within(kai).getByRole('cell', { name: '1 date' })).toBeVisible();
  expect(within(kai).getByText('No segments')).toBeVisible();
  expect(within(kai).getByText('None')).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Filter people by team' })).toBeDisabled();
  expect(screen.getByText('2 people')).toBeVisible();
  expect(screen.queryByText(/^\d+ active$/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Invite someone' })).toBeVisible();
  expect(screen.getByText('1 active admin')).toBeVisible();
  const rowButtons = within(directory).getAllByRole('button');
  expect(rowButtons).toHaveLength(2);
  for (const button of rowButtons) {
    expect(button.querySelector('svg')).toBeInTheDocument();
    expect(button).toHaveClass('directory-action');
  }
  expect(within(directory).queryByRole('button', { name: /Make .*|Suspend |Reactivate / })).toBeNull();
  const ownAction = within(directory).getByRole('button', { name: 'My account for Cleo Lee' });
  expect(ownAction.closest('td')).toBe(ownAction.closest('tr')?.lastElementChild);
  expect(ownAction.querySelectorAll('svg circle')).toHaveLength(2);
  await user.click(ownAction);
  expect(mockRouter.push).toHaveBeenCalledWith('/account');
  view.rerender(<ServerWorkspace settings />);
  expect(await screen.findByRole('button', { name: 'Make Cleo Lee a member' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Suspend Cleo Lee' })).toBeDisabled();
  view.rerender(<ServerWorkspace personId={row.id} />);
  await user.type(await screen.findByLabelText('Phone'), '555-0100');
  await user.click(screen.getByRole('button', { name: 'Make Kai Lee an admin' }));
  expect(screen.getByRole('heading', { name: 'Make an admin' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel action' }));
  expect(http.mock.calls.some(([url]) => url === endpoint)).toBe(false);
  expect(screen.getByLabelText('Phone')).toHaveValue('555-0100');
  await user.click(screen.getByRole('button', { name: 'Make Kai Lee an admin' }));
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText('Admin access granted.')).toBeVisible();
  expect(http).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'active', isAdmin: true, expectedRevision: 1 }) }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Suspend Kai Lee' })).toBeDisabled());
  expect(screen.getByLabelText('Phone')).toHaveValue('555-0100');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/#people');
  window.history.replaceState(null, '', '/#people');
  view.rerender(<Dashboard />);
  view.rerender(<ServerWorkspace personId={row.id} />);
  expect(await screen.findByLabelText('Phone')).toHaveValue('');
  Object.assign(row, { isAdmin: false, revision: 3 });
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  const suspend = await screen.findByRole('button', { name: 'Suspend Kai Lee' });
  await waitFor(() => expect(suspend).toBeEnabled());
  await user.click(suspend);
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/account changed/i);
  expect(screen.getByRole('button', { name: 'Suspend Kai Lee' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Suspend Kai Lee' })).toBeEnabled());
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
  const view = render(<Dashboard />);
  const viewProfile = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
  expect(screen.queryByText('555-0100')).toBeNull();
  expect(http.mock.calls.some(([path]) => path === endpoint)).toBe(false);
  await user.click(viewProfile);
  expect(mockRouter.push).toHaveBeenCalledWith(`/people/${profile.id}`);
  view.rerender(<ServerWorkspace personId={profile.id} />);
  let first = await screen.findByLabelText('First name');
  expect(first).toHaveValue('Kai');
  expect(screen.getByLabelText('Last name')).toHaveValue('Lee');
  expect(screen.getByLabelText('Phone')).toHaveValue('555-0100');
  expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
  expect(screen.getByText('Member')).toBeVisible();
  expect(screen.getByText('Active')).toBeVisible();
  await user.clear(first);
  await user.type(first, 'Unsaved');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/#people');
  expect(http.mock.calls.filter(([path, options]) => path === endpoint && options.method === 'PATCH')).toHaveLength(0);
  view.rerender(<Dashboard />);
  view.rerender(<ServerWorkspace personId={profile.id} />);
  first = await screen.findByLabelText('First name');
  expect(first).toHaveValue('Kai');
  await user.clear(first);
  await user.type(first, 'Draft');
  profile = { ...profile, firstName: 'Updated elsewhere', revision: 2 };
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(first).toHaveValue('Draft');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/profile changed/i);
  expect(first).toHaveValue('Draft');
  await user.click(screen.getByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(first).toHaveValue('Updated elsewhere'));
  await user.clear(first);
  await user.type(first, 'Kim');
  await user.clear(screen.getByLabelText('Phone'));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Profile updated.')).toHaveClass('toast');
  expect(screen.getByRole('status')).toHaveTextContent('Profile updated.');
  expect(await screen.findByRole('heading', { name: 'Kim Lee' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  window.history.replaceState(null, '', '/#people');
  view.rerender(<Dashboard />);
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
  const greeter = { id: 'eaac35ee-4212-4761-a917-3bdcf4e51171', name: 'Greeter', teamId: defaultTeams[0].id,
    teamName: 'Hospitality', serviceId: 'eaac35ee-4212-4761-a917-3bdcf4e51173', serviceName: 'Sunday morning service', staffingMode: 'count' };
  const wednesdayGreeter = { ...greeter, id: 'eaac35ee-4212-4761-a917-3bdcf4e51174',
    serviceId: 'eaac35ee-4212-4761-a917-3bdcf4e51175', serviceName: 'Wednesday evening' };
  let preferences: unknown[] = [];
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') return reply({ canManageAccess: true, teams: defaultTeams, items: [ownerRow, subject] });
    if (path === endpoint && options.method === 'PATCH') {
      const input = JSON.parse(options.body);
      preferences = input.preferences ?? preferences;
      subject = { ...subject, firstName: input.firstName, lastName: input.lastName, teamIds: input.teamIds, revision: subject.revision + 1 };
    }
    if (path === endpoint) return reply({ ...subject, phone: null, teams: defaultTeams, segments: [greeter, wednesdayGreeter], preferences });
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#people');
  const view = render(<Dashboard />);
  const open = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
  await user.click(open);
  expect(mockRouter.push).toHaveBeenCalledWith(`/people/${subject.id}`);
  view.rerender(<ServerWorkspace personId={subject.id} />);
  let teams = within(await screen.findByRole('group', { name: 'Teams' }));
  expect(teams.getByRole('checkbox', { name: 'Music' })).toBeChecked();
  expect(teams.getByRole('checkbox', { name: 'Hospitality' })).not.toBeChecked();
  await user.click(teams.getByRole('checkbox', { name: 'Hospitality' }));
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/#people');
  expect(http.mock.calls.some(([path, options]) => path === endpoint && options.method === 'PATCH')).toBe(false);
  view.rerender(<Dashboard />);
  view.rerender(<ServerWorkspace personId={subject.id} />);
  teams = within(await screen.findByRole('group', { name: 'Teams' }));
  expect(teams.getByRole('checkbox', { name: 'Hospitality' })).not.toBeChecked();
  await user.click(teams.getByRole('checkbox', { name: 'Hospitality' }));
  await user.click(teams.getByRole('checkbox', { name: 'Music' }));
  const sunday = within(screen.getByRole('group', { name: 'Sunday morning service' }));
  const wednesday = within(screen.getByRole('group', { name: 'Wednesday evening' }));
  const optIn = sunday.getByRole('checkbox', { name: 'Greeter' });
  const otherOptIn = wednesday.getByRole('checkbox', { name: 'Greeter' });
  expect(optIn).not.toBeChecked();
  await user.click(optIn);
  expect(otherOptIn).not.toBeChecked();
  fireEvent.change(sunday.getByRole('slider', { name: /Greeter frequency/ }), { target: { value: '75' } });
  await user.click(otherOptIn);
  fireEvent.change(wednesday.getByRole('slider', { name: /Greeter frequency/ }), { target: { value: '50' } });
  expect(screen.getByLabelText('Phone')).toBeVisible();
  const slider = sunday.getByRole('slider', { name: /Greeter frequency/ });
  expect(slider).toHaveValue('75');
  const segmentRow = optIn.closest('.segment-preference-row');
  expect(segmentRow).toContainElement(slider);
  expect(segmentRow?.querySelector('.segment-preference-copy')?.textContent).toBe('Greeter');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Profile updated.')).toHaveClass('toast');
  expect(screen.getByRole('status')).toHaveTextContent('Profile updated.');
  window.history.replaceState(null, '', '/#people');
  view.rerender(<Dashboard />);
  await screen.findByRole('row', { name: /Kai Lee/ });
  const row = within(screen.getByRole('row', { name: /Kai Lee/ }));
  const hospitalityBadge = await row.findByText('Hospitality');
  expect(hospitalityBadge).toBeVisible();
  expect(hospitalityBadge).toHaveClass('team-tag-chip');
  expect(hospitalityBadge).toHaveStyle({ backgroundColor: `${defaultTeams[0].color}20` });
  expect(hospitalityBadge.style.borderColor).toBe('');
  expect(row.queryByText('Music')).toBeNull();
  expect(http).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({
    firstName: 'Kai', lastName: 'Lee', phone: '', expectedRevision: 1, teamIds: [defaultTeams[0].id],
    preferences: [
      { segmentId: greeter.id, teamId: greeter.teamId, frequencyPercent: 75 },
      { segmentId: wednesdayGreeter.id, teamId: greeter.teamId, frequencyPercent: 50 },
    ],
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
      ? { canManageAccess: true, items: [ownerRow, { ...subject, unavailableDateCount: 2 }] } : path.endsWith('/profile') ? { ...subject, phone: '555-0100' } : { items: [] }));
    window.history.replaceState(null, '', '/#people');
    const view = render(<Dashboard />);
    const card = await screen.findByRole('button', { name: 'View profile for Kai Lee' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(card).toHaveTextContent('kai@example.test');
    expect(card).toHaveTextContent('Member');
    expect(card).toHaveTextContent('Suspended');
    expect(within(card).getByText('Serving')).toBeVisible();
    expect(within(card).getByText('Teams')).toBeVisible();
    expect(within(card).getByText('2 dates')).toBeVisible();
    expect(within(card).getByText('No segments')).toBeVisible();
    expect(within(card).getByText('None')).toBeVisible();
    expect(within(card).queryByRole('button')).toBeNull();
    await user.click(card);
    expect(mockRouter.push).toHaveBeenCalledWith(`/people/${subject.id}`);
    view.rerender(<ServerWorkspace personId={subject.id} />);
    expect(await screen.findByLabelText('Phone')).toHaveValue('555-0100');
    expect(screen.getByRole('button', { name: 'Reactivate Kai Lee' })).toBeEnabled();
    window.history.replaceState(null, '', '/#people');
    view.rerender(<Dashboard />);
    act(() => { compact = false; listeners.forEach(listener => listener()); });
    expect(await screen.findByRole('table')).toBeVisible();
    expect(card).not.toBeInTheDocument();
  } finally { window.matchMedia = original; }
});

it('expands serving details from member cards without requesting private account data', async () => {
  const original = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  try {
    const user = userEvent.setup();
    const avatarUrl = `/api/people/${publicAdmin.id}/avatar/41f0cac0-557e-49d4-b2db-a7170eec2801`;
    http.mockImplementation(async path => reply(path === '/api/people' ? { ...memberDirectory, teams: defaultTeams,
      items: [{ ...publicMember, teamIds: [] }, { ...publicAdmin, avatarUrl, teamIds: defaultTeams.map(team => team.id), eventBadges: eventBadges.map(badge => ({ ...badge, details: { serviceId: member.id, serviceName: 'Sunday morning service', teamId: defaultTeams[1].id, time: '10:50', repeatMode: 'weekday', day: 0, dayOfMonth: null, weeksOfMonth: [2] } })) }] } : path === '/api/me/participation'
      ? { revision: 1, segments: [], preferences: [] } : member));
    window.history.replaceState(null, '', '/#people');
    render(<Dashboard />);
    const card = await screen.findByRole('button', { name: 'Serving details for Kai Lee' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(card.querySelector('.avatar-photo')).toHaveAttribute('src', expect.stringContaining(avatarUrl));
    expect(card).toHaveTextContent('Admin');
    expect(card).toHaveTextContent('Active');
    expect(within(card).getByText('Serving')).toBeVisible();
    expect(within(card).getByText('Teams')).toBeVisible();
    const teamField = within(card).getByText('Teams').parentElement;
    expect(teamField?.nextElementSibling).toContainElement(within(card).getByText('Serving'));
    for (const badge of eventBadges.slice(0, 3)) {
      expect(within(card).getByText(badge.name)).toHaveClass('soft-pill', 'green-pill', 'compact-pill');
    }
    expect(within(card).getByText('+1 more')).toBeVisible();
    expect(within(card).queryByText(eventBadges[3].name)).toBeNull();
    expect(within(card).queryByRole('button')).toBeNull();
    for (const team of defaultTeams) {
      const badge = within(card).getByText(team.shortName);
      expect(badge).toBeVisible();
      expect(badge).toHaveClass('team-tag-chip');
      expect(badge).toHaveStyle({ backgroundColor: `${team.color}20` });
      expect(badge.style.borderColor).toBe('');
    }
    expect(screen.queryByText(member.email)).toBeNull();
    await user.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByText('Teams').parentElement).toBe(teamField);
    const expandedDetails = screen.getByRole('region', { name: 'Serving details for Kai Lee' });
    expect(card.closest('.person-card')).toContainElement(expandedDetails);
    expect(document.getElementById(card.getAttribute('aria-controls')!)).toContainElement(expandedDetails);
    expect(within(card).queryByText('+1 more')).toBeNull();
    expect(within(card).queryByText(eventBadges[0].name)).toBeNull();
    const details = within(expandedDetails);
    expect(details.getByText('Sunday morning service')).toBeVisible();
    expect(details.getByRole('list')).toHaveClass('flex-col');
    const detailRows = details.getAllByRole('listitem');
    expect(detailRows).toHaveLength(eventBadges.length);
    detailRows.forEach((row, index) => expect(row).toHaveTextContent(eventBadges[index].name));
    expect(details.getAllByText('10:50 AM')).toHaveLength(4);
    expect(details.getAllByText('2nd Sunday')).toHaveLength(4);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Phone')).toBeNull();
    expect(http.mock.calls.some(([path]) => path.startsWith('/api/admin/') || path === '/api/me/participation')).toBe(false);
    await user.click(card);
    expect(screen.queryByRole('region', { name: 'Serving details for Kai Lee' })).toBeNull();
    expect(within(card).getByText('+1 more')).toBeVisible();
    expect(teamField?.nextElementSibling).toContainElement(within(card).getByText('Serving'));
    const ownCard = screen.getByRole('button', { name: 'My account for Cleo Lee' });
    expect(ownCard.querySelectorAll('.person-card-arrow svg circle')).toHaveLength(2);
    await user.click(ownCard);
    expect(mockRouter.push).toHaveBeenCalledWith('/account');
  } finally { window.matchMedia = original; }
});

it.each([false, true])('shows saved event badges with per-person expansion (admin: %s)', async isAdmin => {
  const user = userEvent.setup();
  const viewer = { ...member, isAdmin };
  const items = [{ ...publicMember, isAdmin, eventBadges: [] }, { ...publicAdmin, eventBadges }];
  http.mockImplementation(async path => reply(path === '/api/people' ? {
    canManageAccess: isAdmin,
    items: isAdmin ? items.map(person => ({ ...person, email: `${person.firstName}@example.test`, revision: 1 })) : items,
  } : path === '/api/settings' ? { timezone: 'America/Los_Angeles' } : viewer));
  window.history.replaceState(null, '', '/#people');
  render(<Dashboard />);
  const row = within(await screen.findByRole('row', { name: /Kai Lee/ }));
  expect(screen.getByRole('columnheader', { name: 'Person' })).toHaveClass('w-[24%]');
  expect(screen.getByRole('columnheader', { name: 'Serving' })).toHaveClass('w-[28%]');
  expect(screen.getByRole('columnheader', { name: 'Teams' })).toHaveClass('w-[16%]');
  if (isAdmin) expect(screen.getByRole('columnheader', { name: 'Edit profile' })).toHaveClass('w-px');
  else expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveClass('w-px');
  for (const badge of eventBadges.slice(0, 3)) {
    expect(row.getByText(badge.name)).toHaveClass('soft-pill', 'green-pill', 'compact-pill');
  }
  expect(row.queryByText(eventBadges[3].name)).toBeNull();
  if (isAdmin) {
    const more = row.getByRole('button', { name: '+1 more serving segments for Kai Lee' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(row.getByText(eventBadges[3].name)).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Show less for Kai Lee' }));
    expect(row.queryByText(eventBadges[3].name)).toBeNull();
  } else {
    const expand = row.getByRole('button', { name: 'Serving details for Kai Lee' });
    expect(expand.closest('td')).toBe(expand.closest('tr')?.lastElementChild);
    expect(expand.querySelector('svg path[d="m6 9 6 6 6-6"]')).toBeInTheDocument();
    await user.click(expand);
    const details = within(screen.getByRole('region', { name: 'Serving details for Kai Lee' }));
    expect(details.getByRole('list')).toHaveClass('flex-col');
    const detailRows = details.getAllByRole('listitem');
    expect(detailRows).toHaveLength(eventBadges.length);
    detailRows.forEach((row, index) => expect(row).toHaveTextContent(eventBadges[index].name));
    expect(expand).toHaveAttribute('aria-expanded', 'true');
    await user.click(row.getByText('Kai Lee'));
    expect(screen.queryByRole('region', { name: 'Serving details for Kai Lee' })).toBeNull();
  }
  expect(within(screen.getByRole('row', { name: /Cleo Lee/ })).getByText('No segments')).toBeVisible();
  expect(mockRouter.push).not.toHaveBeenCalled();
  const ownAction = screen.getByRole('button', { name: 'My account for Cleo Lee' });
  expect(ownAction.closest('td')).toBe(ownAction.closest('tr')?.lastElementChild);
  expect(ownAction.querySelectorAll('svg circle')).toHaveLength(2);
  await user.click(ownAction);
  expect(mockRouter.push).toHaveBeenCalledWith('/account');
});

it('shows empty event badges and teams without example assignments', async () => {
  const original = window.matchMedia;
  const environment = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development' });
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  try {
    http.mockImplementation(async path => reply(path === '/api/people' ? memberDirectory : member));
    window.history.replaceState(null, '', '/#people');
    render(<Dashboard />);
    const first = within(await screen.findByRole('button', { name: 'My account for Cleo Lee' }));
    const second = within(screen.getByRole('button', { name: 'Serving details for Kai Lee' }));
    expect(screen.queryByText('Example badges')).toBeNull();
    for (const card of [first, second]) {
      expect(card.getByText('Serving')).toBeVisible();
      expect(card.getByText('Teams')).toBeVisible();
      expect(card.getByText('No segments')).toBeVisible();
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
  const view = render(<ServerWorkspace personId={subject.id} />);
  const reactivate = await screen.findByRole('button', { name: 'Reactivate Pat Lee' });
  expect(reactivate).toHaveClass('secondary');
  expect(reactivate).not.toHaveClass('danger');
  await user.click(reactivate);
  expect(screen.getByRole('button', { name: 'Confirm' })).toHaveClass('primary');
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  const suspend = await screen.findByRole('button', { name: 'Suspend Pat Lee' });
  expect(suspend).toBeEnabled();
  expect(suspend).toHaveClass('danger');
  await user.click(suspend);
  expect(screen.getByRole('button', { name: 'Confirm' })).toHaveClass('danger');
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByRole('button', { name: 'Reactivate Pat Lee' })).toBeEnabled();
  view.rerender(<ServerWorkspace settings />);
  await user.click(await screen.findByRole('button', { name: 'Make Cleo Lee a member' }));
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Admin navigation' })).toBeNull());
  expect(screen.queryByRole('button', { name: 'Make Cleo Lee an admin' })).toBeNull();
  expect(await screen.findByRole('heading', { name: 'My account' })).toBeVisible();
  window.history.replaceState(null, '', '/#people');
  view.rerender(<Dashboard />);
  const directory = await screen.findByRole('table');
  expect(within(directory).getByText('Kai Lee')).toBeVisible();
  expect(screen.queryByRole('columnheader', { name: 'Edit profile' })).toBeNull();
  expect(screen.queryByText(owner.email)).toBeNull();
  expect(screen.queryByText('Pat Lee')).toBeNull();
});

it('loads real recurring services and saves edits with the parent revision', async () => {
  const user = userEvent.setup();
  const serviceId = 'eaac35ee-4212-4761-a917-3bdcf4e51171';
  const segmentId = 'eaac35ee-4212-4761-a917-3bdcf4e51172';
  const segment: SegmentView = { id: segmentId, name: 'Prelude', teamId: defaultTeams[1].id, startOffsetMinutes: -10, durationMinutes: 5,
    weeksOfMonth: [1, 2, 3, 4, 5], staffing: { mode: 'count', count: 1 } };
  let service = { id: serviceId, name: 'Real Sunday service', time: '11:00', repeatMode: 'weekday', day: 0,
    weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: null, revision: 1, segments: [segment] };
  window.history.replaceState(null, '', '/#services');
  http.mockImplementation(async (path, init) => {
    if (path === '/api/services') return reply({ items: [service] });
    if (path === `/api/services/${serviceId}/segments/${segmentId}` && init.method === 'PATCH') {
      const { name, durationMinutes, printName } = JSON.parse(init.body);
      service = { ...service, revision: 2, segments: [{ ...segment, name, durationMinutes, printName }] };
      return reply(service);
    }
    if (path === '/api/teams') return reply({ items: teamRows });
    if (path === '/api/admin/approvals?status=pending') return reply({ items: [] });
    return reply({ ...member, isAdmin: true });
  });
  render(<Dashboard />);
  expect(await screen.findByRole('heading', { name: 'Real Sunday service' })).toBeVisible();
  expect(screen.queryByText('Sample data')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Show segments for Real Sunday service' }));
  expect(screen.getByText('10:50 AM')).toBeVisible();
  expect(screen.queryByText(/0 upcoming/)).toBeNull();
  const edit = screen.getByRole('button', { name: 'Edit Prelude' });
  await user.click(edit);
  const segmentDialog = await screen.findByRole('dialog');
  await user.pointer({ keys: '[MouseLeft]', target: segmentDialog, coords: { clientX: 20, clientY: 20 } });
  expect(segmentDialog).not.toBeInTheDocument();
  expect(edit).toHaveFocus();
  await user.click(edit);
  const editor = within(await screen.findByRole('dialog'));
  await user.clear(editor.getByLabelText('Segment name'));
  await user.type(editor.getByLabelText('Segment name'), 'Opening music');
  await user.type(editor.getByLabelText('Print name (optional)'), 'Prelude');
  expect(editor.getByLabelText('Duration (minutes)')).toHaveValue(5);
  await user.clear(editor.getByLabelText('Duration (minutes)'));
  await user.type(editor.getByLabelText('Duration (minutes)'), '20');
  await user.click(editor.getByRole('button', { name: 'Save segment' }));
  expect(await screen.findByText('Opening music')).toBeVisible();
  expect(http).toHaveBeenCalledWith(`/api/services/${serviceId}/segments/${segmentId}`, expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ name: 'Opening music', printName: 'Prelude', teamId: defaultTeams[1].id, startOffsetMinutes: -10, durationMinutes: 20,
      weeksOfMonth: [1, 2, 3, 4, 5], staffing: { mode: 'count', count: 1 }, expectedRevision: 1 }),
  }));
  expect(localStorage).toHaveLength(0);
});

it('creates a monthly service and preserves a stale draft until the admin reloads it', async () => {
  const user = userEvent.setup();
  const id = 'eaac35ee-4212-4761-a917-3bdcf4e51171';
  let items: unknown[] = [];
  window.history.replaceState(null, '', '/#services');
  http.mockImplementation(async (path, init) => {
    if (path === '/api/services' && init.method === 'POST') {
      const created = { ...JSON.parse(init.body), id, revision: 1, segments: [] };
      items = [created];
      return reply(created, 201);
    }
    if (path === '/api/services') return reply({ items });
    if (path === `/api/services/${id}` && init.method === 'PATCH') {
      items = [{ name: 'Newer name', time: '08:30', repeatMode: 'monthly-date', day: null, weeksOfMonth: [], dayOfMonth: 31, id, revision: 2, segments: [] }];
      return reply({ code: 'STALE_REVISION' }, 409);
    }
    if (path === `/api/services/${id}?expectedRevision=2` && init.method === 'DELETE') {
      items = [];
      return reply(undefined, 204);
    }
    if (path === '/api/teams') return reply({ items: teamRows });
    if (path.startsWith('/api/admin/approvals')) return reply({ items: [] });
    return reply({ ...member, isAdmin: true });
  });
  render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'Add service' }));
  let form = within(await screen.findByRole('dialog'));
  await user.type(form.getByLabelText('Service name'), 'Monthly practice');
  await user.selectOptions(form.getByLabelText('Repeats'), 'monthly-date');
  await user.clear(form.getByLabelText('Day of month'));
  await user.type(form.getByLabelText('Day of month'), '31');
  await user.click(form.getByRole('button', { name: 'Save service' }));
  expect(await screen.findByRole('heading', { name: 'Monthly practice' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Edit service:/ }));
  form = within(await screen.findByRole('dialog'));
  await user.clear(form.getByLabelText('Service name'));
  await user.type(form.getByLabelText('Service name'), 'Unsaved name');
  await user.click(form.getByRole('button', { name: 'Save service' }));
  expect(await form.findByRole('alert')).toHaveTextContent(/changed/i);
  expect(form.getByLabelText('Service name')).toHaveValue('Unsaved name');
  await user.click(form.getByRole('button', { name: 'Reload latest' }));
  form = within(await screen.findByRole('dialog'));
  expect(form.getByLabelText('Service name')).toHaveValue('Newer name');
  await user.click(form.getByRole('button', { name: 'Delete service' }));
  await user.click(form.getByRole('button', { name: 'Confirm deletion' }));
  expect(await screen.findByText('No recurring services yet.')).toBeVisible();
});

it('reveals joined team segments and persists each opt-in and frequency', async () => {
  const user = userEvent.setup();
  const music = defaultTeams[1];
  const prelude = { id: 'eaac35ee-4212-4761-a917-3bdcf4e51171', name: 'Prelude', teamId: music.id, teamName: music.name,
    serviceId: 'eaac35ee-4212-4761-a917-3bdcf4e51173', serviceName: 'Sunday morning service', staffingMode: 'count' };
  const orchestra = { ...prelude, id: 'eaac35ee-4212-4761-a917-3bdcf4e51172', name: 'Orchestra: Hymns 1–3', staffingMode: 'all' };
  const offertory = { ...prelude, id: 'eaac35ee-4212-4761-a917-3bdcf4e51174', name: 'Offertory',
    serviceId: 'eaac35ee-4212-4761-a917-3bdcf4e51175', serviceName: 'Wednesday evening' };
  let joined = false;
  let revision = 1;
  let preferences: unknown[] = [];
  const participation = () => ({ revision, segments: joined ? [prelude, offertory, orchestra] : [], preferences });
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply({ ...member, revision });
    if (path === '/api/people') return reply({ ...memberDirectory, teams: defaultTeams, items: [{ ...publicMember, teamIds: joined ? [music.id] : [] }] });
    if (path === '/api/teams') return reply({ items: [teamRows[0], { ...teamRows[1], joined }] });
    if (path === `/api/teams/${music.id}/join`) { joined = true; revision++; return reply({ ...teamRows[1], joined }); }
    if (path === `/api/teams/${music.id}/leave`) { joined = false; preferences = []; revision++; return reply({ ...teamRows[1], joined }); }
    if (path === '/api/me/participation') {
      if (options.method === 'PATCH') {
        const input = JSON.parse(options.body);
        if (input.expectedRevision !== revision) return reply({ code: 'STALE_REVISION' }, 409);
        preferences = input.preferences;
        revision++;
      }
      return reply(participation());
    }
    return reply({ items: [] });
  });
  window.history.replaceState(null, '', '/#teams');
  const view = render(<Dashboard />);
  await user.click(await screen.findByRole('button', { name: 'My preferences' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/account#serving');
  window.history.replaceState(null, '', '/account#serving');
  view.rerender(<ServerWorkspace settings />);
  expect(await screen.findByText(/No available segments/)).toBeVisible();
  await user.click(await screen.findByRole('button', { name: 'Join Music' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Leave Music' })).toBeEnabled());
  expect(await screen.findByRole('heading', { name: 'My account' })).toBeVisible();
  const sunday = within(await screen.findByRole('group', { name: 'Sunday morning service' }));
  const wednesday = within(screen.getByRole('group', { name: 'Wednesday evening' }));
  expect(sunday.getAllByRole('checkbox')).toHaveLength(2);
  expect(wednesday.getAllByRole('checkbox')).toHaveLength(1);
  expect(sunday.getByRole('checkbox', { name: /Orchestra: Hymns/ })).toBeVisible();
  const choice = sunday.getByRole('checkbox', { name: 'Prelude' });
  expect(choice).not.toBeChecked();
  await user.click(choice);
  expect(screen.getByRole('slider', { name: /Prelude frequency/ })).toHaveValue('100');
  fireEvent.change(screen.getByRole('slider', { name: /Prelude frequency/ }), { target: { value: '65' } });
  await user.click(screen.getByRole('checkbox', { name: /Orchestra: Hymns/ }));
  expect(screen.queryByRole('slider', { name: /Orchestra/ })).toBeNull();
  await user.click(wednesday.getByRole('checkbox', { name: 'Offertory' }));
  fireEvent.change(wednesday.getByRole('slider', { name: /^Offertory frequency/ }), { target: { value: '50' } });
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  expect(await screen.findByText('Preferences saved.')).toHaveClass('toast');
  expect(screen.getByRole('status')).toHaveTextContent('Preferences saved.');
  expect(preferences).toEqual(expect.arrayContaining([
    { segmentId: prelude.id, teamId: music.id, frequencyPercent: 65 },
    { segmentId: orchestra.id, teamId: music.id, frequencyPercent: 100 },
    { segmentId: offertory.id, teamId: music.id, frequencyPercent: 50 },
  ]));
  await user.click(screen.getByRole('checkbox', { name: /Prelude/ }));
  revision++;
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/preferences or available segments changed/i);
  expect(screen.getByRole('checkbox', { name: /Prelude/ })).not.toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Reload latest' }));
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /Prelude/ })).toBeChecked());
  await user.click(screen.getByRole('checkbox', { name: /Prelude/ }));
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  expect(await screen.findByText('Preferences saved.')).toHaveClass('toast');
  expect(screen.getByRole('status')).toHaveTextContent('Preferences saved.');
  expect(preferences).toEqual([
    { segmentId: orchestra.id, teamId: music.id, frequencyPercent: 100 },
    { segmentId: offertory.id, teamId: music.id, frequencyPercent: 50 },
  ]);
  await user.click(screen.getByRole('button', { name: 'Leave Music' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm leave' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join Music' })).toBeEnabled());
  expect(await screen.findByText(/No available segments/)).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /Prelude/ })).toBeNull();
  expect(preferences).toEqual([]);
});

it('opens serving preferences in My account and redirects old self profile links', async () => {
  const user = userEvent.setup();
  http.mockImplementation(async path => reply(path === '/api/me/participation'
    ? { revision: 1, segments: [], preferences: [] } : path === '/api/teams' ? { items: teamRows } : member));
  const view = render(<Account />);
  await user.click(await screen.findByRole('button', { name: 'Serving preferences' }));
  expect(await screen.findByRole('group', { name: 'Open to these segments' })).toBeVisible();
  expect(await screen.findByRole('region', { name: 'My teams' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'My profile' })).toBeNull();
  expect(mockRouter.push).not.toHaveBeenCalled();
  window.history.replaceState(null, '', `/people/${member.id}#segments`);
  view.rerender(<ServerWorkspace personId={member.id} />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account#serving'));
});

it('lets members save inclusive unavailable ranges and remove individual days in My account', async () => {
  const user = userEvent.setup();
  let revision = member.revision;
  let unavailableDates: string[] = [];
  const save = jest.fn();
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply({ ...member, revision });
    if (path === '/api/teams') return reply({ items: [] });
    if (path === '/api/me/participation') {
      if (options.method === 'PATCH') {
        const input = JSON.parse(options.body);
        save(input);
        unavailableDates = input.unavailableDates;
        revision++;
      }
      return reply({ revision, segments: [], preferences: [], unavailableDates });
    }
    return reply(memberDirectory);
  });
  const view = render(<Account />);
  await user.click(await screen.findByRole('button', { name: 'Serving preferences' }));
  const fields = within(await screen.findByRole('group', { name: 'Unavailable dates' }));
  const add = fields.getByRole('button', { name: 'Add unavailable dates' });
  const instructions = fields.getByText(/after adding or removing dates/);
  expect(instructions).toHaveTextContent('Choose Save preferences after adding or removing dates.');
  expect(instructions).not.toHaveTextContent('Unsaved date changes.');
  const today = localDate();
  const [start, middle, end, single] = [13, 14, 15, 21].map(day => monthDate(today, 0, day));
  const dayName = (date: string) => fullDate.format(new Date(date));
  await user.click(add);
  const picker = within(screen.getByRole('dialog', { name: 'Choose unavailable dates' }));
  const confirmDates = picker.getByRole('button', { name: 'Add' });
  expect(confirmDates).toBeDisabled();
  await user.click(picker.getByRole('button', { name: 'Next month' }));
  expect(picker.getByText(dateLabel(monthDate(today, 1), { month: 'long', year: 'numeric' }))).toBeVisible();
  await user.click(picker.getByRole('button', { name: 'Previous month' }));
  await user.click(picker.getByRole('button', { name: dayName(start) }));
  expect(picker.getByRole('button', { name: `${dayName(start)}, start date` })).toHaveAttribute('aria-pressed', 'true');
  expect(fields.queryByRole('button', { name: /Remove unavailable date/ })).toBeNull();
  await user.keyboard('{ArrowRight}');
  expect(picker.getByRole('button', { name: `${dayName(middle)}, end date preview` })).toHaveFocus();
  const finalDay = picker.getByRole('button', { name: dayName(end) });
  await user.hover(finalDay);
  expect(picker.getByRole('button', { name: `${dayName(middle)}, in range preview` })).toHaveAttribute('data-range', 'inside');
  expect(finalDay).toHaveAccessibleName(`${dayName(end)}, end date preview`);
  await user.click(finalDay);
  expect(picker.getByRole('button', { name: `${dayName(end)}, end date` })).toHaveAttribute('aria-pressed', 'true');
  expect(picker.getByRole('button', { name: `${dayName(middle)}, in selected range` })).toHaveAttribute('aria-pressed', 'true');
  expect(fields.queryByRole('button', { name: /Remove unavailable date/ })).toBeNull();
  await user.click(confirmDates);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(add).toHaveFocus();
  expect(fields.getAllByRole('button', { name: /Remove unavailable date/ })).toHaveLength(3);
  await user.click(add);
  const singleDayPicker = within(screen.getByRole('dialog', { name: 'Choose unavailable dates' }));
  expect(singleDayPicker.getByRole('button', { name: `${dayName(middle)}, unavailable` })).toHaveAttribute('aria-pressed', 'true');
  await user.click(singleDayPicker.getByRole('button', { name: dayName(single) }));
  await user.click(singleDayPicker.getByRole('button', { name: 'Add' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fields.getAllByRole('button', { name: /Remove unavailable date/ })).toHaveLength(4);
  expect(instructions).toHaveTextContent('Unsaved date changes.');
  expect(save).not.toHaveBeenCalled();
  const savePreferences = screen.getByRole('button', { name: 'Save preferences' });
  await user.click(savePreferences);
  expect(await screen.findByText('Preferences saved.')).toBeVisible();
  expect(instructions).not.toHaveTextContent('Unsaved date changes.');
  expect(save).toHaveBeenLastCalledWith({ expectedRevision: 1, preferences: [], unavailableDates: [start, middle, end, single] });
  await user.click(screen.getByRole('button', { name: `Remove unavailable date ${middle}` }));
  expect(instructions).toHaveTextContent('Unsaved date changes.');
  await user.click(savePreferences);
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ expectedRevision: 2, preferences: [], unavailableDates: [start, end, single] }));
  view.unmount();
  window.history.replaceState(null, '', '/account#serving');
  render(<Account />);
  expect(await screen.findAllByRole('button', { name: /Remove unavailable date/ })).toHaveLength(3);
});

it('saves admin blackout edits with the profile draft and shows the updated count in People', async () => {
  const user = userEvent.setup();
  const owner = { ...member, isAdmin: true };
  const subject = { ...publicAdmin, email: 'kai@example.test', revision: 1, isAdmin: false };
  let profile = { ...subject, phone: null, unavailableDates: ['2032-02-29'] };
  const save = jest.fn();
  http.mockImplementation(async (path, options) => {
    if (path === '/api/me') return reply(owner);
    if (path === '/api/people') {
      const { firstName, revision, unavailableDates } = profile;
      return reply({ canManageAccess: true, items: [{ ...subject, firstName, revision, unavailableDateCount: unavailableDates.length }] });
    }
    if (path === `/api/admin/users/${subject.id}/profile`) {
      if (options.method === 'PATCH') {
        const input = JSON.parse(options.body);
        save(input);
        profile = { ...profile, firstName: input.firstName, unavailableDates: input.unavailableDates, revision: profile.revision + 1 };
      }
      return reply(profile);
    }
    return reply({ items: [] });
  });
  const view = render(<ServerWorkspace personId={subject.id} />);
  const firstName = await screen.findByLabelText('First name');
  const instructions = within(screen.getByRole('group', { name: 'Unavailable dates' })).getByText(/after adding or removing dates/);
  expect(instructions).toHaveTextContent('Choose Save changes after adding or removing dates.');
  await user.clear(firstName);
  await user.type(firstName, 'Sam');
  const addDates = screen.getByRole('button', { name: 'Add unavailable dates' });
  const today = localDate();
  const tomorrow = new Date(`${today}T12:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  await user.click(addDates);
  const picker = screen.getByRole('dialog', { name: 'Choose unavailable dates' });
  const todayLabel = fullDate.format(new Date(today));
  expect(within(picker).getByRole('button', { name: todayLabel })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(within(picker).getByRole('button', { name: `${todayLabel}, start date` })).toHaveFocus();
  await user.keyboard('{ArrowRight}{Enter}');
  await user.click(within(picker).getByRole('button', { name: 'Add' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(addDates).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Remove unavailable date 2032-02-29' }));
  expect(instructions).toHaveTextContent('Unsaved date changes.');
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Profile updated.')).toBeVisible();
  expect(instructions).not.toHaveTextContent('Unsaved date changes.');
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Sam', expectedRevision: 1, unavailableDates: [today, tomorrow.toISOString().slice(0, 10)] }));
  window.history.replaceState(null, '', '/#people');
  view.rerender(<ServerWorkspace />);
  act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
  const row = await screen.findByRole('row', { name: /Sam Lee/ });
  expect(within(row).getByRole('cell', { name: '2 dates' })).toBeVisible();
});

it('renders the three user editing cards on a dedicated People page', async () => {
  const owner = { ...member, isAdmin: true };
  const subject = { ...publicAdmin, email: 'kai@example.test', revision: 1, isAdmin: false, teamIds: [] };
  http.mockImplementation(async path => reply(path === '/api/me' ? owner : path === '/api/people'
    ? { canManageAccess: true, items: [subject], teams: defaultTeams }
    : path.endsWith('/profile') ? { ...subject, phone: '555-0100', teams: defaultTeams, segments: [], preferences: [] } : { items: [] }));
  window.history.replaceState(null, '', `/people/${subject.id}`);
  render(await PersonPage({ params: Promise.resolve({ id: subject.id }) }));
  expect(await screen.findByRole('heading', { name: 'Kai Lee' })).toBeVisible();
  const accountCard = screen.getByRole('region', { name: 'Account details' });
  const teamsCard = screen.getByRole('region', { name: 'Teams' });
  const segmentsCard = screen.getByRole('region', { name: 'Segments' });
  expect(accountCard).toBeVisible();
  expect(teamsCard).toBeVisible();
  expect(segmentsCard).toBeVisible();
  expect(teamsCard.parentElement).toBe(segmentsCard.parentElement);
  expect(segmentsCard.previousElementSibling).toBe(teamsCard);
  expect(accountCard.parentElement).not.toBe(segmentsCard.parentElement);
  expect(screen.getByLabelText('Phone')).toHaveValue('555-0100');
  expect(screen.getByRole('checkbox', { name: 'Music' })).toBeEnabled();
  const back = screen.getByRole('button', { name: 'Back' });
  expect(back).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  await userEvent.click(back);
  expect(mockRouter.push).toHaveBeenLastCalledWith('/#people');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'People' })).toHaveAttribute('aria-current', 'page');
});

it.each([true, false])('shows a read-only avatar on the admin edit page (photo available: %s)', async hasPhoto => {
  const owner = { ...member, isAdmin: true };
  const subject = { ...publicAdmin, email: 'kai@example.test', revision: 1, isAdmin: false };
  const avatarUrl = `/api/people/${subject.id}/avatar/41f0cac0-557e-49d4-b2db-a7170eec2801`;
  const directoryRow = { ...subject, ...(hasPhoto && { avatarUrl }) };
  http.mockImplementation(async path => reply(path === '/api/me' ? owner : path === '/api/people'
    ? { canManageAccess: true, items: [directoryRow] }
    : path.endsWith('/profile') ? { ...subject, phone: null } : { items: [] }));
  window.history.replaceState(null, '', `/people/${subject.id}`);
  const view = render(await PersonPage({ params: Promise.resolve({ id: subject.id }) }));
  const heading = await screen.findByRole('heading', { name: 'Kai Lee' });
  const profileHeader = heading.closest<HTMLDivElement>('.person-profile-heading')!;

  if (hasPhoto) {
    const photo = profileHeader.querySelector('.avatar-photo');
    expect(photo).toHaveAttribute('src', expect.stringContaining(avatarUrl));
    expect(photo).toHaveAttribute('alt', '');
    fireEvent.error(photo!);
  }
  expect(within(profileHeader).getByText('KL')).toBeVisible();
  expect(view.container.querySelector('input[type="file"]')).toBeNull();
  expect(screen.queryByRole('button', { name: /photo/i })).toBeNull();
});

it('previews and saves generated drafts from the admin schedule and restores keyboard focus', async () => {
  const user = userEvent.setup();
  const timezone = 'America/Los_Angeles';
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(new Date());
  const draft = {
    id: '972cef20-bdeb-4b0a-95c1-ba1c6b98ca01', date, originalDate: date, time: '11:00', timezone,
    name: 'Real Sunday service', status: 'draft', revision: 1,
    segments: [
      { id: '972cef20-bdeb-4b0a-95c1-ba1c6b98ca02', name: 'Prelude', startOffsetMinutes: -10, endOffsetMinutes: -5,
        teamId: defaultTeams[1].id, teamName: 'Music', staffing: { mode: 'count', count: 2 }, canceled: false,
        people: [{ id: publicAdmin.id, firstName: 'Kai', lastName: 'Lee' }, { id: member.id, firstName: 'Cleo', lastName: 'Lee' }] },
      { id: '972cef20-bdeb-4b0a-95c1-ba1c6b98ca03', name: 'Welcome', startOffsetMinutes: -20, endOffsetMinutes: -15,
        teamId: defaultTeams[0].id, teamName: 'Hospitality', staffing: { mode: 'count', count: 1 }, canceled: false, people: [] },
    ],
  };
  const previewToken = 'a'.repeat(64);
  const idempotencyKey = '972cef20-bdeb-4b0a-95c1-ba1c6b98ca04';
  let roster = { ...draft, status: 'unassigned', revision: 0,
    segments: draft.segments.map(segment => ({ ...segment, people: [] as typeof segment.people })) };
  let stale = true;
  window.history.replaceState(null, '', '/#schedule');
  http.mockImplementation(async (path, init) => {
    if (path === '/api/me') return reply({ ...member, isAdmin: true });
    if (path === '/api/settings') return reply({ timezone });
    if (path === '/api/teams') return reply({ items: teamRows });
    if (path.startsWith('/api/schedules?')) return reply({ items: [roster] });
    if (path.endsWith('/candidates')) return reply({ items: draft.segments[0].people });
    if (path.endsWith('/assignments') && init.method === 'PATCH') {
      expect(JSON.parse(init.body)).toMatchObject({ expectedRevision: 1, userIds: [member.id] });
      roster = { ...draft, revision: 2, segments: [
        { ...draft.segments[0], people: draft.segments[0].people.filter(person => person.id === member.id) },
        draft.segments[1],
      ] };
      return reply(roster);
    }
    if (path.endsWith('/publish')) {
      expect(JSON.parse(init.body)).toMatchObject({ expectedRevision: 2 });
      roster = { ...roster, status: 'published', revision: 3 };
      return reply(roster);
    }
    if (path === '/api/schedules/generate') {
      const body = JSON.parse(init.body);
      if (body.previewOnly) return reply({ wouldCreate: 1, wouldUpdate: 0, skippedPublished: 0, skippedExceptions: 0, conflicts: [],
        shortages: [{ date, occurrenceName: draft.name, segmentName: 'Welcome', remaining: 1 }], previewToken, idempotencyKey });
      expect(init.headers['Idempotency-Key']).toBe(idempotencyKey);
      if (stale) {
        stale = false;
        return reply({ code: 'STALE_PREVIEW' }, 409);
      }
      roster = draft;
      return reply({ created: 1, updated: 0, firstDate: date, occurrences: [{ id: draft.id, revision: 1 }] });
    }
    return reply({ items: [] });
  });
  const view = render(<Dashboard />);
  const generate = await screen.findByRole('button', { name: 'Auto-assign' });
  expect(await screen.findByRole('button', { name: /Real Sunday service.*Unassigned/ }))
    .toHaveTextContent('0 assigned');
  expect(screen.getByRole('button', { name: /, Unassigned$/, pressed: true })).toBeVisible();
  expect(screen.queryByText('Sample data')).not.toBeInTheDocument();
  await user.click(generate);
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(generate).toHaveFocus();
  await user.click(generate);
  const dialog = within(screen.getByRole('dialog', { name: 'Auto-assign' }));
  expect(dialog.getByLabelText('Start date')).toHaveFocus();
  await user.selectOptions(dialog.getByLabelText('Generation mode'), 'reset');
  await user.click(dialog.getByRole('button', { name: 'Preview assignments' }));
  expect(await dialog.findByRole('heading', { name: 'Review draft changes' })).toHaveFocus();
  expect(dialog.getByText(/Welcome.*1 needed/)).toBeVisible();
  expect(dialog.getByText(/replaces all assignments/i)).toBeVisible();
  expect(http).toHaveBeenCalledWith('/api/schedules/generate', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ from: date, to: monthDate(date, 2, 0), mode: 'reset', previewOnly: true }),
  }));
  await user.click(dialog.getByRole('button', { name: 'Save drafts' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(/schedule changed/i);
  expect(dialog.getByLabelText('Generation mode')).toHaveValue('reset');
  await user.click(dialog.getByRole('button', { name: 'Preview assignments' }));
  await user.click(await dialog.findByRole('button', { name: 'Save drafts' }));
  expect(await screen.findByText('1 draft created.')).toBeVisible();
  expect(generate).toHaveFocus();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const savedRow = await screen.findByRole('button', { name: /Real Sunday service.*Draft/ });
  expect(savedRow).toHaveTextContent('2 assigned');
  expect(screen.getByRole('button', { name: /, Draft$/, pressed: true })).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Filter schedule by team'), defaultTeams[1].id);
  expect(savedRow).toHaveTextContent('1 segment');
  await user.click(savedRow);
  const details = within(screen.getByRole('dialog', { name: 'Real Sunday service' }));
  const segments = details.getByRole('list', { name: 'Service segments' });
  const serviceEditing = details.getByRole('group', { name: 'Service editing' });
  const footerActions = details.getByRole('group', { name: 'Service and roster actions' });
  expect(serviceEditing.compareDocumentPosition(segments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(segments.compareDocumentPosition(footerActions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(serviceEditing).getByRole('button', { name: 'Edit service' })).toBeEnabled();
  const addSegment = within(serviceEditing).getByRole('button', { name: 'Add segment' });
  expect(within(footerActions).getByRole('button', { name: 'Cancel service' })).toBeEnabled();
  expect(within(footerActions).getByRole('button', { name: 'Discard draft' })).toBeEnabled();
  expect(within(footerActions).getByRole('button', { name: 'Publish roster' })).toBeEnabled();
  await user.click(addSegment);
  expect(details.getByRole('heading', { name: 'Add dated segment' })).toHaveFocus();
  expect(details.queryByRole('group', { name: 'Service and roster actions' })).toBeNull();
  await user.click(details.getByRole('button', { name: 'Back' }));
  await waitFor(() => expect(within(serviceEditing).getByRole('button', { name: 'Add segment' })).toHaveFocus());
  const prelude = details.getByRole('heading', { name: 'Prelude' }).parentElement!;
  const editPrelude = details.getByRole('button', { name: 'Edit assignments for Prelude' });
  expect(within(prelude).getByText('2 of 2 assigned').nextElementSibling).toBe(editPrelude);
  const assignees = details.getByRole('list', { name: 'Assigned people' });
  expect(prelude.nextElementSibling).toBe(assignees);
  expect(within(assignees).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Kai Lee', 'Cleo Lee']);
  const welcome = details.getByRole('heading', { name: 'Welcome' }).parentElement!;
  const editWelcome = details.getByRole('button', { name: 'Edit assignments for Welcome' });
  expect(editWelcome).toBeEnabled();
  expect(within(welcome).getByText('0 of 1 assigned').nextElementSibling).toBe(editWelcome);
  expect(welcome.nextElementSibling).toBeNull();
  await user.click(editPrelude);
  expect(details.getByRole('heading', { name: 'Assignments for Prelude' })).toHaveFocus();
  await user.click(await details.findByRole('checkbox', { name: 'Kai Lee' }));
  await user.click(details.getByRole('button', { name: 'Save assignments' }));
  expect(await details.findByText('Draft assignments saved.')).toBeVisible();
  expect(details.queryByText('Kai Lee')).toBeNull();
  await user.click(details.getByRole('button', { name: 'Publish roster' }));
  expect(await details.findByText('Roster published.')).toBeVisible();
  expect(details.getByText(/ · Published$/)).toBeVisible();
  expect(details.queryByRole('button', { name: 'Publish roster' })).toBeNull();
  await user.click(details.getByRole('button', { name: 'Close' }));
  expect(await screen.findByRole('button', { name: /Real Sunday service.*Published/ })).toHaveFocus();
  expect(screen.getByRole('button', { name: /, Published$/, pressed: true })).toBeVisible();
  view.unmount();
  render(<Dashboard />);
  expect(await screen.findByRole('button', { name: /Real Sunday service.*Published/ })).toBeVisible();
});
