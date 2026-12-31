import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { and, between, eq, inArray, isNull, lt, gt, ne, sql } from 'drizzle-orm';
import type { rosterEdit } from '@gather/shared';
import type { z } from 'zod';
import type { Transaction } from '../database/database.service';
import { assignments, occurrences, occurrenceSegments, rosters, segmentPreferences, teamMembers, unavailableDates, users, withdrawals } from '../database/schema';
import { stageScheduleChanges, type PublicationNoticeGroup } from '../notifications/delivery-plan';
import { churchTimezone, occurrenceReference, type ScheduleRecords } from './schedule-records';
import { batches, recordRosterChange, workingRoster } from './save-drafts';
import { ScheduleClock } from './schedule-time';

export function requireRevision(actual: number, expected: number) {
  if (actual !== expected) throw new ConflictException({ code: 'STALE_ROSTER' });
}

export async function teamCandidates(tx: Transaction, teamId: string) {
  return tx.select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
    .from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id))
    .where(and(eq(teamMembers.teamId, teamId), eq(users.status, 'active')))
    .orderBy(users.firstName, users.lastName, users.id);
}

export function editableSegment(records: ScheduleRecords, segmentId: string) {
  if (records.services[0]?.canceledAt) throw new ConflictException({ code: 'SERVICE_CANCELED' });
  const segment = records.segments.find(item => item.id === segmentId || item.templateSegmentId === segmentId);
  if (!segment || segment.canceledAt) throw new NotFoundException();
  return segment;
}

export async function editRoster(tx: Transaction, actorId: string, records: ScheduleRecords, segmentId: string,
  { userIds, confirmWarnings }: z.infer<typeof rosterEdit>) {
  const service = records.services[0];
  const segment = editableSegment(records, segmentId);
  const version = records.versions.find(item => item.status === 'draft') ?? records.versions.find(item => item.status === 'published');
  const previous = records.roster.filter(item => item.rosterId === version?.id && item.segmentId === segment.id);
  const wanted = new Set(userIds);
  const added = userIds.filter(userId => !previous.some(item => item.userId === userId));
  const removed = previous.filter(item => !wanted.has(item.userId));
  if (!added.length && !removed.length) return;
  if (added.length) {
    const eligible = new Set((await teamCandidates(tx, segment.teamId)).map(person => person.id));
    if (added.some(id => !eligible.has(id))) throw new ConflictException({ code: 'INELIGIBLE_ASSIGNEE' });
    if (!confirmWarnings) await requireWarningConfirmation(tx, segment, added);
  }
  const draft = await workingRoster(tx, records, service.id);
  const removedIds = draft.entries.filter(item => item.segmentId === segment.id && !wanted.has(item.userId)).map(item => item.id);
  await batches(removedIds, ids => tx.update(assignments).set({ removedAt: new Date(), removalReason: 'manual' })
    .where(inArray(assignments.id, ids)));
  await batches(added, ids => tx.insert(assignments).values(ids.map(userId => ({
    occurrenceId: service.id, rosterId: draft.id, segmentId: segment.id, userId, source: 'manual' as const, assignedBy: actorId,
  }))));
  await recordRosterChange(tx, actorId, service.id, 'assign');
}

async function requireWarningConfirmation(tx: Transaction, segment: ScheduleRecords['segments'][number], added: string[]) {
  const clock = new ScheduleClock(await churchTimezone(tx));
  const start = segment.startAt;
  const end = segment.endAt;
  const [unavailable] = start && end ? await tx.select({ userId: unavailableDates.userId }).from(unavailableDates)
    .where(and(inArray(unavailableDates.userId, added),
      between(unavailableDates.localDate, clock.local(start.getTime()).date, clock.local(end.getTime() - 1).date))).limit(1) : [];
  const recurring = segment.templateSegmentId;
  const optedIn = recurring ? await tx.select({ userId: segmentPreferences.userId }).from(segmentPreferences)
    .where(and(eq(segmentPreferences.segmentId, recurring), inArray(segmentPreferences.userId, added))) : [];
  const [overlap] = start && end ? await tx.select({ id: assignments.id }).from(assignments)
    .innerJoin(occurrenceSegments, eq(assignments.segmentId, occurrenceSegments.id))
    .innerJoin(occurrences, eq(assignments.occurrenceId, occurrences.id))
    .innerJoin(rosters, eq(assignments.rosterId, rosters.id))
    .where(and(inArray(assignments.userId, added), inArray(rosters.status, ['draft', 'published']), isNull(assignments.removedAt),
      isNull(occurrences.canceledAt), isNull(occurrenceSegments.canceledAt), ne(occurrenceSegments.id, segment.id),
      lt(occurrenceSegments.startAt, end), gt(occurrenceSegments.endAt, start))).limit(1) : [];
  const [withdrew] = await tx.select({ userId: withdrawals.userId }).from(withdrawals)
    .where(and(eq(withdrawals.segmentId, segment.id), inArray(withdrawals.userId, added))).limit(1);
  if (unavailable || overlap || withdrew || (recurring && optedIn.length !== added.length)) {
    throw new ConflictException({ code: 'ASSIGNMENT_WARNINGS' });
  }
}

