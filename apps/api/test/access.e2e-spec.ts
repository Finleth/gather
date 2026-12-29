import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { servicesList, peopleDirectory } from '@gather/shared';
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
const sharp = jest.requireActual<typeof import('sharp').default>('sharp');

jest.mock('@vercel/blob', () => ({ put: jest.fn(), get: jest.fn(), del: jest.fn() }));
const blob = jest.requireMock<{ put: jest.Mock; get: jest.Mock; del: jest.Mock }>('@vercel/blob');

describe('Administrative account access', () => {
  let app: INestApplication;
  const database = `gather_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(databaseUrl());
  const pool = new Pool({ connectionString: url.href });
  const originalUrl = process.env.DATABASE_URL;
  const originalVercel = process.env.VERCEL;
  let created = false;

  async function startApp() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const server = module.createNestApplication();
    await server.init();
    return server;
  }

  beforeAll(async () => {
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${database}"`);
    created = true;
    url.pathname = '/' + database;
    process.env.DATABASE_URL = url.href;
    process.env.WEB_ORIGIN = origin;
    process.env.AUTH_SECRET = randomUUID();
    process.env.VERCEL = '1';
    app = await startApp();
    await migrate(app.get(DatabaseService).db, { migrationsFolder: './drizzle' });
  });

  afterAll(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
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
      { id: second.id, firstName: 'Second', lastName: profile.lastName, status: 'active', isAdmin: false, teamIds: [], eventBadges: [] },
      { id: first.id, firstName: profile.firstName, lastName: profile.lastName, status: 'active', isAdmin: true, teamIds: [], eventBadges: [] },
      { id: third.id, firstName: 'Third', lastName: profile.lastName, status: 'active', isAdmin: false, teamIds: [], eventBadges: [] },
    ];
    const catalog = (await volunteer.get('/api/people').expect(200)).body.teams;
    await volunteer.get('/api/people').expect(200, { canManageAccess: false, items: expectedDirectory, teams: catalog });
    await change(volunteer, second.id, { status: 'active', isAdmin: true, expectedRevision: second.revision }).expect(403);
    const initial = (await staff.get(list).expect(200)).body.items;
    expect(initial).toHaveLength(4);
    expect(initial.find((row: { id: string }) => row.id === second.id)).toEqual({
      id: second.id, firstName: 'Second', lastName: profile.lastName, email: profile.email,
      status: 'active', isAdmin: false, revision: second.revision,
    });
    expect(initial.some((row: { id: string }) => row.id === pending.id)).toBe(false);
    expect(initial.some((row: { id: string }) => row.id === inactive.id)).toBe(true);
    await staff.get('/api/people').expect(200, { canManageAccess: true,
      items: initial.map((row: object) => ({ ...row, teamIds: [], eventBadges: [], unavailableDateCount: 0 })), teams: catalog });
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
    expect(promotedDirectory.items).toContainEqual({ ...promoted, teamIds: [], eventBadges: [], unavailableDateCount: 0 });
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
    await volunteer.get('/api/people').expect(200, { canManageAccess: false, teams: catalog, items: expectedDirectory.map(row =>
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

  it('lets only admins read and edit approved profiles and protects concurrent profile changes', async () => {
    const { db } = app.get(DatabaseService);
    const passwordHash = await hash(password);
    const [admin, subject, suspended, pending] = await db.insert(users).values([
      { ...profile, username: 'profile-admin', passwordHash, isAdmin: true, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'profile-member', passwordHash, phone: '555-0100', status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'profile-suspended', passwordHash, status: 'suspended', emailVerifiedAt: new Date() },
      { ...profile, username: 'profile-pending', passwordHash, status: 'pending', emailVerifiedAt: new Date() },
    ]).returning();
    const staff = request.agent(app.getHttpServer());
    const volunteer = request.agent(app.getHttpServer());
    await staff.post('/api/auth/login').set(headers).send({ username: admin.username, password }).expect(200);
    await volunteer.post('/api/auth/login').set(headers).send({ username: subject.username, password }).expect(200);
    const path = `/api/admin/users/${subject.id}/profile`;
    const input = { firstName: 'Kim', lastName: 'Lee', phone: '', expectedRevision: subject.revision };
    const patch = (agent: typeof staff, body: object) => agent.patch(path).set(headers).send(body);
    await request(app.getHttpServer()).get(path).expect(401);
    await volunteer.get(path).expect(403);
    await patch(volunteer, input).expect(403);
    const { teams } = peopleDirectory.parse((await staff.get('/api/people').expect(200)).body);
    const { items: services } = servicesList.parse((await staff.get('/api/services').expect(200)).body);
    const segments = services.flatMap(service => service.segments.map(segment => ({
      id: segment.id, name: segment.name, teamId: segment.teamId, teamName: teams.find(team => team.id === segment.teamId)!.name,
      serviceId: service.id, serviceName: service.name, staffingMode: segment.staffing.mode,
    })));
    const original = {
      id: subject.id, firstName: subject.firstName, lastName: subject.lastName, email: subject.email,
      phone: subject.phone, isAdmin: subject.isAdmin, status: subject.status, revision: subject.revision,
      teamIds: [], teams, segments, preferences: [], unavailableDates: [],
    };
    await staff.get(path).expect(200, original);
    await staff.get(`/api/admin/users/${pending.id}/profile`).expect(404);
    await staff.get(`/api/admin/users/${randomUUID()}/profile`).expect(404);
    await staff.patch(`/api/admin/users/${pending.id}/profile`).set(headers).send(input).expect(404);
    await patch(staff, { ...input, email: 'different@example.test' }).expect(400);
    await patch(staff, { ...input, isAdmin: true }).expect(400);
    await patch(staff, { ...input, firstName: ' ' }).expect(400);
    await patch(staff, { ...input, phone: '1'.repeat(41) }).expect(400);

    const saved = { ...original, firstName: 'Kim', lastName: 'Lee', phone: null, revision: subject.revision + 1 };
    await patch(staff, { ...input, firstName: ' Kim ' }).expect(200, saved);
    await staff.get(path).expect(200, saved);
    await patch(staff, { ...input, expectedRevision: saved.revision }).expect(200, saved);
    const stale = await patch(staff, { ...input, firstName: 'Stale' }).expect(409);
    expect(stale.body.code).toBe('STALE_REVISION');
    expect((await volunteer.get('/api/me').expect(200)).body).toMatchObject({ firstName: 'Kim', lastName: 'Lee', phone: null });
    const publicDirectory = (await volunteer.get('/api/people').expect(200)).body.items;
    expect(publicDirectory.find((row: { id: string }) => row.id === subject.id)).toEqual({
      id: subject.id, firstName: 'Kim', lastName: 'Lee', status: 'active', isAdmin: false, teamIds: [], eventBadges: [],
    });
    const adminDirectory = (await staff.get('/api/people').expect(200)).body.items;
    expect(adminDirectory.find((row: { id: string }) => row.id === subject.id)).toEqual({
      id: subject.id, firstName: 'Kim', lastName: 'Lee', status: 'active', isAdmin: false,
      email: subject.email, revision: saved.revision, teamIds: [], eventBadges: [], unavailableDateCount: 0,
    });

    const next = { firstName: 'Current', lastName: 'Member', phone: '555-0101', expectedRevision: saved.revision };
    const changes = await Promise.all([
      patch(staff, { ...next, firstName: 'Admin edit' }),
      volunteer.patch('/api/me').set(headers).send(next),
    ]);
    expect(changes.map(response => response.status).sort()).toEqual([200, 409]);
    const current = (await staff.get(path).expect(200)).body;
    expect(current.revision).toBe(saved.revision + 1);
    expect(current.firstName).toBe(changes[0].status === 200 ? 'Admin edit' : 'Current');
    const audit = await db.select({ actorId: auditLog.actorId, action: auditLog.action, entityId: auditLog.entityId })
      .from(auditLog).where(and(eq(auditLog.entityId, subject.id), eq(auditLog.action, 'profile.admin_update')));
    expect(audit).toHaveLength(changes[0].status === 200 ? 2 : 1);
    expect(audit).toEqual(audit.map(() => ({ actorId: admin.id, action: 'profile.admin_update', entityId: subject.id })));

    const suspendedPath = `/api/admin/users/${suspended.id}/profile`;
    expect((await staff.get(suspendedPath).expect(200)).body).toMatchObject({ status: 'suspended', phone: null });
    expect((await staff.patch(suspendedPath).set(headers).send({ ...input, expectedRevision: suspended.revision }).expect(200)).body)
      .toMatchObject({ status: 'suspended', firstName: 'Kim', revision: suspended.revision + 1 });
  }, 20000);

  it('stores only a private thumbnail and limits reads and writes to authorized members', async () => {
    const files = new Map<string, Buffer>();
    blob.put.mockImplementation(async (path: string, content: Buffer) => { files.set(path, content); });
    blob.get.mockImplementation(async (path: string) => {
      const file = files.get(path);
      return file ? { statusCode: 200, stream: new Response(Uint8Array.from(file)).body } : null;
    });
    blob.del.mockImplementation(async (path: string) => { files.delete(path); });
    const { db } = app.get(DatabaseService);
    const passwordHash = await hash(password);
    const [subject, viewer, applicant] = await db.insert(users).values([
      { ...profile, firstName: 'Photo', username: 'photo-member', passwordHash, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'photo-viewer', passwordHash, isAdmin: true, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'photo-applicant', passwordHash, status: 'pending', emailVerifiedAt: new Date() },
    ]).returning();
    const member = request.agent(app.getHttpServer());
    const staff = request.agent(app.getHttpServer());
    const pending = request.agent(app.getHttpServer());
    const anonymous = request(app.getHttpServer());
    const login = (agent: typeof member, username: string | null) => agent.post('/api/auth/login').set(headers).send({ username, password });
    await login(member, subject.username).expect(200);
    await login(staff, viewer.username).expect(200);
    await login(pending, applicant.username).expect(200);

    const path = '/api/me/avatar';
    const image = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#558844' } })
      .withMetadata({ orientation: 6 }).png().toBuffer();
    const upload = (agent: typeof member, content: Buffer) => agent.post(path).set(headers).attach('photo', content, 'portrait.png');
    await anonymous.post(path).set(headers).attach('photo', image, 'portrait.png').expect(401);
    await upload(pending, image).expect(403);
    await member.post(path).attach('photo', image, 'portrait.png').expect(403);
    await member.post(path).set(headers).expect(400);
    await upload(member, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).expect(400);
    await upload(member, Buffer.alloc(4 * 1024 * 1024 + 1)).expect(413);
    expect(blob.put).not.toHaveBeenCalled();

    const saved = (await upload(member, image).expect(200)).body;
    expect(saved).toEqual({ avatarUrl: expect.stringMatching(new RegExp(`^/api/people/${subject.id}/avatar/[0-9a-f-]+$`)) });
    const { avatarUrl } = saved;
    const [firstKey] = files.keys();
    if (!firstKey) throw new Error('Expected a stored thumbnail');
    expect(blob.put).toHaveBeenLastCalledWith(firstKey, expect.any(Buffer), expect.objectContaining({ access: 'private', contentType: 'image/webp' }));
    expect(await sharp(files.get(firstKey)).metadata()).toMatchObject({ format: 'webp', width: 256, height: 256 });
    expect((await sharp(files.get(firstKey)).metadata()).exif).toBeUndefined();
    expect((await member.get('/api/me').expect(200)).body).toMatchObject({ avatarUrl, revision: subject.revision });
    const row = (await staff.get('/api/people').expect(200)).body.items.find((item: { id: string }) => item.id === subject.id);
    expect(row).toMatchObject({ avatarUrl });
    expect(JSON.stringify(row)).not.toContain(firstKey);
    await anonymous.get(avatarUrl).expect(401);
    await pending.get(avatarUrl).expect(403);
    expect(blob.get).not.toHaveBeenCalled();
    const delivered = await staff.get(avatarUrl).expect(200).expect('Content-Type', 'image/webp');
    expect(blob.get).toHaveBeenLastCalledWith(firstKey, expect.objectContaining({ access: 'private' }));
    expect(delivered.headers['cache-control']).toMatch(/^private/);
    await anonymous.get(avatarUrl).set('If-None-Match', delivered.headers.etag).expect(401);
    await staff.get(avatarUrl).set('If-None-Match', delivered.headers.etag).expect(304);
    expect(blob.get).toHaveBeenCalledTimes(1);

    blob.put.mockRejectedValueOnce(new Error('Storage unavailable'));
    await upload(member, image).expect(503);
    await staff.get(avatarUrl).expect(200);
    const replacements = await Promise.all([upload(member, image).expect(200), upload(member, image).expect(200)]);
    const current = (await member.get('/api/me').expect(200)).body.avatarUrl;
    const replaced = replacements.map(response => response.body.avatarUrl).find(url => url !== current);
    expect(replacements.map(response => response.body.avatarUrl)).toContain(current);
    expect(files.size).toBe(1);
    await staff.get(avatarUrl).expect(404);
    if (!replaced) throw new Error('Expected different URLs for concurrent uploads');
    await staff.get(replaced).expect(404);
    await staff.get(current).expect(200);

    await member.delete(path).set(headers).expect(200, { avatarUrl: null });
    await member.delete(path).set(headers).expect(200, { avatarUrl: null });
    expect(files.size).toBe(0);
    await staff.get(current).expect(404);
    expect((await member.get('/api/me').expect(200)).body.avatarUrl).toBeUndefined();
  }, 20000);

  it('uploads, serves, replaces and removes local photos without calling Vercel Blob', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gather-test-photos-'));
    const previousDirectory = process.env.PROFILE_PHOTO_DIRECTORY;
    delete process.env.VERCEL;
    process.env.PROFILE_PHOTO_DIRECTORY = directory;
    blob.put.mockClear();
    blob.get.mockClear();
    blob.del.mockClear();
    let localApp: INestApplication | undefined;
    try {
      localApp = await startApp();
      const { db } = localApp.get(DatabaseService);
      const [subject] = await db.insert(users).values({
        ...profile, username: 'local-photo-member', passwordHash: await hash(password),
        status: 'active', emailVerifiedAt: new Date(),
      }).returning({ id: users.id });
      const login = async (server: INestApplication) => {
        const agent = request.agent(server.getHttpServer());
        await agent.post('/api/auth/login').set(headers).send({ username: 'local-photo-member', password }).expect(200);
        return agent;
      };
      const photo = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#446688' } }).png().toBuffer();
      const upload = async (agent: Awaited<ReturnType<typeof login>>) =>
        (await agent.post('/api/me/avatar').set(headers).attach('photo', photo, 'portrait.png').expect(200)).body.avatarUrl as string;
      const first = await upload(await login(localApp));
      expect(blob.put).not.toHaveBeenCalled();
      const folder = join(directory, 'avatars', subject.id);
      const files = await readdir(folder);
      expect(files).toHaveLength(1);
      expect(await sharp(await readFile(join(folder, files[0]))).metadata()).toMatchObject({ format: 'webp', width: 256, height: 256 });

      await localApp.close();
      localApp = await startApp();
      const agent = await login(localApp);
      await request(localApp.getHttpServer()).get(first).expect(401);
      await agent.get(first).expect(200).expect('Content-Type', 'image/webp');
      expect((await agent.get('/api/people').expect(200)).body.items).toContainEqual(expect.objectContaining({ id: subject.id, avatarUrl: first }));

      const current = await upload(agent);
      expect(current).not.toBe(first);
      await agent.get(first).expect(404);
      expect(await readdir(folder)).toHaveLength(1);
      await agent.delete('/api/me/avatar').set(headers).expect(200, { avatarUrl: null });
      await agent.get(current).expect(404);
      expect(await readdir(folder)).toEqual([]);
      expect(blob.get).not.toHaveBeenCalled();
      expect(blob.del).not.toHaveBeenCalled();
    } finally {
      await localApp?.close();
      process.env.VERCEL = '1';
      if (previousDirectory === undefined) delete process.env.PROFILE_PHOTO_DIRECTORY;
      else process.env.PROFILE_PHOTO_DIRECTORY = previousDirectory;
      await rm(directory, { force: true, recursive: true });
    }
  }, 20000);
});
