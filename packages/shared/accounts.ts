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
export const googleRegister = z.strictObject({ firstName: name, lastName: name });
export const googleProfile = z.strictObject({ firstName: z.string().max(100), lastName: z.string().max(100), email: z.email() });
export const verification = z.strictObject({ token });

export type GoogleProfile = z.infer<typeof googleProfile>;
export type PasswordAccount = z.infer<typeof passwordAccount>;
export type Registration = z.infer<typeof registration>;
