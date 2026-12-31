import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { assignments, notifications, occurrences, occurrenceSegments, rosters, teams, users } from '../src/database/schema';
import { AccountMail } from '../src/mail/account-mail';
import { PushService } from '../src/notifications/push.service';
import { ServingRemindersService } from '../src/notifications/serving-reminders.service';

jest.mock('web-push', () => ({ ...jest.requireActual('web-push'), sendNotification: jest.fn() }));

const headers = { Origin: 'http://localhost:3000', 'X-Gather-Request': '1' };
const path = '/api/me/push-subscriptions';
const name = 'gather_test_' + randomUUID().replaceAll('-', '');
const url = new URL(databaseUrl());
const pool = new Pool({ connectionString: url.href });
const original = process.env;
const password = 'push-test-password';
let app: INestApplication;
let created = false;
let aliceId: string;
let bobId: string;

beforeAll(async () => {
  if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname)) throw Error('Use local PostgreSQL');
  await pool.query(`CREATE DATABASE "${name}"`);
  created = true;
  url.pathname = '/' + name;
  const { publicKey, privateKey } = generateVAPIDKeys();
  process.env = { ...original, DATABASE_URL: url.href, WEB_ORIGIN: headers.Origin, AUTH_SECRET: randomUUID(),
    VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: 'mailto:push@example.test' };
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AccountMail).useValue({ send: jest.fn() }).compile();
  app = module.createNestApplication();
  await app.init();
  const { db } = app.get(DatabaseService);
  await migrate(db, { migrationsFolder: './drizzle' });
  const passwordHash = await hash(password);
  const [alice, bob] = await db.insert(users).values(['alice', 'bob'].map(username => ({
    username, passwordHash, firstName: username, lastName: 'Volunteer', email: username + '@example.test',
    status: 'active' as const, emailVerifiedAt: new Date(),
  }))).returning({ id: users.id });
  aliceId = alice.id;
  bobId = bob.id;
});

afterAll(async () => {
  await app?.close();
  process.env = original;
  if (created) await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
  await pool.end();
});

it('registers devices, isolates accounts and sessions, and retires expired subscriptions', async () => {
  const alice = request.agent(app.getHttpServer());
  const otherAliceSession = request.agent(app.getHttpServer());
  const bob = request.agent(app.getHttpServer());
  const login = (agent: typeof alice, username: string) => agent.post('/api/auth/login').set(headers).send({ username, password }).expect(200);
  await login(alice, 'alice');
  await login(otherAliceSession, 'alice');
  await login(bob, 'bob');
  await request(app.getHttpServer()).get(path).expect(401);
  const browser = { endpoint: 'https://fcm.googleapis.com/fcm/send/test-device', label: 'Android',
    keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) } };
  await alice.post(path).set(headers).send({ userId: aliceId, ...browser, endpoint: 'https://example.test/private' }).expect(400);
  await bob.post(path).set(headers).send({ userId: aliceId, ...browser }).expect(400);
  await alice.post(path).set(headers).send({ userId: aliceId, ...browser }).expect(204);
  await alice.post(path).set(headers).send({ userId: aliceId, ...browser }).expect(204);
  const response = await alice.get(path).expect(200);
  expect(response.body.devices).toHaveLength(1);
  expect(response.body.devices[0]).toMatchObject({ label: 'Android', currentSession: true });
  expect(response.text).not.toContain(browser.endpoint);
  expect(response.text).not.toContain(browser.keys.auth);
  const id = response.body.devices[0].id;
  await otherAliceSession.post(path + '/' + id + '/test').set(headers).send({}).expect(404);
  await bob.delete(path + '/' + id).set(headers).expect(204);
  await bob.post(path + '/' + id + '/test').set(headers).send({}).expect(404);
  expect(sendNotification).not.toHaveBeenCalled();
  jest.mocked(sendNotification).mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
  await alice.post(path + '/' + id + '/test').set(headers).send({}).expect(204);
  expect(sendNotification).toHaveBeenCalledWith({ endpoint: browser.endpoint, keys: browser.keys },
    '{"kind":"gather.push-test"}', expect.objectContaining({ TTL: 60 }));
  await bob.post(path).set(headers).send({ userId: bobId, ...browser }).expect(204);
  expect((await alice.get(path).expect(200)).body.devices).toEqual([]);
  await alice.post(path + '/' + id + '/test').set(headers).send({}).expect(404);
  jest.mocked(sendNotification).mockRejectedValueOnce({ statusCode: 410 });
  await bob.post(path + '/' + id + '/test').set(headers).send({}).expect(404);
  expect((await bob.get(path).expect(200)).body.devices).toEqual([]);
  await alice.post(path).set(headers).send({ userId: aliceId, ...browser }).expect(204);
  const [beforeRemoval] = (await alice.get(path).expect(200)).body.devices;
  await otherAliceSession.delete(path + '/' + beforeRemoval.id).set(headers).expect(204);
  expect((await alice.get(path).expect(200)).body.devices).toEqual([]);
  await alice.post(path).set(headers).send({ userId: aliceId, ...browser }).expect(204);
  const [registered] = (await alice.get(path).expect(200)).body.devices;
  await alice.post('/api/auth/logout').set(headers).expect(204);
  expect((await otherAliceSession.get(path).expect(200)).body.devices).toEqual([]);
  await otherAliceSession.post(path + '/' + registered.id + '/test').set(headers).send({}).expect(404);
});

