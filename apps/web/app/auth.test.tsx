import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from './login/page';
import Join from './join/page';
import Account from './account/page';
import Workspace from './page';
import { signIn } from './_accounts/preview';
import Forgot from './forgot-password/page';
import Reset from './reset-password/page';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace }) }));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
  mockReplace.mockClear();
});

it('shows the Gather slogan on the sign-in page', () => {
  render(<Login />);
  expect(screen.getByRole('complementary')).toHaveTextContent(/Many hands\.\s*One body\./);
});

it('reserves the roomier settings cards for the signed-in account page', async () => {
  const view = render(<Login />);
  expect(view.container.querySelector('.settings-card')).toBeNull();
  view.rerender(<Join />);
  expect(view.container.querySelector('.settings-card')).toBeNull();

  signIn('alex');
  view.rerender(<Account />);
  expect(screen.getByRole('region', { name: 'My profile' })).toHaveClass('settings-card');
  await userEvent.click(screen.getByRole('button', { name: 'Sign-in & security' }));
  expect(screen.getByRole('region', { name: 'Sign-in details' })).toHaveClass('settings-card');
});

it('signs in as a sample member, edits their profile and signs out', async () => {
  const user = userEvent.setup();
  const view = render(<Login />);
  await user.type(screen.getByLabelText('Username'), 'ALEX');
  const password = screen.getByLabelText('Password');
  await user.type(password, 'sample-password');
  await user.click(screen.getByRole('button', { name: 'Show password' }));
  expect(password).toHaveAttribute('type', 'text');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(mockReplace).toHaveBeenCalledWith('/');
  view.unmount();
  const member = render(<Workspace />);
  expect(screen.getByRole('heading', { name: /Good morning, Alex/ })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Account approvals' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Generate schedule' })).toBeVisible();
  expect(screen.queryByText('Sign out')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');
  expect(screen.getByRole('link', { name: /Alex Morgan/ })).toHaveAttribute('href', '/account');
  expect(screen.queryByText('My profile')).toBeNull();
  expect(screen.queryByText('Reset password')).toBeNull();
  member.unmount();
  const settings = render(<Account />);
  expect(screen.getByRole('heading', { name: 'My account' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Workspace' })).toHaveAttribute('href', '/');
  await user.click(screen.getByRole('button', { name: 'Sign-in & security' }));
  expect(screen.getByRole('button', { name: 'Change password' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Personal details' }));
  await user.click(screen.getByRole('button', { name: 'Edit profile' }));
  await user.clear(screen.getByLabelText('First name'));
  await user.type(screen.getByLabelText('First name'), 'Sam');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  settings.unmount();
  const updated = render(<Workspace />);
  expect(screen.getByRole('heading', { name: /Good morning, Sam/ })).toBeVisible();
  updated.unmount();
  render(<Account />);
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('sample-password');
});

it('keeps recovery generic and checks the new passwords match', async () => {
  const user = userEvent.setup();
  const view = render(<Forgot />);
  await user.type(screen.getByLabelText('Username'), 'unknown');
  await user.click(screen.getByRole('button', { name: 'Send reset link' }));
  expect(screen.getByText(/if.*account/i)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Preview reset link' })).toHaveAttribute('href', '/reset-password');
  view.unmount();
  render(<Reset />);
  await user.type(screen.getByLabelText('New password'), 'sample-password');
  await user.type(screen.getByLabelText('Confirm password'), 'other-password');
  await user.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/match/);
  await user.clear(screen.getByLabelText('Confirm password'));
  await user.type(screen.getByLabelText('Confirm password'), 'sample-password');
  await user.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(screen.getByRole('heading', { name: 'Password reset' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('sample-password');
});

it('does not put passwords into a native form submission before hydration', () => {
  render(<Login />);
  const password = screen.getByLabelText('Password') as HTMLInputElement;
  expect(new FormData(password.form!).has('password')).toBe(false);
});

it('redirects signed-out visitors before rendering the workspace or account', () => {
  const home = render(<Workspace />);
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  expect(screen.queryByRole('button', { name: 'Generate schedule' })).toBeNull();
  home.unmount();
  mockReplace.mockClear();
  render(<Account />);
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  mockReplace.mockClear();
  expect(screen.queryByText('My profile')).toBeNull();
});

it('signs out only after a successful reset and invalidates other tabs for that member', async () => {
  const user = userEvent.setup();
  signIn('alex');
  const previousSession = Object.entries(sessionStorage);
  const reset = render(<Reset />);
  await user.type(screen.getByLabelText('New password'), 'sample-password');
  await user.type(screen.getByLabelText('Confirm password'), 'wrong-password');
  await user.click(screen.getByRole('button', { name: 'Reset password' }));
  const stillSignedIn = render(<Account />);
  expect(screen.getByText('alex@example.com')).toBeVisible();
  stillSignedIn.unmount();

  await user.clear(screen.getByLabelText('Confirm password'));
  await user.type(screen.getByLabelText('Confirm password'), 'sample-password');
  await user.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(screen.getByText(/signed out/i)).toBeVisible();
  reset.unmount();
  const dashboard = render(<Account />);
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  mockReplace.mockClear();
  dashboard.unmount();

  // Another tab still has its own copy of the earlier session.
  for (const [key, value] of previousSession) sessionStorage.setItem(key, value);
  const workspace = render(<Workspace />);
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  mockReplace.mockClear();
  expect(screen.queryByRole('button', { name: 'Generate schedule' })).toBeNull();
  workspace.unmount();
  const settings = render(<Account />);
  expect(mockReplace).toHaveBeenLastCalledWith('/login');
  mockReplace.mockClear();
  expect(screen.queryByText('alex@example.com')).toBeNull();
  settings.unmount();
  signIn('alex');
  render(<Account />);
  expect(screen.getByText('alex@example.com')).toBeVisible();
});

it('keeps the admin’s own profile when using the shared workspace', async () => {
  const user = userEvent.setup();
  expect(signIn('jordan')).toBe('/');
  const workspace = render(<Workspace />);
  expect(screen.getByRole('heading', { name: /Good morning, Jordan/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  expect(screen.getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');
  workspace.unmount();
  render(<Account />);
  expect(screen.getByText('jordan@example.com')).toBeVisible();
});

it('keeps pending applicants on their status screen', () => {
  expect(signIn('sophie')).toBe('/account');
  const workspace = render(<Workspace />);
  expect(mockReplace).toHaveBeenLastCalledWith('/account');
  expect(screen.queryByText('Account approvals')).toBeNull();
  workspace.unmount();
  render(<Account />);
  expect(screen.getByRole('heading', { name: 'Awaiting approval' })).toBeVisible();
  expect(screen.queryByText('My profile')).toBeNull();
});

it('keeps signup public and sends existing users to login', () => {
  render(<Join />);
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
});

it('keeps the current tab signed in after a password change and invalidates older tabs', async () => {
  const user = userEvent.setup();
  signIn('alex');
  const previousSession = Object.entries(sessionStorage);
  const page = render(<Account />);
  const click = (name: string) => user.click(screen.getByRole('button', { name }));
  expect(screen.queryByRole('link', { name: 'Reset password' })).toBeNull();
  await click('Sign-in & security');
  await click('Change password');
  const current = screen.getByLabelText('Current password') as HTMLInputElement;
  const next = screen.getByLabelText('New password');
  const confirm = screen.getByLabelText('Confirm new password');
  expect(current).toHaveFocus();
  expect(current).toHaveAttribute('autocomplete', 'current-password');
  expect(next).toHaveAttribute('autocomplete', 'new-password');
  expect(confirm).toHaveAttribute('autocomplete', 'new-password');
  expect(within(screen.getByRole('region', { name: 'Sign-in details' })).getByText('alex@example.com')).toBeVisible();
  await user.type(next, 'preview-new');
  await user.type(confirm, 'preview-new');
  await click('Save password');
  expect(current).toBeInvalid();
  await user.type(current, 'preview-new');
  await click('Save password');
  expect(screen.getByRole('alert')).toHaveTextContent(/different/i);
  await user.clear(current);
  await user.type(current, 'preview-old');
  await user.type(confirm, 'typo');
  await click('Save password');
  expect(screen.getByRole('alert')).toHaveTextContent(/match/i);
  expect(mockReplace).not.toHaveBeenCalled();
  expect(Array.from(new FormData(current.form!).values())).toEqual([]);
  await user.clear(confirm);
  await user.type(confirm, 'preview-new');
  await click('Save password');
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent(/still signed in/i);
  expect(screen.queryByLabelText('Current password')).toBeNull();
  expect(within(screen.getByRole('region', { name: 'Sign-in details' })).getByText('alex@example.com')).toBeVisible();
  expect(JSON.stringify([localStorage, sessionStorage])).not.toMatch(/preview-new|preview-old/);
  page.unmount();

  const dashboard = render(<Workspace />);
  expect(screen.getByRole('heading', { name: /Good morning, Alex/ })).toBeVisible();
  expect(mockReplace).not.toHaveBeenCalled();
  dashboard.unmount();

  // An older tab still holds the selection from before the change.
  for (const [key, value] of previousSession) sessionStorage.setItem(key, value);
  render(<Workspace />);
  expect(mockReplace).toHaveBeenCalledWith('/login');
});

it('clears the password draft on cancel without ending the session', async () => {
  const user = userEvent.setup();
  signIn('alex');
  render(<Account />);
  await user.click(screen.getByRole('button', { name: 'Sign-in & security' }));
  const open = () => user.click(screen.getByRole('button', { name: 'Change password' }));
  await open();
  await user.type(screen.getByLabelText('Current password'), 'preview-old');
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByLabelText('Current password')).toBeNull();
  expect(screen.getByRole('button', { name: 'Change password' })).toHaveFocus();
  await open();
  expect(screen.getByLabelText('Current password')).toHaveValue('');
  await user.keyboard('{Escape}');
  expect(screen.queryByLabelText('Current password')).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
});
