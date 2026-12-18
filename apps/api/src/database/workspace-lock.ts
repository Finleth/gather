import type { Transaction } from './database.service';
import { settings } from './schema';

export async function lockWorkspace(tx: Transaction) {
  const [workspace] = await tx.select().from(settings).for('update');
  if (!workspace) throw new Error('Missing workspace settings');
}
