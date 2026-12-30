import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { sendNotification } from 'web-push';
import type { PushRegistration } from '@gather/shared';
import { digest } from '../auth/tokens';
import { DatabaseService } from '../database/database.service';
import { pushSubscriptions, sessions, users } from '../database/schema';
import { isPushEndpoint } from './push-endpoint';

type Viewer = { id: string; sessionId: string };

function credentials() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!publicKey || !/^[A-Za-z0-9_-]{87}$/.test(publicKey) ||
    !privateKey || !/^[A-Za-z0-9_-]{43}$/.test(privateKey) || !subject?.startsWith('mailto:')) return null;
  return { publicKey, privateKey, subject };
}

@Injectable()
export class PushService {
  constructor(private readonly database: DatabaseService) {}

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
    const [device] = await this.database.db.select({
      endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth,
    }).from(pushSubscriptions).innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
      .innerJoin(users, eq(users.id, sessions.userId)).where(and(
        eq(pushSubscriptions.id, id), eq(sessions.id, viewer.sessionId), eq(users.id, viewer.id),
        eq(users.status, 'active'), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()),
      ));
    if (!device || !isPushEndpoint(device.endpoint)) throw new NotFoundException();
    try {
      await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({ kind: 'gather.push-test' }), { vapidDetails, TTL: 60, timeout: 4000 });
    } catch (error) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) {
        await this.database.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.id, id),
          eq(pushSubscriptions.sessionId, viewer.sessionId), eq(pushSubscriptions.auth, device.auth)));
        throw new NotFoundException();
      }
      throw new BadGatewayException();
    }
  }
}
