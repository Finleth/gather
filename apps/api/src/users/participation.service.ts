import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { participationView, type ParticipationUpdate, type SegmentPreference } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { auditLog, segmentPreferences, segmentTemplates, serviceTemplates, teamMembers, teams, unavailableDates, users } from '../database/schema';
import { lockAdminWorkspace, lockWorkspace } from '../database/workspace-lock';

@Injectable()
export class ParticipationService {
  constructor(private readonly database: DatabaseService) {}

  async catalog(tx: Transaction, userId?: string) {
    const memberships = userId === undefined ? undefined : await tx.select({ id: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId));
    return tx.select({ id: segmentTemplates.id, name: segmentTemplates.name, teamId: teams.id, teamName: teams.name,
      serviceId: serviceTemplates.id, serviceName: serviceTemplates.name, staffingMode: segmentTemplates.staffingMode })
      .from(segmentTemplates).innerJoin(serviceTemplates, eq(serviceTemplates.id, segmentTemplates.serviceId))
      .innerJoin(teams, eq(teams.id, segmentTemplates.teamId))
      .where(and(isNull(segmentTemplates.deletedAt), isNull(serviceTemplates.deletedAt), isNull(teams.deletedAt),
        memberships && inArray(teams.id, memberships.map(team => team.id))))
      .orderBy(serviceTemplates.day, serviceTemplates.dayOfMonth, serviceTemplates.time, serviceTemplates.id,
        segmentTemplates.startOffsetMinutes, segmentTemplates.name, segmentTemplates.id);
  }

  async preferences(tx: Transaction, userId: string) {
    return tx.select({ segmentId: segmentPreferences.segmentId, teamId: segmentPreferences.teamId, frequencyPercent: segmentPreferences.frequencyPercent })
      .from(segmentPreferences).where(eq(segmentPreferences.userId, userId)).orderBy(segmentPreferences.segmentId);
  }

  async dates(tx: Transaction, userId: string) {
    const rows = await tx.select({ date: unavailableDates.localDate }).from(unavailableDates)
      .where(eq(unavailableDates.userId, userId)).orderBy(unavailableDates.localDate);
    return rows.map(row => row.date);
  }

  private async view(tx: Transaction, userId: string, admin: boolean) {
    const [user] = await tx.select({ revision: users.revision }).from(users)
      .where(and(eq(users.id, userId), admin ? inArray(users.status, ['active', 'suspended']) : eq(users.status, 'active')));
    if (!user) throw new NotFoundException();
    return participationView.parse({ ...user, segments: await this.catalog(tx, userId), preferences: await this.preferences(tx, userId),
      unavailableDates: await this.dates(tx, userId) });
  }

  async read(userId: string, admin: boolean) {
    return this.database.db.transaction(tx => this.view(tx, userId, admin), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  // The caller holds the workspace and user row locks, and has applied any membership changes.
  async replace(tx: Transaction, actorId: string, userId: string, input: SegmentPreference[]) {
    const available = await this.catalog(tx, userId);
    for (const preference of input) {
      const segment = available.find(segment => segment.id === preference.segmentId && segment.teamId === preference.teamId);
      if (!segment) throw new ConflictException({ code: 'SEGMENT_NOT_AVAILABLE', message: 'A selected segment is no longer available. Reload and try again.' });
      if (segment.staffingMode === 'all' && preference.frequencyPercent !== 100) throw new BadRequestException('All-available segments use the standard frequency.');
    }
    const current = await this.preferences(tx, userId);
    if (current.length === input.length && input.every(preference => current.some(existing =>
      existing.segmentId === preference.segmentId && existing.teamId === preference.teamId && existing.frequencyPercent === preference.frequencyPercent))) return false;
    await tx.delete(segmentPreferences).where(eq(segmentPreferences.userId, userId));
    if (input.length) await tx.insert(segmentPreferences).values(input.map(preference => ({ ...preference, userId })));
    const added = input.filter(item => !current.some(previous => previous.segmentId === item.segmentId));
    if (added.length) await tx.insert(auditLog).values(added.map(item => ({
      actorId, entityType: 'user', entityId: userId, relatedEntityId: item.segmentId, action: 'participation.opt_in',
    })));
    await tx.insert(auditLog).values({ actorId, entityType: 'user', entityId: userId, action: 'participation.update' });
    return true;
  }

  // The caller holds the workspace and user row locks.
  async replaceDates(tx: Transaction, actorId: string, userId: string, input: string[]) {
    const current = new Set(await this.dates(tx, userId));
    if (current.size === input.length && input.every(date => current.has(date))) return false;
    await tx.delete(unavailableDates).where(eq(unavailableDates.userId, userId));
    if (input.length) await tx.insert(unavailableDates).values(input.map(localDate => ({ userId, localDate })));
    await tx.insert(auditLog).values({ actorId, entityType: 'user', entityId: userId, action: 'availability.update' });
    return true;
  }

  async save(actorId: string, userId: string, input: ParticipationUpdate, admin: boolean) {
    return this.database.db.transaction(async tx => {
      if (admin) await lockAdminWorkspace(tx, actorId);
      else await lockWorkspace(tx);
      const [user] = await tx.select({ revision: users.revision }).from(users)
        .where(and(eq(users.id, userId), admin ? inArray(users.status, ['active', 'suspended']) : eq(users.status, 'active'))).for('update');
      if (!user) {
        if (admin) throw new NotFoundException();
        throw new ForbiddenException();
      }
      if (user.revision !== input.expectedRevision) throw new ConflictException({ code: 'STALE_REVISION', message: 'Preferences changed. Reload and try again.' });
      const preferencesChanged = await this.replace(tx, actorId, userId, input.preferences);
      const datesChanged = input.unavailableDates !== undefined && await this.replaceDates(tx, actorId, userId, input.unavailableDates);
      if (preferencesChanged || datesChanged) {
        await tx.update(users).set({ revision: sql`${users.revision} + 1` }).where(eq(users.id, userId));
      }
      return this.view(tx, userId, admin);
    });
  }
}
