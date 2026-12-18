import { z } from 'zod';
import { name, username } from './fields';

export const profileUpdate = z.strictObject({
  firstName: name, lastName: name, phone: z.string().trim().max(40), expectedRevision: z.int().positive(),
});
export const accountStatus = z.union([
  z.strictObject({ status: z.enum(['unverified', 'pending', 'declined']) }),
  z.strictObject({
    status: z.literal('active'), revision: z.int().positive(), isAdmin: z.boolean(), id: z.uuid(),
    firstName: name, lastName: name, username: username.nullable(),
    googleLinked: z.boolean(), email: z.email(), phone: z.string().nullable(),
  }),
]);

export type ProfileUpdate = z.infer<typeof profileUpdate>;
export type AccountStatus = z.infer<typeof accountStatus>;
export type ActiveAccount = Extract<AccountStatus, { status: 'active' }>;
