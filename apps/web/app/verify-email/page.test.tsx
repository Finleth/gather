import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VerifyEmail from './VerifyEmail';

const previous = global.fetch;
afterEach(() => {
  global.fetch = previous;
  window.history.replaceState(null, '', '/');
});

it('confirms a Mailpit link only on request and removes its token from the address bar', async () => {
  const token = 'x'.repeat(43);
  window.history.replaceState(null, '', '/verify-email#token=' + token);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'pending' }) });
  render(<VerifyEmail />);
  expect(fetch).not.toHaveBeenCalled();
  expect(window.location.hash).toBe('');
  await userEvent.click(screen.getByRole('button', { name: 'Verify email' }));
  expect(fetch).toHaveBeenCalledWith('/api/auth/verify-email', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ token }),
    headers: expect.objectContaining({ 'X-Gather-Request': '1' }),
  }));
  expect(await screen.findByText(/waiting for admin approval/i)).toBeInTheDocument();
});

it('rejects malformed links without making an API request', async () => {
  global.fetch = jest.fn();
  window.history.replaceState(null, '', '/verify-email#token=bad');
  render(<VerifyEmail />);
  expect(await screen.findByRole('alert')).toHaveTextContent(/invalid/i);
  expect(fetch).not.toHaveBeenCalled();
});
