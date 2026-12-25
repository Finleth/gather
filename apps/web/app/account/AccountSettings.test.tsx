import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signIn } from '../_accounts/preview';
import Account from './page';

jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn() }) }));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
  signIn('alex');
});

const button = (name: string) => screen.getByRole('button', { name });

it.each([false, true])('expands from the password row height unless reduced motion is enabled (%s)', async reduced => {
  const user = userEvent.setup();
  render(<Account />);
  await user.click(button('Sign-in & security'));
  const change = button('Change password');
  const row = change.parentElement!;
  const animate = jest.fn();
  row.animate = animate;
  const bounds = row.getBoundingClientRect();
  jest.spyOn(row, 'getBoundingClientRect')
    .mockReturnValueOnce({ ...bounds, height: 85.5 })
    .mockReturnValue({ ...bounds, height: 460.5 });
  const focus = jest.spyOn(HTMLInputElement.prototype, 'focus');
  const original = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: reduced });
  try {
    await user.click(change);
    expect(screen.getByLabelText('Current password')).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    if (reduced) expect(animate).not.toHaveBeenCalled();
    else expect(animate).toHaveBeenCalledWith([
      expect.objectContaining({ height: '85.5px' }),
      expect.objectContaining({ height: '460.5px' }),
    ], expect.objectContaining({ duration: expect.any(Number) }));
  } finally {
    focus.mockRestore();
    window.matchMedia = original;
  }
});

it('uses one labeled edit action and keeps the same fields mounted when editing and saving', async () => {
  const user = userEvent.setup();
  const page = render(<Account />);
  const profile = within(screen.getByRole('region', { name: 'My profile' }));
  expect(profile.getAllByRole('button')).toHaveLength(1);
  const edit = button('Edit profile');
  expect(edit).toHaveTextContent("Edit profile");
  expect(edit.querySelector('svg')).toBeInTheDocument();
  const fields = profile.getAllByRole('textbox');
  expect(fields).toHaveLength(3);
  fields.forEach(field => expect(field).toHaveAttribute('readonly'));
  await user.click(edit);
  fields.forEach((field, index) => {
    expect(profile.getAllByRole('textbox')[index]).toBe(field);
    expect(field).not.toHaveAttribute('readonly');
  });
  expect(profile.getAllByRole('button')).toHaveLength(2);
  const firstName = profile.getByLabelText('First name');
  const lastName = profile.getByLabelText('Last name');
  const phone = profile.getByLabelText('Phone');
  expect(firstName).toHaveFocus();
  expect(firstName).toHaveValue('Alex');
  expect(lastName).toHaveValue('Morgan');
  await user.click(button('Sign-in & security'));
  const security = within(screen.getByRole('region', { name: 'Sign-in details' }));
  expect(security.getByText('alex')).toBeVisible();
  expect(security.getByText('alex@example.com')).toBeVisible();
  expect(security.getByRole('button', { name: 'Change password' })).toBeVisible();
  await user.click(button('Personal details'));
  await user.type(firstName, 'andra');
  await user.type(phone, '555-0101');
  await user.clear(lastName);
  await user.type(lastName, '   ');
  await user.click(button('Save changes'));
  expect(lastName).toBeInvalid();
  expect(firstName).toHaveValue('Alexandra');
  await user.clear(lastName);
  await user.type(lastName, ' Lee {Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('Profile updated.');
  expect(button('Edit profile')).toHaveFocus();
  fields.forEach(field => {
    expect(field).toBeVisible();
    expect(field).toHaveAttribute('readonly');
  });
  page.unmount();
  render(<Account />);
  expect(screen.getByDisplayValue('Alexandra')).toBeVisible();
  expect(screen.getByDisplayValue('Lee')).toBeVisible();
  expect(screen.getByDisplayValue('555-0101')).toBeVisible();
  await user.click(button('Edit profile'));
  await user.clear(screen.getByLabelText('Phone'));
  await user.click(button('Save changes'));
  expect(screen.getByPlaceholderText('Not provided')).toBeVisible();
});

it.each(['Cancel', 'Escape'])('discards the whole draft with %s', async action => {
  const user = userEvent.setup();
  render(<Account />);
  await user.click(button('Edit profile'));
  await user.type(screen.getByLabelText('First name'), 'andra');
  await user.type(screen.getByLabelText('Phone'), '555-0101');
  if (action === 'Cancel') await user.click(button('Cancel'));
  else await user.keyboard('{Escape}');
  expect(button('Edit profile')).toHaveFocus();
  expect(screen.getByDisplayValue('Alex')).toBeVisible();
  expect(screen.getByPlaceholderText('Not provided')).toBeVisible();
});
