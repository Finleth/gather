import { ForbiddenException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Transaction } from './database.service';
import { settings, users } from './schema';

export async function lockWorkspace(tx: Transaction) {
  const [workspace] = await tx.select().from(settings).for('update');
  if (!workspace) throw new Error('Missing workspace settings');
}

export async function lockAdminWorkspace(tx: Transaction, actorId: string) {
  await lockWorkspace(tx);
  // An access change may have committed while this request was waiting for the lock.
  const [actor] = await tx.select({ id: users.id }).from(users).where(and(
    eq(users.id, actorId), eq(users.status, 'active'), eq(users.isAdmin, true),
  ));
  if (!actor) throw new ForbiddenException();
}
