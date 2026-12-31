import { NotFoundException } from '@nestjs/common';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { notificationList, renderNotificationCopy, type InboxItem } from '@gather/shared';
import type { Transaction } from '../database/database.service';
import { notifications as notices, notificationTemplates, occurrences, users } from '../database/schema';
import { serviceEndInstant } from '../scheduling/serving-commitments';
import { occurrenceReference } from '../scheduling/schedule-records';
import { scheduleKinds, serviceNotesNoticeKind } from './delivery-plan';

type Viewer = { id: string; isAdmin: boolean };
const inboxId = sql<string>`coalesce(${notices.batchId}, ${notices.id})`;
const groupTemplate = alias(notificationTemplates, 'group_template');

function currentScheduleNotice(tx: Transaction, now: Date) {
  const newer = alias(notices, 'newer');
  // Compare against dismissed rows too, so dismissing a correction never revives stale instructions.
  const latest = notExists(tx.select({ id: newer.id }).from(newer).where(and(
    eq(newer.userId, notices.userId), eq(newer.relatedEntityId, notices.relatedEntityId),
    inArray(newer.kind, scheduleKinds), lte(newer.visibleAt, now), gt(newer.visibleAt, notices.visibleAt),
  )));
  return and(inArray(notices.kind, scheduleKinds), isNotNull(occurrences.id), latest,
    sql`(${notices.kind} = 'schedule.canceled') = (${occurrences.canceledAt} is not null)`);
}

function visible(tx: Transaction, now: Date, selection: SQL | undefined, admin = false) {
  const serviceEnd = serviceEndInstant(tx);
  // Legacy approval rows predate explicit expiry.
  const approvalEnd = sql`coalesce(${notices.expiresAt}, ${notices.visibleAt} + interval '168 hours')`;
  const expiresAt = sql`case when ${notices.kind} = 'active' then ${approvalEnd}
    when ${occurrences.id} is not null then ${serviceEnd} else ${notices.expiresAt} end`.mapWith(notices.expiresAt);
  const where = and(
    selection,
    isNull(notices.dismissedAt), lte(notices.visibleAt, now),
    or(isNull(expiresAt), gt(expiresAt, now)),
    or(
      inArray(notices.kind, ['active', 'message']),
      admin ? and(eq(notices.kind, 'pending'), eq(users.status, 'pending')) : undefined,
      and(eq(notices.kind, serviceNotesNoticeKind), isNotNull(occurrences.id), isNull(occurrences.canceledAt)),
      currentScheduleNotice(tx, now),
    ),
  );
  const rows = tx.select({
    userId: notices.userId,
    rowId: notices.id, id: inboxId, kind: notices.kind, content: notices.content, visibleAt: notices.visibleAt, readAt: notices.readAt, expiresAt,
    firstName: users.firstName, lastName: users.lastName,
    name: occurrences.name, date: occurrences.date, time: occurrences.time,
    service: { id: occurrences.id, templateId: occurrences.templateId, originalDate: occurrences.originalDate },
    template: { title: notificationTemplates.title, body: notificationTemplates.body },
    groupTemplate: { title: groupTemplate.title, body: groupTemplate.body },
  }).from(notices)
    .leftJoin(users, and(eq(notices.kind, 'pending'), eq(users.id, notices.relatedEntityId)))
    .leftJoin(occurrences, and(inArray(notices.kind, [...scheduleKinds, serviceNotesNoticeKind]), eq(occurrences.id, notices.relatedEntityId)))
    .leftJoin(notificationTemplates, eq(notificationTemplates.kind, notices.kind))
    .leftJoin(groupTemplate, and(isNotNull(notices.batchId), eq(groupTemplate.kind, 'schedule.batch')))
    .where(where).orderBy(desc(notices.visibleAt), occurrences.date, occurrences.time, notices.id);
  return rows;
}

function present(row: Awaited<ReturnType<typeof visible>>[number]): InboxItem {
  const common = {
    id: row.id, read: !!row.readAt, visibleAt: row.visibleAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null, date: row.date, time: row.time?.slice(0, 5) ?? null,
  };
  if (row.kind === 'message' && row.content) return { ...common, target: 'overview',
    title: row.content.title, body: row.content.body };
  if (!row.template) throw new Error(`Missing notification template for ${row.kind}`);
  if (row.kind === 'pending') return { ...common, target: 'approvals',
    ...renderNotificationCopy(row.template, { firstName: row.firstName!, lastName: row.lastName! }) };
  if (row.kind === 'active') return { ...common, target: 'overview', ...row.template };
  return {
    ...common, target: 'schedule', ...renderNotificationCopy(row.template, { serviceName: row.name! }),
    ...(row.kind === serviceNotesNoticeKind && row.service && { occurrenceId: occurrenceReference(row.service) }),
    ...(row.groupTemplate ? { groupTemplate: row.groupTemplate } : {}),
  };
}

export async function listInbox(tx: Transaction, viewer: Viewer, now = new Date()) {
  const rows = await visible(tx, now, eq(notices.userId, viewer.id), viewer.isAdmin);
  return notificationList.parse({ now: now.toISOString(), items: rows.map(present) });
}

export async function updateInbox(tx: Transaction, viewer: Viewer, action: 'read' | 'dismiss', id?: string) {
  const now = new Date();
  const rows = await visible(tx, now, and(eq(notices.userId, viewer.id), id ? eq(inboxId, id) : undefined), viewer.isAdmin);
  if (id && !rows.length) throw new NotFoundException();
  const ids = rows.filter(row => action === 'dismiss' || !row.readAt).map(row => row.rowId);
  if (!ids.length) return;
  await tx.update(notices).set(action === 'dismiss' ? { dismissedAt: now } : { readAt: now })
    .where(and(eq(notices.userId, viewer.id), inArray(notices.id, ids)));
}

export async function listSchedulePushNotices(tx: Transaction, now: Date, selection: SQL) {
  const rows = await visible(tx, now, and(selection, inArray(notices.kind, [...scheduleKinds, serviceNotesNoticeKind])));
  return rows.flatMap(row => row.service ? [{
    userId: row.userId, item: present(row), occurrenceId: occurrenceReference(row.service),
  }] : []);
}
