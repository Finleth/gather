import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, isNull, isNotNull, ne, sql } from 'drizzle-orm';
import { DatabaseService, type Transaction } from '../database/database.service';
import { accountTokens, auditLog, sessions, users } from '../database/schema';
import { DeliveryService } from '../mail/delivery.service';
import { prepareLink } from './account-links';
import { digest } from './tokens';

@Injectable()
export class PasswordService {
  constructor(private readonly database: DatabaseService, private readonly mail: DeliveryService) {}

  async requestReset(username: string) {
    const delivery = await this.database.db.transaction(async tx => {
      const [user] = await tx.select().from(users).where(and(
        sql`lower(${users.username}) = lower(${username})`,
        isNotNull(users.emailVerifiedAt), isNotNull(users.passwordHash), ne(users.status, 'suspended'),
      )).for('update');
      if (user) return prepareLink(tx, user, 'reset');
    });
    if (delivery) await this.mail.deliver(delivery);
  }

  async reset(token: string, newPassword: string) {
    const db = this.database.db;
    const invalid = new BadRequestException('Invalid or expired recovery link');
    const [record] = await db.select().from(accountTokens).where(and(
      eq(accountTokens.digest, digest(token)), eq(accountTokens.purpose, 'reset'),
      isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date()),
    ));
    if (!record) throw invalid;
    const passwordHash = await hash(newPassword);
    await db.transaction(async tx => {
      // Lock the user first, matching the order used for resend and password changes.
      const [user] = await tx.select().from(users).where(and(
        eq(users.id, record.userId), eq(users.email, record.email),
        isNotNull(users.emailVerifiedAt), ne(users.status, 'suspended'),
      )).for('update');
      if (!user) throw invalid;
      const [used] = await tx.update(accountTokens).set({ usedAt: new Date() }).where(and(
        eq(accountTokens.id, record.id), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date()),
      )).returning();
      if (!used) throw invalid;
      await this.replace(tx, user.id, passwordHash);
    });
  }

  async change(user: typeof users.$inferSelect & { sessionId: string }, currentPassword: string, newPassword: string) {
    if (!user.passwordHash || currentPassword === newPassword || !await verify(user.passwordHash, currentPassword)) {
      throw new BadRequestException('Check your current password and choose a different new password.');
    }
    const passwordHash = await hash(newPassword);
    await this.database.db.transaction(async tx => {
      const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for('update');
      if (current.passwordHash !== user.passwordHash || current.status !== 'active') throw new UnauthorizedException();
      const [session] = await tx.select().from(sessions).where(and(
        eq(sessions.id, user.sessionId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()),
      )).for('update');
      if (!session) throw new UnauthorizedException();
      await this.replace(tx, user.id, passwordHash, user.sessionId);
    });
  }

  private async replace(tx: Transaction, userId: string, passwordHash: string, keepSession?: string) {
    await tx.update(users).set({ passwordHash, revision: sql`${users.revision} + 1` }).where(eq(users.id, userId));
    await tx.update(accountTokens).set({ usedAt: new Date() }).where(and(
      eq(accountTokens.userId, userId), eq(accountTokens.purpose, 'reset'), isNull(accountTokens.usedAt),
    ));
    await tx.update(sessions).set({ revokedAt: new Date() }).where(and(
      eq(sessions.userId, userId), isNull(sessions.revokedAt), keepSession ? ne(sessions.id, keepSession) : undefined,
    ));
    await tx.insert(auditLog).values({
      actorId: userId, entityId: userId, entityType: 'user', action: keepSession ? 'password.change' : 'password.reset',
    });
  }
}
