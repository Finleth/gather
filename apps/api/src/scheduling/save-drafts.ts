import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import type { ScheduleGenerationSaved } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { assignments, auditLog, occurrences, occurrenceSegments, rosters } from '../database/schema';
import type { PlannedGeneration } from './generation-state';
import { groupBy, occurrenceReference, type ScheduleRecords } from './schedule-records';
import { minute, ScheduleClock, wallTime } from './schedule-time';
import type { GenerationInput, ScheduleAssignment, ScheduleOccurrence } from './types';

export async function batches<T>(rows: T[], save: (batch: T[]) => PromiseLike<unknown>) {
  for (let offset = 0; offset < rows.length; offset += 1000) {
    await save(rows.slice(offset, offset + 1000));
  }
}

export function resolveInstant(clock: ScheduleClock, wall: number) {
  const resolved = clock.resolve(wall);
  if (!('instant' in resolved)) throw new ConflictException({ code: 'INVALID_SERVICE_TIME' });
  return new Date(resolved.instant);
}

export function snapshotOccurrence(item: ScheduleOccurrence, sourceRevision: number, clock = new ScheduleClock(item.timezone), canceled = false) {
  const id = randomUUID();
  const { templateId, originalDate, date, time, timezone, name } = item;
  const wall = wallTime(date, time);
  const service = { id, templateId, originalDate, date, time, timezone, name,
    startAt: canceled ? null : resolveInstant(clock, wall), canceledAt: canceled ? new Date() : null, sourceRevision };
  const segments = item.segments.map(segment => {
    const { templateSegmentId, teamId, name, startOffsetMinutes, endOffsetMinutes, staffing } = segment;
    return {
      id: randomUUID(), occurrenceId: id, templateSegmentId, teamId, name, startOffsetMinutes, endOffsetMinutes,
      startAt: canceled ? null : resolveInstant(clock, wall + startOffsetMinutes * minute),
      endAt: canceled ? null : resolveInstant(clock, wall + endOffsetMinutes * minute),
      staffingMode: staffing.mode, targetCount: staffing.count,
    };
  });
  return { service, segments };
}

export async function materialize(tx: Transaction, projection: ScheduleOccurrence, sourceRevision: number, canceled = false) {
  const { service, segments } = snapshotOccurrence(projection, sourceRevision, undefined, canceled);
  await tx.insert(occurrences).values(service);
  if (segments.length) await tx.insert(occurrenceSegments).values(segments);
  return service.id;
}

export async function workingRoster(tx: Transaction, records: ScheduleRecords, occurrenceId: string) {
  const draft = records.versions.find(item => item.occurrenceId === occurrenceId && item.status === 'draft');
  if (draft) return { id: draft.id, created: false, entries: records.roster.filter(item => item.rosterId === draft.id) };
  const [{ id }] = await tx.insert(rosters).values({ occurrenceId, status: 'draft' }).returning({ id: rosters.id });
  const published = records.versions.find(item => item.occurrenceId === occurrenceId && item.status === 'published');
  const originals = records.roster.filter(item => item.rosterId === published?.id);
  const entries = originals.map(item => ({ ...item, rosterId: id, id: randomUUID() }));
  await batches(entries, items => tx.insert(assignments).values(items.map(({ id, rosterId, segmentId, userId, source, assignedBy, commitmentSegmentId }) =>
    ({ id, rosterId, occurrenceId, segmentId, userId, source, assignedBy, commitmentSegmentId }))));
  return { id, created: true, entries };
}

function assignmentKey({ userId, source, commitmentSegmentId }: Omit<ScheduleAssignment, 'commitmentSegmentId'> & { commitmentSegmentId?: string | null }) {
  return userId + '/' + source + '/' + (commitmentSegmentId ?? '');
}

