import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, like, notExists, or } from 'drizzle-orm';
import { sendNotification } from 'web-push';
import { renderInboxGroup, type PushAlertKind, type PushPreferences, type PushRegistration } from '@gather/shared';
import { digest } from '../auth/tokens';
import { DatabaseService, type Transaction } from '../database/database.service';
import { notifications, pushAlertOptOuts, pushSubscriptions, serviceNoteRevisions, sessions, users } from '../database/schema';
import { listSchedulePushNotices } from './inbox';
import { datedServiceNoticePrefix, rosterNoticePrefix, serviceNotesNoticeKind, type ScheduleNoticeGroup } from './delivery-plan';
import { isPushEndpoint } from './push-endpoint';
import { serializeSchedulePush, type SchedulePush } from './push-payload';

type Viewer = { id: string; sessionId: string };
type Device = typeof pushSubscriptions.$inferSelect;

function noticeSelection(tx: Transaction, group: ScheduleNoticeGroup) {
  if ('batchId' in group) return eq(notifications.batchId, group.batchId);
  if ('noteRevision' in group) {
    // The bell reuses a row across edits. Select only the notice staged by this save.
    const newerNote = tx.select({ revision: serviceNoteRevisions.revision }).from(serviceNoteRevisions)
      .where(and(eq(serviceNoteRevisions.occurrenceId, group.occurrenceId), gt(serviceNoteRevisions.revision, group.noteRevision)));
    return and(eq(notifications.kind, serviceNotesNoticeKind), eq(notifications.relatedEntityId, group.occurrenceId),
      eq(notifications.visibleAt, group.notifiedAt), notExists(newerNote))!;
  }
  const prefix = 'rosterId' in group ? rosterNoticePrefix(group.rosterId) : datedServiceNoticePrefix(group);
  return like(notifications.dedupeKey, prefix + '%');
}