export async function publishRosters(tx: Transaction, actorId: string, records: ScheduleRecords): Promise<{ published: number; noticeGroup?: PublicationNoticeGroup }> {
  const drafts = records.versions.filter(item => item.status === 'draft');
  if (!drafts.length) return { published: 0 };
  const published = records.versions.filter(item => item.status === 'published');
  const draftIds = drafts.map(item => item.id);
  const replacedIds = published.map(item => item.id);
  const publishable = new Set(records.segments.filter(item => !item.canceledAt).map(item => item.id));
  const rosterEntries = records.roster.filter(item => publishable.has(item.segmentId));
  const draftEntries = rosterEntries.filter(item => draftIds.includes(item.rosterId));
  if (draftEntries.length) await validatePublishedAssignments(tx, draftIds, replacedIds);
  const changes = new Map<string, { userId: string; occurrenceId: string }>();
  const key = (entry: ScheduleRecords['roster'][number]) => entry.segmentId + '/' + entry.userId;
  const before = new Set(rosterEntries.filter(item => replacedIds.includes(item.rosterId)).map(key));
  const after = new Set(draftEntries.map(key));
  const segments = new Map(records.segments.map(item => [item.id, item.occurrenceId]));
  for (const item of rosterEntries) {
    if (before.has(key(item)) === after.has(key(item))) continue;
    const occurrenceId = segments.get(item.segmentId)!;
    changes.set(occurrenceId + '/' + item.userId, { userId: item.userId, occurrenceId });
  }
  if (replacedIds.length) await tx.update(rosters).set({ status: 'superseded' }).where(inArray(rosters.id, replacedIds));
  await tx.update(rosters).set({ status: 'published', publishedAt: new Date() }).where(inArray(rosters.id, draftIds));
  const publishedByOccurrence = new Map(drafts.map(item => [item.occurrenceId, item.id]));
  const batchId = drafts.length > 1 ? randomUUID() : undefined;
  const previouslyPublished = new Set(published.map(item => item.occurrenceId));
  await batches([...changes.values()], items => stageScheduleChanges(tx, items.map(({ userId, occurrenceId }) => ({
    userId, batchId, occurrenceId, rosterId: publishedByOccurrence.get(occurrenceId)!,
    event: previouslyPublished.has(occurrenceId) ? 'changed' : 'published',
  }))));
  for (const draft of drafts) await recordRosterChange(tx, actorId, draft.occurrenceId, 'publish');
  const noticeGroup = batchId ? { batchId } : { rosterId: drafts[0].id };
  return { published: drafts.length, noticeGroup: changes.size ? noticeGroup : undefined };
}

export async function validatePublishedAssignments(tx: Transaction, drafts: string[], replaced: string[]) {
  const [ineligible] = await tx.select({ id: assignments.id }).from(assignments)
    .innerJoin(occurrenceSegments, eq(occurrenceSegments.id, assignments.segmentId))
    .innerJoin(users, eq(users.id, assignments.userId))
    .leftJoin(teamMembers, and(eq(teamMembers.userId, assignments.userId), eq(teamMembers.teamId, occurrenceSegments.teamId)))
    .where(and(inArray(assignments.rosterId, drafts), isNull(assignments.removedAt), isNull(occurrenceSegments.canceledAt),
      sql`(${users.status} <> 'active' or ${teamMembers.userId} is null)`)).limit(1);
  if (ineligible) throw new ConflictException({ code: 'INELIGIBLE_ASSIGNEE' });
  const overlap = await tx.execute(sql`
    select 1 from assignments a
    join occurrence_segments sa on sa.id = a.occurrence_segment_id
    join assignments b on b.user_id = a.user_id and b.id <> a.id
    join occurrence_segments sb on sb.id = b.occurrence_segment_id
    join rosters rb on rb.id = b.roster_id
    join occurrences ob on ob.id = b.occurrence_id
    where ${inArray(sql`a.roster_id`, drafts)}
      and a.removed_at is null and b.removed_at is null and ob.canceled_at is null
      and sa.canceled_at is null and sb.canceled_at is null
      and (${inArray(sql`b.roster_id`, drafts)} or (rb.status = 'published'
        and not ${inArray(sql`b.roster_id`, replaced)}))
      and sa.start_at < sb.end_at and sb.start_at < sa.end_at limit 1
  `);
  if (overlap.rows.length) throw new ConflictException({ code: 'PUBLISHED_ASSIGNMENT_OVERLAP' });
}

export function verifyPublishRange(records: ScheduleRecords, expected: { id: string; revision: number }[]) {
  const draftIds = new Set(records.versions.filter(item => item.status === 'draft').map(item => item.occurrenceId));
  const drafts = records.services.filter(item => draftIds.has(item.id));
  const revisions = new Map(expected.map(item => [item.id, item.revision]));
  if (expected.length !== drafts.length || drafts.some(item => revisions.get(occurrenceReference(item)) !== item.revision)) {
    throw new ConflictException({ code: 'STALE_ROSTER' });
  }
  const segments = records.segments.filter(item => draftIds.has(item.occurrenceId));
  const versions = records.versions.filter(item => draftIds.has(item.occurrenceId));
  const versionIds = new Set(versions.map(item => item.id));
  return { services: drafts, segments, versions, roster: records.roster.filter(item => versionIds.has(item.rosterId)) };
}

export async function discardRoster(tx: Transaction, actorId: string, records: ScheduleRecords) {
  const draft = records.versions.find(item => item.status === 'draft');
  if (!draft) return;
  await tx.update(rosters).set({ status: 'discarded' }).where(eq(rosters.id, draft.id));
  await recordRosterChange(tx, actorId, draft.occurrenceId, 'discard');
}
