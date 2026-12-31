import { z } from 'zod';

export const scheduleNotificationKinds = [
  'schedule.published', 'schedule.changed', 'schedule.canceled', 'schedule.moved', 'schedule.restored',
] as const;
export const serviceNotesNoticeKind = 'service.notes';
export const pushAlertKinds = [...scheduleNotificationKinds, serviceNotesNoticeKind] as const;
const pushAlertKind = z.enum(pushAlertKinds);
export type PushAlertKind = z.infer<typeof pushAlertKind>;

export const pushPreferences = z.object({ disabledKinds: z.array(pushAlertKind) });
export type PushPreferences = z.infer<typeof pushPreferences>;

export const pushPreferenceChange = z.strictObject({
  userId: z.uuid(),
  kind: pushAlertKind,
  enabled: z.boolean(),
});
export type PushPreferenceChange = z.infer<typeof pushPreferenceChange>;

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