function credentials() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!publicKey || !/^[A-Za-z0-9_-]{87}$/.test(publicKey) ||
    !privateKey || !/^[A-Za-z0-9_-]{43}$/.test(privateKey) || !subject?.startsWith('mailto:')) return null;
  return { publicKey, privateKey, subject };
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly database: DatabaseService) {}

  get isConfigured() {
    return credentials() !== null;
  }

  async sendServingReminder(device: Device, notice: SchedulePush, startsAt: Date, now: Date) {
    const vapidDetails = credentials();
    const ttl = Math.min(3600, Math.floor((startsAt.getTime() - Math.max(now.getTime(), Date.now())) / 1000));
    if (!vapidDetails || ttl <= 0) return false;
    await this.deliver(device, serializeSchedulePush(notice), vapidDetails, ttl);
    return true;
  }

  async preferences(userId: string): Promise<PushPreferences> {
    const rows = await this.database.db.select({ kind: pushAlertOptOuts.kind }).from(pushAlertOptOuts)
      .where(eq(pushAlertOptOuts.userId, userId)).orderBy(pushAlertOptOuts.kind);
    return { disabledKinds: rows.map(row => row.kind) };
  }

  async changePreference(userId: string, kind: PushAlertKind, enabled: boolean) {
    if (enabled) {
      await this.database.db.delete(pushAlertOptOuts)
        .where(and(eq(pushAlertOptOuts.userId, userId), eq(pushAlertOptOuts.kind, kind)));
    } else {
      await this.database.db.insert(pushAlertOptOuts).values({ userId, kind }).onConflictDoNothing();
    }
  }

  async list(viewer: Viewer) {
    const publicKey = credentials()?.publicKey ?? null;
    const rows = await this.database.db.select({
      id: pushSubscriptions.id, label: pushSubscriptions.label,
      endpoint: pushSubscriptions.endpoint, sessionId: pushSubscriptions.sessionId,
    }).from(pushSubscriptions).innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
      .where(and(eq(sessions.userId, viewer.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
    return { publicKey, devices: rows.map(({ id, label, endpoint, sessionId }) => ({
      id, label, fingerprint: digest(endpoint), currentSession: sessionId === viewer.sessionId,
    })) };
  }

  async register(viewer: Viewer, { userId, endpoint, keys, label }: PushRegistration) {
    if (!credentials()) throw new ServiceUnavailableException();
    if (userId !== viewer.id || !isPushEndpoint(endpoint)) throw new BadRequestException();
    const values = { sessionId: viewer.sessionId, endpoint, ...keys, label };
    const [saved] = await this.database.db.insert(pushSubscriptions).values(values).onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { sessionId: values.sessionId, label, ...keys },
      setWhere: or(eq(pushSubscriptions.sessionId, viewer.sessionId),
        and(eq(pushSubscriptions.auth, keys.auth), eq(pushSubscriptions.p256dh, keys.p256dh))),
    }).returning({ id: pushSubscriptions.id });
    if (!saved) throw new ConflictException();
  }

  async remove(viewer: Viewer, id: string) {
    const ownedSessions = this.database.db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, viewer.id));
    await this.database.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.id, id),
      // Keep the ownership check in the delete in case this installation switched accounts.
      inArray(pushSubscriptions.sessionId, ownedSessions)));
  }

  async sendTest(viewer: Viewer, id: string) {
    const vapidDetails = credentials();
    if (!vapidDetails) throw new ServiceUnavailableException();
    const [device] = await this.database.db.select({ subscription: pushSubscriptions })
      .from(pushSubscriptions).innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
      .innerJoin(users, eq(users.id, sessions.userId)).where(and(
        eq(pushSubscriptions.id, id), eq(sessions.id, viewer.sessionId), eq(users.id, viewer.id),
        eq(users.status, 'active'), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()),
      ));
    if (!device) throw new NotFoundException();
    await this.deliver(device.subscription, JSON.stringify({ kind: 'gather.push-test' }), vapidDetails, 60);
  }

  async sendScheduleNotice(group: ScheduleNoticeGroup) {
    const vapidDetails = credentials();
    if (!vapidDetails) return;
    try {
      const now = new Date();
      const batchId = 'batchId' in group ? group.batchId : 'rosterId' in group ? group.rosterId : undefined;
      const targets = await this.database.db.transaction(async tx => {
        const optOut = tx.select({ kind: pushAlertOptOuts.kind }).from(pushAlertOptOuts)
          .where(and(eq(pushAlertOptOuts.userId, notifications.userId), eq(pushAlertOptOuts.kind, notifications.kind)));
        const rows = await listSchedulePushNotices(tx, now, and(noticeSelection(tx, group), notExists(optOut))!);
        const byMember = new Map<string, typeof rows>();
        for (const row of rows) {
          const group = byMember.get(row.userId);
          if (group) group.push(row);
          else byMember.set(row.userId, [row]);
        }
        if (!byMember.size) return [];
        const devices = await tx.select({ device: pushSubscriptions, userId: sessions.userId })
          .from(pushSubscriptions).innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
          .innerJoin(users, eq(users.id, sessions.userId))
          .where(and(inArray(sessions.userId, [...byMember.keys()]), eq(users.status, 'active'),
            isNull(sessions.revokedAt), gt(sessions.expiresAt, now)));
        return devices.flatMap(({ device, userId }) => {
          const group = byMember.get(userId)!;
          const [first] = group;
          const { date, expiresAt } = first.item;
          if (!date || !expiresAt) return [];
          const { title, body } = renderInboxGroup(group.map(row => row.item));
          const payload = serializeSchedulePush({
            kind: 'gather.schedule', batchId: batchId ?? first.item.id, date, occurrenceId: first.occurrenceId, title, body,
          });
          return [{ device, payload, expiresAt: Date.parse(expiresAt) }];
        });
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
      // Bound time and concurrency after commit so a provider outage cannot block schedule updates.
      const deadline = Date.now() + 8000;
      let next = 0;
      let failed = 0;
      await Promise.all(Array.from({ length: Math.min(16, targets.length) }, async () => {
        while (next < targets.length && Date.now() < deadline) {
          const { device, payload, expiresAt } = targets[next++];
          const ttl = Math.min(3600, Math.floor((expiresAt - Date.now()) / 1000));
          if (ttl <= 0) continue;
          try {
            await this.deliver(device, payload, vapidDetails, ttl, Math.min(4000, Math.max(1, deadline - Date.now())));
          } catch {
            failed++;
          }
        }
      }));
      const unsent = failed + targets.length - next;
      if (unsent) this.logger.warn(`Schedule push did not reach the provider for ${unsent} device(s).`);
    } catch {
      this.logger.warn('Unable to prepare push notifications for a schedule change.');
    }
  }

  private async deliver(device: Device, payload: string, vapidDetails: NonNullable<ReturnType<typeof credentials>>, TTL: number, timeout = 4000) {
    if (!isPushEndpoint(device.endpoint)) throw new NotFoundException();
    try {
      const { endpoint, p256dh, auth } = device;
      await sendNotification({ endpoint, keys: { p256dh, auth } }, payload, { vapidDetails, TTL, timeout });
    } catch (error) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) {
        await this.database.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.id, device.id),
          eq(pushSubscriptions.sessionId, device.sessionId), eq(pushSubscriptions.auth, device.auth)));
        throw new NotFoundException();
      }
      throw new BadGatewayException();
    }
  }
}
