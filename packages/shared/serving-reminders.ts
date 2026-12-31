import { z } from 'zod';

export const minReminderMinutes = 5;
export const maxReminderMinutes = 3 * 24 * 60;
export const defaultReminderMinutes = 60;

const reminderMinutes = z.array(z.int().min(minReminderMinutes).max(maxReminderMinutes))
  .max(maxReminderMinutes - minReminderMinutes + 1)
  .refine(minutes => new Set(minutes).size === minutes.length, 'Reminder times must be unique.');

export const servingReminderPreferences = z.object({ enabled: z.boolean(), reminderMinutes });
export type ServingReminderPreferences = z.infer<typeof servingReminderPreferences>;

export const servingReminderPreferenceChange = z.union([
  z.strictObject({ userId: z.uuid(), enabled: z.boolean() }),
  z.strictObject({ userId: z.uuid(), reminderMinutes }),
]);
export type ServingReminderPreferenceChange = z.infer<typeof servingReminderPreferenceChange>;
