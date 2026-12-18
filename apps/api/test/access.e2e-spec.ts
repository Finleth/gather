import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { and, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { accountTokens, auditLog, users } from '../src/database/schema';
import { digest, secretToken } from '../src/auth/tokens';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const password = 'test-access-password';
const profile = { firstName: 'Test', lastName: 'Member', email: 'shared@example.test' };

describe('Administrative account access', () => {
  let app: INestApplication;
  const database = `gather_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(databaseUrl());
  const pool = new Pool({ connectionString: url.href });
  const originalUrl = process.env.DATABASE_URL;
  let created = false;

  beforeAll(async () => {
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${database}"`);
    created = true;
    url.pathname = '/' + database;
    process.env.DATABASE_URL = url.href;
    process.env.WEB_ORIGIN = origin;
    process.env.AUTH_SECRET = randomUUID();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    await app.init();
    await migrate(app.get(DatabaseService).db, { migrationsFolder: './drizzle' });
  });

  afterAll(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${database}"`);
    await pool.end();
  });

  it('protects administrative data, completes bootstrap, and revokes sessions on suspension', async () => {
    const { db } = app.get(DatabaseService);
    const first = await bootstrapAdmin(db, { ...profile, username: 'first', password });
    const passwordHash = await hash(password);
    const [second, third, pending, inactive] = await db.insert(users).values([
      { ...profile, firstName: 'Second', username: 'second', passwordHash, status: 'active', emailVerifiedAt: new Date(), phone: '123' },
      { ...profile, firstName: 'Third', username: 'third', passwordHash, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'pending', passwordHash, status: 'pending', emailVerifiedAt: new Date() },
      { ...profile, firstName: 'Inactive', username: 'inactive', passwordHash, status: 'suspended', emailVerifiedAt: new Date() },
    ]).returning();
    const staff = request.agent(app.getHttpServer());
    const volunteer = request.agent(app.getHttpServer());
    const otherSession = request.agent(app.getHttpServer());
    const applicant = request.agent(app.getHttpServer());
    const login = (agent: typeof staff, username: string) => agent.post('/api/auth/login').set(headers).send({ username, password });
    await login(staff, 'first').expect(200);
    await login(volunteer, second.username!).expect(200);
    await login(otherSession, second.username!).expect(200);
    await login(applicant, pending.username!).expect(200);
    const change = (agent: typeof staff, id: string, input: { status: 'active' | 'suspended'; isAdmin: boolean; expectedRevision: number }) =>
      agent.patch(`/api/admin/users/${id}/access`).set(headers).send(input);
    const list = '/api/admin/users';
    await request(app.getHttpServer()).get(list).expect(401);
    await volunteer.get(list).expect(403);
    await applicant.get(list).expect(403);
    await request(app.getHttpServer()).get('/api/people').expect(401);
    await applicant.get('/api/people').expect(403);
    const expectedDirectory = [
      { id: second.id, firstName: 'Second', lastName: profile.lastName, status: 'active', isAdmin: false },
      { id: first.id, firstName: profile.firstName, lastName: profile.lastName, status: 'active', isAdmin: true },
      { id: third.id, firstName: 'Third', lastName: profile.lastName, status: 'active', isAdmin: false },
    ];
    await volunteer.get('/api/people').expect(200, { canManageAccess: false, items: expectedDirectory });
    await change(volunteer, second.id, { status: 'active', isAdmin: true, expectedRevision: second.revision }).expect(403);
    const initial = (await staff.get(list).expect(200)).body.items;
    expect(initial).toHaveLength(4);
    expect(initial.find((row: { id: string }) => row.id === second.id)).toEqual({
      id: second.id, firstName: 'Second', lastName: profile.lastName, email: profile.email,
      status: 'active', isAdmin: false, revision: second.revision,
    });
    expect(initial.some((row: { id: string }) => row.id === pending.id)).toBe(false);
    expect(initial.some((row: { id: string }) => row.id === inactive.id)).toBe(true);
    await staff.get('/api/people').expect(200, { canManageAccess: true, items: initial });
    await change(staff, first.id, { status: 'suspended', isAdmin: true, expectedRevision: 1 }).expect(409);
    await change(staff, first.id, { status: 'active', isAdmin: false, expectedRevision: 1 }).expect(409);
    await change(staff, pending.id, { status: 'active', isAdmin: true, expectedRevision: pending.revision }).expect(409);
    await change(staff, randomUUID(), { status: 'active', isAdmin: true, expectedRevision: 1 }).expect(404);
    await staff.patch(`/api/admin/users/${second.id}/access`).set(headers).send({ status: 'pending', isAdmin: true, expectedRevision: 1 }).expect(400);
    const promoted = (await change(staff, second.id, { status: 'active', isAdmin: true, expectedRevision: second.revision }).expect(200)).body;
    expect(promoted).toMatchObject({ id: second.id, isAdmin: true, revision: second.revision + 1 });
    await volunteer.get(list).expect(200);
    const promotedDirectory = (await volunteer.get('/api/people').expect(200)).body;
    expect(promotedDirectory.canManageAccess).toBe(true);
    expect(promotedDirectory.items).toContainEqual(promoted);
    await change(staff, first.id, { status: 'active', isAdmin: false, expectedRevision: 1 }).expect(409);
    await change(staff, second.id, { status: 'suspended', isAdmin: true, expectedRevision: promoted.revision }).expect(409);
    await change(staff, second.id, { status: 'active', isAdmin: false, expectedRevision: second.revision }).expect(409);
    await change(staff, third.id, { status: 'active', isAdmin: true, expectedRevision: third.revision }).expect(200);
    const recoveryToken = secretToken();
    await db.insert(accountTokens).values({ userId: second.id, purpose: 'reset', email: second.email,
      digest: digest(recoveryToken), expiresAt: new Date(Date.now() + 60000) });
    const suspended = (await change(staff, second.id, { status: 'suspended', isAdmin: true, expectedRevision: promoted.revision }).expect(200)).body;
    expect(suspended).toMatchObject({ id: second.id, status: 'suspended', isAdmin: true });
    await volunteer.get('/api/me').expect(401);
    await volunteer.get('/api/people').expect(401);
    await otherSession.get('/api/me').expect(401);
    await volunteer.post('/api/auth/refresh').set(headers).expect(401);
    await login(volunteer, second.username!).expect(403);
    expect((await staff.get(list)).body.items).toContainEqual(suspended);
    const reactivated = (await change(staff, second.id, { status: 'active', isAdmin: true, expectedRevision: suspended.revision }).expect(200)).body;
    await otherSession.get('/api/me').expect(401);
    await otherSession.post('/api/auth/refresh').set(headers).expect(401);
    await otherSession.post('/api/auth/reset-password').set(headers).send({ token: recoveryToken, newPassword: 'changed-password' }).expect(400);
    await login(volunteer, second.username!).expect(200);
    await volunteer.get(list).expect(200);
    const demoted = (await change(staff, second.id, { status: 'active', isAdmin: false, expectedRevision: reactivated.revision }).expect(200)).body;
    expect(demoted).toMatchObject({ isAdmin: false, revision: reactivated.revision + 1 });
    await volunteer.get(list).expect(403);
    await volunteer.get('/api/people').expect(200, { canManageAccess: false, items: expectedDirectory.map(row =>
      row.id === third.id ? { ...row, isAdmin: true } : row) });
    await volunteer.post('/api/admin/registration-link/rotate').set(headers).expect(403);
    expect((await volunteer.get('/api/me').expect(200)).body.isAdmin).toBe(false);
    await change(staff, second.id, { status: 'active', isAdmin: false, expectedRevision: demoted.revision }).expect(200, demoted);
    expect(await db.select({ action: auditLog.action, actorId: auditLog.actorId }).from(auditLog)
      .where(eq(auditLog.entityId, second.id)).orderBy(auditLog.occurredAt)).toEqual([
      { action: 'access.promote', actorId: first.id }, { action: 'access.suspend', actorId: first.id },
      { action: 'access.reactivate', actorId: first.id }, { action: 'access.demote', actorId: first.id },
    ]);

    // Three admins can become two, even when requests arrive concurrently.
    const restored = (await change(staff, second.id, { status: 'active', isAdmin: true, expectedRevision: demoted.revision }).expect(200)).body;
    const thirdStaff = request.agent(app.getHttpServer());
    await login(thirdStaff, third.username!).expect(200);
    const races = await Promise.all([
      change(volunteer, second.id, { status: 'active', isAdmin: false, expectedRevision: restored.revision }),
      change(thirdStaff, third.id, { status: 'suspended', isAdmin: true, expectedRevision: third.revision + 1 }),
    ]);
    expect(races.map(response => response.status).sort()).toEqual([200, 409]);
    expect(await db.select().from(users).where(and(eq(users.status, 'active'), eq(users.isAdmin, true)))).toHaveLength(2);
  }, 20000);
});
