import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { emailDeliveries } from '../database/schema';
import { DatabaseService } from '../database/database.service';
import { AccountMail } from './account-mail';
import type { AccountEmail } from './templates/account-email';

export type Recipient = { id: string; email: string };
export type Delivery = { id: string; to: string; message: AccountEmail };

@Injectable()
export class DeliveryService {
  constructor(private readonly database: DatabaseService, private readonly mail: AccountMail) {}

  async deliver({ id, to, message }: Delivery) {
    for (let attempts = 1; attempts <= 2; attempts++) {
      let sent = false;
      try {
        await this.mail.send(to, message, id);
        sent = true;
      } catch {
        // Provider errors may include the recipient or verification link.
      }
      await this.database.db.update(emailDeliveries).set({
        status: sent ? 'sent' : 'failed', attempts, sentAt: sent ? new Date() : null,
      }).where(eq(emailDeliveries.id, id));
      if (sent) return;
    }
  }
}