it('applies account preferences across devices and excludes disabled alerts from a mixed push batch', async () => {
  const alice = request.agent(app.getHttpServer());
  const otherAliceSession = request.agent(app.getHttpServer());
  const bob = request.agent(app.getHttpServer());
  const login = (agent: typeof alice, username: string) => agent.post('/api/auth/login').set(headers).send({ username, password }).expect(200);
  await login(alice, 'alice');
  await login(otherAliceSession, 'alice');
  await login(bob, 'bob');
  const preferences = '/api/me/push-preferences';
  const disable = { userId: aliceId, kind: 'schedule.published', enabled: false };
  await request(app.getHttpServer()).get(preferences).expect(401);
  await alice.get(preferences).expect(200, { disabledKinds: [] });
  await bob.patch(preferences).set(headers).send(disable).expect(403);
  await alice.patch(preferences).set(headers).send({ ...disable, kind: 'unknown' }).expect(400);
  await alice.patch(preferences).set(headers).send(disable).expect(204);
  await alice.patch(preferences).set(headers).send(disable).expect(204);
  await otherAliceSession.get(preferences).expect(200, { disabledKinds: ['schedule.published'] });
  await bob.get(preferences).expect(200, { disabledKinds: [] });

  const keys = { p256dh: 'c'.repeat(87), auth: 'd'.repeat(22) };
  const endpoint = (label: string) => 'https://fcm.googleapis.com/fcm/send/prefs-' + label;
  for (const [agent, userId, label] of [[alice, aliceId, 'phone'], [otherAliceSession, aliceId, 'tablet'], [bob, bobId, 'browser']] as const) {
    await agent.post(path).set(headers).send({ userId, label, endpoint: endpoint(label), keys }).expect(204);
  }
  const { db } = app.get(DatabaseService);
  const [first, changed] = await db.insert(occurrences).values([2, 9].map(days => ({
    date: new Date(Date.now() + days * 86400000).toISOString().slice(0, 10),
    time: '09:00', timezone: 'UTC', name: days === 2 ? 'New service' : 'Changed service',
  }))).returning();
  const batchId = randomUUID();
  const visibleAt = new Date(Date.now() - 2000);
  await db.insert(notifications).values([aliceId, bobId].flatMap(userId => [
    { userId, batchId, visibleAt, relatedEntityId: first.id, kind: 'schedule.published', dedupeKey: randomUUID() },
    { userId, batchId, visibleAt, relatedEntityId: changed.id, kind: 'schedule.changed', dedupeKey: randomUUID() },
  ]));
  const send = jest.mocked(sendNotification).mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  await app.get(PushService).sendScheduleNotice({ batchId });
  expect(send).toHaveBeenCalledTimes(3);
  const payloadFor = (label: string) => JSON.parse(send.mock.calls.find(([device]) => device.endpoint === endpoint(label))?.[1] as string);
  for (const label of ['phone', 'tablet']) {
    expect(payloadFor(label)).toMatchObject({ title: 'Assignments changed', occurrenceId: changed.id, date: changed.date });
  }
  expect(payloadFor('browser')).toMatchObject({ title: 'Schedule updated', occurrenceId: first.id, date: first.date });
  const bell = await alice.get('/api/notifications').expect(200);
  expect(bell.body.items.map(({ title }: { title: string }) => title)).toEqual(['Schedule published', 'Assignments changed']);

  send.mockClear();
  await otherAliceSession.patch(preferences).set(headers).send({ ...disable, kind: 'schedule.changed' }).expect(204);
  await app.get(PushService).sendScheduleNotice({ batchId });
  expect(send).toHaveBeenCalledTimes(1);
  expect(payloadFor('browser').title).toBe('Schedule updated');
  await alice.patch(preferences).set(headers).send({ ...disable, enabled: true }).expect(204);
  await otherAliceSession.get(preferences).expect(200, { disabledKinds: ['schedule.changed'] });
});

