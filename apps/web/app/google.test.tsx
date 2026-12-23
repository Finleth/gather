import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signIn, signInWithGoogle, signOut } from './_accounts/preview';
import { approvalsKey } from './_accounts/approvals';
import Account from './account/page';
import Forgot from './forgot-password/page';
import Join from './join/page';
import Login from './login/page';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace }) }));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
  mockReplace.mockClear();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });

it.each([
  [Join, 'Create account'],
  [Login, 'Sign in'],
  [Forgot, 'Send reset link'],
] as const)('places Google after the main form action on %p', (Page, action) => {
  render(<Page />);
  const actions = screen.getAllByRole('button');
  expect(actions.indexOf(button('Continue with Google'))).toBeGreaterThan(actions.indexOf(button(action)));
});

it('keeps the password signup draft when the Google chooser is cancelled', async () => {
  const user = userEvent.setup();
  render(<Join />);
  expect(screen.queryByText(/choose your own username/i)).toBeNull();
  expect(screen.getAllByRole('textbox')[0]).toBe(screen.getByLabelText('Username'));
  expect(screen.getByLabelText('Username')).toBeRequired();
  await user.type(screen.getByLabelText('Username'), 'tay');
  await user.click(button('Continue with Google'));
  await user.click(button('Cancel'));
  expect(localStorage.getItem(approvalsKey)).toBeNull();
  expect(screen.getByLabelText('Password')).toBeRequired();
  expect(screen.getByLabelText('Username')).toHaveValue('tay');
  expect(mockReplace).not.toHaveBeenCalled();
});

it('submits immediately on Google selection using only the selected profile', async () => {
  const user = userEvent.setup();
  const join = render(<Join />);
  await user.type(screen.getByLabelText('Username'), 'alex');
  await user.type(screen.getByLabelText('Email'), 'unfinished');
  await user.type(screen.getByLabelText('Phone (optional)'), '555-0102');
  await user.click(button('Continue with Google'));
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: /Jordan Rivera/ })).toBeNull();
  await user.click(button(/Taylor Chen/));
  expect(mockReplace).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith('/account');
  const accounts = JSON.parse(localStorage.getItem(approvalsKey)!);
  const requests = accounts.filter((row: { googleId?: string }) => row.googleId === 'sample-taylor');
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    firstName: 'Taylor', lastName: 'Chen', email: 'taylor@example.com', phone: '', status: 'pending',
  });
  expect(requests[0]).not.toHaveProperty('username');
  join.unmount();
  const waiting = render(<Account />);
  expect(screen.getByRole('heading', { name: 'Awaiting approval' })).toBeVisible();
  waiting.unmount();
  signOut();
  mockReplace.mockClear();
  render(<Login />);
  await user.click(button('Continue with Google'));
  await user.click(button(/Taylor Chen/));
  expect(mockReplace).toHaveBeenCalledWith('/account');
});

it('registers a new Google identity with a shared email without merging accounts', async () => {
  const user = userEvent.setup();
  const join = render(<Join />);
  await user.click(button('Continue with Google'));
  await user.click(button(/Alex Morgan/));
  expect(mockReplace).toHaveBeenCalledWith('/account');
  join.unmount();
  signOut();
  expect(signIn('alex')).toBe('/');
  signOut();
  expect(signInWithGoogle('sample-alex')).toBe('/account');
});

it('lets an approved Google member add a unique username and password together', async () => {
  const user = userEvent.setup();
  localStorage.setItem(approvalsKey, JSON.stringify([{
    id: 'member', firstName: 'Taylor', lastName: 'Chen', email: 'taylor@example.com',
    phone: '', status: 'active', googleId: 'sample-taylor',
  }]));
  expect(signInWithGoogle('sample-taylor')).toBe('/');
  const settings = render(<Account />);
  await user.click(button('Sign-in & security'));
  expect(screen.queryByText('Username')).toBeNull();
  await user.click(button('Set up password'));
  expect(screen.queryByLabelText('Current password')).toBeNull();
  expect(screen.getByLabelText('Username')).toHaveFocus();
  await user.type(screen.getByLabelText('Username'), 'tay');
  await user.keyboard('{Escape}');
  expect(screen.queryByLabelText('Username')).toBeNull();
  await user.click(button('Set up password'));
  const username = screen.getByLabelText('Username');
  expect(username).toHaveValue('');
  await user.type(screen.getByLabelText('New password'), 'sample-secret');
  const confirm = screen.getByLabelText('Confirm new password');
  await user.type(confirm, 'not-the-same');
  await user.click(button('Save password'));
  expect(username).toBeInvalid();
  await user.type(username, 'ALEX');
  await user.click(button('Save password'));
  expect(screen.getByRole('alert')).toHaveTextContent(/match/i);
  await user.clear(confirm);
  await user.type(confirm, 'sample-secret');
  await user.click(button('Save password'));
  expect(screen.getByRole('alert')).toHaveTextContent(/username.*taken/i);
  await user.clear(username);
  await user.type(username, 'tay');
  await user.click(button('Save password'));
  expect(screen.getByText('tay')).toBeVisible();
  expect(button('Change password')).toBeVisible();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('sample-secret');
  settings.unmount();
  signOut();
  expect(signIn('TAY')).toBe('/');
  signOut();
  expect(signInWithGoogle('sample-taylor')).toBe('/');
});

it('does not enable password login for usernames collected in older Google previews', async () => {
  localStorage.setItem(approvalsKey, JSON.stringify([{
    id: 'legacy', firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', phone: '',
    status: 'active', username: 'sam', googleId: 'sample-sam', googleOnly: true,
  }]));
  expect(signIn('sam')).toBeNull();
  expect(signInWithGoogle('sample-sam')).toBe('/');
  render(<Account />);
  await userEvent.click(button('Sign-in & security'));
  expect(screen.queryByText('Username')).toBeNull();
  expect(button('Set up password')).toBeVisible();
});

it.each([Login, Forgot])('offers linked Google sign-in from %p', async Page => {
  const user = userEvent.setup();
  render(<Page />);
  await user.click(button('Continue with Google'));
  await user.click(button(/Jordan Rivera/));
  expect(mockReplace).toHaveBeenCalledWith('/');
});

it('links a sample Google identity explicitly and keeps both sign-in methods', async () => {
  const user = userEvent.setup();
  signIn('alex');
  const account = render(<Account />);
  await user.click(button('Sign-in & security'));
  await user.click(button('Link Google'));
  await user.click(button(/Taylor Chen/));
  await user.click(button('Confirm link'));
  expect(screen.getByLabelText('Current password')).toBeInvalid();
  await user.type(screen.getByLabelText('Current password'), 'sample-only');
  await user.click(button('Confirm link'));
  expect(screen.getByText('taylor@example.com')).toBeVisible();
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('sample-only');
  account.unmount();
  signOut();
  const login = render(<Login />);
  await user.click(button('Continue with Google'));
  await user.click(button(/Taylor Chen/));
  expect(mockReplace).toHaveBeenCalledWith('/');
  login.unmount();
  const linked = render(<Account />);
  await user.click(button('Sign-in & security'));
  expect(screen.getByRole('region', { name: 'Sign-in details' })).toHaveTextContent('alex@example.com');
  expect(button('Change password')).toBeVisible();
  linked.unmount();
  expect(signIn('alex')).toBe('/');
});
