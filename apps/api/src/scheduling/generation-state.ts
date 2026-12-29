import { createHash } from 'node:crypto';
import { between, eq, max, or, sql } from 'drizzle-orm';
import { rotationWindowDays, type ScheduleGeneration, type ScheduleGenerationPreview, type ServiceView } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { auditLog, occurrences, segmentPreferences, teamMembers, unavailableDates, users } from '../database/schema';
import { generateDrafts } from './generate-drafts';
import { toScheduleTemplates } from './calendar-occurrences';
import { churchTimezone, engineOccurrences, groupBy, readScheduleRecords } from './schedule-records';
import type { SchedulePerson } from './types';

export function fingerprint(input: unknown) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

async function readPeople(tx: Transaction): Promise<SchedulePerson[]> {
  const active = eq(users.status, 'active');
  const accounts = await tx.select({ id: users.id }).from(users).where(active);
  const members = groupBy(await tx.select({ userId: teamMembers.userId, teamId: teamMembers.teamId, joinedAt: teamMembers.joinedAt })
    .from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId)).where(active), row => row.userId);
  const preferences = groupBy(await tx.select({
    userId: segmentPreferences.userId, segmentId: segmentPreferences.segmentId, teamId: segmentPreferences.teamId,
    frequencyPercent: segmentPreferences.frequencyPercent,
  }).from(segmentPreferences).innerJoin(users, eq(users.id, segmentPreferences.userId)).where(active), row => row.userId);
  const dates = groupBy(await tx.select({ userId: unavailableDates.userId, date: unavailableDates.localDate })
    .from(unavailableDates).innerJoin(users, eq(users.id, unavailableDates.userId)).where(active), row => row.userId);
  const optIns = await tx.select({ user: auditLog.entityId, segment: auditLog.relatedEntityId, at: max(auditLog.occurredAt) })
    .from(auditLog).where(eq(auditLog.action, 'participation.opt_in')).groupBy(auditLog.entityId, auditLog.relatedEntityId);
  const starts = new Map(optIns.map(row => [row.user + '/' + row.segment, row.at?.getTime()]));
  return accounts.map(({ id }) => ({
    id, active: true, teamIds: (members.get(id) ?? []).map(row => row.teamId),
    preferences: Object.fromEntries((preferences.get(id) ?? []).map(row => [row.segmentId, row.frequencyPercent])),
    // Earlier preferences predate per-segment audit entries. Team membership is their earliest possible start.
    optedInAt: Object.fromEntries((preferences.get(id) ?? []).map(row => [row.segmentId,
      starts.get(id + '/' + row.segmentId) ?? members.get(id)?.find(item => item.teamId === row.teamId)?.joinedAt.getTime()])),
    unavailableDates: (dates.get(id) ?? []).map(row => row.date), sabbaticals: [],
  }));
}

export async function planGeneration(tx: Transaction, actorId: string, { from, to, mode }: ScheduleGeneration, services: ServiceView[]) {
  const timezone = await churchTimezone(tx);
  const templates = toScheduleTemplates(services);
  // Include rotation history, adjacent commitments across timezones, and moved keys even when their actual date is far away.
  const records = await readScheduleRecords(tx, or(
    between(occurrences.date, sql`${from}::date - ${rotationWindowDays + 5}::integer`, sql`${to}::date + 5`),
    between(occurrences.originalDate, from, to),
  ));
  const existing = await engineOccurrences(tx, records, mode === 'fill');
  const people = await readPeople(tx);
  const plan = generateDrafts({ from, to, mode, timezone, templates, occurrences: existing, people });
  const dated = new Map([...existing, ...plan.created].map(item => [item.id, item]));
  plan.created = plan.created.filter(item => item.segments.some(segment => segment.assignments.length > 0));
  const draftIds = new Set(records.versions.filter(item => item.status === 'draft').map(item => item.occurrenceId));
  const newRosters = plan.updated.filter(item => !draftIds.has(item.id)).length;
  const byTemplate = new Map(services.map(item => [item.id, item]));
  const revisions = new Map(records.services.map(item => [item.id, item.revision]));
  const skippedPublished = plan.skipped.filter(item => item.reason === 'published').length;

  const preview: Omit<ScheduleGenerationPreview, 'idempotencyKey'> = {
    wouldCreate: plan.created.length + newRosters,
    wouldUpdate: plan.updated.length - newRosters,
    skippedPublished,
    skippedExceptions: plan.skipped.length - skippedPublished,
    shortages: plan.shortages.map(item => {
      const service = dated.get(item.occurrenceId)!;
      return { date: service.date, occurrenceName: service.name, remaining: item.remaining,
        segmentName: service.segments.find(segment => segment.id === item.segmentId)!.name };
    }),
    conflicts: plan.conflicts.map(item => {
      const { occurrenceId, segmentId, ...wall } = item;
      const service = dated.get(occurrenceId) ?? byTemplate.get(occurrenceId.split('/')[0])!;
      const sourceSegment = segmentId?.split('/').pop();
      return { ...wall, occurrenceName: service.name,
        segmentName: service.segments.find(segment => segment.id === sourceSegment)?.name ?? null };
    }),
    previewToken: plan.conflicts.length ? null : fingerprint({
      actorId, from, to, mode, timezone, plan,
      occurrenceRevisions: plan.updated.map(item => revisions.get(item.id)),
      templateRevisions: [...plan.created, ...plan.updated].map(item => item.templateId && byTemplate.get(item.templateId)?.revision),
    }),
  };
  return { plan, preview, records, byTemplate, revisions };
}

export type PlannedGeneration = Awaited<ReturnType<typeof planGeneration>>;
