import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { and, between, desc, eq, gt, inArray, isNull, lte, notExists, sql } from 'drizzle-orm';
import { defaultReminderMinutes, type ServingReminderPreferenceChange, type ServingReminderPreferences } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { assignments, occurrences, occurrenceSegments, pushSubscriptions, rosters, servingReminderDeliveries,
  servingReminderPreferences, sessions, users } from '../database/schema';
import { lockWorkspace } from '../database/workspace-lock';
import { occurrenceReference } from '../scheduling/schedule-records';
import { servingSegmentStart } from '../scheduling/serving-commitments';
import { PushService } from './push.service';

const minute = 60_000;
const day = 24 * 60 * minute;
const lookback = 20 * minute;

function utcDay(now: Date, offset: number) {
  return new Date(now.getTime() + offset * day).toISOString().slice(0, 10);
}

function deliveryKey(delivery: typeof servingReminderDeliveries.$inferSelect) {
  return [delivery.subscriptionId, delivery.userId, delivery.occurrenceId, delivery.startsAt.toISOString(), delivery.minutesBefore].join('/');
}

async function claimReminders(tx: Transaction, now: Date) {
  await lockWorkspace(tx);
  // Use the first segment per member and service. Bound the date scan with room for time zones and segment offsets.
  const first = tx.select({
    userId: assignments.userId, occurrenceId: occurrences.id, date: occurrences.date, name: occurrences.name,
    templateId: occurrences.templateId, originalDate: occurrences.originalDate, timezone: occurrences.timezone,
    startsAt: sql`min(${servingSegmentStart()})`.mapWith(occurrenceSegments.startAt).as('first_start'),
    publishedAt: rosters.publishedAt,
  }).from(occurrences)
    .innerJoin(rosters, eq(rosters.occurrenceId, occurrences.id))
    .innerJoin(assignments, eq(assignments.rosterId, rosters.id))
    .innerJoin(occurrenceSegments, eq(occurrenceSegments.id, assignments.segmentId))
    .where(and(between(occurrences.date, utcDay(now, -2), utcDay(now, 5)), eq(rosters.status, 'published'),
      isNull(occurrences.canceledAt), isNull(occurrenceSegments.canceledAt), isNull(assignments.removedAt)))
    .groupBy(assignments.userId, occurrences.id, rosters.id)
    .as('first_assignment');
  const dueAt = sql`(${first.startsAt} - ${servingReminderPreferences.minutesBefore} * interval '1 minute')`;
  const attempted = tx.select({ id: servingReminderDeliveries.subscriptionId }).from(servingReminderDeliveries)
    .where(and(eq(servingReminderDeliveries.subscriptionId, pushSubscriptions.id), eq(servingReminderDeliveries.userId, first.userId),
      eq(servingReminderDeliveries.occurrenceId, first.occurrenceId), eq(servingReminderDeliveries.startsAt, first.startsAt),
      eq(servingReminderDeliveries.minutesBefore, servingReminderPreferences.minutesBefore)));
  const candidates = await tx.select({
    device: pushSubscriptions, userId: first.userId, occurrenceId: first.occurrenceId,
    date: first.date, name: first.name, templateId: first.templateId, originalDate: first.originalDate,
    timezone: first.timezone, startsAt: first.startsAt, minutesBefore: servingReminderPreferences.minutesBefore,
  }).from(first)
    .innerJoin(servingReminderPreferences, eq(servingReminderPreferences.userId, first.userId))
    .innerJoin(users, eq(users.id, first.userId))
    .innerJoin(sessions, eq(sessions.userId, first.userId))
    .innerJoin(pushSubscriptions, eq(pushSubscriptions.sessionId, sessions.id))
    .where(and(eq(users.status, 'active'), isNull(sessions.revokedAt), gt(sessions.expiresAt, now),
      gt(first.startsAt, now), gt(dueAt, new Date(now.getTime() - lookback)), lte(dueAt, now),
      lte(first.publishedAt, dueAt), lte(users.servingRemindersEnabledAt, dueAt),
      lte(servingReminderPreferences.createdAt, dueAt), notExists(attempted)))
    .orderBy(dueAt, pushSubscriptions.id, first.occurrenceId).limit(128);

  const eligible = candidates.flatMap(candidate => candidate.startsAt ? [{
    ...candidate, subscriptionId: candidate.device.id, startsAt: candidate.startsAt, attemptedAt: now,
  }] : []);
  if (!eligible.length) return [];
  const claims = await tx.insert(servingReminderDeliveries).values(eligible.map(
    ({ subscriptionId, userId, occurrenceId, startsAt, minutesBefore, attemptedAt }) =>
      ({ subscriptionId, userId, occurrenceId, startsAt, minutesBefore, attemptedAt }),
  )).onConflictDoNothing().returning();
  const keys = new Set(claims.map(deliveryKey));
  return eligible.filter(candidate => keys.has(deliveryKey(candidate)));
}

