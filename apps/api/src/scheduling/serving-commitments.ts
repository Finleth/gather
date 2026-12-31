import { and, eq, isNull, sql, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { servingCommitments } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { assignments, occurrences, occurrenceSegments, rosters, teams } from '../database/schema';
import { churchTimezone } from './schedule-records';

const serviceTime = sql`(${occurrences.date} + ${occurrences.time})`;
// Older dated segments may have wall times and offsets only.
function segmentInstant(instant: SQLWrapper, offset: SQLWrapper) {
  return sql`coalesce(${instant}, (${serviceTime} + ${offset} * interval '1 minute') at time zone ${occurrences.timezone})`;
}

export function servingSegmentStart() {
  return segmentInstant(occurrenceSegments.startAt, occurrenceSegments.startOffsetMinutes).mapWith(occurrenceSegments.startAt);
}

export function serviceEndInstant(tx: Transaction) {
  const serviceSegments = alias(occurrenceSegments, 'service_segments');
  const lastSegmentEnd = tx.select({ end: sql`max(${segmentInstant(serviceSegments.endAt, serviceSegments.endOffsetMinutes)})` })
    .from(serviceSegments)
    .where(and(eq(serviceSegments.occurrenceId, occurrences.id), isNull(serviceSegments.canceledAt)));
  const serviceStart = sql`coalesce(${occurrences.startAt}, ${serviceTime} at time zone ${occurrences.timezone})`;
  return sql`greatest(${serviceStart}, (${lastSegmentEnd}))`.mapWith(occurrences.startAt);
}

export async function readServingCommitments(tx: Transaction, userId: string, date: string) {
  const timezone = await churchTimezone(tx);
  const dayStart = sql`(${date}::date::timestamp at time zone ${timezone})`;
  const dayEnd = sql`((${date}::date + 1)::timestamp at time zone ${timezone})`;
  const start = servingSegmentStart();
  const end = segmentInstant(occurrenceSegments.endAt, occurrenceSegments.endOffsetMinutes)
    .mapWith(occurrenceSegments.endAt);
  const serviceEnd = serviceEndInstant(tx);
  const rows = await tx.select({
    id: assignments.id, name: occurrenceSegments.name, serviceName: occurrences.name, teamName: teams.name, start, end, serviceEnd,
  }).from(assignments)
    .innerJoin(rosters, eq(rosters.id, assignments.rosterId))
    .innerJoin(occurrences, eq(occurrences.id, assignments.occurrenceId))
    .innerJoin(occurrenceSegments, eq(occurrenceSegments.id, assignments.segmentId))
    .innerJoin(teams, eq(teams.id, occurrenceSegments.teamId))
    .where(and(eq(assignments.userId, userId), eq(rosters.status, 'published'), isNull(assignments.removedAt),
      isNull(occurrences.canceledAt), isNull(occurrenceSegments.canceledAt),
      sql`${start} < ${dayEnd} and ${end} > ${dayStart}`))
    .orderBy(start, assignments.id);
  return servingCommitments.parse({ items: rows.map(({ start, end, serviceEnd, ...item }) => ({
    ...item, startAt: start.toISOString(), endAt: end.toISOString(), serviceEndAt: serviceEnd.toISOString(),
  })) });
}
