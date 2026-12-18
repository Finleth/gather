import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Registration } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { accountTokens, auditLog, registrationLinks, users } from '../database/schema';
import { lockAdminWorkspace } from '../database/workspace-lock';
import { DeliveryService } from '../mail/delivery.service';
import { NotificationsService } from '../notifications/notifications.service';
import { prepareLink } from '../auth/account-links';
import { SessionService } from '../auth/session.service';
import type { GoogleIdentity } from '../auth/google-oauth';
import { digest, secretToken } from '../auth/tokens';

@Injectable()
export class OnboardingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly sessions: SessionService,
    private readonly mail: DeliveryService,
    private readonly notifications: NotificationsService,
  ) {}

  async approvals(status: 'pending' | 'declined') {
    const items = await this.database.db.select({
      id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email,
    }).from(users).where(eq(users.status, status)).orderBy(users.createdAt);
    return { items };
  }

  async rotate(actorId: string) {
    const inviteToken = secretToken();
    await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      await tx.update(registrationLinks).set({ revokedAt: new Date() }).where(isNull(registrationLinks.revokedAt));
      const [link] = await tx.insert(registrationLinks).values({
        createdBy: actorId, tokenDigest: digest(inviteToken),
      }).returning();
      await tx.insert(auditLog).values({ actorId, action: 'invite.rotate', entityType: 'invite', entityId: link.id });
    });
    return { inviteToken };
  }

  private async requireInvite(tx: Transaction, inviteToken: string) {
    const [link] = await tx.select().from(registrationLinks).where(and(
      eq(registrationLinks.tokenDigest, digest(inviteToken)), isNull(registrationLinks.revokedAt),
    )).for('share');
    if (!link) throw new ForbiddenException('Invalid invitation');
  }

  async checkInvite(inviteToken: string) {
    await this.database.db.transaction(tx => this.requireInvite(tx, inviteToken));
  }

  private async pendingNotices(tx: Transaction, userId: string) {
    const admins = await tx.select({ id: users.id, email: users.email }).from(users)
      .where(and(eq(users.status, 'active'), eq(users.isAdmin, true)));
    return Promise.all(admins.map(admin => this.notifications.prepareNotice(tx, admin, userId, 'pending')));
  }

  async register({ inviteToken, password, ...profile }: Registration) {
    const passwordHash = await hash(password);
    const result = await this.database.db.transaction(async tx => {
      await this.requireInvite(tx, inviteToken);
      const [user] = await tx.insert(users).values({ ...profile, passwordHash }).onConflictDoNothing().returning();
      if (!user) throw new ConflictException('Username already taken');
      await tx.insert(auditLog).values({ actorId: user.id, action: 'register', entityType: 'user', entityId: user.id });
      return { session: await this.sessions.create(tx, user.id), delivery: await prepareLink(tx, user, 'verify') };
    });
    await this.mail.deliver(result.delivery);
    return result.session;
  }

  async registerGoogle(inviteToken: string, identity: GoogleIdentity) {
    const result = await this.database.db.transaction(async tx => {
      await this.requireInvite(tx, inviteToken);
      const status = identity.emailVerified ? 'pending' : 'unverified';
      const [user] = await tx.insert(users).values({
        firstName: identity.firstName, lastName: identity.lastName, email: identity.email, googleSub: identity.sub,
        status, emailVerifiedAt: identity.emailVerified ? new Date() : null,
      }).onConflictDoNothing().returning();
      if (!user) throw new ConflictException('Google account already registered');
      await tx.insert(auditLog).values({ actorId: user.id, action: 'register', entityType: 'user', entityId: user.id });
      const deliveries = identity.emailVerified ? await this.pendingNotices(tx, user.id) : [await prepareLink(tx, user, 'verify')];
      return { session: await this.sessions.create(tx, user.id), deliveries, status };
    });
    await Promise.all(result.deliveries.map(delivery => this.mail.deliver(delivery)));
    return result;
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
      return this.pendingNotices(tx, user.id);
    });
    await Promise.all(deliveries.map(delivery => this.mail.deliver(delivery)));
    return { status: 'pending' };
  }

  async decide(actorId: string, id: string, status: 'active' | 'declined') {
    const delivery = await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const [user] = await tx.update(users).set({ status, revision: sql`${users.revision} + 1` })
        .where(and(eq(users.id, id), inArray(users.status, status === 'active' ? ['pending', 'declined'] : ['pending'])))
        .returning();
      if (!user) throw new ConflictException('Request is no longer available');
      await tx.insert(auditLog).values({ actorId, action: status === 'active' ? 'approve' : 'decline',
        entityType: 'user', entityId: id });
      return this.notifications.prepareNotice(tx, user, id, status);
    });
    await this.mail.deliver(delivery);
    return { status };
  }
}
