import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Registration } from '@gather/shared';
import { DatabaseService } from '../database/database.service';
import { accountTokens, auditLog, registrationLinks, users } from '../database/schema';
import { lockWorkspace } from './bootstrap';
import { DeliveryService, prepareNotice, prepareLink } from './mail';
import { digest, secretToken, SessionService } from './session';

@Injectable()
export class OnboardingService {
  constructor(private database: DatabaseService, private sessions: SessionService, private mail: DeliveryService) {}

  async rotate(actorId: string) {
    const inviteToken = secretToken();
    await this.database.db.transaction(async tx => {
      await lockWorkspace(tx);
      await tx.update(registrationLinks).set({ revokedAt: new Date() }).where(isNull(registrationLinks.revokedAt));
      const [link] = await tx.insert(registrationLinks).values({
        createdBy: actorId, tokenDigest: digest(inviteToken),
      }).returning();
      await tx.insert(auditLog).values({ actorId, action: 'invite.rotate', entityType: 'invite', entityId: link.id });
    });
    return { inviteToken };
  }

  async register({ inviteToken, password, ...profile }: Registration) {
    const passwordHash = await hash(password);
    const result = await this.database.db.transaction(async tx => {
      const [link] = await tx.select().from(registrationLinks).where(and(
        eq(registrationLinks.tokenDigest, digest(inviteToken)), isNull(registrationLinks.revokedAt),
      )).for('share');
      if (!link) throw new ForbiddenException('Invalid invitation');
      const [user] = await tx.insert(users).values({ ...profile, passwordHash }).onConflictDoNothing().returning();
      if (!user) throw new ConflictException('Username already taken');
      await tx.insert(auditLog).values({ actorId: user.id, action: 'register', entityType: 'user', entityId: user.id });
      return { session: await this.sessions.create(tx, user.id), delivery: await prepareLink(tx, user, 'verify') };
    });
    await this.mail.deliver(result.delivery);
    return result.session;
  }

  async resend(id: string) {
    const delivery = await this.database.db.transaction(async tx => {
      const [user] = await tx.select().from(users).where(eq(users.id, id)).for('update');
      if (user.status !== 'unverified') throw new ConflictException();
      return prepareLink(tx, user, 'verify');
    });
    await this.mail.deliver(delivery);
  }

  async verify(token: string) {
    const deliveries = await this.database.db.transaction(async tx => {
      const [record] = await tx.select().from(accountTokens).where(and(
        eq(accountTokens.digest, digest(token)), eq(accountTokens.purpose, 'verify'),
      ));
      const invalid = new BadRequestException('Invalid or expired verification link');
      if (!record) throw invalid;
      const [user] = await tx.update(users).set({
        status: 'pending', emailVerifiedAt: new Date(), revision: sql`${users.revision} + 1`,
      }).where(and(eq(users.id, record.userId), eq(users.email, record.email),
        eq(users.status, 'unverified'))).returning();
      if (!user) throw invalid;
      const [consumed] = await tx.update(accountTokens).set({ usedAt: new Date() }).where(and(
        eq(accountTokens.id, record.id), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date()),
      )).returning();
      if (!consumed) throw invalid;
      await tx.insert(auditLog).values({ actorId: user.id, action: 'verify', entityType: 'user', entityId: user.id });
      const admins = await tx.select({ id: users.id, email: users.email }).from(users)
        .where(and(eq(users.status, 'active'), eq(users.isAdmin, true)));
      return Promise.all(admins.map(admin => prepareNotice(tx, admin, user.id, 'pending')));
    });
    await Promise.all(deliveries.map(delivery => this.mail.deliver(delivery)));
    return { status: 'pending' };
  }

  async decide(actorId: string, id: string, status: 'active' | 'declined') {
    const delivery = await this.database.db.transaction(async tx => {
      const [user] = await tx.update(users).set({ status, revision: sql`${users.revision} + 1` })
        .where(and(eq(users.id, id), inArray(users.status, status === 'active' ? ['pending', 'declined'] : ['pending'])))
        .returning();
      if (!user) throw new ConflictException('Request is no longer available');
      await tx.insert(auditLog).values({ actorId, action: status === 'active' ? 'approve' : 'decline',
        entityType: 'user', entityId: id });
      return prepareNotice(tx, user, id, status);
    });
    await this.mail.deliver(delivery);
    return { status };
  }
}
