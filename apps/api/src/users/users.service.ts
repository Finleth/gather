import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { managedAccount, managedAccounts, peopleDirectory, type AccountAccessUpdate, type ProfileUpdate } from '@gather/shared';
import { statusOf } from '../auth/account-status';
import { DatabaseService } from '../database/database.service';
import { accountTokens, auditLog, sessions, users } from '../database/schema';
import { lockAdminWorkspace } from '../database/workspace-lock';

const directoryFields = {
  id: users.id, firstName: users.firstName, lastName: users.lastName, status: users.status, isAdmin: users.isAdmin,
};
const accessFields = {
  ...directoryFields, email: users.email, revision: users.revision,
};

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  async editProfile(userId: string, profile: ProfileUpdate) {
    const { expectedRevision, firstName, lastName, phone } = profile;
    const [updated] = await this.database.db.update(users).set({
      firstName, lastName, phone: phone || null, revision: sql`${users.revision} + 1`,
    }).where(and(eq(users.id, userId), eq(users.revision, expectedRevision))).returning();
    if (!updated) throw new ConflictException('Profile changed');
    return statusOf(updated);
  }

  async adminUsers() {
    const items = await this.database.db.select(accessFields).from(users)
      .where(inArray(users.status, ['active', 'suspended']))
      .orderBy(users.lastName, users.firstName, users.id);
    return managedAccounts.parse({ items });
  }

  async people(canManageAccess: boolean) {
    if (canManageAccess) return peopleDirectory.parse({ canManageAccess, ...await this.adminUsers() });
    const items = await this.database.db.select(directoryFields).from(users)
      .where(eq(users.status, 'active'))
      .orderBy(users.lastName, users.firstName, users.id);
    return peopleDirectory.parse({ canManageAccess, items });
  }

  async changeAccess(actorId: string, userId: string, input: AccountAccessUpdate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const [current] = await tx.select(accessFields).from(users).where(eq(users.id, userId)).for('update');
      if (!current) throw new NotFoundException();
      if (current.status !== 'active' && current.status !== 'suspended') {
        throw new ConflictException({ code: 'ACCOUNT_NOT_APPROVED', message: 'Review this applicant before changing their access.' });
      }
      if (current.revision !== input.expectedRevision) {
        throw new ConflictException({ code: 'STALE_REVISION', message: 'Account changed. Reload and try again.' });
      }
      const { status, isAdmin } = input;
      if (current.status === status && current.isAdmin === isAdmin) return managedAccount.parse(current);

      if (current.status === 'active' && current.isAdmin && (status !== 'active' || !isAdmin)) {
        const [{ total }] = await tx.select({ total: count() }).from(users)
          .where(and(eq(users.status, 'active'), eq(users.isAdmin, true)));
        if (total <= 2) {
          throw new ConflictException({ code: 'ACTIVE_ADMIN_MINIMUM', message: 'At least two active admins must remain.' });
        }
      }

      const [updated] = await tx.update(users).set({ status, isAdmin, revision: sql`${users.revision} + 1` })
        .where(eq(users.id, userId)).returning(accessFields);
      const actions: string[] = [];
      if (current.isAdmin !== isAdmin) actions.push(isAdmin ? 'access.promote' : 'access.demote');
      if (current.status !== status) {
        actions.push(status === 'suspended' ? 'access.suspend' : 'access.reactivate');
        if (status === 'suspended') {
          const now = new Date();
          await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
          await tx.update(accountTokens).set({ usedAt: now }).where(and(
            eq(accountTokens.userId, userId), eq(accountTokens.purpose, 'reset'), isNull(accountTokens.usedAt),
          ));
        }
      }
      await tx.insert(auditLog).values(actions.map(action => ({ actorId, action, entityType: 'user', entityId: userId })));
      return managedAccount.parse(updated);
    });
  }
}
