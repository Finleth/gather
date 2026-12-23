import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from './login/page';
import Join from './join/page';
import Account from './account/page';
import Forgot from './forgot-password/page';
import GoogleReturn from './google/return/page';
import { beginGoogle } from './_accounts/google';
import { ApiError } from './_accounts/api';

const mockRouter = { replace: jest.fn(), push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('./_accounts/mode', () => ({ serverAccounts: true }));
jest.mock('./_accounts/google', () => ({ googleEnabled: true, beginGoogle: jest.fn() }));
const start = jest.mocked(beginGoogle);
const originalFetch = global.fetch;
const member = {
  id: '7e1eda60-2952-4777-b578-a3969d99d3dc', status: 'active', isAdmin: false,
  firstName: 'Cleo', lastName: 'Lee', email: 'family@example.test', phone: null, username: 'cleo', revision: 1,
  googleLinked: false,
};
const token = 'g'.repeat(43);
const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  start.mockReset().mockResolvedValue(undefined);
  mockRouter.replace.mockReset();
  global.fetch = jest.fn().mockResolvedValue(reply(member));
});
afterEach(() => { global.fetch = originalFetch; window.history.replaceState(null, '', '/'); });

it.each([Login, Forgot])('starts Google sign-in without the demo chooser (%p)', async Page => {
  render(<Page />);
  await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
  expect(start).toHaveBeenCalledWith({ intent: 'login' });
  expect(screen.queryByRole('group', { name: 'Sample Google accounts' })).toBeNull();
});

it('passes the invitation only for Google signup', async () => {
  window.history.replaceState(null, '', '/join#invite=' + token);
  render(<Join />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }));
  expect(start).toHaveBeenCalledWith({ intent: 'signup', inviteToken: token });
});

it('asks for the current password before starting an explicit link', async () => {
  render(<Account />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Sign-in & security' }));
  await user.click(await screen.findByRole('button', { name: 'Link Google' }));
  expect(start).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Current password'), 'real-password');
  await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
  expect(start).toHaveBeenCalledWith({ intent: 'link', currentPassword: 'real-password' });
});

it('reauthenticates Google-only users before setting up a password', async () => {
  global.fetch = jest.fn().mockResolvedValue(reply({ ...member, username: null, googleLinked: true }));
  render(<Account />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sign-in & security' }));
  expect(await screen.findByText('Linked')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Set up password' }));
  expect(start).toHaveBeenCalledWith({ intent: 'password' });
  expect(screen.queryByLabelText('New password')).toBeNull();
});

it('adds a username and password after the Google reauthentication return', async () => {
  window.history.replaceState(null, '', '/account#password-setup');
  const http = jest.fn().mockImplementation(async (path: string) => reply(path === '/api/me/link-password'
    ? {} : { ...member, username: null, googleLinked: true }));
  global.fetch = http;
  render(<Account />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Username'), 'newname');
  await user.type(screen.getByLabelText('New password'), 'new-password');
  await user.type(screen.getByLabelText('Confirm new password'), 'new-password');
  await user.click(screen.getByRole('button', { name: 'Save password' }));
  await waitFor(() => expect(http).toHaveBeenCalledWith('/api/me/link-password', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ username: 'newname', newPassword: 'new-password' }),
  })));
});

it('opens the waiting screen after Google signup succeeds', async () => {
  window.history.replaceState(null, '', '/google/return#result=account');
  render(<GoogleReturn />);
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/account'));
});

it('collects only missing names in the Google signup completion step', async () => {
  window.history.replaceState(null, '', '/google/return#result=profile&intent=signup&invite=' + token);
  const http = jest.fn().mockResolvedValueOnce(reply({ firstName: 'Jan', lastName: '', email: 'jan@gmail.com' }))
    .mockResolvedValueOnce(reply({ status: 'pending' }));
  global.fetch = http;
  render(<GoogleReturn />);
  expect(await screen.findByLabelText('First name')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Email')).toHaveValue('jan@gmail.com');
  expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Last name'), 'Lee');
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  expect(http).toHaveBeenCalledWith('/api/auth/google/register', expect.objectContaining({
    body: JSON.stringify({ firstName: 'Jan', lastName: 'Lee' }),
  }));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/account'));
});

it('retains the invitation when returning from a cancelled Google signup', async () => {
  window.history.replaceState(null, '', '/google/return#result=cancelled&intent=signup&invite=' + token);
  render(<GoogleReturn />);
  expect(await screen.findByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/join#invite=' + token);
});

it('explains when a Google signup invitation has been revoked before redirecting', async () => {
  window.history.replaceState(null, '', '/join#invite=' + token);
  start.mockRejectedValueOnce(new ApiError(403));
  render(<Join />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/invitation is no longer valid/i);
});
