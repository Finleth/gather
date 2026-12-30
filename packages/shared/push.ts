import { z } from 'zod';

export const pushRegistration = z.object({
  userId: z.uuid(),
  endpoint: z.url().max(2048),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
  label: z.string().trim().min(1).max(80),
});
export type PushRegistration = z.infer<typeof pushRegistration>;

export const pushDevices = z.object({
  publicKey: z.string().nullable(),
  devices: z.array(z.object({
    id: z.uuid(),
    label: z.string(),
    fingerprint: z.string(),
    currentSession: z.boolean(),
  })),
});