it('delivers opted-in serving reminders at the earliest published assignment and respects roster changes', async () => {
  const { db } = app.get(DatabaseService);
  const [member] = await db.insert(users).values({
    username: 'remindme', passwordHash: await hash(password), firstName: 'Reminder', lastName: 'Member',
    email: 'remindme@example.test', status: 'active', emailVerifiedAt: new Date(),
  }).returning();
  const viewer = request.agent(app.getHttpServer());
  await viewer.post('/api/auth/login').set(headers).send({ username: member.username, password }).expect(200);
  const settings = '/api/me/serving-reminder-preferences';
  const save = (change: { enabled: boolean } | { reminderMinutes: number[] }) =>
    viewer.patch(settings).set(headers).send({ userId: member.id, ...change });
  await viewer.get(settings).expect(200, { enabled: false, reminderMinutes: [] });
  await save({ enabled: true }).expect(200, { enabled: true, reminderMinutes: [60] });
  for (const reminderMinutes of [[4], [4321], [5.5], [60, 60]]) await save({ reminderMinutes }).expect(400);
  await save({ reminderMinutes: [] }).expect(200, { enabled: true, reminderMinutes: [] });
  await save({ reminderMinutes: [5, 1440, 4320] }).expect(200, { enabled: true, reminderMinutes: [4320, 1440, 5] });
  await viewer.get(settings).expect(200, { enabled: true, reminderMinutes: [4320, 1440, 5] });
  await viewer.post(path).set(headers).send({ userId: member.id, label: 'Reminder phone',
    endpoint: 'https://fcm.googleapis.com/fcm/send/serving-reminder', keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) },
  }).expect(204);

  const firstStart = new Date(Date.now() + 5 * 86400000);
  const day = firstStart.toISOString().slice(0, 10);
  const [service] = await db.insert(occurrences).values({ date: day, time: '09:00', name: 'Rehearsal', timezone: 'UTC' }).returning();
  const [team] = await db.select().from(teams).limit(1);
  const segments = await db.insert(occurrenceSegments).values([0, 30].map(offset => ({
    name: 'Segment ' + offset, occurrenceId: service.id, teamId: team.id, startOffsetMinutes: offset,
    endOffsetMinutes: offset + 15, startAt: new Date(firstStart.getTime() + offset * 60000),
    endAt: new Date(firstStart.getTime() + (offset + 15) * 60000), staffingMode: 'count' as const, targetCount: 1,
  }))).returning();
  const [roster] = await db.insert(rosters).values({ occurrenceId: service.id, status: 'draft' }).returning();
  await db.insert(assignments).values(segments.map(segment => ({
    occurrenceId: service.id, segmentId: segment.id, rosterId: roster.id, userId: member.id, source: 'manual' as const,
  })));
  const run = app.get(ServingRemindersService).run.bind(app.get(ServingRemindersService));
  const dayReminder = new Date(firstStart.getTime() - 1440 * 60000);
  const fiveMinuteReminder = new Date(firstStart.getTime() - 5 * 60000);
  const send = jest.mocked(sendNotification).mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  await run(dayReminder);
  expect(send).not.toHaveBeenCalled();
  await db.update(rosters).set({ status: 'published', publishedAt: new Date(dayReminder.getTime() + 1000) }).where(eq(rosters.id, roster.id));
  await run(new Date(dayReminder.getTime() + 2000));
  expect(send).not.toHaveBeenCalled();
  await db.update(rosters).set({ status: 'published', publishedAt: new Date() }).where(eq(rosters.id, roster.id));
  await run(new Date(dayReminder.getTime() - 1000));
  expect(send).not.toHaveBeenCalled();
  await Promise.all([run(dayReminder), run(dayReminder)]);
  expect(send).toHaveBeenCalledTimes(1);
  const [[device, payload]] = send.mock.calls;
  expect(device.endpoint).toBe('https://fcm.googleapis.com/fcm/send/serving-reminder');
  expect(JSON.parse(payload as string)).toMatchObject({ kind: 'gather.schedule', date: day, occurrenceId: service.id, title: 'Serving reminder' });
  expect(JSON.parse(payload as string).body).toContain('Rehearsal');
  send.mockClear();
  await run(new Date(dayReminder.getTime() + 30 * 60000));
  expect(send).not.toHaveBeenCalled();
  await db.update(occurrences).set({ canceledAt: new Date() }).where(eq(occurrences.id, service.id));
  await run(fiveMinuteReminder);
  expect(send).not.toHaveBeenCalled();
  await db.update(occurrences).set({ canceledAt: null }).where(eq(occurrences.id, service.id));
  await save({ enabled: false }).expect(200, { enabled: false, reminderMinutes: [4320, 1440, 5] });
  await run(fiveMinuteReminder);
  expect(send).not.toHaveBeenCalled();
  await save({ enabled: true }).expect(200, { enabled: true, reminderMinutes: [4320, 1440, 5] });
  await db.update(assignments).set({ removedAt: new Date(), removalReason: 'manual' }).where(eq(assignments.occurrenceId, service.id));
  await run(fiveMinuteReminder);
  expect(send).not.toHaveBeenCalled();

  await db.update(assignments).set({ removedAt: null, removalReason: null }).where(eq(assignments.occurrenceId, service.id));
  const movedDay = new Date(firstStart.getTime() + 86400000).toISOString().slice(0, 10);
  await db.update(occurrences).set({ date: movedDay }).where(eq(occurrences.id, service.id));
  await db.update(occurrenceSegments).set({
    startAt: sql`${occurrenceSegments.startAt} + interval '1 day'`,
    endAt: sql`${occurrenceSegments.endAt} + interval '1 day'`,
  }).where(eq(occurrenceSegments.occurrenceId, service.id));
  await run(fiveMinuteReminder);
  expect(send).not.toHaveBeenCalled();
  const movedReminder = new Date(fiveMinuteReminder.getTime() + 86400000);
  await run(new Date(movedReminder.getTime() - 1000));
  expect(send).not.toHaveBeenCalled();
  await run(movedReminder);
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(send.mock.calls[0][1] as string)).toMatchObject({ occurrenceId: service.id, date: movedDay });
  expect(send.mock.calls[0][2]).toMatchObject({ TTL: 300 });
});

it('accepts scheduler calls only with the configured bearer secret', async () => {
  process.env.CRON_SECRET = 'test-serving-reminders-secret';
  const scheduler = '/api/internal/serving-reminders';
  const http = request(app.getHttpServer());
  await http.get(scheduler).expect(401);
  await http.get(scheduler).set({ Authorization: 'Bearer wrong-serving-reminders' }).expect(401);
  await http.get(scheduler).set({ Authorization: 'Bearer ' + process.env.CRON_SECRET }).expect(200, { attempted: 0, accepted: 0 });
  delete process.env.CRON_SECRET;
  await http.get(scheduler).expect(503);
});
