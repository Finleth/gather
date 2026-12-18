import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { emailDeliveries } from '../database/schema';
import { DatabaseService } from '../database/database.service';
import { AccountMail } from './account-mail';

export type Recipient = { id: string; email: string };
export type Delivery = { id: string; to: string; subject: string; text: string };

@Injectable()
export class DeliveryService {
  constructor(private readonly database: DatabaseService, private readonly mail: AccountMail) {}

  async deliver({ id, to, subject, text }: Delivery) {
    for (let attempts = 1; attempts <= 2; attempts++) {
      let sent = false;
      try {
        await this.mail.send(to, subject, text, id);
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
