import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { eq } from 'drizzle-orm';
import { auditLog, users } from '../src/database/schema';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const password = 'test-service-password';

describe('Participation', () => {
  let app: INestApplication;
  const name = `gather_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(databaseUrl());
  const pool = new Pool({ connectionString: url.href });
  const originalUrl = process.env.DATABASE_URL;
  let created = false;
  let admin: { id: string };

  beforeEach(async () => {
    if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
    await pool.query(`CREATE DATABASE "${name}"`);
    created = true;
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.WEB_ORIGIN = origin;
    process.env.AUTH_SECRET = randomUUID();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    await app.init();
    await migrate(app.get(DatabaseService).db, { migrationsFolder: './drizzle' });
    admin = await bootstrapAdmin(app.get(DatabaseService).db, {
      firstName: 'Test', lastName: 'Admin', email: 'admin@example.test', username: 'preferenceadmin', password,
    });
  });

  afterEach(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (created) {
      await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
      created = false;
    }
  });

  afterAll(async () => { await pool.end(); });

  it('persists private unavailable dates through self-service and administrative profile edits', async () => {
    const { db } = app.get(DatabaseService);
    const profile = { firstName: 'Test', lastName: 'Member', email: 'availability@example.test' };
    const passwordHash = await hash(password);
    const [subject, observer] = await db.insert(users).values([
      { ...profile, username: 'availabilitymember', passwordHash, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'availabilityobserver', passwordHash, status: 'active', emailVerifiedAt: new Date() },
    ]).returning();
    const staff = request.agent(app.getHttpServer());
    const member = request.agent(app.getHttpServer());
    await staff.post('/api/auth/login').set(headers).send({ username: 'preferenceadmin', password }).expect(200);
    await member.post('/api/auth/login').set(headers).send({ username: 'availabilitymember', password }).expect(200);
    const path = '/api/me/participation';
    const profilePath = `/api/admin/users/${subject.id}/profile`;
    const otherPath = `/api/admin/users/${observer.id}/participation`;
    const initial = (await member.get(path).expect(200)).body;
    expect(initial.unavailableDates).toEqual([]);
    const dates = ['2032-02-28', '2032-02-29', '2032-03-01'];
    const save = (unavailableDates: string[], expectedRevision = initial.revision) =>
      member.patch(path).set(headers).send({ expectedRevision, preferences: [], unavailableDates });
    await member.get(otherPath).expect(403);
    await member.patch(otherPath).set(headers).send({ expectedRevision: observer.revision, preferences: [], unavailableDates: dates }).expect(403);
    await member.patch(profilePath).set(headers).send({ ...profile, expectedRevision: initial.revision, unavailableDates: dates }).expect(403);
    await member.patch(path).set(headers).send({ expectedRevision: initial.revision, userId: observer.id, preferences: [], unavailableDates: dates }).expect(400);
    await save(['2031-02-29']).expect(400);
    await save(['0000-02-29']).expect(400);
    await save(['2032-03-01T00:00:00Z']).expect(400);
    await save([dates[0], dates[0]]).expect(400);

    const saved = (await save([...dates].reverse()).expect(200)).body;
    expect(saved).toMatchObject({ revision: initial.revision + 1, unavailableDates: dates, preferences: [] });
    await member.get(path).expect(200, saved);
    await save(dates, saved.revision).expect(200, saved);
    await save([], initial.revision).expect(409);
    await member.patch(path).set(headers).send({ expectedRevision: saved.revision, preferences: [] }).expect(200, saved);
    const privateProfile = (await staff.get(profilePath).expect(200)).body;
    expect(privateProfile.unavailableDates).toEqual(dates);
    const directory = async (agent: typeof member) => {
      const { items } = (await agent.get('/api/people').expect(200)).body;
      return items.find((person: { id: string }) => person.id === subject.id);
    };
    expect(await directory(member)).not.toHaveProperty('unavailableDateCount');
    expect(await directory(member)).not.toHaveProperty('unavailableDates');
    expect(await directory(staff)).toHaveProperty('unavailableDateCount', 3);
    expect(await directory(staff)).not.toHaveProperty('unavailableDates');
    const adminEdit = { firstName: 'Edited', lastName: subject.lastName, phone: '', expectedRevision: saved.revision, unavailableDates: [dates[0], dates[2]] };
    await staff.patch(profilePath).set(headers).send({ ...adminEdit, teamIds: [randomUUID()] }).expect(409);
    await staff.get(profilePath).expect(200, privateProfile);
    const edited = (await staff.patch(profilePath).set(headers).send(adminEdit).expect(200)).body;
    expect(edited).toMatchObject({ firstName: 'Edited', revision: saved.revision + 1, unavailableDates: adminEdit.unavailableDates });
    expect(await directory(staff)).toHaveProperty('unavailableDateCount', 2);
    await save([], saved.revision).expect(409);
    const cleared = (await save([], edited.revision).expect(200)).body;
    expect(cleared.unavailableDates).toEqual([]);
    const entries = await db.select().from(auditLog).where(eq(auditLog.action, 'availability.update'));
    expect(entries).toHaveLength(3);
    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ actorId: subject.id, entityId: subject.id }),
      expect.objectContaining({ actorId: admin.id, entityId: subject.id }),
    ]));
  }, 20000);

  it('allows only eligible opt-ins, saves individual frequencies, and clears obsolete preferences', async () => {
    const { db } = app.get(DatabaseService);
    const profile = { firstName: 'Test', lastName: 'Member', email: 'preferences@example.test' };
    const passwordHash = await hash(password);
    const [subject] = await db.insert(users).values([
      { ...profile, username: 'preferenceuser', passwordHash, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'observer', passwordHash, status: 'active', emailVerifiedAt: new Date() },
      { ...profile, username: 'applicant', passwordHash, status: 'pending', emailVerifiedAt: new Date() },
    ]).returning();
    const staff = request.agent(app.getHttpServer());
    const member = request.agent(app.getHttpServer());
    const observer = request.agent(app.getHttpServer());
    const applicant = request.agent(app.getHttpServer());
    await staff.post('/api/auth/login').set(headers).send({ username: 'preferenceadmin', password }).expect(200);
    await member.post('/api/auth/login').set(headers).send({ username: 'preferenceuser', password }).expect(200);
    await observer.post('/api/auth/login').set(headers).send({ username: 'observer', password }).expect(200);
    await applicant.post('/api/auth/login').set(headers).send({ username: 'applicant', password }).expect(200);
    const path = '/api/me/participation';
    const adminPath = `/api/admin/users/${subject.id}/participation`;
    await request(app.getHttpServer()).get(path).expect(401);
    await applicant.get(path).expect(403);
    await member.get(adminPath).expect(403);
    const [hospitality, music] = (await member.get('/api/teams').expect(200)).body.items;
    const [service] = (await staff.get('/api/services').expect(200)).body.items;
    const greeter = service.segments.find((segment: { name: string }) => segment.name === 'Greeter');
    const prelude = service.segments.find((segment: { name: string }) => segment.name === 'Prelude');
    const orchestra = service.segments.find((segment: { name: string }) => segment.name === 'Orchestra: Hymns 1–3');
    const pick = (segment: { id: string; teamId: string }, frequencyPercent: number) => ({ segmentId: segment.id, teamId: segment.teamId, frequencyPercent });
    const badge = (segment: { id: string; name: string; teamId: string; weeksOfMonth: number[]; startOffsetMinutes: number }) => {
      const minutes = 11 * 60 + segment.startOffsetMinutes;
      return { id: segment.id, name: segment.name, details: {
        serviceId: service.id, serviceName: service.name, teamId: segment.teamId,
        time: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
        repeatMode: 'weekday', day: 0, dayOfMonth: null, weeksOfMonth: segment.weeksOfMonth,
      } };
    };
    const directorySubject = async (agent: typeof member) => {
      const { items } = (await agent.get('/api/people').expect(200)).body;
      return items.find((person: { id: string }) => person.id === subject.id);
    };
    const initial = (await member.get(path).expect(200)).body;
    expect(initial).toMatchObject({ segments: [], preferences: [] });
    await member.patch(path).set(headers).send({ expectedRevision: initial.revision, preferences: [pick(prelude, 50)] }).expect(409);
    await member.post(`/api/teams/${music.id}/join`).set(headers).send({}).expect(200);
    const joined = (await member.get(path).expect(200)).body;
    expect(joined.segments).toHaveLength(7);
    expect(joined.preferences).toEqual([]);
    expect(joined.segments).toContainEqual(expect.objectContaining({ id: prelude.id, teamId: music.id, serviceName: service.name, staffingMode: 'count' }));
    const save = (agent: typeof member, target: string, expectedRevision: number, preferences: unknown[]) => agent.patch(target).set(headers).send({ expectedRevision, preferences });
    await save(member, path, joined.revision, [pick(greeter, 50)]).expect(409);
    await save(member, path, joined.revision, [pick(prelude, 0)]).expect(400);
    await save(member, path, joined.revision, [pick(prelude, 155)]).expect(400);
    await save(member, path, joined.revision, [pick(prelude, 50), pick(prelude, 75)]).expect(400);
    await save(member, path, joined.revision, [pick(orchestra, 50)]).expect(400);
    const preferences = [pick(prelude, 65), pick(orchestra, 100)];
    const saved = (await save(member, path, joined.revision, preferences).expect(200)).body;
    expect(saved.revision).toBe(joined.revision + 1);
    expect(saved.preferences).toEqual(expect.arrayContaining(preferences));
    await save(member, path, joined.revision, []).expect(409);
    await save(member, path, saved.revision, preferences).expect(200, saved);
    await member.get(path).expect(200, saved);
    for (const agent of [member, observer, staff]) {
      const person = await directorySubject(agent);
      expect(person.eventBadges).toEqual([badge(prelude), badge(orchestra)]);
      expect(person).not.toHaveProperty('preferences');
    }
    await staff.get(adminPath).expect(200, saved);
    const adminSaved = (await save(staff, adminPath, saved.revision, [pick(prelude, 125)]).expect(200)).body;
    expect(adminSaved.preferences).toEqual([pick(prelude, 125)]);
    const optIns = await db.select().from(auditLog).where(eq(auditLog.action, 'participation.opt_in'));
    expect(optIns.filter(entry => entry.entityId === subject.id).map(entry => entry.relatedEntityId).sort())
      .toEqual([prelude.id, orchestra.id].sort());
    expect((await directorySubject(observer)).eventBadges).toEqual([badge(prelude)]);
    await member.get(path).expect(200, adminSaved);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, 'participation.update'))).toEqual(expect.arrayContaining([
      expect.objectContaining({ actorId: subject.id, entityId: subject.id }), expect.objectContaining({ actorId: admin.id, entityId: subject.id }),
    ]));
    await member.post(`/api/teams/${music.id}/leave`).set(headers).send({ confirmed: true }).expect(200);
    await member.post(`/api/teams/${music.id}/join`).set(headers).send({}).expect(200);
    expect((await member.get(path).expect(200)).body.preferences).toEqual([]);
    expect((await directorySubject(observer)).eventBadges).toEqual([]);
    const profilePath = `/api/admin/users/${subject.id}/profile`;
    const original = (await staff.get(profilePath).expect(200)).body;
    const profileEdit = { firstName: original.firstName, lastName: original.lastName, phone: '', expectedRevision: original.revision,
      teamIds: [music.id, hospitality.id], preferences: [pick(greeter, 75), pick(prelude, 50)] };
    await staff.patch(profilePath).set(headers).send({ ...profileEdit, preferences: [pick({ ...greeter, teamId: music.id }, 75)] }).expect(409);
    await staff.get(profilePath).expect(200, original);
    const edited = (await staff.patch(profilePath).set(headers).send(profileEdit).expect(200)).body;
    expect(edited.preferences).toEqual(expect.arrayContaining(profileEdit.preferences));
    expect((await directorySubject(observer)).eventBadges).toEqual([badge(greeter), badge(prelude)]);
    const moved = (await staff.patch(`/api/services/${service.id}/segments/${prelude.id}`).set(headers).send({
      name: prelude.name, teamId: hospitality.id, startOffsetMinutes: prelude.startOffsetMinutes,
      weeksOfMonth: prelude.weeksOfMonth, staffing: prelude.staffing, expectedRevision: service.revision,
    }).expect(200)).body;
    const afterMove = (await member.get(path).expect(200)).body;
    expect(afterMove.preferences).toEqual([pick(greeter, 75)]);
    expect((await directorySubject(observer)).eventBadges).toEqual([badge(greeter)]);
    expect(afterMove.revision).toBe(edited.revision + 1);
    const afterDelete = (await staff.delete(`/api/services/${service.id}/segments/${greeter.id}?expectedRevision=${moved.revision}`).set(headers).expect(200)).body;
    const cleared = (await member.get(path).expect(200)).body;
    expect(cleared.preferences).toEqual([]);
    expect((await directorySubject(observer)).eventBadges).toEqual([]);
    const movedPrelude = { ...prelude, teamId: hospitality.id };
    const optedIn = (await save(member, path, cleared.revision, [pick(movedPrelude, 75)]).expect(200)).body;
    const all = (await staff.patch(`/api/services/${service.id}/segments/${prelude.id}`).set(headers).send({
      name: prelude.name, teamId: hospitality.id, startOffsetMinutes: prelude.startOffsetMinutes,
      weeksOfMonth: prelude.weeksOfMonth, staffing: { mode: 'all', count: null }, expectedRevision: afterDelete.revision,
    }).expect(200)).body;
    const reset = (await member.get(path).expect(200)).body;
    expect(reset.preferences).toEqual([pick(movedPrelude, 100)]);
    expect(reset.revision).toBe(optedIn.revision + 1);
    await staff.post(`/api/admin/teams/${hospitality.id}/members/${subject.id}/remove`).set(headers).send({ confirmed: true }).expect(200);
    await member.post(`/api/teams/${hospitality.id}/join`).set(headers).send({}).expect(200);
    const rejoined = (await member.get(path).expect(200)).body;
    expect(rejoined.preferences).toEqual([]);
    const beforeArchive = (await save(member, path, rejoined.revision, [pick(movedPrelude, 100)]).expect(200)).body;
    await staff.delete(`/api/services/${service.id}?expectedRevision=${all.revision}`).set(headers).expect(204);
    const archived = (await member.get(path).expect(200)).body;
    expect(archived).toMatchObject({ segments: [], preferences: [], revision: beforeArchive.revision + 1 });
    expect((await directorySubject(observer)).eventBadges).toEqual([]);
  }, 20000);
});
