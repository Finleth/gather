import { ConflictException, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { ProfileUpdate } from '@gather/shared';
import { statusOf } from '../auth/account-status';
import { DatabaseService } from '../database/database.service';
import { users } from '../database/schema';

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
}