@Injectable()
export class ServingRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ServingRemindersService.name);
  private timer?: ReturnType<typeof setInterval>;
  private localRunActive = false;

  constructor(private readonly database: DatabaseService, private readonly push: PushService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'production' || process.env.SERVING_REMINDERS_LOCAL !== 'true') return;
    this.timer = setInterval(() => { void this.runLocally(); }, minute);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async runLocally() {
    if (this.localRunActive) return;
    this.localRunActive = true;
    try { await this.run(); }
    catch { this.logger.warn('Unable to process local serving reminders.'); }
    finally { this.localRunActive = false; }
  }

  async preferences(userId: string): Promise<ServingReminderPreferences> {
    const rows = await this.database.db.select({
      enabledAt: users.servingRemindersEnabledAt, minutesBefore: servingReminderPreferences.minutesBefore,
    }).from(users)
      .leftJoin(servingReminderPreferences, eq(servingReminderPreferences.userId, users.id))
      .where(eq(users.id, userId)).orderBy(desc(servingReminderPreferences.minutesBefore));
    return {
      enabled: Boolean(rows[0]?.enabledAt),
      reminderMinutes: rows.flatMap(({ minutesBefore }) => minutesBefore === null ? [] : [minutesBefore]),
    };
  }

  async changePreference(input: ServingReminderPreferenceChange): Promise<ServingReminderPreferences> {
    const { userId } = input;
    return this.database.db.transaction(async tx => {
      const [user] = await tx.select({ enabledAt: users.servingRemindersEnabledAt })
        .from(users).where(eq(users.id, userId)).for('update');
      const selected = await tx.select({ minutesBefore: servingReminderPreferences.minutesBefore })
        .from(servingReminderPreferences).where(eq(servingReminderPreferences.userId, userId));
      const current = new Set(selected.map(row => row.minutesBefore));
      const wasEnabled = Boolean(user.enabledAt);
      const enabled = 'enabled' in input ? input.enabled : wasEnabled;
      const next = new Set('reminderMinutes' in input ? input.reminderMinutes : current);
      if (enabled !== wasEnabled) {
        await tx.update(users).set({ servingRemindersEnabledAt: enabled ? new Date() : null }).where(eq(users.id, userId));
        if (enabled && !next.size) next.add(defaultReminderMinutes);
      }
      const removed = [...current].filter(minutes => !next.has(minutes));
      const added = [...next].filter(minutes => !current.has(minutes));
      if (removed.length) await tx.delete(servingReminderPreferences)
        .where(and(eq(servingReminderPreferences.userId, userId), inArray(servingReminderPreferences.minutesBefore, removed)));
      if (added.length) await tx.insert(servingReminderPreferences).values(added.map(minutesBefore => ({ userId, minutesBefore })));
      return { enabled, reminderMinutes: [...next].sort((a, b) => b - a) };
    });
  }

  async run(now = new Date()) {
    if (!this.push.isConfigured) return { attempted: 0, accepted: 0 };
    const targets = await this.database.db.transaction(tx => claimReminders(tx, now));
    let accepted = 0;
    // The claims are committed before contacting the provider. Process bounded groups without holding the workspace lock.
    for (let offset = 0; offset < targets.length; offset += 16) {
      await Promise.all(targets.slice(offset, offset + 16).map(async target => {
        try {
          const start = new Intl.DateTimeFormat('en-US', {
            timeZone: target.timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
          }).format(target.startsAt);
          const sent = await this.push.sendServingReminder(target.device, {
            kind: 'gather.schedule', batchId: randomUUID(), date: target.date,
            occurrenceId: occurrenceReference({ id: target.occurrenceId, templateId: target.templateId, originalDate: target.originalDate }),
            title: 'Serving reminder', body: `${target.name} · First assignment starts ${start}.`,
          }, target.startsAt, now);
          if (sent) accepted++;
        } catch { /* The device may have expired or the provider may be unavailable. */ }
      }));
    }
    if (accepted < targets.length) this.logger.warn(`Serving reminders not accepted by the provider: ${targets.length - accepted}.`);
    return { attempted: targets.length, accepted };
  }
}
