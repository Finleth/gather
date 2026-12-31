import { ConflictException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { datedSegmentCreate, datedServiceChange } from '@gather/shared';
import type { z } from 'zod';
import type { Transaction } from '../database/database.service';
import { stageScheduleChanges, type DatedServiceNoticeGroup } from '../notifications/delivery-plan';
import { occurrences, occurrenceSegments, teams } from '../database/schema';
import { validatePublishedAssignments } from './roster-actions';
import { batches, recordRosterChange, resolveInstant } from './save-drafts';
import type { ScheduleRecords } from './schedule-records';
import { minute, ScheduleClock, wallTime } from './schedule-time';

function segmentTimes(clock: ScheduleClock, start: number, offset: number, endOffset: number) {
  const startAt = resolveInstant(clock, start + offset * minute);
  const endAt = resolveInstant(clock, start + endOffset * minute);
  if (endAt <= startAt) throw new ConflictException({ code: 'INVALID_SERVICE_TIME' });
  return { startAt, endAt };
}

export async function changeDatedService(tx: Transaction, actorId: string, records: ScheduleRecords,
  input: z.infer<typeof datedServiceChange>) {
  const [item] = records.services;
  const { id, timezone, revision } = item;
  let noticeGroup: DatedServiceNoticeGroup | undefined;
  if (input.kind === 'cancel') {
    if (item.canceledAt) return;
    await tx.update(occurrences).set({ canceledAt: new Date(), manuallyEdited: true }).where(eq(occurrences.id, id));
    noticeGroup = await notifyPublishedRoster(tx, records, { occurrenceId: id, revision, event: 'canceled' });
  } else {
    const restores = input.kind === 'restore';
    if (restores && !item.canceledAt) return;
    const { date, time, name } = input.kind === 'details' ? input : item;
    const timingChanged = restores || date !== item.date || time.slice(0, 5) !== item.time.slice(0, 5);
    if (!timingChanged && name === item.name) return;
    if (timingChanged) {
      const clock = new ScheduleClock(timezone);
      const start = wallTime(date, time.slice(0, 5));
      await tx.update(occurrences).set({ date, time, name, startAt: resolveInstant(clock, start),
        canceledAt: restores ? null : item.canceledAt, manuallyEdited: true }).where(eq(occurrences.id, id));
      for (const segment of records.segments) {
        const timing = segmentTimes(clock, start, segment.startOffsetMinutes, segment.endOffsetMinutes);
        await tx.update(occurrenceSegments).set(timing).where(eq(occurrenceSegments.id, segment.id));
      }
      if (restores || !item.canceledAt) {
        const published = records.versions.find(version => version.status === 'published');
        const draft = records.versions.find(version => version.status === 'draft');
        if (published) await validatePublishedAssignments(tx, [published.id], []);
        if (draft) await validatePublishedAssignments(tx, [draft.id], published ? [published.id] : []);
        noticeGroup = await notifyPublishedRoster(tx, records, { occurrenceId: id, revision, event: restores ? 'restored' : 'moved' });
      }
    } else {
      await tx.update(occurrences).set({ name, manuallyEdited: true }).where(eq(occurrences.id, id));
    }
  }
  await recordRosterChange(tx, actorId, id, input.kind === 'details' ? 'edit-service' : input.kind);
  return noticeGroup;
}

export async function addDatedSegment(tx: Transaction, actorId: string, records: ScheduleRecords,
  input: z.infer<typeof datedSegmentCreate>) {
  const [item] = records.services;
  if (item.canceledAt) throw new ConflictException({ code: 'SERVICE_CANCELED' });
  const [team] = await tx.select({ id: teams.id }).from(teams).where(and(eq(teams.id, input.teamId), isNull(teams.deletedAt)));
  if (!team) throw new ConflictException({ code: 'INELIGIBLE_TEAM' });
  const { name, teamId, startOffsetMinutes, durationMinutes, staffing } = input;
  const endOffsetMinutes = startOffsetMinutes + durationMinutes;
  const timing = segmentTimes(new ScheduleClock(item.timezone), wallTime(item.date, item.time.slice(0, 5)), startOffsetMinutes, endOffsetMinutes);
  await tx.insert(occurrenceSegments).values({ occurrenceId: item.id, name, teamId, startOffsetMinutes, endOffsetMinutes,
    ...timing, staffingMode: staffing.mode, targetCount: staffing.count, manuallyEdited: true });
  await tx.update(occurrences).set({ manuallyEdited: true }).where(eq(occurrences.id, item.id));
  await recordRosterChange(tx, actorId, item.id, 'add-segment');
}

async function notifyPublishedRoster(tx: Transaction, records: ScheduleRecords, group: DatedServiceNoticeGroup) {
  const published = records.versions.find(item => item.status === 'published');
  if (!published) return;
  const people = [...new Set(records.roster.filter(item => item.rosterId === published.id).map(item => item.userId))];
  if (!people.length) return;
  await batches(people, ids => stageScheduleChanges(tx, ids.map(userId => ({ userId, ...group }))));
  return group;
}
