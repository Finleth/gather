import { z } from 'zod';
import { occurrenceReference } from './schedules';
import { dateLabel, formatTimeInputValue } from './date-display';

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

export function renderInboxGroup(group: readonly InboxItem[]) {
  const [{ title, body, date, time, groupTemplate }] = group;
  const lastDate = group[group.length - 1].date;
  if (group.length > 1 && groupTemplate && date && lastDate) {
    const dateRange = lastDate === date ? dateLabel(date) : dateLabel(date) + ' – ' + dateLabel(lastDate);
    return renderNotificationCopy(groupTemplate, { serviceCount: String(group.length), dateRange });
  }
  return { title, body: date && time ? `${body} · ${dateLabel(date)} at ${formatTimeInputValue(time)}` : body };
}
