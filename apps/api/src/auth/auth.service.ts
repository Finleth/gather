import { Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { users } from '../database/schema';
import { SessionService } from './session.service';
import { statusOf } from './account-status';

@Injectable()
export class AuthService {
  private readonly dummyHash = hash('unusable-placeholder');

  constructor(private readonly database: DatabaseService, private readonly sessions: SessionService) {}

  async login(username: string, password: string) {
    const [user] = await this.database.db.select().from(users).where(sql`lower(${users.username}) = lower(${username})`);
    const valid = await verify(user?.passwordHash ?? await this.dummyHash, password);
    if (!valid || !user?.passwordHash) throw new UnauthorizedException();
    // A password reset may have committed while we were verifying the old hash.
    return this.database.db.transaction(async tx => {
      const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for('share');
      if (!current || current.passwordHash !== user.passwordHash) throw new UnauthorizedException();
      const result = statusOf(current);
      return { session: await this.sessions.create(tx, user.id), result };
    });
  }
}
