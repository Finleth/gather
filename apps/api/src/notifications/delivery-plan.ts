import type { Transaction } from '../database/database.service';
import { emailDeliveries, notifications } from '../database/schema';
import type { Delivery } from '../mail/delivery.service';

type Envelope = { userId: string; relatedEntityId: string; dedupeKey: string };
type InboxDelivery = Envelope & { visibleAt?: Date } & (
  | { kind: 'pending' }
  | { kind: 'active'; expiresAt: Date }
  | { kind: 'message'; content: { title: string; body: string }; expiresAt: Date }
  | { kind: keyof typeof scheduleTitles; batchId?: string }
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

export const scheduleTitles = {
  'schedule.published': 'Schedule published',
  'schedule.changed': 'Assignments changed',
  'schedule.canceled': 'Service canceled',
  'schedule.moved': 'Service rescheduled',
  'schedule.restored': 'Service restored',
};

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
      ? ['schedule.published', change.rosterId, change.userId].join('/')
      : ['schedule', change.event, change.occurrenceId, change.revision, change.userId].join('/'),
  })));
}
