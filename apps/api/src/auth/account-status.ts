import { ForbiddenException } from '@nestjs/common';
import { accountStatus } from '@gather/shared';
import type { users } from '../database/schema';
import { avatarPath } from '../users/avatar-path';

type User = typeof users.$inferSelect;
export function statusOf({ status, revision, id, isAdmin, username, email, phone, firstName, lastName, googleSub, avatarVersion }: User) {
  if (status === 'suspended') throw new ForbiddenException();
  return accountStatus.parse(status === 'active'
    ? { status, revision, id, isAdmin, username, email, phone, firstName, lastName, googleLinked: Boolean(googleSub),
      ...(avatarVersion && { avatarUrl: avatarPath(id, avatarVersion) }) }
    : { status });
}
