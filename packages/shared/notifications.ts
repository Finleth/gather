import { z } from 'zod';
import { occurrenceReference } from './schedules';

const notificationCopy = z.object({ title: z.string(), body: z.string() });

const notification = notificationCopy.extend({
  // A range publication has one inbox ID and a separate deadline for each service.
  id: z.uuid(),
  groupTemplate: notificationCopy.optional(),
  visibleAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  read: z.boolean(),
  target: z.enum(['overview', 'approvals', 'schedule']),
  occurrenceId: occurrenceReference.optional(),
  date: z.iso.date().nullable(),
  time: z.iso.time().nullable(),
});

export const notificationList = z.object({ now: z.iso.datetime(), items: z.array(notification) });
export type InboxItem = z.infer<typeof notification>;

export function renderNotificationCopy(template: z.infer<typeof notificationCopy>, values: Record<string, string>) {
  const render = (text: string) => text.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : placeholder);
  return { title: render(template.title), body: render(template.body) };
}
