import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { DatabaseService, type Transaction } from '../database/database.service';
import { auditLog, sessions, users } from '../database/schema';
import { SessionService } from '../auth/session.service';
import { statusOf } from '../auth/account-status';
import { digest } from '../auth/tokens';
import type { GoogleFlow, GooglePasswordProof } from '../auth/google-oauth';
import type { GoogleStart } from '@gather/shared';

type Member = typeof users.$inferSelect & { sessionId: string };
type ProtectedFlow = Extract<GoogleFlow, { intent: 'link' | 'password' }>;

function handleUniqueConflict(error: unknown, constraint: string): never {
  const cause = error && typeof error === 'object' && 'cause' in error ? error.cause : undefined;
  if (cause && typeof cause === 'object' && 'code' in cause && 'constraint' in cause
    && cause.code === '23505' && cause.constraint === constraint) throw new ConflictException('Sign-in method already in use');
  throw error;
}

@Injectable()
export class GoogleAccountsService {
  constructor(private readonly database: DatabaseService, private readonly sessions: SessionService) {}

  async login(sub: string) {
    return this.database.db.transaction(async tx => {
      const [user] = await tx.select().from(users).where(eq(users.googleSub, sub)).for('share');
      if (!user) throw new NotFoundException();
      const result = statusOf(user);
      return { session: await this.sessions.create(tx, user.id), result };
    });
  }

  async memberIntent(user: Member, input: Extract<GoogleStart, { intent: 'link' | 'password' }>) {
    const owner = { userId: user.id, sessionId: user.sessionId };
    if (input.intent === 'password') {
      if (user.passwordHash || !user.googleSub) throw new ConflictException();
      return { ...owner, intent: input.intent };
    }
    if (user.googleSub) throw new ConflictException();
    if (!user.passwordHash || !await verify(user.passwordHash, input.currentPassword)) {
      throw new BadRequestException('Check your current password');
    }
    return { ...owner, intent: input.intent, passwordDigest: digest(user.passwordHash) };
  }

  private async lockMember(tx: Transaction, user: Member) {
    const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for('update');
    if (!current || current.status !== 'active') throw new UnauthorizedException();
    const [session] = await tx.select().from(sessions).where(and(eq(sessions.id, user.sessionId),
      eq(sessions.userId, user.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()))).for('update');
    if (!session) throw new UnauthorizedException();
    return current;
  }

  async link(user: Member, flow: Extract<GoogleFlow, { intent: 'link' }>, sub: string) {
    this.requireSameSession(user, flow);
    try {
      await this.database.db.transaction(async tx => {
        const current = await this.lockMember(tx, user);
        if (current.googleSub) throw new ConflictException();
        if (!current.passwordHash || digest(current.passwordHash) !== flow.passwordDigest) throw new ForbiddenException();
        await tx.update(users).set({ googleSub: sub, revision: sql`${users.revision} + 1` }).where(eq(users.id, user.id));
        await tx.insert(auditLog).values({ actorId: user.id, action: 'google.link', entityType: 'user', entityId: user.id });
      });
    } catch (error) {
      handleUniqueConflict(error, 'users_google_sub_unique');
    }
  }

  passwordProof(user: Member, flow: Extract<GoogleFlow, { intent: 'password' }>, sub: string): GooglePasswordProof {
    this.requireSameSession(user, flow);
    if (user.passwordHash || user.googleSub !== sub) throw new ForbiddenException();
    return { userId: user.id, sessionId: user.sessionId, sub };
  }

  private requireSameSession(user: Member, owner: Pick<ProtectedFlow, 'userId' | 'sessionId'>) {
    if (user.id !== owner.userId || user.sessionId !== owner.sessionId) throw new ForbiddenException();
  }

  async addPassword(user: Member, proof: GooglePasswordProof, username: string, password: string) {
    this.requireSameSession(user, proof);
    const passwordHash = await hash(password);
    try {
      await this.database.db.transaction(async tx => {
        const current = await this.lockMember(tx, user);
        if (current.passwordHash || current.googleSub !== proof.sub) throw new ForbiddenException();
        await tx.update(users).set({ username, passwordHash, revision: sql`${users.revision} + 1` }).where(eq(users.id, user.id));
        await tx.insert(auditLog).values({ actorId: user.id, action: 'password.link', entityType: 'user', entityId: user.id });
      });
    } catch (error) {
      handleUniqueConflict(error, 'users_username_unique');
    }
  }
}
