import { z } from 'zod';

const notification = z.object({
  // A range publication has one inbox ID and a separate deadline for each service.
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  visibleAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  read: z.boolean(),
  target: z.enum(['overview', 'approvals', 'schedule']),
  date: z.iso.date().nullable(),
  time: z.iso.time().nullable(),
});

export const notificationList = z.object({ now: z.iso.datetime(), items: z.array(notification) });
export type InboxItem = z.infer<typeof notification>;
