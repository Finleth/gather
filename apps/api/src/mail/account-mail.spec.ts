import { AccountMail } from './account-mail';
import { DeliveryService } from './delivery.service';
import type { DatabaseService } from '../database/database.service';

const mockSendMail = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: mockSendMail }) }));

const original = process.env;
beforeEach(() => {
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-only', MAIL_FROM: 'accounts@example.test' };
});
afterEach(() => {
  process.env = original;
  jest.restoreAllMocks();
});

it('reuses a Resend idempotency key on retry and records the successful attempt', async () => {
  const fetch = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    .mockResolvedValueOnce(Response.json({ id: 'accepted' }));
  const set = jest.fn().mockReturnValue({ where: jest.fn() });
  const database = { db: { update: () => ({ set }) } } as unknown as DatabaseService;
  const message = { to: 'member@example.test', subject: 'Verify', text: 'Confirm your email' };
  await new DeliveryService(database, new AccountMail()).deliver({ ...message, id: 'delivery-id' });
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-only');
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('delivery-id');
    expect(JSON.parse(String(init?.body))).toEqual({ ...message, from: 'Gather <accounts@example.test>' });
  }
  expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'sent', attempts: 2 }));
});

it.each(['RESEND_API_KEY', 'MAIL_FROM'])('requires %s before serving production traffic', key => {
  delete process.env[key];
  expect(() => new AccountMail()).toThrow(/Resend/);
});

it('keeps local mail off Resend even with provider credentials present', async () => {
  process.env.NODE_ENV = 'development';
  const fetch = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected network call'));
  await new AccountMail().send('local@example.test', 'Local', 'Test message', 'local-id');
  expect(mockSendMail).toHaveBeenCalledWith({
    from: 'Gather <accounts@gather.test>', to: 'local@example.test', subject: 'Local', text: 'Test message',
  });
  expect(fetch).not.toHaveBeenCalled();
});
