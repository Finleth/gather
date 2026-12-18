import { z } from 'zod';
import { newPassword, token, username } from './fields';

export const recoveryRequest = z.strictObject({ username });
export const resetRequest = z.strictObject({ token, newPassword });
export const passwordChange = z.strictObject({ currentPassword: z.string().min(1).max(256), newPassword });
export const credentials = z.strictObject({ username, password: z.string().min(1).max(256) });
