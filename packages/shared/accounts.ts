import { z } from 'zod';
import { credentials } from './auth';
import { name, newPassword, token } from './fields';

export const invitation = z.strictObject({ inviteToken: token });
export const approvalList = z.strictObject({
  items: z.array(z.strictObject({ id: z.uuid(), firstName: name, lastName: name, email: z.email() })),
});
export const passwordAccount = credentials.extend({
  password: newPassword,
  firstName: name, lastName: name,
  email: z.string().trim().max(254).email(),
  phone: z.string().trim().max(40).optional(),
});
export const registration = passwordAccount.extend({ inviteToken: token });
export const verification = z.strictObject({ token });

export type PasswordAccount = z.infer<typeof passwordAccount>;
export type Registration = z.infer<typeof registration>;
