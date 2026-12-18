import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as request from 'supertest';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { GoogleOAuth, type GoogleIdentity } from '../src/auth/google-oauth';
import { AccountMail } from '../src/mail/account-mail';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { auditLog } from '../src/database/schema';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const owner = { username: 'admin', password: 'initial-password', firstName: 'Pat', lastName: 'Lee', email: 'shared@gmail.com' };
const identities: Record<string, GoogleIdentity> = {
  volunteer: { sub: 'volunteer-google-sub', email: owner.email, firstName: 'Jo', lastName: 'Lee', emailVerified: true },
  admin: { sub: 'admin-google-sub', email: 'other@gmail.com', firstName: 'Pat', lastName: 'Lee', emailVerified: true },
  incomplete: { sub: 'missing-name-sub', email: 'new@gmail.com', firstName: 'Jan', lastName: '', emailVerified: true },
  outside: { sub: 'outside-sub', email: 'new@example.test', firstName: 'Jan', lastName: 'Lee', emailVerified: false },
};
const send = jest.fn().mockResolvedValue(undefined);
const exchange = jest.fn(async (code: string) => {
  if (!identities[code]) throw Error('Invalid Google code');
  return identities[code];
});

describe('Google account integration', () => {
  let app: INestApplication;
  const original = process.env;
  const database = `gather_test_google_${randomUUID().replaceAll('-', '')}`;
  const pool = new Pool({ connectionString: databaseUrl() });
  let created = false;
  let inviteToken: string;
  let admin: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    const url = new URL(databaseUrl());
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${database}"`);
    created = true;
    url.pathname = '/' + database;
    process.env = { ...original, DATABASE_URL: url.href, WEB_ORIGIN: origin, AUTH_SECRET: randomUUID(),
      GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AccountMail).useValue({ send }).compile();
    app = module.createNestApplication();
    await app.init();
    jest.spyOn(app.get(GoogleOAuth), 'exchange').mockImplementation(exchange);
    const { db } = app.get(DatabaseService);
    await migrate(db, { migrationsFolder: './drizzle' });
    await bootstrapAdmin(db, owner);
    admin = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').set(headers).send({ username: owner.username, password: owner.password }).expect(200);
    inviteToken = (await admin.post('/api/admin/registration-link/rotate').set(headers).expect(201)).body.inviteToken;
  }, 20000);

  afterAll(async () => {
    await app?.close();
    process.env = original;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${database}"`);
    await pool.end();
  });

  function browser() { return request.agent(app.getHttpServer()); }
  async function start(client: ReturnType<typeof browser>, body: Record<string, string>, protectedFlow = false) {
    const path = protectedFlow ? '/api/me/google/start' : '/api/auth/google/start';
    const response = await client.post(path).set(headers).send(body).expect(200);
    const url = new URL(response.body.url);
    expect(url.origin).toBe('https://accounts.google.com');
    return url.searchParams.get('state')!;
  }
  function callback(client: ReturnType<typeof browser>, state: string, code: string) {
    return client.get('/api/auth/google/callback').query({ state, code }).expect(303);
  }
  function outcome(response: request.Response) {
    return new URLSearchParams(new URL(response.headers.location, origin).hash.slice(1)).get('result');
  }

  it('requires browser-bound state and an invitation, never merges by email, and respects approval', async () => {
    const applicant = browser();
    await applicant.post('/api/auth/google/start').send({ intent: 'login' }).expect(403);
    const state = await start(applicant, { intent: 'login' });
    exchange.mockClear();
    expect(outcome(await callback(browser(), state, 'volunteer'))).toBe('failed');
    expect(exchange).not.toHaveBeenCalled();
    expect(outcome(await callback(applicant, state, 'volunteer'))).toBe('unlinked');
    await applicant.get('/api/me').expect(401);
    await applicant.post('/api/auth/google/start').set(headers)
      .send({ intent: 'signup', inviteToken: 'g'.repeat(43) }).expect(403);
    const staleInvite = await start(applicant, { intent: 'signup', inviteToken });
    inviteToken = (await admin.post('/api/admin/registration-link/rotate').set(headers).expect(201)).body.inviteToken;
    expect(outcome(await callback(applicant, staleInvite, 'volunteer'))).toBe('invite');
    const valid = await start(applicant, { intent: 'signup', inviteToken });
    expect(outcome(await callback(applicant, valid, 'volunteer'))).toBe('account');
    await applicant.get('/api/me').expect(200, { status: 'pending' });
    await applicant.get('/api/settings').expect(403);
    const { items } = (await admin.get('/api/admin/approvals').expect(200)).body;
    expect(items).toEqual([expect.objectContaining({ email: owner.email, firstName: 'Jo' })]);
    expect(send.mock.calls.some(([, message]) => message.kind === 'pending')).toBe(true);
    await admin.post(`/api/admin/approvals/${items[0].id}/approve`).set(headers).expect(200);
    const member = (await applicant.get('/api/me').expect(200)).body;
    expect(member).toMatchObject({ id: items[0].id, username: null, googleLinked: true, isAdmin: false });
    expect(member.googleSub).toBeUndefined();
    const other = browser();
    expect(outcome(await callback(other, await start(other, { intent: 'login' }), 'volunteer'))).toBe('active');
    expect((await other.get('/api/me')).body.id).toBe(member.id);
    const setAccess = (status: 'active' | 'suspended', expectedRevision: number) =>
      admin.patch(`/api/admin/users/${member.id}/access`).set(headers).send({ status, isAdmin: false, expectedRevision }).expect(200);
    const { body: blocked } = await setAccess('suspended', member.revision);
    await applicant.get('/api/me').expect(401);
    await other.get('/api/me').expect(401);
    await other.post('/api/auth/refresh').set(headers).expect(401);
    const suspended = browser();
    expect(outcome(await callback(suspended, await start(suspended, { intent: 'login' }), 'volunteer'))).toBe('failed');
    await suspended.get('/api/me').expect(401);
    await setAccess('active', blocked.revision);
    await other.get('/api/me').expect(401);
    await other.post('/api/auth/refresh').set(headers).expect(401);
    expect(outcome(await callback(suspended, await start(suspended, { intent: 'login' }), 'volunteer'))).toBe('active');
  }, 20000);

  it('requires password reauthentication and prevents linking an already-owned Google identity', async () => {
    await admin.post('/api/me/google/start').set(headers).send({ intent: 'link', currentPassword: 'wrong' }).expect(400);
    const link = () => start(admin, { intent: 'link', currentPassword: owner.password }, true);
    const stale = await link();
    await admin.post('/api/auth/login').set(headers).send({ username: owner.username, password: owner.password }).expect(200);
    expect(outcome(await callback(admin, stale, 'admin'))).toBe('failed');
    expect((await admin.get('/api/me').expect(200)).body.googleLinked).toBe(false);
    expect(outcome(await callback(admin, await link(), 'volunteer'))).toBe('taken');
    expect(outcome(await callback(admin, await link(), 'admin'))).toBe('linked');
    const account = (await admin.get('/api/me').expect(200)).body;
    expect(account).toMatchObject({ username: owner.username, email: owner.email, googleLinked: true });
    const fresh = browser();
    expect(outcome(await callback(fresh, await start(fresh, { intent: 'login' }), 'admin'))).toBe('active');
    expect((await fresh.get('/api/me')).body.id).toBe(account.id);
    const { db } = app.get(DatabaseService);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'google.link'))).toHaveLength(1);
    const cancelled = browser();
    const state = await start(cancelled, { intent: 'login' });
    const response = await cancelled.get('/api/auth/google/callback').query({ state, error: 'access_denied' }).expect(303);
    expect(outcome(response)).toBe('cancelled');
    expect(outcome(await callback(cancelled, state, 'admin'))).toBe('failed');
    await cancelled.get('/api/me').expect(401);
  }, 20000);

  it('requires recent Google reauthentication to add a password and retains the current session', async () => {
    const volunteer = browser();
    await callback(volunteer, await start(volunteer, { intent: 'login' }), 'volunteer');
    const add = (username: string) => volunteer.post('/api/me/link-password').set(headers).send({ username, newPassword: 'new-password' });
    await add('volunteer').expect(403);
    const reauth = () => start(volunteer, { intent: 'password' }, true);
    expect(outcome(await callback(volunteer, await reauth(), 'admin'))).toBe('failed');
    await add('volunteer').expect(403);
    expect(outcome(await callback(volunteer, await reauth(), 'volunteer'))).toBe('password');
    await add('ADMIN').expect(409);
    await add('volunteer').expect(204);
    const member = (await volunteer.get('/api/me').expect(200)).body;
    expect(member).toMatchObject({ username: 'volunteer', googleLinked: true });
    const other = browser();
    const login = await other.post('/api/auth/login').set(headers).send({ username: 'VOLUNTEER', password: 'new-password' }).expect(200);
    expect(login.body.id).toBe(member.id);
    await add('something-else').expect(403);
  }, 20000);

  it('asks for missing names, rechecks rotated invitations, and separately verifies third-party email', async () => {
    const applicant = browser();
    const signup = () => start(applicant, { intent: 'signup', inviteToken });
    expect(outcome(await callback(applicant, await signup(), 'incomplete'))).toBe('profile');
    await applicant.get('/api/auth/google/profile').expect(200, { firstName: 'Jan', lastName: '', email: 'new@gmail.com' });
    await applicant.get('/api/me').expect(401);
    const complete = () => applicant.post('/api/auth/google/register').set(headers).send({ firstName: 'Jan', lastName: 'Lee' });
    inviteToken = (await admin.post('/api/admin/registration-link/rotate').set(headers).expect(201)).body.inviteToken;
    await complete().expect(403);
    expect(outcome(await callback(applicant, await signup(), 'incomplete'))).toBe('profile');
    await complete().expect(201, { status: 'pending' });
    await applicant.get('/api/me').expect(200, { status: 'pending' });
    const outside = browser();
    expect(outcome(await callback(outside, await start(outside, { intent: 'signup', inviteToken }), 'outside'))).toBe('account');
    await outside.get('/api/me').expect(200, { status: 'unverified' });
    expect(send.mock.calls.at(-1)?.[1].kind).toBe('verify');
  }, 20000);
});
