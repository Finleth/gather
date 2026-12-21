import { AccountMail } from './account-mail';
import { DeliveryService } from './delivery.service';
import type { DatabaseService } from '../database/database.service';
import { renderAccountEmail, type AccountEmail } from './templates/account-email';

const mockSendMail = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: mockSendMail }) }));

const original = process.env;
beforeEach(() => {
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-only', MAIL_FROM: 'accounts@example.test' };
  for (const kind of ['VERIFY', 'RESET', 'PENDING', 'ACTIVE', 'DECLINED', 'TEAM_JOINED', 'TEAM_LEFT', 'TEAM_REMOVED']) {
    delete process.env[`RESEND_TEMPLATE_${kind}`];
  }
  mockSendMail.mockReset();
});
afterEach(() => {
  process.env = original;
  jest.restoreAllMocks();
});

const verification: AccountEmail = {
  kind: 'verify', actionUrl: 'https://gather.example.test/verify-email#token=verify-token',
};
const cases: { message: AccountEmail; title: string; detail: string; button?: string }[] = [
  { message: verification, title: 'Verify your email', detail: '24 hours', button: 'Verify email' },
  { message: { kind: 'reset', actionUrl: 'https://gather.example.test/reset-password#token=reset-token' },
    title: 'Reset your password', detail: '30 minutes', button: 'Reset password' },
  { message: { kind: 'pending', actionUrl: 'https://gather.example.test/#approvals' },
    title: 'New account request', detail: 'waiting for your review', button: 'Review account requests' },
  { message: { kind: 'active', actionUrl: 'https://gather.example.test/' },
    title: 'Your account is approved', detail: 'Your Gather account has been approved.', button: 'Open Gather' },
  { message: { kind: 'declined' }, title: 'Account request declined', detail: 'Your Gather account request was declined.' },
  { message: { kind: 'team_joined', actionUrl: 'https://gather.example.test/#people' },
    title: 'A member joined a team', detail: 'A volunteer joined a team', button: 'View people' },
  { message: { kind: 'team_left', actionUrl: 'https://gather.example.test/#people' },
    title: 'A member left a team', detail: 'A volunteer left a team', button: 'View people' },
  { message: { kind: 'team_removed', actionUrl: 'https://gather.example.test/#people' },
    title: 'A team membership was removed', detail: 'An admin removed a volunteer', button: 'View people' },
];

it.each(cases)('renders the shared Gather design and plain-text alternative for $message.kind', ({ message, title, detail, button }) => {
  const { subject, html, text } = renderAccountEmail(message);
  expect(subject).toContain('Gather');
  expect(html).toContain('gather<span');
  expect(html).toContain('#e7eee3');
  expect(html).toContain('Made for teams that serve together.');
  expect(html).toContain(title);
  expect(html).toContain(detail);
  expect(text).toContain(detail);
  if ('actionUrl' in message) {
    expect(html).toContain('#345d4b');
    expect(html).toContain(`href="${message.actionUrl}"`);
    expect(html).toContain(`>${button}</a>`);
    expect(html).toContain(message.actionUrl);
    expect(text).toContain(message.actionUrl);
  } else {
    expect(html).not.toContain('href=');
    expect(text).not.toContain('https://');
  }
});

it('escapes dynamic URLs in both HTML link text and attributes', () => {
  const actionUrl = 'https://gather.example.test/verify-email?a=one&b="two"#token=<test>';
  const { html, text } = renderAccountEmail({ kind: 'verify', actionUrl });
  expect(html).toContain('href="https://gather.example.test/verify-email?a=one&amp;b=&quot;two&quot;#token=&lt;test&gt;"');
  expect(html).not.toContain(actionUrl);
  expect(text).toContain(actionUrl);
});

it('reuses a Resend idempotency key on retry and records the successful attempt', async () => {
  const fetch = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    .mockResolvedValueOnce(Response.json({ id: 'accepted' }));
  const set = jest.fn().mockReturnValue({ where: jest.fn() });
  const database = { db: { update: () => ({ set }) } } as unknown as DatabaseService;
  const to = 'member@example.test';
  await new DeliveryService(database, new AccountMail()).deliver({ to, message: verification, id: 'delivery-id' });
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-only');
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('delivery-id');
    expect(JSON.parse(String(init?.body))).toEqual({ to, ...renderAccountEmail(verification), from: 'Gather <accounts@example.test>' });
  }
  expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'sent', attempts: 2 }));
});

it.each(cases)('can send the published Resend template for $message.kind with only its variables', async ({ message }) => {
  process.env[`RESEND_TEMPLATE_${message.kind.toUpperCase()}`] = `gather-${message.kind}`;
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ id: 'accepted' }));
  await new AccountMail().send('member@example.test', message, 'delivery-id');
  const init = fetch.mock.calls[0][1];
  expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('delivery-id');
  expect(JSON.parse(String(init?.body))).toEqual({
    from: 'Gather <accounts@example.test>', to: 'member@example.test',
    template: { id: `gather-${message.kind}`, variables: 'actionUrl' in message ? { ACTION_URL: message.actionUrl } : {} },
  });
});

it('uses code templates for email kinds without a configured Resend template', async () => {
  process.env.RESEND_TEMPLATE_RESET = 'custom-reset';
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ id: 'accepted' }));
  await new AccountMail().send('member@example.test', verification, 'delivery-id');
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
    from: 'Gather <accounts@example.test>', to: 'member@example.test', ...renderAccountEmail(verification),
  });
});

it.each(['RESEND_API_KEY', 'MAIL_FROM'])('requires %s before serving production traffic', key => {
  delete process.env[key];
  expect(() => new AccountMail()).toThrow(/Resend/);
});

it('keeps local mail off Resend even with provider credentials present', async () => {
  process.env.NODE_ENV = 'development';
  process.env.RESEND_TEMPLATE_VERIFY = 'custom-verification';
  const fetch = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected network call'));
  await new AccountMail().send('local@example.test', verification, 'local-id');
  expect(mockSendMail).toHaveBeenCalledWith({
    from: 'Gather <accounts@gather.test>', to: 'local@example.test', ...renderAccountEmail(verification),
  });
  expect(fetch).not.toHaveBeenCalled();
});
