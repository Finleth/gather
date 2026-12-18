import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { approvalsKey } from '../_accounts/approvals';
import Admin from '../page';
import { signIn } from '../_accounts/preview';
import Account from '../account/page';
import Join from './page';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace }) }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  mockReplace.mockClear();
});

const button = (name: string) => screen.getByRole('button', { name });

async function register(username: string) {
  const user = userEvent.setup();
  const view = render(<Join />);
  await user.type(screen.getByLabelText('First name'), 'Pat');
  await user.type(screen.getByLabelText('Last name'), 'Lee');
  await user.type(screen.getByLabelText('Email'), 'family@example.com');
  await user.type(screen.getByLabelText('Username'), username);
  await user.type(screen.getByLabelText('Password'), 'sample-password');
  await user.click(button('Create account'));
  return view;
}

it('requires verification before review and lets admins reconsider a decline', async () => {
  const user = userEvent.setup();
  (await register('Pat')).unmount();
  expect(mockReplace).toHaveBeenCalledWith('/account');
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('sample-password');
  const applicant = render(<Account />);
  expect(screen.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(localStorage.getItem(approvalsKey)).toContain('unverified');
  await user.click(button('Resend email'));
  expect(within(applicant.container).getByRole('status')).toHaveTextContent(/resent/i);
  await user.click(button('Preview verification link'));
  expect(screen.getByRole('heading', { name: 'Awaiting approval' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'open sign-in in a new tab' })).toHaveAttribute('href', '/login');
  applicant.unmount();
  signIn('jordan');
  const admin = render(<Admin />);
  await user.click(button('Account approvals'));
  expect(within(admin.container).getByText('Pat Lee')).toBeVisible();
  await user.click(button('Decline Pat Lee'));
  const declined = localStorage.getItem(approvalsKey)!;
  await user.click(button('Declined'));
  await user.click(button('Approve Pat Lee'));
  const approved = localStorage.getItem(approvalsKey)!;
  await user.click(button('People'));
  expect(within(admin.container).getByRole('button', { name: 'Edit Pat Lee' })).toBeVisible();
  admin.unmount();

  // Replay the decision in the applicant's tab.
  localStorage.setItem(approvalsKey, declined);
  signIn('pat');
  render(<Account />);
  expect(screen.getByRole('heading', { name: 'Request declined' })).toBeVisible();
  expect(screen.queryByText('My profile')).toBeNull();
  localStorage.setItem(approvalsKey, approved);
  fireEvent(window, new StorageEvent('storage', { key: approvalsKey }));
  expect(mockReplace).toHaveBeenLastCalledWith('/');
});

it('allows a shared email but rejects usernames differing only by case', async () => {
  (await register('pat')).unmount();
  (await register('lee')).unmount();
  expect(mockReplace).toHaveBeenCalledTimes(2);
  await register('PAT');
  expect(screen.getByRole('alert')).toHaveTextContent(/username.*taken/i);
  expect(mockReplace).toHaveBeenCalledTimes(2);
});

it('refreshes open approvals when a request arrives from another tab', async () => {
  const user = userEvent.setup();
  signIn('jordan');
  render(<Admin />);
  await user.click(button('Account approvals'));
  const request = { id: 'new', name: 'Pat Lee', email: 'pat@example.com', requested: 'Today' };
  localStorage.setItem(approvalsKey, JSON.stringify([request]));
  fireEvent(window, new StorageEvent('storage', { key: approvalsKey }));
  expect(screen.getByText('Pat Lee')).toBeInTheDocument();
});
