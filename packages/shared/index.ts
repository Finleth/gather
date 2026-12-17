import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const username = z.string().trim().min(1).max(64);
export const token = z.string().regex(/^[\w-]{43}$/);
const newPassword = z.string().min(8).max(256);
export const recoveryRequest = z.strictObject({ username });
export const resetRequest = z.strictObject({ token, newPassword });
export const passwordChange = z.strictObject({ currentPassword: z.string().min(1).max(256), newPassword });
export const profileUpdate = z.strictObject({
  firstName: name, lastName: name, phone: z.string().trim().max(40), expectedRevision: z.int().positive(),
});
export const invitation = z.strictObject({ inviteToken: token });
export const approvalList = z.strictObject({
  items: z.array(z.strictObject({ id: z.uuid(), firstName: name, lastName: name, email: z.email() })),
});
export const credentials = z.strictObject({ username, password: z.string().min(1).max(256) });
export const passwordAccount = credentials.extend({
  password: newPassword,
  firstName: name, lastName: name,
  email: z.string().trim().max(254).email(),
  phone: z.string().trim().max(40).optional(),
});
export const registration = passwordAccount.extend({ inviteToken: token });
export const verification = z.strictObject({ token });
export const accountStatus = z.union([
  z.strictObject({ status: z.enum(['unverified', 'pending', 'declined']) }),
  z.strictObject({
    status: z.literal('active'), revision: z.int().positive(), isAdmin: z.boolean(), id: z.uuid(),
    firstName: name, lastName: name, username: username.nullable(),
    email: z.email(), phone: z.string().nullable(),
  }),
]);
export type PasswordAccount = z.infer<typeof passwordAccount>;
export type AccountStatus = z.infer<typeof accountStatus>;
export type Registration = z.infer<typeof registration>;
export type ActiveAccount = Extract<AccountStatus, { status: 'active' }>;
