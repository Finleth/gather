import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import { occurrenceView, type OccurrenceView } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { assignments, occurrences, occurrenceSegments, rosters, segmentTemplates, settings, teams, users, withdrawals } from '../database/schema';
import { avatarPath } from '../users/avatar-path';
import type { ScheduleOccurrence, ScheduleSegment } from './types';

export function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  return groups;
}

export async function readScheduleRecords(tx: Transaction, scope: SQL | undefined) {
  const services = await tx.select().from(occurrences).where(scope)
    .orderBy(occurrences.date, occurrences.time, occurrences.id);
  const serviceIds = services.map(service => service.id);
  const segments = serviceIds.length ? await tx.select({ ...occurrenceSegmentsColumns, teamName: teams.name, printName: segmentTemplates.printName }).from(occurrenceSegments)
    .innerJoin(teams, eq(teams.id, occurrenceSegments.teamId))
    .leftJoin(segmentTemplates, eq(segmentTemplates.id, occurrenceSegments.templateSegmentId))
    .where(inArray(occurrenceSegments.occurrenceId, serviceIds))
    .orderBy(occurrenceSegments.startOffsetMinutes, occurrenceSegments.id) : [];
  const versions = serviceIds.length ? await tx.select().from(rosters)
    .where(and(inArray(rosters.occurrenceId, serviceIds), inArray(rosters.status, ['draft', 'published']))) : [];
  const roster = versions.length ? await tx.select({
    id: assignments.id, segmentId: assignments.segmentId, userId: assignments.userId, source: assignments.source,
    rosterId: assignments.rosterId, assignedBy: assignments.assignedBy, commitmentSegmentId: assignments.commitmentSegmentId,
    firstName: users.firstName, lastName: users.lastName, accountStatus: users.status, avatarVersion: users.avatarVersion,
  }).from(assignments).innerJoin(users, eq(users.id, assignments.userId))
    .where(and(inArray(assignments.rosterId, versions.map(item => item.id)), isNull(assignments.removedAt)))
    .orderBy(assignments.userId) : [];
  return { services, segments, roster, versions };
}

const occurrenceSegmentsColumns = {
  id: occurrenceSegments.id, occurrenceId: occurrenceSegments.occurrenceId, templateSegmentId: occurrenceSegments.templateSegmentId,
  teamId: occurrenceSegments.teamId, name: occurrenceSegments.name, staffingMode: occurrenceSegments.staffingMode,
  targetCount: occurrenceSegments.targetCount, canceledAt: occurrenceSegments.canceledAt,
  startOffsetMinutes: occurrenceSegments.startOffsetMinutes, endOffsetMinutes: occurrenceSegments.endOffsetMinutes,
  startAt: occurrenceSegments.startAt, endAt: occurrenceSegments.endAt,
};

export type ScheduleRecords = Awaited<ReturnType<typeof readScheduleRecords>>;

function staffing({ staffingMode, targetCount }: ScheduleRecords['segments'][number]): ScheduleSegment['staffing'] {
  return staffingMode === 'all' ? { mode: 'all', count: null } : { mode: 'count', count: targetCount! };
}

export function occurrenceReference(item: { templateId: string | null; originalDate: string | null; id: string }) {
  return item.templateId && item.originalDate ? item.templateId + '~' + item.originalDate : item.id;
}

export function occurrenceScope(reference: string) {
  if (!reference.includes('~')) return eq(occurrences.id, reference);
  const [template, date] = reference.split('~');
  return and(eq(occurrences.templateId, template), eq(occurrences.originalDate, date));
}

export async function churchTimezone(tx: Transaction) {
  const [workspace] = await tx.select({ timezone: settings.timezone }).from(settings);
  if (!workspace) throw new Error('Missing workspace settings');
  return workspace.timezone;
}

