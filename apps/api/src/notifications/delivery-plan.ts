import type { Transaction } from '../database/database.service';
import { emailDeliveries, notifications } from '../database/schema';
import type { Delivery } from '../mail/delivery.service';

type Envelope = { userId: string; relatedEntityId: string; dedupeKey: string };
type InboxDelivery = Envelope & { visibleAt?: Date } & (
  | { kind: 'pending' }
  | { kind: 'active'; expiresAt: Date }
  | { kind: 'message'; content: { title: string; body: string }; expiresAt: Date }
  | { kind: (typeof scheduleKinds)[number]; batchId?: string }
);

// Each channel records its intent in the originating transaction. Token-bearing
// email links stay in memory until the provider call after commit.
export async function stageInbox(tx: Transaction, items: InboxDelivery[]) {
  if (items.length) await tx.insert(notifications).values(items).onConflictDoNothing({ target: notifications.dedupeKey });
}

export async function stageEmail(tx: Transaction, { userId, relatedEntityId, dedupeKey }: Envelope,
  to: string, message: Delivery['message']): Promise<Delivery> {
  const [row] = await tx.insert(emailDeliveries).values({
    userId, entityId: relatedEntityId, dedupeKey, kind: message.kind,
  }).returning({ id: emailDeliveries.id });
  return { id: row.id, to, message };
}

export const scheduleKinds = [
  'schedule.published', 'schedule.changed', 'schedule.canceled', 'schedule.moved', 'schedule.restored',
] as const;
export const serviceNotesNoticeKind = 'service.notes';

export type PublicationNoticeGroup = { batchId: string } | { rosterId: string };

export const rosterNoticePrefix = (rosterId: string) => 'schedule.published/' + rosterId + '/';

type ScheduleChange = {
  userId: string;
  occurrenceId: string;
  batchId?: string;
} & (
  | { event: 'published' | 'changed'; rosterId: string }
  | { event: 'moved' | 'canceled' | 'restored'; revision: number }
);

// Scheduling reports changes without choosing transports or handling delivery state.
export function stageScheduleChanges(tx: Transaction, changes: ScheduleChange[]) {
  return stageInbox(tx, changes.map(change => ({
    userId: change.userId, relatedEntityId: change.occurrenceId, batchId: change.batchId,
    kind: `schedule.${change.event}` as const,
    dedupeKey: 'rosterId' in change
      ? rosterNoticePrefix(change.rosterId) + change.userId
      : ['schedule', change.event, change.occurrenceId, change.revision, change.userId].join('/'),
  })));
}
