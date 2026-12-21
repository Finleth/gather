import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { teamDetails, teamsList, teamView, type TeamCreate, type TeamUpdate } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { auditLog, teamMembers, teams, users } from '../database/schema';
import { lockAdminWorkspace, lockWorkspace } from '../database/workspace-lock';
import { DeliveryService, type Delivery } from '../mail/delivery.service';
import { NotificationsService } from '../notifications/notifications.service';

type Viewer = { id: string; isAdmin: boolean };
type MembershipAction = 'join' | 'leave' | 'remove';
const noticeKinds = { join: 'team_joined', leave: 'team_left', remove: 'team_removed' } as const;
const teamFields = {
  id: teams.id, name: teams.name, shortName: teams.shortName, color: teams.color,
  description: teams.description, revision: teams.revision,
};

@Injectable()
export class TeamsService {
  constructor(private readonly database: DatabaseService, private readonly mail: DeliveryService,
    private readonly notifications: NotificationsService) {}

  private async read(db: Transaction, viewer: Viewer, teamId?: string) {
    const catalog = await db.select(teamFields).from(teams)
      .where(and(isNull(teams.deletedAt), teamId ? eq(teams.id, teamId) : undefined)).orderBy(teams.name, teams.id);
    const members = await db.select({ teamId: teamMembers.teamId, id: users.id, firstName: users.firstName,
      lastName: users.lastName, status: users.status, isAdmin: users.isAdmin }).from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .where(and(teamId ? eq(teamMembers.teamId, teamId) : undefined,
        viewer.isAdmin ? inArray(users.status, ['active', 'suspended']) : eq(users.status, 'active')))
      .orderBy(users.lastName, users.firstName, users.id);
    return catalog.map(team => {
      const roster = members.filter(member => member.teamId === team.id)
        .map(({ id, firstName, lastName, status, isAdmin }) => ({ id, firstName, lastName, status, isAdmin }));
      return { team: { ...team, memberCount: roster.length, joined: roster.some(member => member.id === viewer.id) }, members: roster };
    });
  }

  async list(viewer: Viewer) {
    const teams = await this.database.db.transaction(tx => this.read(tx, viewer), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return teamsList.parse({ items: teams.map(entry => entry.team) });
  }

  async details(viewer: Viewer, id: string) {
    const [team] = await this.database.db.transaction(tx => this.read(tx, viewer, id), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    if (!team) throw new NotFoundException();
    return teamDetails.parse({ ...team.team, members: team.members });
  }

  private async view(tx: Transaction, viewer: Viewer, id: string) {
    const [team] = await this.read(tx, viewer, id);
    if (!team) throw new NotFoundException();
    return teamView.parse(team.team);
  }

  private async currentTeam(tx: Transaction, id: string) {
    const [team] = await tx.select().from(teams).where(and(eq(teams.id, id), isNull(teams.deletedAt))).for('update');
    if (!team) throw new NotFoundException();
    return team;
  }

  private checkRevision(current: number, expected: number) {
    if (current !== expected) throw new ConflictException({ code: 'STALE_REVISION', message: 'Team changed. Reload and try again.' });
  }

  private async requireUniqueName(tx: Transaction, name: string, id?: string) {
    const [duplicate] = await tx.select({ id: teams.id }).from(teams).where(and(
      isNull(teams.deletedAt), sql`lower(${teams.name}) = lower(${name})`, id ? ne(teams.id, id) : undefined));
    if (duplicate) throw new ConflictException({ code: 'TEAM_NAME_TAKEN', message: 'A team already has this name.' });
  }

  async create(actorId: string, input: TeamCreate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      await this.requireUniqueName(tx, input.name);
      const [created] = await tx.insert(teams).values({ ...input, description: input.description || null }).returning({ id: teams.id });
      await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: created.id, action: 'team.create' });
      return this.view(tx, { id: actorId, isAdmin: true }, created.id);
    });
  }

  async update(actorId: string, id: string, input: TeamUpdate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const current = await this.currentTeam(tx, id);
      this.checkRevision(current.revision, input.expectedRevision);
      const { name, shortName, color } = input;
      const description = input.description || null;
      if (current.name !== name || current.shortName !== shortName || current.color !== color || current.description !== description) {
        await this.requireUniqueName(tx, name, id);
        await tx.update(teams).set({ name, shortName, color, description, revision: current.revision + 1 }).where(eq(teams.id, id));
        await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: id, action: 'team.update' });
      }
      return this.view(tx, { id: actorId, isAdmin: true }, id);
    });
  }

  async delete(actorId: string, id: string, expectedRevision: number) {
    await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const current = await this.currentTeam(tx, id);
      this.checkRevision(current.revision, expectedRevision);
      const [{ total }] = await tx.select({ total: count() }).from(teamMembers).where(eq(teamMembers.teamId, id));
      if (total) throw new ConflictException({ code: 'TEAM_HAS_MEMBERS', message: 'Remove the team members before deleting this team.', memberCount: total });
      await tx.update(teams).set({ deletedAt: new Date(), revision: current.revision + 1 }).where(eq(teams.id, id));
      await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: id, action: 'team.delete' });
    });
  }

  async membership(actorId: string, teamId: string, subjectId: string, action: MembershipAction) {
    const result = await this.database.db.transaction(async tx => {
      await lockWorkspace(tx);
      const [actor] = await tx.select({ id: users.id, isAdmin: users.isAdmin }).from(users)
        .where(and(eq(users.id, actorId), eq(users.status, 'active')));
      if (!actor || (action === 'remove' && !actor.isAdmin)) throw new ForbiddenException();
      const team = await this.currentTeam(tx, teamId);
      const changed = action === 'join'
        ? await tx.insert(teamMembers).values({ teamId, userId: subjectId }).onConflictDoNothing().returning()
        : await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, subjectId))).returning();
      let deliveries: Delivery[] = [];
      if (changed.length) {
        await tx.update(teams).set({ revision: team.revision + 1 }).where(eq(teams.id, teamId));
        const [entry] = await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: teamId,
          relatedEntityId: subjectId, action: `team.${action}` }).returning({ id: auditLog.id });
        const admins = await tx.select({ id: users.id, email: users.email }).from(users)
          .where(and(eq(users.status, 'active'), eq(users.isAdmin, true)));
        deliveries = await Promise.all(admins.map(admin => this.notifications.prepareTeamNotice(tx, admin, teamId, entry.id, noticeKinds[action])));
      }
      return { team: await this.view(tx, actor, teamId), deliveries };
    });
    await Promise.all(result.deliveries.map(delivery => this.mail.deliver(delivery)));
    return result.team;
  }
}
