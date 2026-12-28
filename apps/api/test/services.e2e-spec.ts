import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import type { ServiceView } from '@gather/shared';
import { AppModule } from '../src/app.module';
import { bootstrapAdmin } from '../src/accounts/bootstrap';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { users } from '../src/database/schema';

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const password = 'test-service-password';
const weeks = [1, 2, 3, 4, 5];
const serviceInput = { name: 'Sunday evening', time: '18:00', repeatMode: 'weekday', day: 0, weeksOfMonth: weeks, dayOfMonth: null };

describe('Recurring services and segments', () => {
  let app: INestApplication;
  const name = `gather_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(databaseUrl());
  const pool = new Pool({ connectionString: url.href });
  const originalUrl = process.env.DATABASE_URL;
  let created = false;

  beforeAll(async () => {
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
    const { db } = app.get(DatabaseService);
    await migrate(db, { migrationsFolder: './drizzle' });
    await bootstrapAdmin(db, { firstName: 'Test', lastName: 'Member', email: 'services@example.test',
      username: 'serviceadmin', password });
  });

  afterAll(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
    await pool.end();
  });

  it('seeds recurring definitions and protects revisioned template changes', async () => {
    const { db } = app.get(DatabaseService);
    const profile = { firstName: 'Test', lastName: 'Member', email: 'services@example.test' };
    await db.insert(users).values({ ...profile, username: 'volunteer', passwordHash: await hash(password), status: 'active', emailVerifiedAt: new Date() });
    const staff = request.agent(app.getHttpServer());
    const member = request.agent(app.getHttpServer());
    await staff.post('/api/auth/login').set(headers).send({ username: 'serviceadmin', password }).expect(200);
    await member.post('/api/auth/login').set(headers).send({ username: 'volunteer', password }).expect(200);
    await request(app.getHttpServer()).get('/api/services').expect(401);
    await member.get('/api/services').expect(403);
    await member.post('/api/services').set(headers).send(serviceInput).expect(403);
    const { items: [hospitality, music] } = (await staff.get('/api/teams').expect(200)).body;
    const { items } = (await staff.get('/api/services').expect(200)).body;
    expect(items).toHaveLength(1);
    const [seed] = items;
    expect(seed).toMatchObject({ name: 'Sunday morning service', time: '11:00', day: 0, repeatMode: 'weekday', weeksOfMonth: weeks });
    expect(seed.segments).toHaveLength(9);
    expect(seed.segments).toEqual(expect.arrayContaining([
      ['Pick up donuts', hospitality.id, -90, weeks], ['Greeter', hospitality.id, -15, weeks],
      ['Prelude', music.id, -10, weeks], ['Hymns 1–3', music.id, 0, [1, 3, 4, 5]],
      ['Orchestra: Hymns 1–3', music.id, 0, [2]], ['Offertory', music.id, 15, weeks],
      ['Closing hymn', music.id, 50, weeks], ['Communion', music.id, 55, [1]], ['Postlude', music.id, 60, weeks],
    ].map(([name, teamId, startOffsetMinutes, weeksOfMonth]) => expect.objectContaining({ name, teamId, startOffsetMinutes, weeksOfMonth }))));
    await staff.delete(`/api/teams/${music.id}?expectedRevision=${music.revision}`).set(headers).expect(409);
    await staff.post('/api/services').set(headers).send({ ...serviceInput, weeksOfMonth: [] }).expect(400);
    const service = (await staff.post('/api/services').set(headers).send(serviceInput).expect(201)).body;
    const path = `/api/services/${service.id}`;
    const segment = { name: 'Welcome', teamId: hospitality.id, startOffsetMinutes: -30, weeksOfMonth: [2], staffing: { mode: 'count', count: 2 } };
    await staff.post(`${path}/segments`).set(headers).send({ ...segment, printName: '  ', expectedRevision: service.revision }).expect(400);
    await staff.post(`${path}/segments`).set(headers).send({ ...segment, teamId: randomUUID(), expectedRevision: service.revision }).expect(409);
    await staff.post(`${path}/segments`).set(headers).send({ ...segment, weeksOfMonth: [6], expectedRevision: service.revision }).expect(400);
    await staff.post(`${path}/segments`).set(headers).send({ ...segment, startOffsetMinutes: 500, expectedRevision: service.revision }).expect(400);
    const added = (await staff.post(`${path}/segments`).set(headers)
      .send({ ...segment, printName: '  Doors  ', expectedRevision: service.revision }).expect(201)).body;
    expect(added.revision).toBe(service.revision + 1);
    expect(added.segments).toEqual([expect.objectContaining({ ...segment, printName: 'Doors' })]);
    const segmentPath = `${path}/segments/${added.segments[0].id}`;
    await staff.patch(path).set(headers).send({ ...serviceInput, expectedRevision: service.revision }).expect(409);
    const edited = (await staff.patch(segmentPath).set(headers).send({ ...segment, staffing: { mode: 'all', count: null }, expectedRevision: added.revision }).expect(200)).body;
    expect(edited.segments[0]).toMatchObject({ id: added.segments[0].id, printName: 'Doors', staffing: { mode: 'all', count: null } });
    const cleared = (await staff.patch(segmentPath).set(headers)
      .send({ ...segment, printName: null, staffing: { mode: 'all', count: null }, expectedRevision: edited.revision }).expect(200)).body;
    expect(cleared.segments[0]).not.toHaveProperty('printName');
    expect(cleared.revision).toBe(edited.revision + 1);
    const monthly = { ...serviceInput, repeatMode: 'monthly-date', day: null, dayOfMonth: 31, weeksOfMonth: [], time: '19:00', expectedRevision: cleared.revision };
    const updated = (await staff.patch(path).set(headers).send(monthly).expect(200)).body;
    expect(updated).toMatchObject({ repeatMode: 'monthly-date', dayOfMonth: 31, time: '19:00', segments: [expect.objectContaining({ startOffsetMinutes: -30 })] });
    await staff.get(path).expect(200, updated);
    const removed = (await staff.delete(`${segmentPath}?expectedRevision=${updated.revision}`).set(headers).expect(200)).body;
    expect(removed.segments).toEqual([]);
    await staff.delete(`${path}?expectedRevision=${removed.revision}`).set(headers).expect(204);
    await staff.get(path).expect(404);
    expect((await staff.get('/api/services').expect(200)).body.items).toEqual([seed]);
  }, 20000);

  it('seeds priority links, validates same-service dependencies and removes an archived source', async () => {
    const admin = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').set(headers).send({ username: 'serviceadmin', password }).expect(200);
    const { items: [service] } = (await admin.get('/api/services').expect(200)).body as { items: ServiceView[] };
    const [hymns, orchestra, communion, closing, postlude] = [
      'Hymns 1–3', 'Orchestra: Hymns 1–3', 'Communion', 'Closing hymn', 'Postlude',
    ].map(name => service.segments.find(segment => segment.name === name)!);
    expect(closing.assignmentLink).toEqual({ mode: 'preferred', sourceSegmentIds: [communion.id, hymns.id] });
    expect(postlude.assignmentLink).toEqual({ mode: 'preferred', sourceSegmentIds: [closing.id] });
    const path = `/api/services/${service.id}/segments`;
    const { id: closingId, ...closingInput } = closing;
    for (const id of [closingId, postlude.id, orchestra.id, randomUUID()]) {
      await admin.patch(`${path}/${closingId}`).set(headers).send({
        ...closingInput, expectedRevision: service.revision,
        assignmentLink: { mode: 'required', sourceSegmentIds: [id] },
      }).expect(400);
    }
    const changed = (await admin.patch(`${path}/${closingId}`).set(headers).send({
      ...closingInput, expectedRevision: service.revision,
      name: 'Final hymn', assignmentLink: { mode: 'required', sourceSegmentIds: [hymns.id, communion.id] },
    }).expect(200)).body as ServiceView;
    expect(changed.segments.find(segment => segment.id === closingId)).toMatchObject({
      name: 'Final hymn', assignmentLink: { mode: 'required', sourceSegmentIds: [hymns.id, communion.id] },
    });
    expect(changed.segments.find(segment => segment.id === postlude.id)?.assignmentLink).toEqual(postlude.assignmentLink);
    const removed = (await admin.delete(`${path}/${communion.id}?expectedRevision=${changed.revision}`)
      .set(headers).expect(200)).body as ServiceView;
    expect(removed.segments.find(segment => segment.id === closingId)?.assignmentLink)
      .toEqual({ mode: 'required', sourceSegmentIds: [hymns.id] });
  });
});
