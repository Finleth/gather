import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { auditLog, emailDeliveries, notifications, users } from '../src/database/schema';
import { AccountMail } from '../src/mail/account-mail';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const password = 'test-team-password';
const profile = { firstName: 'Test', lastName: 'Member', email: 'shared@example.test' };

describe('Teams and memberships', () => {
  let app: INestApplication;
  const name = `gather_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(databaseUrl());
  const pool = new Pool({ connectionString: url.href });
  const originalUrl = process.env.DATABASE_URL;
  const send = jest.fn().mockResolvedValue(undefined);
  let created = false;

  beforeAll(async () => {
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${name}"`);
    created = true;
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.WEB_ORIGIN = origin;
    process.env.AUTH_SECRET = randomUUID();
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AccountMail).useValue({ send }).compile();
    app = module.createNestApplication();
    await app.init();
    await migrate(app.get(DatabaseService).db, { migrationsFolder: './drizzle' });
  });

  afterAll(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
    await pool.end();
  });

  it('seeds the two defaults, authorizes membership, persists directory tags and protects team edits', async () => {
    const { db } = app.get(DatabaseService);
    const admin = await bootstrapAdmin(db, { ...profile, username: 'teamadmin', password });
    const passwordHash = await hash(password);
    const [member] = await db.insert(users).values([
      { ...profile, firstName: 'Volunteer', username: 'volunteer', passwordHash, status: 'active', emailVerifiedAt: new Date(), phone: '555-0100' },
      { ...profile, username: 'applicant', passwordHash, status: 'pending', emailVerifiedAt: new Date() },
    ]).returning();
    const staff = request.agent(app.getHttpServer());
    const volunteer = request.agent(app.getHttpServer());
    const applicant = request.agent(app.getHttpServer());
    const login = (agent: typeof staff, username: string) => agent.post('/api/auth/login').set(headers).send({ username, password });
    await login(staff, 'teamadmin').expect(200);
    await login(volunteer, 'volunteer').expect(200);
    await login(applicant, 'applicant').expect(200);
    await request(app.getHttpServer()).get('/api/teams').expect(401);
    await applicant.get('/api/teams').expect(403);
    const defaults = (await volunteer.get('/api/teams').expect(200)).body.items;
    expect(defaults.map((team: { name: string }) => team.name)).toEqual(['Hospitality team', 'Music team']);
    expect(defaults.every((team: { memberCount: number; joined: boolean }) => team.memberCount === 0 && !team.joined)).toBe(true);
    const hospitality = defaults[0];
    const music = defaults[1];
    const join = `/api/teams/${music.id}/join`;
    await applicant.post(join).set(headers).send({}).expect(403);
    await volunteer.post(join).set(headers).send({ userId: admin.id }).expect(400);
    const joined = await Promise.all([volunteer.post(join).set(headers).send({}), volunteer.post(join).set(headers).send({})]);
    expect(joined.map(response => response.status)).toEqual([200, 200]);
    expect(joined[0].body).toMatchObject({ id: music.id, joined: true, memberCount: 1 });
    expect((await staff.get('/api/teams').expect(200)).body.items[1]).toMatchObject({ joined: false, memberCount: 1 });
    expect((await volunteer.get(`/api/teams/${music.id}`).expect(200)).body.members).toEqual([
      { id: member.id, firstName: member.firstName, lastName: member.lastName, isAdmin: false, status: 'active' },
    ]);
    const directory = (await staff.get('/api/people').expect(200)).body;
    expect(directory.teams.map((team: { name: string }) => team.name)).toEqual(['Hospitality team', 'Music team']);
    expect(directory.items.find((person: { id: string }) => person.id === member.id).teamIds).toEqual([music.id]);
    expect((await volunteer.get(`/api/people?teamId=${music.id}`).expect(200)).body.items).toEqual([
      { id: member.id, firstName: member.firstName, lastName: member.lastName, isAdmin: false, status: 'active', teamIds: [music.id], eventBadges: [] },
    ]);
    expect((await volunteer.get(`/api/people?teamId=${hospitality.id}`).expect(200)).body.items).toEqual([]);
    expect(await db.select().from(notifications)).toHaveLength(0);
    expect(await db.select().from(emailDeliveries)).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();

    const input = { name: 'Choir', shortName: 'Choir', color: '#65816e', description: 'Singing together' };
    await volunteer.post('/api/teams').set(headers).send(input).expect(403);
    const created = (await staff.post('/api/teams').set(headers).send(input).expect(201)).body;
    await staff.post('/api/teams').set(headers).send({ ...input, name: 'cHOIR' }).expect(409);
    await staff.patch(`/api/teams/${created.id}`).set(headers).send({ ...input, name: 'Choir Group', expectedRevision: created.revision + 1 }).expect(409);
    const edited = (await staff.patch(`/api/teams/${created.id}`).set(headers).send({ ...input, name: 'Choir Group', expectedRevision: created.revision }).expect(200)).body;
    expect(edited).toMatchObject({ name: 'Choir Group', revision: created.revision + 1 });
    const joinedChoir = (await volunteer.post(`/api/teams/${created.id}/join`).set(headers).send({}).expect(200)).body;
    const blocked = await staff.delete(`/api/teams/${created.id}?expectedRevision=${joinedChoir.revision}`).set(headers).expect(409);
    expect(blocked.body).toMatchObject({ code: 'TEAM_HAS_MEMBERS', memberCount: 1 });
    const remove = `/api/admin/teams/${created.id}/members/${member.id}/remove`;
    await volunteer.post(remove).set(headers).send({ confirmed: true }).expect(403);
    const removed = (await staff.post(remove).set(headers).send({ confirmed: true }).expect(200)).body;
    expect(removed.memberCount).toBe(0);
    await staff.post(remove).set(headers).send({ confirmed: true }).expect(200, removed);
    await staff.delete(`/api/teams/${created.id}?expectedRevision=${removed.revision}`).set(headers).expect(204);
    await volunteer.get(`/api/teams/${created.id}`).expect(404);

    const leave = `/api/teams/${music.id}/leave`;
    await volunteer.post(leave).set(headers).send({ confirmed: false }).expect(400);
    const left = (await volunteer.post(leave).set(headers).send({ confirmed: true }).expect(200)).body;
    expect(left).toMatchObject({ joined: false, memberCount: 0 });
    await volunteer.post(leave).set(headers).send({ confirmed: true }).expect(200, left);
    expect((await volunteer.get(`/api/people?teamId=${music.id}`).expect(200)).body.items).toEqual([]);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'team.join'))).toHaveLength(2);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'team.remove'))).toEqual([
      expect.objectContaining({ actorId: admin.id, entityId: created.id, relatedEntityId: member.id }),
    ]);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'team.leave'))).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();

    const profilePath = `/api/admin/users/${member.id}/profile`;
    const original = (await staff.get(profilePath).expect(200)).body;
    expect(original.teamIds).toEqual([]);
    expect(original.teams.map((team: { name: string }) => team.name)).toEqual(['Hospitality team', 'Music team']);
    const profileEdit = { firstName: 'Updated', lastName: member.lastName, phone: '555-0200', expectedRevision: original.revision,
      teamIds: [hospitality.id, music.id] };
    await volunteer.patch(profilePath).set(headers).send(profileEdit).expect(403);
    await volunteer.patch('/api/me').set(headers).send(profileEdit).expect(400);
    await staff.patch(profilePath).set(headers).send({ ...profileEdit, teamIds: [music.id, music.id] }).expect(400);
    await staff.patch(profilePath).set(headers).send({ ...profileEdit, teamIds: [hospitality.id, randomUUID()] }).expect(409);
    await staff.get(profilePath).expect(200, original);
    const updated = (await staff.patch(profilePath).set(headers).send(profileEdit).expect(200)).body;
    expect(updated).toMatchObject({ firstName: 'Updated', phone: '555-0200', teamIds: [hospitality.id, music.id], revision: original.revision + 1 });
    expect((await volunteer.get('/api/teams').expect(200)).body.items.every((team: { joined: boolean }) => team.joined)).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'team.add'))).toHaveLength(2);
    await staff.patch(profilePath).set(headers).send({ ...profileEdit, expectedRevision: updated.revision }).expect(200, updated);
    expect(send).not.toHaveBeenCalled();
    await volunteer.post(leave).set(headers).send({ confirmed: true }).expect(200);
    await staff.patch(profilePath).set(headers).send({ ...profileEdit, expectedRevision: updated.revision }).expect(409);
    const latest = (await staff.get(profilePath).expect(200)).body;
    expect(latest.teamIds).toEqual([hospitality.id]);
    expect(latest.revision).toBe(updated.revision + 1);
    const cleared = (await staff.patch(profilePath).set(headers).send({ ...profileEdit, teamIds: [], expectedRevision: latest.revision }).expect(200)).body;
    expect(cleared.teamIds).toEqual([]);
    expect(cleared.revision).toBe(latest.revision + 1);
    expect((await volunteer.get('/api/teams').expect(200)).body.items.every((team: { joined: boolean }) => !team.joined)).toBe(true);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'team.remove'))).toHaveLength(2);
    expect(await db.select().from(notifications)).toHaveLength(0);
    expect(await db.select().from(emailDeliveries)).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  }, 20000);
});
