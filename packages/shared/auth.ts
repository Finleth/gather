import { z } from 'zod';
import { newPassword, token, username } from './fields';

export const recoveryRequest = z.strictObject({ username });
export const resetRequest = z.strictObject({ token, newPassword });
export const passwordChange = z.strictObject({ currentPassword: z.string().min(1).max(256), newPassword });
export const googleStart = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('login') }),
  z.strictObject({ intent: z.literal('signup'), inviteToken: token }),
]);
export const googleMemberStart = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('link'), currentPassword: z.string().min(1).max(256) }),
  z.strictObject({ intent: z.literal('password') }),
]);
export const linkPassword = z.strictObject({ username, newPassword });
export type GoogleStart = z.infer<typeof googleStart> | z.infer<typeof googleMemberStart>;
export const credentials = z.strictObject({ username, password: z.string().min(1).max(256) });
