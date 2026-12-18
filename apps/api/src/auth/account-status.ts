import { ForbiddenException } from '@nestjs/common';
import { accountStatus } from '@gather/shared';
import type { users } from '../database/schema';

type User = typeof users.$inferSelect;
export function statusOf({ status, revision, id, isAdmin, username, email, phone, firstName, lastName, googleSub }: User) {
  if (status === 'suspended') throw new ForbiddenException();
  return accountStatus.parse(status === 'active'
    ? { status, revision, id, isAdmin, username, email, phone, firstName, lastName, googleLinked: Boolean(googleSub) }
    : { status });
}
