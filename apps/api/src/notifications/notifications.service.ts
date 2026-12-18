import { Injectable } from '@nestjs/common';
import type { Transaction } from '../database/database.service';
import { emailDeliveries, notifications } from '../database/schema';
import type { Delivery, Recipient } from '../mail/delivery.service';

@Injectable()
export class NotificationsService {
  async prepareNotice(tx: Transaction, user: Recipient, subjectId: string,
    kind: 'pending' | 'active' | 'declined'): Promise<Delivery> {
    const dedupeKey = [kind, subjectId, user.id].join(':');
    const [delivery] = await tx.insert(emailDeliveries).values({
      userId: user.id, entityId: subjectId, kind, dedupeKey,
    }).returning();
    if (kind !== 'declined') {
      await tx.insert(notifications).values({ userId: user.id, relatedEntityId: subjectId, kind, dedupeKey });
    }
    const text = {
      pending: 'A verified Gather account is waiting for your review.',
      active: 'Your Gather account has been approved.',
      declined: 'Your Gather account request was declined.',
    }[kind];
    return { id: delivery.id, to: user.email, subject: 'Gather account update', text };
  }
}
