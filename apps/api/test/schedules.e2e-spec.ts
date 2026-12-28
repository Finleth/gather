import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { segmentPreferences, teamMembers, unavailableDates, users } from '../src/database/schema';
import { SchedulesService } from '../src/scheduling/schedules.service';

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
      journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= 6);
      await writeFile(journalPath, JSON.stringify(journal));
      await migrate(db, { migrationsFolder: previous });
      await bootstrapAdmin(db, { firstName: 'Schedule', lastName: 'Admin', email: 'admin@example.test',
        username: 'scheduleadmin', password });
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
        insert into occurrence_segments (occurrence_id, team_id, name, start_offset_min, end_offset_min, staffing_mode, target_count, canceled_at)
        select o.id, t.id, segment.name, 5, segment.end_offset, 'count', 1, segment.canceled_at
        from occurrences o cross join teams t cross join (values
          ('Closing', 10, null::timestamptz), ('Canceled later segment', 20, now())
        ) as segment(name, end_offset, canceled_at)
        where o.name = 'Legacy published' and t.short_name = 'Hospitality';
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
      join assignments a on a.roster_id = r.id and a.occurrence_id = o.id order by o.local_date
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
    await expect(schedules.commitments(legacy.id, '2020-01-13')).resolves.toEqual(overnight);
    await expect(schedules.commitments(legacy.id, '2020-01-14')).resolves.toEqual({ items: [] });
    await expect(schedules.commitments(legacy.id, '2020-01-05')).resolves.toEqual({ items: [] });
    await expect(schedules.commitments(legacy.id, '2020-01-19')).resolves.toEqual({ items: [] });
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
    await member.get(commitments).expect(200, { items: [] });
    await member.post(path + '/publish').set(headers).send({ expectedRevision: draft.revision }).expect(403);
    const { revision: publishedRevision } = (await admin.post(path + '/publish').set(headers)
      .send({ expectedRevision: draft.revision }).expect(200)).body;
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people)
      .toEqual([{ id: volunteer.id, firstName: 'Alex', lastName: 'Lee' }]);
    const publishedCommitments = (await member.get(commitments).expect(200)).body;
    expect(publishedCommitments.items).toEqual([expect.objectContaining({
      name: 'Prelude', serviceName: calendarService.name, teamName: 'Music team',
      startAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), endAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    })]);
    await admin.get(commitments).expect(200, { items: [] });
    const { id: preludeId } = draft.segments.find((item: { name: string }) => item.name === 'Prelude');
    const edited = (await admin.patch(path + '/segments/' + preludeId + '/assignments').set(headers)
      .send({ expectedRevision: publishedRevision, userIds: [] }).expect(200)).body;
    expect(edited.status).toBe('draft');
    await member.get(commitments).expect(200, publishedCommitments);
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people).toHaveLength(1);
    const discarded = (await admin.post(path + '/discard-draft').set(headers).send({ expectedRevision: edited.revision }).expect(200)).body;
    expect(discarded.status).toBe('published');
    const revised = (await admin.patch(path + '/segments/' + preludeId + '/assignments').set(headers)
      .send({ expectedRevision: discarded.revision, userIds: [] }).expect(200)).body;
    await admin.post('/api/schedules/publish').set(headers)
      .send({ from: date, to: date, occurrences: [{ id: draft.id, revision: discarded.revision }] }).expect(409);
    await admin.post('/api/schedules/publish').set(headers)
      .send({ from: date, to: date, occurrences: [{ id: draft.id, revision: revised.revision }] }).expect(200);
    expect((await member.get(path).expect(200)).body.segments.find((item: { name: string }) => item.name === 'Prelude').people).toEqual([]);
    await member.get(commitments).expect(200, { items: [] });
    expect((await db.$client.query("select count(*) from rosters where status = 'superseded'")).rows[0].count).toBe('1');
    expect((await db.$client.query("select count(*) from rosters where status = 'discarded'")).rows[0].count).toBe('2');
    expect((await db.$client.query(
      "select count(*) from notifications where kind = 'schedule.published' and user_id = $1", [volunteer.id],
    )).rows[0].count).toBe('2');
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
    await admin.delete(`/api/services/${seed.id}?expectedRevision=${seed.revision}`).set(headers).expect(204);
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
});