export function occurrenceViews({ services, segments, roster, versions }: ScheduleRecords, showDrafts: boolean, viewerId?: string): OccurrenceView[] {
  const children = groupBy(segments, segment => segment.occurrenceId);
  const people = groupBy(roster, assignment => assignment.rosterId + '/' + assignment.segmentId);
  const current = groupBy(versions, item => item.occurrenceId);
  return services.map(item => {
    const versions = current.get(item.id) ?? [];
    const published = versions.find(version => version.status === 'published');
    const draft = showDrafts ? versions.find(version => version.status === 'draft') : undefined;
    const version = draft ?? published;
    return occurrenceView.parse({
      id: occurrenceReference(item), date: item.date, originalDate: item.originalDate, time: item.time.slice(0, 5),
      timezone: item.timezone, name: item.name, status: item.canceledAt ? 'canceled' : version?.status ?? 'unassigned',
      revision: showDrafts ? item.revision : 0, ...(draft && published && { hasPublishedRoster: true }),
      ...(item.hasNotes && { hasNotes: true }),
      segments: (children.get(item.id) ?? []).map(segment => {
        const active = !item.canceledAt && !segment.canceledAt;
        const isMyAssignment = active && viewerId && published &&
          people.get(published.id + '/' + segment.id)?.some(person => person.userId === viewerId);
        const visibleRoster = active && version ? people.get(version.id + '/' + segment.id) : undefined;
        return {
          id: segment.templateSegmentId ?? segment.id, teamId: segment.teamId, teamName: segment.teamName, name: segment.name,
          ...(segment.printName && { printName: segment.printName }),
          startOffsetMinutes: segment.startOffsetMinutes, endOffsetMinutes: segment.endOffsetMinutes,
          staffing: staffing(segment), canceled: !!segment.canceledAt,
          ...(isMyAssignment && { isMyAssignment: true }),
          people: (visibleRoster ?? []).map(person => ({
            id: person.userId, firstName: person.firstName, lastName: person.lastName,
            ...(person.accountStatus === 'active' && person.avatarVersion && { avatarUrl: avatarPath(person.userId, person.avatarVersion) }),
          })),
        };
      }),
    });
  });
}

export async function engineOccurrences(tx: Transaction, { services, segments, roster, versions }: ScheduleRecords,
  fillPublished: boolean): Promise<ScheduleOccurrence[]> {
  const children = groupBy(segments, segment => segment.occurrenceId);
  const assigned = groupBy(roster, assignment => assignment.rosterId + '/' + assignment.segmentId);
  const current = groupBy(versions, item => item.occurrenceId);
  const exclusions = segments.length
    ? await tx.select().from(withdrawals).where(inArray(withdrawals.segmentId, segments.map(segment => segment.id))).orderBy(withdrawals.userId) : [];
  const excluded = groupBy(exclusions, row => row.segmentId);
  return services.map(item => {
    const versions = current.get(item.id) ?? [];
    const draft = versions.find(version => version.status === 'draft');
    const version = draft ?? versions.find(version => version.status === 'published');
    return {
      id: item.id, templateId: item.templateId, originalDate: item.originalDate, date: item.date, time: item.time.slice(0, 5),
      timezone: item.timezone, name: item.name, status: item.canceledAt ? 'canceled'
        : !draft && version && !fillPublished ? 'published' : 'draft',
      startAt: item.startAt?.getTime(),
      segments: (children.get(item.id) ?? []).map(segment => ({
        id: segment.id, templateSegmentId: segment.templateSegmentId, teamId: segment.teamId, name: segment.name,
        startOffsetMinutes: segment.startOffsetMinutes, endOffsetMinutes: segment.endOffsetMinutes,
        staffing: staffing(segment), canceled: !!segment.canceledAt,
        interval: segment.startAt && segment.endAt ? { start: segment.startAt.getTime(), end: segment.endAt.getTime() } : undefined,
        assignments: (assigned.get(version?.id + '/' + segment.id) ?? []).map(({ userId, source, commitmentSegmentId }) =>
          ({ userId, source, ...(commitmentSegmentId && { commitmentSegmentId }) })),
        withdrawnUserIds: (excluded.get(segment.id) ?? []).map(row => row.userId),
      })),
    };
  });
}
