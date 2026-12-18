import { z } from 'zod';

export const name = z.string().trim().min(1).max(100);
export const username = z.string().trim().min(1).max(64);
export const token = z.string().regex(/^[\w-]{43}$/);
export const newPassword = z.string().min(8).max(256);
