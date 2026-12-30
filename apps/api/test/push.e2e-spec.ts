import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { users } from '../src/database/schema';
import { AccountMail } from '../src/mail/account-mail';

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
