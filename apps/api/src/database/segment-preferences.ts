import { and, inArray, ne, sql } from 'drizzle-orm';
import type { Transaction } from './database.service';
import { auditLog, segmentPreferences, users } from './schema';

// Called under the workspace lock when definitions change. Revisions prevent stale drafts
// from restoring preferences cleared by a removed or reassigned segment.
export async function reconcileSegmentPreferences(tx: Transaction, actorId: string, segmentIds: string[], action: 'remove' | 'reset-frequency') {
  if (!segmentIds.length) return;
  const affected = action === 'remove'
    ? await tx.delete(segmentPreferences).where(inArray(segmentPreferences.segmentId, segmentIds)).returning({ userId: segmentPreferences.userId })
    : await tx.update(segmentPreferences).set({ frequencyPercent: 100 }).where(and(
      inArray(segmentPreferences.segmentId, segmentIds), ne(segmentPreferences.frequencyPercent, 100))).returning({ userId: segmentPreferences.userId });
  const userIds = [...new Set(affected.map(row => row.userId))];
  if (!userIds.length) return;
  await tx.update(users).set({ revision: sql`${users.revision} + 1` }).where(inArray(users.id, userIds));
  await tx.insert(auditLog).values(userIds.map(entityId => ({ actorId, entityId, entityType: 'user', action: 'participation.template_reset' })));
}
