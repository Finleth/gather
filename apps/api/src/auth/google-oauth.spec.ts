import { generateKeyPairSync } from 'node:crypto';
import { sign, type SignOptions } from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { GoogleOAuth } from './google-oauth';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const clientId = 'test.apps.googleusercontent.com';
const claims = {
  sub: 'google-user', email: 'person@gmail.com', email_verified: true,
  given_name: 'Jo', family_name: 'Lee', nonce: 'nonce',
};
const original = process.env;
const fetchMock = jest.fn();
const originalFetch = global.fetch;

beforeEach(() => {
  process.env = { ...original, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: 'test-secret',
    WEB_ORIGIN: 'https://gather.example.test', AUTH_SECRET: 'test-signing-secret' };
  global.fetch = fetchMock.mockReset();
});
afterEach(() => { process.env = original; global.fetch = originalFetch; });

function respond(overrides: Record<string, unknown> = {}, options: SignOptions = {}) {
  const idToken = sign({ ...claims, ...overrides }, privateKey, {
    algorithm: 'RS256', keyid: 'test-key', issuer: 'https://accounts.google.com', audience: clientId, expiresIn: '5m', ...options,
  });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id_token: idToken }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ keys: [
      { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' },
    ] }) });
}

it('creates a browser-bound, expiring authorization request with state, nonce and PKCE', () => {
  const oauth = new GoogleOAuth();
  const cookie = jest.fn();
  const url = new URL(oauth.start({ cookie, clearCookie: jest.fn() } as unknown as Response, { intent: 'login' }));
  expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: clientId,
    redirect_uri: 'https://gather.example.test/api/auth/google/callback', response_type: 'code',
    scope: 'openid email profile', code_challenge_method: 'S256', prompt: 'select_account' });
  const [name, value, options] = cookie.mock.calls[0];
  expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600000 });
  const req = { headers: { cookie: `${name}=${value}` } } as Request;
  const flow = oauth.readFlow(req);
  expect(flow).toMatchObject({ intent: 'login', state: url.searchParams.get('state'), nonce: url.searchParams.get('nonce') });
  expect(flow?.verifier).not.toBe(url.searchParams.get('code_challenge'));
  expect(oauth.readFlow({ headers: { cookie: `${name}=${value}tampered` } } as Request)).toBeNull();
});

it('exchanges the code with its PKCE verifier and validates Google claims against the signing key', async () => {
  respond();
  const oauth = new GoogleOAuth();
  await expect(oauth.exchange('code', 'verifier', 'nonce')).resolves.toEqual({
    sub: claims.sub, firstName: 'Jo', lastName: 'Lee', email: claims.email, emailVerified: true,
  });
  expect(fetchMock.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token');
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({
    code: 'code', code_verifier: 'verifier', client_id: clientId, client_secret: 'test-secret',
    redirect_uri: 'https://gather.example.test/api/auth/google/callback', grant_type: 'authorization_code',
  });
});

it.each([{ nonce: 'different' }, { sub: '' }, { azp: 'other-client' }])('rejects invalid claims %p', async overrides => {
  respond(overrides);
  await expect(new GoogleOAuth().exchange('code', 'verifier', 'nonce')).rejects.toThrow();
});

it('requires independent mailbox verification for a non-Google-hosted address', async () => {
  respond({ email: 'person@example.test' });
  await expect(new GoogleOAuth().exchange('code', 'verifier', 'nonce')).resolves.toMatchObject({ emailVerified: false });
});

it.each<SignOptions>([
  { issuer: 'https://not-google.example.test' }, { audience: 'another-client' }, { expiresIn: '-1s' },
  { keyid: 'unknown-key' },
])('rejects an invalid token signature context %p', async options => {
  respond({}, options);
  await expect(new GoogleOAuth().exchange('code', 'verifier', 'nonce')).rejects.toThrow();
});

it('requires both server-side Google credentials before beginning a flow', () => {
  delete process.env.GOOGLE_CLIENT_SECRET;
  const oauth = new GoogleOAuth();
  expect(() => oauth.start({} as Response, { intent: 'login' })).toThrow('Google sign-in is unavailable');
});
