import { NotFoundException } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { serviceOccursOn, type OccurrenceView, type ServiceView } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { teams } from '../database/schema';
import { projectOccurrence } from './generate-drafts';
import { churchTimezone, occurrenceReference, occurrenceScope, readScheduleRecords } from './schedule-records';
import type { ScheduleOccurrence, ScheduleTemplate } from './types';

export function toScheduleTemplates(services: ServiceView[]): ScheduleTemplate[] {
  return services.map(service => ({
    ...service, segments: service.segments.map(({ durationMinutes, ...segment }) => ({
      ...segment, endOffsetMinutes: segment.startOffsetMinutes + durationMinutes,
    })),
  }));
}

export async function projectedViews(tx: Transaction, occurrences: ScheduleOccurrence[]): Promise<OccurrenceView[]> {
  const teamIds = [...new Set(occurrences.flatMap(item => item.segments.map(segment => segment.teamId)))];
  const rows = teamIds.length ? await tx.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, teamIds)) : [];
  const names = new Map(rows.map(team => [team.id, team.name]));
  return occurrences.map(item => ({
    id: occurrenceReference(item), date: item.date, originalDate: item.originalDate, time: item.time,
    timezone: item.timezone, name: item.name, status: 'unassigned', revision: 0,
    segments: item.segments.map(segment => ({
      id: segment.templateSegmentId!, name: segment.name, teamId: segment.teamId, teamName: names.get(segment.teamId)!,
      startOffsetMinutes: segment.startOffsetMinutes, endOffsetMinutes: segment.endOffsetMinutes, staffing: segment.staffing,
      canceled: false, people: [],
    })),
  }));
}

export async function resolveOccurrence(tx: Transaction, reference: string, readTemplates: (id: string) => Promise<ServiceView[]>) {
  const records = await readScheduleRecords(tx, occurrenceScope(reference));
  if (records.services.length) return { records, projection: undefined, sourceRevision: undefined };
  if (!reference.includes('~')) throw new NotFoundException();
  const [templateId, date] = reference.split('~');
  const [service] = await readTemplates(templateId);
  const day = new Date(date);
  if (!service || !serviceOccursOn(service, day)) throw new NotFoundException();
  const [template] = toScheduleTemplates([service]);
  const projection = projectOccurrence(template, day, await churchTimezone(tx));
  return { records, projection, sourceRevision: service.revision };
}
