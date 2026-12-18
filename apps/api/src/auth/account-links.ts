import { and, eq, isNull } from 'drizzle-orm';
import type { Transaction } from '../database/database.service';
import { accountTokens, emailDeliveries } from '../database/schema';
import type { Delivery, Recipient } from '../mail/delivery.service';
import { webOrigin } from './config';
import { digest, secretToken } from './tokens';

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
  const path = purpose === 'reset' ? 'reset-password' : 'verify-email';
  return {
    id: delivery.id, to: user.email,
    message: { kind: purpose, actionUrl: `${webOrigin()}/${path}#token=${token}` },
  };
}
