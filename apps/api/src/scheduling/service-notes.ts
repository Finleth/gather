import { ConflictException } from '@nestjs/common';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { ServiceNoteRevision } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { assignments, notifications, occurrences, occurrenceSegments, rosters, serviceNoteRevisions, users } from '../database/schema';
import { serviceNotesNoticeKind, type ServiceNotesNoticeGroup } from '../notifications/delivery-plan';
import { batches } from './save-drafts';

export async function readServiceNoteRevisions(tx: Transaction, occurrenceId: string, latestOnly: boolean): Promise<ServiceNoteRevision[]> {
  const query = tx.select({
    revision: serviceNoteRevisions.revision, text: serviceNoteRevisions.text, updatedAt: serviceNoteRevisions.updatedAt,
    author: { firstName: users.firstName, lastName: users.lastName },
  }).from(serviceNoteRevisions).innerJoin(users, eq(users.id, serviceNoteRevisions.authorId))
    .where(eq(serviceNoteRevisions.occurrenceId, occurrenceId)).orderBy(desc(serviceNoteRevisions.revision));
  const rows = await (latestOnly ? query.limit(1) : query);
  return rows.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

export function requireNotesRevision(current: ServiceNoteRevision | undefined, expectedRevision: number) {
  if ((current?.revision ?? 0) !== expectedRevision) {
    throw new ConflictException({ code: 'STALE_SERVICE_NOTES', message: 'The service notes changed. Review the latest version before saving.' });
  }
}

export async function writeServiceNote(tx: Transaction, occurrenceId: string, actorId: string, revision: number, text: string) {
  await tx.insert(serviceNoteRevisions).values({ occurrenceId, authorId: actorId, revision, text });
  await tx.update(occurrences).set({ hasNotes: !!text }).where(eq(occurrences.id, occurrenceId));
  const [current] = await readServiceNoteRevisions(tx, occurrenceId, true);
  return current;
}

export async function notifyServiceNotes(tx: Transaction, occurrenceId: string, actorId: string, noteRevision: number):
  Promise<ServiceNotesNoticeGroup | undefined> {
  const recipients = await tx.selectDistinct({ userId: assignments.userId }).from(assignments)
    .innerJoin(rosters, eq(rosters.id, assignments.rosterId))
    .innerJoin(occurrenceSegments, eq(occurrenceSegments.id, assignments.segmentId))
    .innerJoin(users, eq(users.id, assignments.userId))
    .where(and(eq(assignments.occurrenceId, occurrenceId), eq(rosters.status, 'published'),
      isNull(assignments.removedAt), isNull(occurrenceSegments.canceledAt), eq(users.status, 'active'),
      ne(assignments.userId, actorId)));
  if (!recipients.length) return;
  const visibleAt = new Date();
  await batches(recipients, rows => tx.insert(notifications).values(rows.map(({ userId }) => ({
    userId, relatedEntityId: occurrenceId, kind: serviceNotesNoticeKind, visibleAt,
    dedupeKey: [serviceNotesNoticeKind, occurrenceId, userId].join('/'),
  }))).onConflictDoUpdate({
    target: notifications.dedupeKey,
    set: { visibleAt: sql`excluded.visible_at`, readAt: null, dismissedAt: null },
  }));
  return { occurrenceId, noteRevision, notifiedAt: visibleAt };
}
