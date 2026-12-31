import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as request from 'supertest';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { databaseUrl } from '../src/database/database-url';
import { pushSubscriptions, segmentPreferences, sessions, teamMembers, unavailableDates, users } from '../src/database/schema';
import { listInbox } from '../src/notifications/inbox';
import { SchedulesService } from '../src/scheduling/schedules.service';

jest.mock('web-push', () => ({ ...jest.requireActual('web-push'), sendNotification: jest.fn() }));

const origin = 'http://localhost:3000';
const headers = { Origin: origin, 'X-Gather-Request': '1' };
const password = 'test-schedule-password';
const firstSunday = new Date();
firstSunday.setUTCMonth(firstSunday.getUTCMonth() + 1, 1);
firstSunday.setUTCDate(1 + (7 - firstSunday.getUTCDay()) % 7);
const date = firstSunday.toISOString().slice(0, 10);
const anniversary = new Date(date);
anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
const range = 'from=' + date + '&to=' + date;
const generation = { from: date, to: date, mode: 'fill' };

describe('Persisted draft scheduling', () => {
  let app: INestApplication;
  const name = 'gather_test_' + randomUUID().replaceAll('-', '');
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
    const db = app.get(DatabaseService).db;
    const previous = await mkdtemp(join(tmpdir(), 'gather-rosters-migration-'));
    try {
      await cp('./drizzle', previous, { recursive: true });
      const journalPath = join(previous, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8'));
      const entries = journal.entries;
      journal.entries = entries.filter((entry: { idx: number }) => entry.idx <= 6);
      await writeFile(journalPath, JSON.stringify(journal));
      await migrate(db, { migrationsFolder: previous });
      await db.$client.query(`
        insert into users (first_name, last_name, email, username, password_hash, status, is_admin, email_verified_at)
        values ('Schedule', 'Admin', 'admin@example.test', 'scheduleadmin', $1, 'active', true, now())
      `, [await hash(password)]);
      await db.$client.query(`
        insert into users (first_name, last_name, email, google_sub, status, email_verified_at)
        values ('Legacy', 'Member', 'legacy@example.test', 'legacy-roster', 'active', now());
        insert into occurrences (local_date, local_start_time, timezone, name, status, published_at)
        values ('2020-01-05', '10:00', 'America/Los_Angeles', 'Legacy draft', 'draft', null),
          ('2020-01-12', '23:59', 'America/Los_Angeles', 'Legacy published', 'published', now()),
          ('2020-01-19', '10:00', 'America/Los_Angeles', 'Legacy canceled', 'canceled', now());
        insert into occurrence_segments (occurrence_id, team_id, name, start_offset_min, end_offset_min, staffing_mode, target_count)
        select o.id, t.id, 'Welcome', 0, 5, 'count', 1 from occurrences o cross join teams t where t.short_name = 'Hospitality';
        insert into assignments (occurrence_segment_id, user_id, source, removed_at, removal_reason)
        select s.id, u.id, 'manual', case when o.name = 'Legacy canceled' then now() end,
          case when o.name = 'Legacy canceled' then 'manual' end
        from occurrence_segments s join occurrences o on s.occurrence_id = o.id cross join users u where u.google_sub = 'legacy-roster';
        insert into notifications (user_id, related_entity_id, kind, dedupe_key, visible_at)
        select u.id, o.id, 'schedule.published', 'legacy-published', '2020-01-01'::timestamptz
        from occurrences o cross join users u where o.name = 'Legacy published' and u.google_sub = 'legacy-roster';
        insert into occurrence_segments (occurrence_id, team_id, name, start_offset_min, end_offset_min, staffing_mode, target_count, canceled_at)
        select o.id, t.id, segment.name, 5, segment.end_offset, 'count', 1, segment.canceled_at
        from occurrences o cross join teams t cross join (values
          ('Closing', 10, null::timestamptz), ('Canceled later segment', 20, now())
        ) as segment(name, end_offset, canceled_at)
        where o.name = 'Legacy published' and t.short_name = 'Hospitality';
      `);
      journal.entries = entries.filter((entry: { idx: number }) => entry.idx <= 9);
      await writeFile(journalPath, JSON.stringify(journal));
      await migrate(db, { migrationsFolder: previous });
      await db.$client.query(`
        insert into occurrences (local_date, local_start_time, timezone, name)
        select day, '10:00', 'America/Los_Angeles', 'Bulk fixture'
        from generate_series(date '2020-02-01', date '2020-02-04', interval '1 day') day;
        insert into rosters (occurrence_id, status, published_at)
        select id, 'published', '2020-01-30 12:00:00Z' from occurrences where name = 'Bulk fixture';
        insert into occurrence_segments (occurrence_id, team_id, name, start_offset_min, end_offset_min, staffing_mode, target_count)
        select o.id, t.id, 'Welcome', 0, 5, 'count', 1 from occurrences o cross join teams t
        where o.name = 'Bulk fixture' and t.short_name = 'Hospitality';
        insert into assignments (occurrence_segment_id, occurrence_id, roster_id, user_id, source)
        select s.id, o.id, r.id, u.id, 'manual'
        from occurrences o join rosters r on r.occurrence_id = o.id
        join occurrence_segments s on s.occurrence_id = o.id cross join users u
        where o.name = 'Bulk fixture' and u.google_sub = 'legacy-roster';
        insert into notifications (user_id, related_entity_id, kind, dedupe_key, visible_at, read_at)
        select u.id, o.id, 'schedule.published', 'schedule.published/' || r.id || '/' || u.id,
          '2020-01-30 11:59:59Z'::timestamptz + greatest(0, o.local_date - date '2020-02-02') * interval '1 microsecond',
          case when o.local_date = '2020-02-01' then '2020-01-31'::timestamptz end
        from occurrences o join rosters r on r.occurrence_id = o.id cross join users u
        where o.name = 'Bulk fixture' and (u.google_sub = 'legacy-roster' or o.local_date = '2020-02-01');
      `);
      await migrate(db, { migrationsFolder: './drizzle' });
    } finally {
      await rm(previous, { recursive: true, force: true });
    }
  });

  afterAll(async () => {
    await app?.close();
    if (originalUrl) process.env.DATABASE_URL = originalUrl;
    else delete process.env.DATABASE_URL;
    if (created) await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
    await pool.end();
  });

  it('migrates current and removed assignments into their original occurrence versions', async () => {
    const { db } = app.get(DatabaseService);
    const { rows } = await db.$client.query(`
      select o.name, r.status, o.canceled_at is not null as canceled, a.source, a.removal_reason
      from occurrences o join rosters r on r.occurrence_id = o.id
      join assignments a on a.roster_id = r.id and a.occurrence_id = o.id where o.name like 'Legacy %' order by o.local_date
    `);
    expect(rows).toEqual([
      { name: 'Legacy draft', status: 'draft', canceled: false, source: 'manual', removal_reason: null },
      { name: 'Legacy published', status: 'published', canceled: false, source: 'manual', removal_reason: null },
      { name: 'Legacy canceled', status: 'published', canceled: true, source: 'manual', removal_reason: 'manual' },
    ]);
    const { rows: [legacy] } = await db.$client.query("select id from users where google_sub = 'legacy-roster'");
    const schedules = app.get(SchedulesService);
    const overnight = await schedules.commitments(legacy.id, '2020-01-12');
    expect(overnight.items).toEqual([expect.objectContaining({
      name: 'Welcome', startAt: '2020-01-13T07:59:00.000Z', endAt: '2020-01-13T08:04:00.000Z',
      serviceEndAt: '2020-01-13T08:09:00.000Z',
    })]);
    const at = (instant: string) => db.transaction(tx => listInbox(tx, { id: legacy.id, isAdmin: false }, new Date(instant)));
    expect((await at('2020-01-13T08:08:59.999Z')).items).toEqual([
      expect.objectContaining({ title: 'Schedule published', body: 'Legacy published', expiresAt: '2020-01-13T08:09:00.000Z' }),
    ]);
    expect((await at('2020-01-13T08:09:00.000Z')).items).toEqual([]);
    await expect(schedules.commitments(legacy.id, '2020-01-13')).resolves.toEqual(overnight);
    await expect(schedules.commitments(legacy.id, '2020-01-14')).resolves.toEqual({ items: [] });
    await expect(schedules.commitments(legacy.id, '2020-01-05')).resolves.toEqual({ items: [] });
    await expect(schedules.commitments(legacy.id, '2020-01-19')).resolves.toEqual({ items: [] });
  });

  it('groups legacy notices by exact publish operation and recipient, preserving reads and separate single publishes', async () => {
    const { db } = app.get(DatabaseService);
    const { rows } = await db.$client.query(`
      select u.id, u.is_admin from users u order by u.is_admin
    `);
    const inbox = (user: { id: string; is_admin: boolean }) => db.transaction(tx =>
      listInbox(tx, { id: user.id, isAdmin: user.is_admin }, new Date('2020-01-31T12:00Z')));
    const { items } = await inbox(rows[0]);
    expect(items).toHaveLength(4);
    expect(items.every(item => item.title === 'Schedule published')).toBe(true);
    expect(items[2].id).toBe(items[3].id);
    expect(new Set(items.map(item => item.id)).size).toBe(3);
    expect(items.filter(item => item.read).map(item => item.date)).toEqual(['2020-02-01']);
    const admin = await inbox(rows[1]);
    expect(admin.items).toHaveLength(1);
    expect(admin.items[0].id).not.toBe(items[2].id);
    expect(admin.items[0].title).toBe('Assignments changed');
  });

  it('previews, saves, and reloads isolated drafts with stable IDs and assignment history', async () => {
    const { db } = app.get(DatabaseService);
    const profile = { firstName: 'Alex', lastName: 'Lee', email: 'schedule@example.test' };
    const [volunteer] = await db.insert(users).values({ ...profile, username: 'volunteer',
      passwordHash: await hash(password), status: 'active', emailVerifiedAt: new Date() }).returning();
    const admin = request.agent(app.getHttpServer());
    const member = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').set(headers).send({ username: 'scheduleadmin', password }).expect(200);
    await member.post('/api/auth/login').set(headers).send({ username: 'volunteer', password }).expect(200);
    const vapid = generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:push@example.test';
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, volunteer.id));
    const [adminSession] = await db.select().from(sessions).where(eq(sessions.userId, (await admin.get('/api/me')).body.id));
    const testDevices = ['android', 'iphone'];
    await db.insert(pushSubscriptions).values([
      ...testDevices.map(label => ({ sessionId: session.id, label })),
      { sessionId: adminSession.id, label: 'unaffected-admin' },
    ].map(device => ({ ...device, endpoint: 'https://fcm.googleapis.com/fcm/send/' + device.label,
      p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) })));
    const send = jest.mocked(sendNotification);
    send.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    await request(app.getHttpServer()).get('/api/schedules?' + range).expect(401);
    const commitments = '/api/me/commitments?date=' + date;
    await request(app.getHttpServer()).get(commitments).expect(401);
    await member.get('/api/me/commitments?date=2027-02-30').expect(400);
    await member.get('/api/schedules?' + range + '&includeDrafts=true').expect(403);
    await member.post('/api/schedules/generate').set(headers).send({ ...generation, previewOnly: true }).expect(403);
    await admin.get('/api/schedules?from=2027-02-30&to=2027-03-01').expect(400);
    await admin.post('/api/schedules/generate').set(headers)
      .send({ ...generation, to: anniversary.toISOString().slice(0, 10), previewOnly: true }).expect(400);
    const { items: [seed] } = (await admin.get('/api/services').expect(200)).body;
    const prelude = seed.segments.find((item: { name: string }) => item.name === 'Prelude');
    expect(prelude.durationMinutes).toBe(5);
    await db.insert(teamMembers).values({ teamId: prelude.teamId, userId: volunteer.id });
    await db.insert(segmentPreferences).values({ segmentId: prelude.id, teamId: prelude.teamId, userId: volunteer.id, frequencyPercent: 100 });
    const list = '/api/schedules?' + range + '&includeDrafts=true';
    const personalSegments = async (agent: typeof member) =>
      (await agent.get('/api/schedules?' + range).expect(200)).body.items[0].segments
        .filter((segment: { isMyAssignment?: true }) => segment.isMyAssignment)
        .map((segment: { name: string }) => segment.name);
    const preview = await admin.post('/api/schedules/generate').set(headers).send({ ...generation, previewOnly: true }).expect(200);
    expect(preview.body).toMatchObject({ wouldCreate: 1, wouldUpdate: 0, conflicts: [] });
    expect(preview.body.shortages).not.toContainEqual(expect.objectContaining({ segmentName: 'Prelude' }));
    const { items: [calendarService] } = (await admin.get(list).expect(200)).body;
    expect(calendarService).toMatchObject({ status: 'unassigned', date });
    expect(calendarService.segments).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Prelude', people: [] })]));
    await member.get('/api/occurrences/' + calendarService.id).expect(200, calendarService);
    expect((await db.$client.query('select count(*) from occurrences where local_date = $1', [date])).rows[0].count).toBe('0');
    const upcoming = new Date(date);
    upcoming.setUTCDate(upcoming.getUTCDate() + 7);
    const nextDate = upcoming.toISOString().slice(0, 10);
    const nextId = seed.id + '~' + nextDate;
    const nextPath = '/api/occurrences/' + nextId;
    await admin.get(nextPath + '/segments/' + prelude.id + '/candidates').expect(200, {
      items: [{ id: volunteer.id, firstName: 'Alex', lastName: 'Lee' }],
    });
    const manual = (await admin.patch(nextPath + '/segments/' + prelude.id + '/assignments').set(headers)
      .send({ expectedRevision: 0, userIds: [volunteer.id] }).expect(200)).body;
    expect(manual).toMatchObject({ id: nextId, status: 'draft' });
    expect((await member.get(nextPath).expect(200)).body.status).toBe('unassigned');
    await admin.post(nextPath + '/discard-draft').set(headers).send({ expectedRevision: manual.revision }).expect(200);
    const input = { ...generation, previewOnly: false, previewToken: preview.body.previewToken };
    const key = preview.body.idempotencyKey;
    const save = (idempotencyKey: string) => admin.post('/api/schedules/generate').set(headers)
      .set('Idempotency-Key', idempotencyKey).send(input);
    const [saved, replay] = await Promise.all([save(key), save(key)]);
    expect(saved.status).toBe(200);
    expect(replay.body).toEqual(saved.body);
    expect(saved.body).toMatchObject({ created: 1, updated: 0, firstDate: date });
    expect((await save(randomUUID())).status).toBe(409);
    await admin.post('/api/schedules/generate').set(headers).set('Idempotency-Key', key).send({ ...input, mode: 'reset' }).expect(409);
    const { items: [draft] } = (await admin.get(list).expect(200)).body;
    expect(draft).toMatchObject({ id: calendarService.id, date, originalDate: date, status: 'draft', revision: 1, segments: expect.arrayContaining([
      expect.objectContaining({ name: 'Prelude', startOffsetMinutes: -10, endOffsetMinutes: -5, people: [
        { id: volunteer.id, firstName: 'Alex', lastName: 'Lee' },
      ] }),
    ]) });
    await admin.get('/api/occurrences/' + draft.id).expect(200, draft);
    const path = '/api/occurrences/' + draft.id;
    const memberDraft = (await member.get(path).expect(200)).body;
    expect(memberDraft.status).toBe('unassigned');
    expect(memberDraft.segments.every((item: { people: unknown[] }) => !item.people.length)).toBe(true);
    expect(await personalSegments(member)).toEqual([]);
    await member.get(commitments).expect(200, { items: [] });
    await member.post(path + '/publish').set(headers).send({ expectedRevision: draft.revision }).expect(403);
    const inbox = '/api/notifications';
    expect((await member.get(inbox).expect(200)).body.items).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    const { revision: publishedRevision } = (await admin.post(path + '/publish').set(headers)
      .send({ expectedRevision: draft.revision }).expect(200)).body;
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people)
      .toEqual([{ id: volunteer.id, firstName: 'Alex', lastName: 'Lee' }]);
    const avatarVersion = randomUUID();
    await db.update(users).set({ avatarVersion }).where(eq(users.id, volunteer.id));
    const expectPushToDevices = (firstDate: string, occurrenceId: string, title: string, body: string) => {
      expect(send.mock.calls.map(([device]) => device.endpoint).sort()).toEqual(
        testDevices.map(label => 'https://fcm.googleapis.com/fcm/send/' + label));
      for (const [, payload] of send.mock.calls) {
        expect(JSON.parse(payload as string)).toMatchObject({ kind: 'gather.schedule', date: firstDate, occurrenceId, title, body });
      }
      send.mockClear();
    };
    const shortDate = (day: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(day));
    const shortTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
      .format(new Date('2000-01-01T' + calendarService.time + ':00Z'));
    const scheduleBody = calendarService.name + ' · ' + shortDate(date) + ' at ' + shortTime;
    expectPushToDevices(date, draft.id, 'Schedule published', scheduleBody);
    const publishedPeople = async (agent: typeof member) => (await agent.get('/api/schedules?' + range).expect(200)).body.items[0].segments
      .find((item: { name: string }) => item.name === 'Prelude').people;
    expect(await publishedPeople(member)).toEqual([{
      id: volunteer.id, firstName: 'Alex', lastName: 'Lee', avatarUrl: `/api/people/${volunteer.id}/avatar/${avatarVersion}`,
    }]);
    await db.update(users).set({ status: 'suspended' }).where(eq(users.id, volunteer.id));
    expect(await publishedPeople(admin)).toEqual([{ id: volunteer.id, firstName: 'Alex', lastName: 'Lee' }]);
    await db.update(users).set({ status: 'active', avatarVersion: null }).where(eq(users.id, volunteer.id));
    expect(await personalSegments(member)).toEqual(['Prelude']);
    expect(await personalSegments(admin)).toEqual([]);
    const publishedCommitments = (await member.get(commitments).expect(200)).body;
    expect(publishedCommitments.items).toEqual([expect.objectContaining({
      name: 'Prelude', serviceName: calendarService.name, teamName: 'Music team',
      startAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), endAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    })]);
    const published = (await member.get(inbox).expect(200)).body.items;
    expect(published).toEqual([expect.objectContaining({
      title: 'Schedule published', body: calendarService.name, date, target: 'schedule',
      expiresAt: publishedCommitments.items[0].serviceEndAt, read: false,
    })]);
    expect((await admin.get(inbox)).body.items).toEqual([]);
    await member.post(inbox + '/read-all').set(headers).expect(204);
    expect((await member.get(inbox)).body.items[0].read).toBe(true);
    await admin.get(commitments).expect(200, { items: [] });
    const { id: preludeId } = draft.segments.find((item: { name: string }) => item.name === 'Prelude');
    const edited = (await admin.patch(path + '/segments/' + preludeId + '/assignments').set(headers)
      .send({ expectedRevision: publishedRevision, userIds: [] }).expect(200)).body;
    const { id: templateSegmentId, ...preludeInput } = prelude;
    const { revision: templateRevision } = (await admin.patch(`/api/services/${seed.id}/segments/${templateSegmentId}`).set(headers)
      .send({ ...preludeInput, printName: 'Opening music', expectedRevision: seed.revision }).expect(200)).body;
    const { items: [printable] } = (await admin.get('/api/schedules?' + range + '&includeDrafts=false').expect(200)).body;
    expect(printable).toMatchObject({ status: 'published', segments: expect.arrayContaining([
      expect.objectContaining({ name: 'Prelude', printName: 'Opening music',
        people: [{ id: volunteer.id, firstName: 'Alex', lastName: 'Lee' }] }),
    ]) });
    expect(edited.status).toBe('draft');
    expect(await personalSegments(member)).toEqual(['Prelude']);
    await member.get(commitments).expect(200, publishedCommitments);
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people).toHaveLength(1);
    const discarded = (await admin.post(path + '/discard-draft').set(headers).send({ expectedRevision: edited.revision }).expect(200)).body;
    expect(discarded.status).toBe('published');
    const revised = (await admin.patch(path + '/segments/' + preludeId + '/assignments').set(headers)
      .send({ expectedRevision: discarded.revision, userIds: [] }).expect(200)).body;
    await admin.post('/api/schedules/publish').set(headers)
      .send({ from: date, to: date, occurrences: [{ id: draft.id, revision: discarded.revision }] }).expect(409);
    expect(send).not.toHaveBeenCalled();
    send.mockRejectedValueOnce({ statusCode: 503 });
    await admin.post('/api/schedules/publish').set(headers)
      .send({ from: date, to: date, occurrences: [{ id: draft.id, revision: revised.revision }] }).expect(200);
    expectPushToDevices(date, draft.id, 'Assignments changed', scheduleBody);
    await admin.post('/api/schedules/publish').set(headers)
      .send({ from: date, to: date, occurrences: [{ id: draft.id, revision: revised.revision }] }).expect(409);
    expect(send).not.toHaveBeenCalled();
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people).toEqual([]);
    expect(await personalSegments(member)).toEqual([]);
    await member.get(commitments).expect(200, { items: [] });
    expect((await db.$client.query("select count(*) from rosters where status = 'superseded'")).rows[0].count).toBe('1');
    expect((await db.$client.query("select count(*) from rosters where status = 'discarded'")).rows[0].count).toBe('2');
    expect((await db.$client.query(
      "select count(*) from notifications where kind in ('schedule.published', 'schedule.changed') and user_id = $1", [volunteer.id],
    )).rows[0].count).toBe('2');
    expect((await member.get(inbox)).body.items).toEqual([
      expect.objectContaining({ title: 'Assignments changed', read: false }),
    ]);
    const { items: [filtered] } = (await admin.get(list + '&teamId=' + prelude.teamId).expect(200)).body;
    expect(filtered.segments.length).toBeLessThan(draft.segments.length);
    expect(filtered.segments.every((item: { teamId: string }) => item.teamId === prelude.teamId)).toBe(true);

    const reset = { ...generation, mode: 'reset' };
    const skipped = (await admin.post('/api/schedules/generate').set(headers).send({ ...reset, previewOnly: true }).expect(200)).body;
    expect(skipped).toMatchObject({ wouldCreate: 0, wouldUpdate: 0, skippedPublished: 1 });
    const beforeFill = (await admin.post('/api/schedules/generate').set(headers).send({ ...generation, previewOnly: true }).expect(200)).body;
    await db.insert(unavailableDates).values({ userId: volunteer.id, localDate: date });
    await admin.post('/api/schedules/generate').set(headers).set('Idempotency-Key', beforeFill.idempotencyKey)
      .send({ ...generation, previewOnly: false, previewToken: beforeFill.previewToken }).expect(409);
    const nextDay = new Date(date);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const movedDate = nextDay.toISOString().slice(0, 10);
    const current = (await admin.get(path).expect(200)).body;
    const moved = (await admin.patch(path).set(headers)
      .send({ kind: 'details', expectedRevision: current.revision, name: 'Moved Sunday service', date: movedDate, time: '12:00' }).expect(200)).body;
    expect(moved).toMatchObject({ id: draft.id, originalDate: date, date: movedDate, time: '12:00' });
    await member.get('/api/schedules?' + range).expect(200, { items: [] });
    const added = (await admin.post(path + '/segments').set(headers).send({
      expectedRevision: moved.revision, name: 'One-time welcome', teamId: prelude.teamId,
      startOffsetMinutes: -15, durationMinutes: 15, staffing: { mode: 'count', count: 2 },
    }).expect(200)).body;
    expect(added.segments).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'One-time welcome' })]));
    const canceled = (await admin.patch(path).set(headers).send({ kind: 'cancel', expectedRevision: added.revision }).expect(200)).body;
    expect((await member.get(path).expect(200)).body.status).toBe('canceled');
    const restored = (await admin.patch(path).set(headers).send({ kind: 'restore', expectedRevision: canceled.revision }).expect(200)).body;
    expect(restored.status).toBe('published');

    const later = new Date(date);
    later.setUTCMonth(later.getUTCMonth() + 1, 1);
    later.setUTCDate(1 + (7 - later.getUTCDay()) % 7);
    const linkedDate = later.toISOString().slice(0, 10);
    const linkedPath = `/api/occurrences/${seed.id}~${linkedDate}`;
    const communion = seed.segments.find((item: { name: string }) => item.name === 'Communion');
    const closing = seed.segments.find((item: { name: string }) => item.name === 'Closing hymn');
    const postlude = seed.segments.find((item: { name: string }) => item.name === 'Postlude');
    await db.insert(segmentPreferences).values([communion, closing, postlude].map(item => ({
      segmentId: item.id, teamId: item.teamId, userId: volunteer.id, frequencyPercent: 100,
    })));
    await admin.patch(`${linkedPath}/segments/${communion.id}/assignments`).set(headers)
      .send({ expectedRevision: 0, userIds: [volunteer.id] }).expect(200);
    const linkedInput = { from: linkedDate, to: linkedDate, mode: 'fill' };
    const linkedPreview = (await admin.post('/api/schedules/generate').set(headers)
      .send({ ...linkedInput, previewOnly: true }).expect(200)).body;
    await admin.post('/api/schedules/generate').set(headers).set('Idempotency-Key', linkedPreview.idempotencyKey)
      .send({ ...linkedInput, previewOnly: false, previewToken: linkedPreview.previewToken }).expect(200);
    const linked = (await admin.get(linkedPath).expect(200)).body;
    for (const item of [communion, closing, postlude]) {
      expect(linked.segments.find((segment: { name: string }) => segment.name === item.name).people)
        .toEqual([expect.objectContaining({ id: volunteer.id })]);
    }
    const publishedLink = (await admin.post(linkedPath + '/publish').set(headers)
      .send({ expectedRevision: linked.revision }).expect(200)).body;
    const linkedPrelude = publishedLink.segments.find((item: { name: string }) => item.name === 'Prelude');
    await admin.patch(`${linkedPath}/segments/${linkedPrelude.id}/assignments`).set(headers)
      .send({ expectedRevision: publishedLink.revision, userIds: [] }).expect(200);
    const { rows: linkedRows } = await db.$client.query(`
      select r.status, s.name, a.commitment_segment_id
      from assignments a join rosters r on r.id = a.roster_id
      join occurrence_segments s on s.id = a.occurrence_segment_id
      where a.commitment_segment_id = $1 and a.removed_at is null order by r.status, s.name
    `, [communion.id]);
    expect(linkedRows).toEqual(['draft', 'published'].flatMap(status => ['Closing hymn', 'Postlude'].map(name => ({
      status, name, commitment_segment_id: communion.id,
    }))));
    send.mockClear();
    const renamed = (await admin.patch(linkedPath).set(headers).send({
      kind: 'details', expectedRevision: (await admin.get(linkedPath)).body.revision,
      name: 'Renamed service', date: linkedDate, time: publishedLink.time,
    }).expect(200)).body;
    expect(send).not.toHaveBeenCalled();
    const nextLinkedDay = new Date(linkedDate);
    nextLinkedDay.setUTCDate(nextLinkedDay.getUTCDate() + 1);
    const movedLinkedDate = nextLinkedDay.toISOString().slice(0, 10);
    const shifted = (await admin.patch(linkedPath).set(headers).send({
      kind: 'details', expectedRevision: renamed.revision,
      name: 'Later service', date: movedLinkedDate, time: '15:00',
    }).expect(200)).body;
    const lastEnd = (await member.get('/api/me/commitments?date=' + movedLinkedDate)).body.items[0].serviceEndAt;
    const latestNotice = async () => (await member.get(inbox).expect(200)).body.items
      .filter((row: { date: string }) => row.date === movedLinkedDate);
    const movedBody = 'Later service · ' + shortDate(movedLinkedDate) + ' at 3:00 PM';
    expect((await member.get(linkedPath).expect(200)).body).toMatchObject({ id: publishedLink.id, date: movedLinkedDate });
    expect(await latestNotice()).toEqual([expect.objectContaining({ title: 'Service rescheduled', expiresAt: lastEnd })]);
    expectPushToDevices(movedLinkedDate, publishedLink.id, 'Service rescheduled', movedBody);
    send.mockRejectedValueOnce({ statusCode: 503 });
    const off = (await admin.patch(linkedPath).set(headers).send({ kind: 'cancel', expectedRevision: shifted.revision }).expect(200)).body;
    expect((await member.get(linkedPath).expect(200)).body).toMatchObject({ date: movedLinkedDate, status: 'canceled' });
    expect(await latestNotice()).toEqual([expect.objectContaining({ title: 'Service canceled', expiresAt: lastEnd })]);
    expectPushToDevices(movedLinkedDate, publishedLink.id, 'Service canceled', movedBody);
    await admin.patch(linkedPath).set(headers).send({ kind: 'cancel', expectedRevision: off.revision }).expect(200);
    expect(send).not.toHaveBeenCalled();
    await admin.patch(linkedPath).set(headers).send({ kind: 'restore', expectedRevision: off.revision }).expect(200);
    expect(await latestNotice()).toEqual([expect.objectContaining({ title: 'Service restored', expiresAt: lastEnd })]);
    expect((await member.get(linkedPath).expect(200)).body).toMatchObject({ date: movedLinkedDate, status: 'published' });
    expectPushToDevices(movedLinkedDate, publishedLink.id, 'Service restored', movedBody);
    const [restoration] = await latestNotice();
    await member.post(inbox + '/' + restoration.id + '/dismiss').set(headers).expect(204);
    expect(await latestNotice()).toEqual([]);

    send.mockClear();
    const drafts: { id: string; revision: number; day: string }[] = [];
    for (const weeks of [2, 3]) {
      const target = new Date(date);
      target.setUTCDate(target.getUTCDate() + weeks * 7);
      const day = target.toISOString().slice(0, 10);
      const service = seed.id + '~' + day;
      const result = await admin.patch('/api/occurrences/' + service + '/segments/' + prelude.id + '/assignments')
        .set(headers).send({ expectedRevision: 0, userIds: [volunteer.id] }).expect(200);
      drafts.push({ id: service, revision: result.body.revision, day });
    }
    expect(send).not.toHaveBeenCalled();
    await admin.post('/api/schedules/publish').set(headers).send({
      from: drafts[0].day, to: drafts[1].day, occurrences: drafts.map(({ id, revision }) => ({ id, revision })),
    }).expect(200);
    expectPushToDevices(drafts[0].day, drafts[0].id, 'Schedule updated',
      '2 services · ' + shortDate(drafts[0].day) + ' – ' + shortDate(drafts[1].day));
    const [first, second, unrelated] = (await member.get(inbox)).body.items;
    const batch = [first, second];
    expect(first.groupTemplate).toEqual({ title: 'Schedule updated', body: '{serviceCount} services · {dateRange}' });
    expect(unrelated).toMatchObject({ title: 'Assignments changed', read: false });
    expect(batch[0].id).toEqual(batch[1].id);
    expect(batch[0].expiresAt).not.toEqual(batch[1].expiresAt);
    await member.post(inbox + '/' + batch[0].id + '/read').set(headers).expect(204);
    expect((await member.get(inbox)).body.items).toEqual([...batch.map(item => ({ ...item, read: true })), unrelated]);
    await db.$client.query(`
      update notification_templates set body = 'Your roster for {serviceName}' where kind = 'schedule.published';
      update notification_templates set title = 'New rosters' where kind = 'schedule.batch';
    `);
    expect((await member.get(inbox)).body.items).toEqual([
      ...batch.map(item => ({ ...item, body: 'Your roster for ' + item.body,
        groupTemplate: { ...item.groupTemplate, title: 'New rosters' }, read: true })),
      unrelated,
    ]);
    expect(await db.query.emailDeliveries.findMany()).toEqual([]);

    await admin.delete(`/api/services/${seed.id}?expectedRevision=${templateRevision}`).set(headers).expect(204);
    const { items: [hospitality] } = (await admin.get('/api/teams').expect(200)).body;
    const deletion = await admin.delete(`/api/teams/${hospitality.id}?expectedRevision=${hospitality.revision}`).set(headers).expect(409);
    expect(deletion.body.code).toBe('TEAM_HAS_OCCURRENCES');

    await admin.post('/api/services').set(headers).send({ name: 'Early Sunday service', time: '02:30',
      repeatMode: 'weekday', day: 0, weeksOfMonth: [2], dayOfMonth: null }).expect(201);
    const gapDate = '2027-03-14';
    const gap = (await admin.post('/api/schedules/generate').set(headers)
      .send({ from: gapDate, to: gapDate, mode: 'fill', previewOnly: true }).expect(200)).body;
    expect(gap).toMatchObject({ previewToken: null, wouldCreate: 0, conflicts: [
      { date: gapDate, occurrenceName: 'Early Sunday service', time: '02:30', reason: 'nonexistent' },
    ] });
  }, 20000);

  it('lets members save dated service notes before staffing and keeps history through roster changes', async () => {
    const { db } = app.get(DatabaseService);
    const [recipient] = await db.insert(users).values({
      firstName: 'Music', lastName: 'Volunteer', email: 'notes-recipient@example.test',
      username: 'notesvolunteer', passwordHash: await hash(password), status: 'active', emailVerifiedAt: new Date(),
    }).returning();
    const [editor] = await db.insert(users).values({
      firstName: 'Note', lastName: 'Editor', email: 'notes-editor@example.test',
      username: 'noteseditor', passwordHash: await hash(password), status: 'active', emailVerifiedAt: new Date(),
    }).returning();
    const admin = request.agent(app.getHttpServer());
    const member = request.agent(app.getHttpServer());
    const volunteer = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').set(headers).send({ username: 'scheduleadmin', password }).expect(200);
    await member.post('/api/auth/login').set(headers).send({ username: editor.username, password }).expect(200);
    await volunteer.post('/api/auth/login').set(headers).send({ username: recipient.username, password }).expect(200);
    const { publicKey, privateKey } = generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = publicKey;
    process.env.VAPID_PRIVATE_KEY = privateKey;
    process.env.VAPID_SUBJECT = 'mailto:push@example.test';
    const [recipientSession] = await db.select().from(sessions).where(eq(sessions.userId, recipient.id));
    const [editorSession] = await db.select().from(sessions).where(eq(sessions.userId, editor.id));
    const notesEndpoint = 'https://fcm.googleapis.com/fcm/send/notes-volunteer';
    await db.insert(pushSubscriptions).values([
      { sessionId: recipientSession.id, label: 'Volunteer', endpoint: notesEndpoint },
      { sessionId: editorSession.id, label: 'Editor', endpoint: 'https://fcm.googleapis.com/fcm/send/notes-editor' },
    ].map(device => ({ ...device, p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) })));
    const send = jest.mocked(sendNotification);
    send.mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    const { items: [team] } = (await admin.get('/api/teams').expect(200)).body;
    const { body: service } = await admin.post('/api/services').set(headers).send({
      name: 'Tuesday rehearsal', time: '18:00', repeatMode: 'weekday', day: 2, weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: null,
    }).expect(201);
    const { body: { segments: [prelude] } } = await admin.post('/api/services/' + service.id + '/segments').set(headers).send({
      name: 'Hymns', teamId: team.id, startOffsetMinutes: 0, staffing: { mode: 'count', count: 1 },
      expectedRevision: service.revision, weeksOfMonth: [1, 2, 3, 4, 5],
    }).expect(201);
    const weeksLater = new Date(date);
    weeksLater.setUTCDate(weeksLater.getUTCDate() + 65);
    const notesDate = weeksLater.toISOString().slice(0, 10);
    const id = service.id + '~' + notesDate;
    const occurrence = '/api/occurrences/' + id;
    const notes = occurrence + '/notes';
    const inbox = '/api/notifications';
    const content = 'Opening hymns\n14, 268, 342';
    const save = (agent: typeof member, expectedRevision: number, text: string, notify = true) =>
      agent.patch(notes).set(headers).send({ expectedRevision, text, notify });
    await request(app.getHttpServer()).get(notes).expect(401);
    await request(app.getHttpServer()).patch(notes).set(headers).send({ expectedRevision: 0, text: content }).expect(401);
    await member.get(notes).expect(200, { current: null });
    await save(member, 0, 'x'.repeat(4001)).expect(400);
    const [first, racing] = await Promise.all([save(member, 0, content), save(member, 0, content)]);
    expect([first.status, racing.status].sort()).toEqual([200, 409]);
    expect((first.status === 200 ? first : racing).body.current).toMatchObject({
      revision: 1, text: content, author: { firstName: 'Note', lastName: 'Editor' },
    });
    await member.get('/api/schedules?from=' + notesDate + '&to=' + notesDate).expect(200)
      .expect(({ body }) => expect(body.items).toContainEqual(expect.objectContaining({ id, hasNotes: true })));
    expect((await volunteer.get(inbox).expect(200)).body.items).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    await db.insert(teamMembers).values({ teamId: team.id, userId: recipient.id });
    await db.insert(segmentPreferences).values({ segmentId: prelude.id, teamId: team.id, userId: recipient.id, frequencyPercent: 100 });
    const regenerate = { from: notesDate, to: notesDate, mode: 'regenerate' };
    const { body: preview } = await admin.post('/api/schedules/generate').set(headers)
      .send({ ...regenerate, previewOnly: true }).expect(200);
    await admin.post('/api/schedules/generate').set(headers).set('Idempotency-Key', preview.idempotencyKey)
      .send({ ...regenerate, previewOnly: false, previewToken: preview.previewToken }).expect(200);
    const { body: { revision } } = await admin.get(occurrence).expect(200);
    await volunteer.get(notes).expect(200).expect(({ body }) => expect(body.current.text).toBe(content));
    expect((await volunteer.get(inbox).expect(200)).body.items).toEqual([]);
    await admin.post(occurrence + '/publish').set(headers).send({ expectedRevision: revision }).expect(200);
    send.mockClear();
    await save(member, 1, 'Hymn 501').expect(200);
    const publishedNotices = (await volunteer.get(inbox).expect(200)).body.items;
    const initialNotice = publishedNotices.find((item: { occurrenceId?: string }) => item.occurrenceId === id);
    expect(initialNotice).toBeDefined();
    const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(notesDate));
    const expectNotesPush = () => {
      expect(send).toHaveBeenCalledTimes(1);
      const [[device, payload]] = send.mock.calls;
      expect(device.endpoint).toBe(notesEndpoint);
      expect(JSON.parse(payload as string)).toMatchObject({
        kind: 'gather.schedule', date: notesDate, occurrenceId: id, batchId: initialNotice.id,
        title: initialNotice.title, body: initialNotice.body + ' · ' + shortDate + ' at 6:00 PM',
      });
      expect(payload).not.toContain('Hymn 50');
      send.mockClear();
    };
    expectNotesPush();
    await save(member, 2, 'Hymn 501').expect(200);
    await save(member, 1, 'Stale edit').expect(409);
    expect(send).not.toHaveBeenCalled();
    await volunteer.post(inbox + '/' + initialNotice.id + '/read').set(headers).expect(204);
    await save(member, 2, 'Hymn 502', false).expect(200);
    expect((await volunteer.get(inbox).expect(200)).body.items).toContainEqual({ ...initialNotice, read: true });
    expect(send).not.toHaveBeenCalled();
    send.mockRejectedValueOnce({ statusCode: 503 });
    await save(member, 3, 'Hymn 503').expect(200);
    expectNotesPush();
    const beforeOwnEdit = (await volunteer.get(inbox).expect(200)).body.items;
    await save(volunteer, 4, 'Hymn 504').expect(200);
    expect(send).not.toHaveBeenCalled();
    const afterOwnEdit = (await volunteer.get(inbox).expect(200)).body.items;
    expect(afterOwnEdit).toEqual(beforeOwnEdit);
    await save(member, 5, '   ').expect(200);
    expectNotesPush();
    const { items } = (await volunteer.get(inbox).expect(200)).body;
    expect(items.map((item: { title: string }) => item.title)).toEqual(expect.arrayContaining(['Schedule published', 'Service notes updated']));
    expect(items.filter((item: { occurrenceId?: string }) => item.occurrenceId === id)).toEqual([
      expect.objectContaining({ id: initialNotice.id, date: notesDate, target: 'schedule', read: false }),
    ]);
    expect((await member.get(inbox).expect(200)).body.items).toEqual([]);
    await volunteer.get(notes + '/history').expect(200).expect(({ body }) => {
      expect(body.items.map((entry: { text: string }) => entry.text)).toEqual(['', 'Hymn 504', 'Hymn 503', 'Hymn 502', 'Hymn 501', content]);
      expect(body.items[1].author).toEqual({ firstName: 'Music', lastName: 'Volunteer' });
    });
    await member.get(occurrence).expect(200).expect(({ body }) => expect(body.hasNotes).toBeUndefined());
    const { rows: [oneOff] } = await db.$client.query("select id from occurrences where name = 'Legacy draft'");
    await member.patch('/api/occurrences/' + oneOff.id + '/notes').set(headers)
      .send({ expectedRevision: 0, text: 'One-off service notes' }).expect(200)
      .expect(({ body }) => expect(body.current.text).toBe('One-off service notes'));
    expect(send).not.toHaveBeenCalled();
    const { body: published } = await admin.get(occurrence).expect(200);
    await admin.patch(occurrence).set(headers).send({ kind: 'cancel', expectedRevision: published.revision }).expect(200);
    send.mockClear();
    await save(member, 6, 'Canceled rehearsal notes').expect(200);
    expect(send).not.toHaveBeenCalled();
  });
});