export async function saveDrafts(tx: Transaction, actorId: string, mode: GenerationInput['mode'],
  { plan, records, byTemplate, revisions }: PlannedGeneration): Promise<ScheduleGenerationSaved> {
  const newOccurrences: ReturnType<typeof snapshotOccurrence>['service'][] = [];
  const newSegments: ReturnType<typeof snapshotOccurrence>['segments'] = [];
  const newVersions: (typeof rosters.$inferInsert)[] = [];
  const insertedAssignments: (typeof assignments.$inferInsert)[] = [];
  const removedIds: string[] = [];
  const clocks = new Map<string, ScheduleClock>();
  const changes: { id: string; revision: number; date: string; occurrenceId: string; created: boolean }[] = [];
  const versionsByOccurrence = groupBy(records.versions, item => item.occurrenceId);
  const entriesByVersion = groupBy(records.roster, item => item.rosterId);

  for (const draft of plan.created) {
    const clock = clocks.get(draft.timezone) ?? new ScheduleClock(draft.timezone);
    clocks.set(draft.timezone, clock);
    const { service, segments } = snapshotOccurrence(draft, byTemplate.get(draft.templateId!)!.revision, clock);
    const rosterId = randomUUID();
    newOccurrences.push(service);
    newSegments.push(...segments);
    newVersions.push({ id: rosterId, occurrenceId: service.id, status: 'draft' });
    for (const [index, segment] of draft.segments.entries()) {
      for (const { userId, source, commitmentSegmentId } of segment.assignments) {
        insertedAssignments.push({ rosterId, occurrenceId: service.id, segmentId: segments[index].id, userId, source,
          commitmentSegmentId, assignedBy: actorId });
      }
    }
    changes.push({ id: occurrenceReference(draft), revision: 1, date: draft.date, occurrenceId: service.id, created: true });
  }

  for (const draft of plan.updated) {
    const current = versionsByOccurrence.get(draft.id) ?? [];
    const existing = current.find(item => item.status === 'draft');
    const rosterId = existing?.id ?? randomUUID();
    if (!existing) newVersions.push({ id: rosterId, occurrenceId: draft.id, status: 'draft' });
    const baseline = existing ?? current.find(item => item.status === 'published');
    const entries = groupBy(entriesByVersion.get(baseline?.id ?? '') ?? [], item => item.segmentId);
    for (const segment of draft.segments) {
      const previous = entries.get(segment.id) ?? [];
      const desired = new Set(segment.assignments.map(assignmentKey));
      const retained = new Map(previous.map(item => [assignmentKey(item), item]));
      if (existing) {
        for (const item of previous) {
          if (!desired.has(assignmentKey(item))) removedIds.push(item.id);
        }
      }
      for (const assignment of segment.assignments) {
        const prior = retained.get(assignmentKey(assignment));
        if (existing && prior) continue;
        const { userId, source, commitmentSegmentId } = assignment;
        insertedAssignments.push({ rosterId, occurrenceId: draft.id, segmentId: segment.id, userId, source,
          commitmentSegmentId, assignedBy: prior ? prior.assignedBy : actorId });
      }
    }
    changes.push({ id: occurrenceReference(draft), revision: revisions.get(draft.id)! + 1, date: draft.date,
      occurrenceId: draft.id, created: !existing });
  }

  await batches(newOccurrences, items => tx.insert(occurrences).values(items));
  await batches(newSegments, items => tx.insert(occurrenceSegments).values(items));
  await batches(newVersions, items => tx.insert(rosters).values(items));
  await batches(removedIds, ids => tx.update(assignments).set({ removedAt: new Date(), removalReason: mode }).where(inArray(assignments.id, ids)));
  await batches(insertedAssignments, items => tx.insert(assignments).values(items));
  await batches(plan.updated.map(item => item.id), ids => tx.update(occurrences).set({ revision: sql`${occurrences.revision} + 1` })
    .where(inArray(occurrences.id, ids)));
  await batches(changes, items => tx.insert(auditLog).values(items.map(item => ({
    entityId: item.occurrenceId, action: 'schedule.' + mode, actorId, entityType: 'occurrence',
  }))));
  const created = changes.filter(item => item.created).length;
  return { created, updated: changes.length - created, firstDate: changes.map(item => item.date).sort()[0] ?? null,
    occurrences: changes.map(({ id, revision }) => ({ id, revision })) };
}

export async function recordRosterChange(tx: Transaction, actorId: string, occurrenceId: string, action: string) {
  await tx.update(occurrences).set({ revision: sql`${occurrences.revision} + 1` }).where(eq(occurrences.id, occurrenceId));
  await tx.insert(auditLog).values({ actorId, entityId: occurrenceId, entityType: 'occurrence', action: 'schedule.' + action });
}
