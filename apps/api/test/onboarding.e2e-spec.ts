import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { AccountMail } from '../src/mail/account-mail';
import { DatabaseService } from '../src/database/database.service';
import { hash } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { users, accountTokens } from '../src/database/schema';
import { stageInbox } from '../src/notifications/delivery-plan';
import { databaseUrl } from '../src/database/database-url';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const admin = { username: 'Admin', password: 'test-only-password', firstName: 'Kai',
  lastName: 'Smith', email: 'shared@example.test' };
const member = { ...admin, firstName: 'Jo', username: 'volunteer' };

describe('Account onboarding with independent cookie jars', () => {
  let app: INestApplication;
  const database = `gather_test_${randomUUID().replaceAll('-', '')}`;
  let created = false;
  const original = process.env.DATABASE_URL;
  const pool = new Pool({ connectionString: databaseUrl() });
  const send = jest.fn<Promise<void>, Parameters<AccountMail['send']>>().mockResolvedValue(undefined);

  function lastLink(kind: 'verify' | 'reset') {
    const message = send.mock.calls.at(-1)![1];
    if (message.kind !== kind) throw Error(`Expected ${kind} email`);
    const path = kind === 'verify' ? 'verify-email' : 'reset-password';
    expect(message.actionUrl).toMatch(new RegExp(`^${origin}/${path}#token=[\\w-]+$`));
    return new URLSearchParams(new URL(message.actionUrl).hash.slice(1)).get('token')!;
  }

  async function start() {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AccountMail).useValue({ send }).compile();
    app = module.createNestApplication();
    await app.init();
  }

  beforeAll(async () => {
    const url = new URL(databaseUrl());
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${database}"`);
    created = true;
    url.pathname = '/' + database;
    process.env.DATABASE_URL = url.href;
    process.env.WEB_ORIGIN = origin;
    process.env.AUTH_SECRET = randomUUID();
    await start();
  });

  it('halts the migration when legacy users need reconciliation', async () => {
    const client = await app.get(DatabaseService).db.$client.connect();
    try {
      await client.query('BEGIN');
      await client.query(readFileSync('drizzle/0000_users.sql', 'utf8'));
      await client.query("INSERT INTO users (name, email) VALUES ('Legacy User', 'legacy@example.test')");
      await client.query('SAVEPOINT legacy');
      await expect(client.query(readFileSync('drizzle/0001_identity.sql', 'utf8')))
        .rejects.toThrow(/Reconcile legacy users/);
      await client.query('ROLLBACK TO SAVEPOINT legacy');
      expect((await client.query('SELECT name FROM users')).rows).toEqual([{ name: 'Legacy User' }]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  afterAll(async () => {
    await app?.close();
    if (original) process.env.DATABASE_URL = original;
    else delete process.env.DATABASE_URL;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${database}"`);
    await pool.end();
  });

  it('serializes initial setup, then gates access on verification and admin approval', async () => {
    const { db } = app.get(DatabaseService);
    await migrate(db, { migrationsFolder: './drizzle' });
    const attempts = await Promise.allSettled([bootstrapAdmin(db, admin), bootstrapAdmin(db, { ...admin, username: 'another' })]);
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const [owner] = await db.query.users.findMany();
    expect(owner.passwordHash).toMatch(/^\$argon2id\$/);

    const staff = request.agent(app.getHttpServer());
    const applicant = request.agent(app.getHttpServer());
    const login = { username: owner.username!.toUpperCase(), password: admin.password };
    await staff.post('/api/auth/login').send(login).expect(403);
    await staff.post('/api/auth/login').set(headers).send({ ...login, password: 'wrong' }).expect(401);
    const signedIn = await staff.post('/api/auth/login').set(headers).send(login).expect(200);
    expect(signedIn.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringMatching(/HttpOnly/)]));
    const rotate = async () => (await staff.post('/api/admin/registration-link/rotate').set(headers).expect(201)).body.inviteToken;
    const old = await rotate();
    const inviteToken = await rotate();
    const register = (token: string, username = member.username) => applicant.post('/api/auth/register')
      .set(headers).send({ ...member, username, inviteToken: token });
    await applicant.post('/api/auth/register').set(headers)
      .send({ ...member, inviteToken, isAdmin: true }).expect(400);
    await register(old).expect(403);
    await register(inviteToken, owner.username!.toUpperCase()).expect(409);
    send.mockRejectedValueOnce(Error('SMTP offline')).mockRejectedValueOnce(Error('SMTP offline'));
    const signup = await register(inviteToken).expect(201);
    expect(await db.query.emailDeliveries.findFirst()).toMatchObject({ status: 'failed', attempts: 2 });
    await applicant.get('/api/settings').expect(403);
    await applicant.get('/api/me').expect(200, { status: 'unverified' });
    await staff.get('/api/admin/approvals').expect(200, { items: [] });
    const token = () => lastLink('verify');
    const verify = (value: string) => applicant.post('/api/auth/verify-email').set(headers).send({ token: value });
    const originalToken = token();
    const resend = () => applicant.post('/api/auth/resend-verification').set(headers).expect(204);
    await resend();
    await verify(originalToken).expect(400);
    await db.update(accountTokens).set({ expiresAt: new Date(0) });
    await verify(token()).expect(400);
    await resend();
    const latest = token();
    await verify(latest).expect(200);
    expect(send.mock.calls.at(-1)![1]).toEqual({ kind: 'pending', actionUrl: `${origin}/#approvals` });
    await verify(latest).expect(400);
    await applicant.get('/api/me').expect(200, { status: 'pending' });
    await applicant.get('/api/settings').expect(403);
    const { items } = (await staff.get('/api/admin/approvals').expect(200)).body;
    expect(items).toEqual([{ id: expect.any(String), firstName: 'Jo', lastName: 'Smith', email: member.email }]);
    const inbox = '/api/notifications';
    await request(app.getHttpServer()).get(inbox).expect(401);
    await applicant.get(inbox).expect(403);
    const review = (await staff.get(inbox).expect(200)).body.items;
    expect(review).toEqual([expect.objectContaining({
      title: 'New member request', body: expect.stringContaining('Jo Smith'), read: false, target: 'approvals',
    })]);
    expect(JSON.stringify(review)).not.toContain(member.email);
    await db.$client.query(`
      update notification_templates set title = 'Review {firstName}', body = 'Please welcome {firstName} {lastName}.'
      where kind = 'pending'
    `);
    expect((await staff.get(inbox).expect(200)).body.items).toEqual([{
      ...review[0], title: 'Review Jo', body: 'Please welcome Jo Smith.',
    }]);
    const decide = (action: string) => staff.post(`/api/admin/approvals/${items[0].id}/${action}`).set(headers);
    await decide('decline').expect(200);
    expect((await staff.get(inbox).expect(200)).body.items).toEqual([]);
    expect(send.mock.calls.at(-1)![1]).toEqual({ kind: 'declined' });
    await applicant.get('/api/me').expect(200, { status: 'declined' });
    await applicant.get('/api/settings').expect(403);
    await decide('approve').expect(200);
    expect(send.mock.calls.at(-1)![1]).toEqual({ kind: 'active', actionUrl: `${origin}/` });
    await decide('approve').expect(409);
    await applicant.get('/api/settings').expect(200, { timezone: 'America/Los_Angeles' });
    await applicant.get('/api/admin/approvals').expect(403);
    const notices = (await applicant.get(inbox).expect(200)).body.items;
    expect(notices).toEqual([expect.objectContaining({ title: 'Account approved', read: false })]);
    const [welcome] = notices;
    expect(Date.parse(welcome.expiresAt) - Date.parse(welcome.visibleAt)).toBe(7 * 86400000);
    const path = inbox + '/' + welcome.id;
    await staff.post(path + '/dismiss').set(headers).expect(404);
    await applicant.post(path + '/read').expect(403);
    await applicant.post(path + '/read').set(headers).expect(204);
    expect((await applicant.get(inbox)).body.items[0].read).toBe(true);
    await applicant.post(path + '/dismiss').set(headers).expect(204);
    expect((await applicant.get(inbox)).body.items).toEqual([]);
    const refreshed = await applicant.post('/api/auth/refresh').set(headers).expect(200);
    const cookieHeader = (response: request.Response) =>
      (response.headers['set-cookie'] as unknown as string[]).map(c => c.split(';')[0]).join('; ');
    await request(app.getHttpServer()).post('/api/auth/refresh').set(headers)
      .set('Cookie', cookieHeader(signup)).expect(401);
    expect((await db.query.auditLog.findMany()).map(row => row.action)).toEqual(expect.arrayContaining([
      'admin.bootstrap', 'invite.rotate', 'register', 'verify', 'decline', 'approve',
    ]));
    expect(await db.query.notifications.findMany()).toHaveLength(2);
    const cookies = cookieHeader(refreshed);
    await app.close();
    await start();
    const client = request(app.getHttpServer());
    await client.get('/api/me').set('Cookie', cookies).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ status: 'active', isAdmin: false });
      expect(body.passwordHash).toBeUndefined();
    });
    await client.post('/api/auth/logout').set(headers).set('Cookie', cookies).expect(204);
    await client.get('/api/me').set('Cookie', cookies).expect(401);
  }, 20000);

  it('limits timed messages and read-all to the recipient’s current visibility window', async () => {
    const { db } = app.get(DatabaseService);
    await migrate(db, { migrationsFolder: './drizzle' });
    const [user] = await db.insert(users).values({
      username: 'inbox', passwordHash: await hash(admin.password), firstName: 'Inbox', lastName: 'Test',
      email: 'inbox@example.test', status: 'active', emailVerifiedAt: new Date(),
    }).returning();
    const viewer = request.agent(app.getHttpServer());
    await viewer.post('/api/auth/login').set(headers).send({ username: 'inbox', password: admin.password }).expect(200);
    const now = Date.now();
    const timed = (key: string, start: number, end: number) => ({
      userId: user.id, relatedEntityId: randomUUID(), dedupeKey: key, kind: 'message' as const,
      content: { title: key, body: 'System message' },
      visibleAt: new Date(now + start), expiresAt: new Date(now + end),
    });
    const current = timed('current', -60000, 60000);
    await db.transaction(tx => stageInbox(tx, [
      current, current, timed('expired', -120000, -60000), timed('future', 60000, 120000),
    ]));
    const inbox = '/api/notifications';
    expect((await viewer.get(inbox).expect(200)).body.items).toEqual([
      expect.objectContaining({ title: 'current', expiresAt: current.expiresAt.toISOString() }),
    ]);
    await viewer.post(inbox + '/read-all').set(headers).expect(204);
    const rows = await db.query.notifications.findMany({ where: (row, { eq }) => eq(row.userId, user.id) });
    expect(rows).toHaveLength(3);
    expect(rows.filter(row => row.readAt).map(row => row.dedupeKey)).toEqual(['current']);
    for (const row of rows.filter(row => !row.readAt)) {
      await viewer.post(inbox + '/' + row.id + '/dismiss').set(headers).expect(404);
    }
  });

  it('saves profile edits and revokes only other sessions on password change, then all on reset', async () => {
    const { db } = app.get(DatabaseService);
    await migrate(db, { migrationsFolder: './drizzle' });
    const password = 'initial-password';
    const [owner] = await db.insert(users).values({
      username: 'Pat', passwordHash: await hash(password), firstName: 'Pat', lastName: 'Test',
      email: 'shared@example.test', status: 'active', emailVerifiedAt: new Date(),
    }).returning();
    const here = request.agent(app.getHttpServer());
    const there = request.agent(app.getHttpServer());
    const login = (client: typeof here, value: string) =>
      client.post('/api/auth/login').set(headers).send({ username: 'pat', password: value });
    const signedIn = await login(here, password).expect(200);
    await login(there, password).expect(200);
    const profile = { firstName: 'Patricia', lastName: 'Test', phone: '123', expectedRevision: signedIn.body.revision };
    await here.patch('/api/me').set(headers).send({ ...profile, isAdmin: true }).expect(400);
    await here.patch('/api/me').set(headers).send(profile).expect(200);
    await there.patch('/api/me').set(headers).send(profile).expect(409);
    expect((await there.get('/api/me')).body.firstName).toBe('Patricia');

    const change = (currentPassword: string) => here.post('/api/me/password').set(headers)
      .send({ currentPassword, newPassword: 'changed-password' });
    await change('incorrect').expect(400);
    await there.get('/api/me').expect(200);
    await change(password).expect(204);
    await here.get('/api/me').expect(200);
    await there.get('/api/me').expect(401);
    await there.post('/api/auth/refresh').set(headers).expect(401);
    await login(there, password).expect(401);
    await login(there, 'changed-password').expect(200);

    const forgot = (username: string) => here.post('/api/auth/forgot-password').set(headers)
      .send({ username }).expect(202);
    send.mockClear();
    const unknown = await forgot('missing');
    expect(send).not.toHaveBeenCalled();
    expect((await forgot('PAT')).body).toEqual(unknown.body);
    expect(send.mock.calls[0][0]).toBe(owner.email);
    const token = () => lastLink('reset');
    const reset = (value: string) => there.post('/api/auth/reset-password').set(headers)
      .send({ token: value, newPassword: 'recovered-password' });
    const old = token();
    await forgot('pat');
    await reset(old).expect(400);
    await db.update(accountTokens).set({ expiresAt: new Date(0) }).where(eq(accountTokens.userId, owner.id));
    await reset(token()).expect(400);
    await here.get('/api/me').expect(200);
    await forgot('pat');
    const fresh = token();
    const attempts = await Promise.all([reset(fresh), reset(fresh)]);
    expect(attempts.map(r => r.status).sort()).toEqual([204, 400]);
    await here.get('/api/me').expect(401);
    await there.get('/api/me').expect(401);
    await login(here, 'changed-password').expect(401);
    await login(here, 'recovered-password').expect(200);
  }, 20000);

  it('blocks foreign origins and throttles repeated invalid requests', async () => {
    const client = request(app.getHttpServer());
    const endpoint = '/api/auth/verify-email';
    await client.post(endpoint).set({ ...headers, Origin: 'https://other.example' }).send({}).expect(403);
    for (let i = 0; i < 20; i++) {
      await client.post(endpoint).set(headers).send({}).expect(400);
    }
    await client.post(endpoint).set(headers).send({}).expect(429);
  });
});
