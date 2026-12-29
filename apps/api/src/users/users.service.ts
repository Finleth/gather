import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { managedAccount, managedAccounts, managedProfile, peopleDirectory, type AccountAccessUpdate, type AdminProfileUpdate, type ProfileUpdate } from '@gather/shared';
import { statusOf } from '../auth/account-status';
import { DatabaseService, type Transaction } from '../database/database.service';
import { accountTokens, auditLog, segmentPreferences, segmentTemplates, serviceTemplates, sessions, teamMembers, teams, unavailableDates, users } from '../database/schema';
import { lockAdminWorkspace } from '../database/workspace-lock';
import { TeamsService } from '../teams/teams.service';
import { ParticipationService } from './participation.service';
import { avatarPath } from './avatar-path';

const directoryFields = {
  id: users.id, firstName: users.firstName, lastName: users.lastName, status: users.status, isAdmin: users.isAdmin,
};
const accessFields = {
  ...directoryFields, email: users.email, revision: users.revision,
};
const profileFields = { ...accessFields, phone: users.phone };
const directoryTeamFields = { id: teams.id, name: teams.name, shortName: teams.shortName, color: teams.color };

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService, private readonly teamsService: TeamsService, private readonly participation: ParticipationService) {}

  async editProfile(userId: string, profile: ProfileUpdate) {
    const { expectedRevision, firstName, lastName, phone } = profile;
    const [updated] = await this.database.db.update(users).set({
      firstName, lastName, phone: phone || null, revision: sql`${users.revision} + 1`,
    }).where(and(eq(users.id, userId), eq(users.revision, expectedRevision))).returning();
    if (!updated) throw new ConflictException('Profile changed');
    return statusOf(updated);
  }

  async adminUsers() {
    const items = await this.database.db.select(accessFields).from(users)
      .where(inArray(users.status, ['active', 'suspended']))
      .orderBy(users.lastName, users.firstName, users.id);
    return managedAccounts.parse({ items });
  }

  async people(canManageAccess: boolean, teamId?: string) {
    return this.database.db.transaction(async tx => {
      const records = canManageAccess
        ? await tx.select({ ...accessFields, avatarVersion: users.avatarVersion }).from(users)
          .where(inArray(users.status, ['active', 'suspended'])).orderBy(users.lastName, users.firstName, users.id)
        : await tx.select({ ...directoryFields, avatarVersion: users.avatarVersion }).from(users)
          .where(eq(users.status, 'active')).orderBy(users.lastName, users.firstName, users.id);
      const dateCounts = canManageAccess ? new Map((await tx.select({
        userId: unavailableDates.userId, total: count(),
      }).from(unavailableDates).groupBy(unavailableDates.userId)).map(row => [row.userId, row.total])) : undefined;
      const catalog = await tx.select(directoryTeamFields)
        .from(teams).where(isNull(teams.deletedAt)).orderBy(teams.name, teams.id);
      const memberships = await tx.select({ userId: teamMembers.userId, teamId: teamMembers.teamId }).from(teamMembers)
        .innerJoin(teams, eq(teams.id, teamMembers.teamId)).where(isNull(teams.deletedAt)).orderBy(teams.name, teams.id);
      const badges = await tx.select({
        userId: segmentPreferences.userId, id: segmentTemplates.id, name: segmentTemplates.name,
        teamId: segmentTemplates.teamId, serviceId: serviceTemplates.id, serviceName: serviceTemplates.name,
        time: serviceTemplates.time, offset: segmentTemplates.startOffsetMinutes,
        repeatMode: serviceTemplates.repeatMode, day: serviceTemplates.day, dayOfMonth: serviceTemplates.dayOfMonth,
        serviceWeeks: serviceTemplates.weeksOfMonth, segmentWeeks: segmentTemplates.weeksOfMonth,
      })
        .from(segmentPreferences)
        .innerJoin(segmentTemplates, eq(segmentTemplates.id, segmentPreferences.segmentId))
        .innerJoin(serviceTemplates, eq(serviceTemplates.id, segmentTemplates.serviceId))
        .innerJoin(teams, eq(teams.id, segmentTemplates.teamId))
        .where(and(isNull(segmentTemplates.deletedAt), isNull(serviceTemplates.deletedAt), isNull(teams.deletedAt)))
        .orderBy(serviceTemplates.day, serviceTemplates.dayOfMonth, serviceTemplates.time, serviceTemplates.id,
          segmentTemplates.startOffsetMinutes, segmentTemplates.name, segmentTemplates.id);
      const items = records.map(({ avatarVersion, ...record }) => ({ ...record,
        ...(avatarVersion && record.status === 'active' && { avatarUrl: avatarPath(record.id, avatarVersion) }),
        ...(dateCounts && { unavailableDateCount: dateCounts.get(record.id) ?? 0 }),
        teamIds: memberships.filter(membership => membership.userId === record.id).map(membership => membership.teamId),
        eventBadges: badges.filter(badge => badge.userId === record.id).map(badge => {
          const [hour, minute] = badge.time.split(':').map(Number);
          const start = hour * 60 + minute + badge.offset;
          return { id: badge.id, name: badge.name, details: {
            serviceId: badge.serviceId, serviceName: badge.serviceName, teamId: badge.teamId,
            time: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
            repeatMode: badge.repeatMode, day: badge.day, dayOfMonth: badge.dayOfMonth,
            weeksOfMonth: badge.segmentWeeks.filter(week => badge.serviceWeeks.includes(week)).sort((a, b) => a - b),
          } };
        }),
      })).filter(record => !teamId || record.teamIds.includes(teamId));
      return peopleDirectory.parse({ canManageAccess, teams: catalog, items });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  private async readAdminProfile(tx: Transaction, userId: string) {
    const [profile] = await tx.select(profileFields).from(users)
      .where(and(eq(users.id, userId), inArray(users.status, ['active', 'suspended'])));
    if (!profile) throw new NotFoundException();
    const catalog = await tx.select(directoryTeamFields).from(teams).where(isNull(teams.deletedAt)).orderBy(teams.name, teams.id);
    const memberships = await tx.select({ id: teamMembers.teamId }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.userId, userId), isNull(teams.deletedAt))).orderBy(teams.name, teams.id);
    return managedProfile.parse({ ...profile, teams: catalog, teamIds: memberships.map(team => team.id),
      segments: await this.participation.catalog(tx), preferences: await this.participation.preferences(tx, userId),
      unavailableDates: await this.participation.dates(tx, userId),
    });
  }

  async adminProfile(userId: string) {
    return this.database.db.transaction(tx => this.readAdminProfile(tx, userId), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async editAdminProfile(actorId: string, userId: string, input: AdminProfileUpdate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const [current] = await tx.select(profileFields).from(users)
        .where(and(eq(users.id, userId), inArray(users.status, ['active', 'suspended']))).for('update');
      if (!current) throw new NotFoundException();
      if (current.revision !== input.expectedRevision) {
        throw new ConflictException({ code: 'STALE_REVISION', message: 'Profile changed. Reload and try again.' });
      }
      const { firstName, lastName } = input;
      const phone = input.phone || null;
      const profileChanged = current.firstName !== firstName || current.lastName !== lastName || current.phone !== phone;
      const membershipChanged = input.teamIds !== undefined
        && await this.teamsService.replaceMemberships(tx, actorId, userId, input.teamIds);
      const preferencesChanged = input.preferences !== undefined && await this.participation.replace(tx, actorId, userId, input.preferences);
      const datesChanged = input.unavailableDates !== undefined && await this.participation.replaceDates(tx, actorId, userId, input.unavailableDates);
      if (profileChanged || membershipChanged || preferencesChanged || datesChanged) {
        await tx.update(users).set({ firstName, lastName, phone, revision: sql`${users.revision} + 1` }).where(eq(users.id, userId));
      }
      if (profileChanged) {
        await tx.insert(auditLog).values({ actorId, action: 'profile.admin_update', entityType: 'user', entityId: userId });
      }
      return this.readAdminProfile(tx, userId);
    });
  }

  async changeAccess(actorId: string, userId: string, input: AccountAccessUpdate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const [current] = await tx.select(accessFields).from(users).where(eq(users.id, userId)).for('update');
      if (!current) throw new NotFoundException();
      if (current.status !== 'active' && current.status !== 'suspended') {
        throw new ConflictException({ code: 'ACCOUNT_NOT_APPROVED', message: 'Review this applicant before changing their access.' });
      }
      if (current.revision !== input.expectedRevision) {
        throw new ConflictException({ code: 'STALE_REVISION', message: 'Account changed. Reload and try again.' });
      }
      const { status, isAdmin } = input;
      if (current.status === status && current.isAdmin === isAdmin) return managedAccount.parse(current);

      if (current.status === 'active' && current.isAdmin && (status !== 'active' || !isAdmin)) {
        const [{ total }] = await tx.select({ total: count() }).from(users)
          .where(and(eq(users.status, 'active'), eq(users.isAdmin, true)));
        if (total <= 2) {
          throw new ConflictException({ code: 'ACTIVE_ADMIN_MINIMUM', message: 'At least two active admins must remain.' });
        }
      }

      const [updated] = await tx.update(users).set({ status, isAdmin, revision: sql`${users.revision} + 1` })
        .where(eq(users.id, userId)).returning(accessFields);
      const actions: string[] = [];
      if (current.isAdmin !== isAdmin) actions.push(isAdmin ? 'access.promote' : 'access.demote');
      if (current.status !== status) {
        actions.push(status === 'suspended' ? 'access.suspend' : 'access.reactivate');
        if (status === 'suspended') {
          const now = new Date();
          await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
          await tx.update(accountTokens).set({ usedAt: now }).where(and(
            eq(accountTokens.userId, userId), eq(accountTokens.purpose, 'reset'), isNull(accountTokens.usedAt),
          ));
        }
      }
      await tx.insert(auditLog).values(actions.map(action => ({ actorId, action, entityType: 'user', entityId: userId })));
      return managedAccount.parse(updated);
    });
  }
}
