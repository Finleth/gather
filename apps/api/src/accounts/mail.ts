import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { and, eq, isNull } from 'drizzle-orm';
import { accountTokens, emailDeliveries, notifications } from '../database/schema';
import { DatabaseService } from '../database/database.service';
import type { Transaction } from './bootstrap';
import { digest, secretToken, webOrigin } from './session';

@Injectable()
export class AccountMail {
  private readonly smtp = createTransport({
    host: process.env.SMTP_HOST ?? '127.0.0.1',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 5000,
  });

  async send(to: string, subject: string, text: string) {
    await this.smtp.sendMail({ from: 'Gather <accounts@gather.test>', to, subject, text });
  }
}

type Recipient = { id: string; email: string };
type Delivery = { id: string; to: string; subject: string; text: string };

export async function prepareLink(tx: Transaction, user: Recipient, purpose: 'verify' | 'reset'): Promise<Delivery> {
  const token = secretToken();
  await tx.update(accountTokens).set({ usedAt: new Date() }).where(and(
    eq(accountTokens.userId, user.id), eq(accountTokens.purpose, purpose), isNull(accountTokens.usedAt),
  ));
  const [record] = await tx.insert(accountTokens).values({
    userId: user.id, purpose, email: user.email, digest: digest(token),
    expiresAt: new Date(Date.now() + (purpose === 'verify' ? 86400000 : 1800000)),
  }).returning();
  const [delivery] = await tx.insert(emailDeliveries).values({
    userId: user.id, entityId: record.id, kind: purpose, dedupeKey: purpose + ':' + record.id,
  }).returning();
  if (purpose === 'reset') return {
    id: delivery.id, to: user.email, subject: 'Reset your Gather password',
    text: `Reset your password within 30 minutes: ${webOrigin()}/reset-password#token=${token}`,
  };
  return {
    id: delivery.id, to: user.email, subject: 'Verify your Gather email',
    text: `Confirm your email within 24 hours: ${webOrigin()}/verify-email#token=${token}`,
  };
}

export async function prepareNotice(tx: Transaction, user: Recipient, subjectId: string,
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

@Injectable()
export class DeliveryService {
  constructor(private database: DatabaseService, private mail: AccountMail) {}

  async deliver({ id, to, subject, text }: Delivery) {
    for (let attempts = 1; attempts <= 2; attempts++) {
      let sent = false;
      try {
        await this.mail.send(to, subject, text);
        sent = true;
      } catch {
        // SMTP errors may include the recipient or verification link.
      }
      await this.database.db.update(emailDeliveries).set({
        status: sent ? 'sent' : 'failed', attempts, sentAt: sent ? new Date() : null,
      }).where(eq(emailDeliveries.id, id));
      if (sent) return;
    }
  }
}
