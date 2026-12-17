import { hash } from '@node-rs/argon2';
import { passwordAccount } from '@gather/shared';
import { DatabaseService } from '../database/database.service';
import { settings, users, auditLog } from '../database/schema';

export type Database = DatabaseService['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export async function lockWorkspace(tx: Transaction) {
  const [workspace] = await tx.select().from(settings).for('update');
  if (!workspace) throw new Error('Missing workspace settings');
}

export class AlreadyInitialized extends Error {}

export async function bootstrapAdmin(db: Database, input: unknown) {
  const { password, ...profile } = passwordAccount.parse(input);
  const passwordHash = await hash(password);
  return db.transaction(async tx => {
    await lockWorkspace(tx);
    const [existing] = await tx.select({ id: users.id }).from(users).limit(1);
    if (existing) throw new AlreadyInitialized();
    const [admin] = await tx.insert(users).values({
      ...profile, passwordHash, status: 'active', isAdmin: true, emailVerifiedAt: new Date(),
    }).returning({ id: users.id });
    await tx.insert(auditLog).values({
      action: 'admin.bootstrap', entityType: 'user', entityId: admin.id,
    });
    return admin;
  });
}
