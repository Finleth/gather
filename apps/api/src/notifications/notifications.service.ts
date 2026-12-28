import { Injectable } from '@nestjs/common';
import type { Transaction } from '../database/database.service';
import { stageEmail, stageInbox } from './delivery-plan';
import type { Delivery, Recipient } from '../mail/delivery.service';
import { webOrigin } from '../auth/config';

@Injectable()
export class NotificationsService {
  async prepareNotice(tx: Transaction, user: Recipient, subjectId: string,
    kind: 'pending' | 'active' | 'declined'): Promise<Delivery> {
    const dedupeKey = [kind, subjectId, user.id].join(':');
    const envelope = { userId: user.id, relatedEntityId: subjectId, dedupeKey };
    if (kind === 'pending') await stageInbox(tx, [{ ...envelope, kind }]);
    if (kind === 'active') {
      const visibleAt = new Date();
      const expiresAt = new Date(visibleAt.getTime() + 7 * 86400000);
      await stageInbox(tx, [{ ...envelope, kind, visibleAt, expiresAt }]);
    }
    const message = kind === 'declined' ? { kind } : {
      kind, actionUrl: `${webOrigin()}/${kind === 'pending' ? '#approvals' : ''}`,
    };
    return stageEmail(tx, envelope, user.email, message);
  }
}
