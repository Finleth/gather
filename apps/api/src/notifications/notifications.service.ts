import { Injectable } from '@nestjs/common';
import type { Transaction } from '../database/database.service';
import { emailDeliveries, notifications } from '../database/schema';
import type { Delivery, Recipient } from '../mail/delivery.service';
import { webOrigin } from '../auth/config';

@Injectable()
export class NotificationsService {
  async prepareTeamNotice(tx: Transaction, user: Recipient, teamId: string, operationId: string,
    kind: 'team_joined' | 'team_left' | 'team_removed'): Promise<Delivery> {
    const dedupeKey = [kind, operationId, user.id].join(':');
    const [delivery] = await tx.insert(emailDeliveries).values({ userId: user.id, entityId: teamId, kind, dedupeKey }).returning();
    await tx.insert(notifications).values({ userId: user.id, relatedEntityId: teamId, kind, dedupeKey });
    return { id: delivery.id, to: user.email, message: { kind, actionUrl: `${webOrigin()}/#people` } };
  }

  async prepareNotice(tx: Transaction, user: Recipient, subjectId: string,
    kind: 'pending' | 'active' | 'declined'): Promise<Delivery> {
    const dedupeKey = [kind, subjectId, user.id].join(':');
    const [delivery] = await tx.insert(emailDeliveries).values({
      userId: user.id, entityId: subjectId, kind, dedupeKey,
    }).returning();
    if (kind !== 'declined') {
      await tx.insert(notifications).values({ userId: user.id, relatedEntityId: subjectId, kind, dedupeKey });
    }
    const message = kind === 'declined' ? { kind } : {
      kind, actionUrl: `${webOrigin()}/${kind === 'pending' ? '#approvals' : ''}`,
    };
    return { id: delivery.id, to: user.email, message };
  }
}
