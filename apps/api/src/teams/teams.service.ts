import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { teamDetails, teamsList, teamView, type TeamCreate, type TeamUpdate } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { auditLog, occurrences, occurrenceSegments, segmentTemplates, settings, teamMembers, teams, users } from '../database/schema';
import { lockAdminWorkspace, lockWorkspace } from '../database/workspace-lock';

type Viewer = { id: string; isAdmin: boolean };
type MembershipAction = 'join' | 'leave' | 'add' | 'remove';
const teamFields = {
  id: teams.id, name: teams.name, shortName: teams.shortName, color: teams.color,
  description: teams.description, revision: teams.revision,
};

@Injectable()
export class TeamsService {
  constructor(private readonly database: DatabaseService) {}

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
      const [{ total: segments }] = await tx.select({ total: count() }).from(segmentTemplates)
        .where(and(eq(segmentTemplates.teamId, id), isNull(segmentTemplates.deletedAt)));
      if (segments) throw new ConflictException({ code: 'TEAM_HAS_SEGMENTS', message: 'Remove or reassign the recurring segments before deleting this team.' });
      const [upcoming] = await tx.select({ id: occurrenceSegments.id }).from(occurrenceSegments)
        .innerJoin(occurrences, eq(occurrences.id, occurrenceSegments.occurrenceId))
        .innerJoin(settings, eq(settings.singleton, true))
        .where(and(eq(occurrenceSegments.teamId, id), isNull(occurrenceSegments.canceledAt), isNull(occurrences.canceledAt),
          sql`coalesce(${occurrenceSegments.endAt} > now(), ${occurrences.date} >= (now() at time zone ${settings.timezone})::date)`))
        .limit(1);
      if (upcoming) throw new ConflictException({ code: 'TEAM_HAS_OCCURRENCES', message: 'This team has upcoming scheduled segments.' });
      await tx.update(teams).set({ deletedAt: new Date(), revision: current.revision + 1 }).where(eq(teams.id, id));
      await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: id, action: 'team.delete' });
    });
  }

  private async applyMembershipChange(tx: Transaction, actorId: string, teamId: string, subjectId: string, action: MembershipAction) {
    const team = await this.currentTeam(tx, teamId);
    const changed = action === 'join' || action === 'add'
      ? await tx.insert(teamMembers).values({ teamId, userId: subjectId }).onConflictDoNothing().returning()
      : await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, subjectId))).returning();
    if (!changed.length) return false;
    await tx.update(teams).set({ revision: team.revision + 1 }).where(eq(teams.id, teamId));
    await tx.insert(auditLog).values({ actorId, entityType: 'team', entityId: teamId,
      relatedEntityId: subjectId, action: `team.${action}` });
    return true;
  }

  // The caller holds the workspace and the approved user's row lock as part of a profile save.
  async replaceMemberships(tx: Transaction, actorId: string, subjectId: string, selectedIds: string[]) {
    const available = await tx.select({ id: teams.id }).from(teams).where(isNull(teams.deletedAt));
    if (selectedIds.some(id => !available.some(team => team.id === id))) {
      throw new ConflictException({ code: 'TEAM_NOT_AVAILABLE', message: 'A selected team is no longer available. Reload and try again.' });
    }
    const memberships = await tx.select({ id: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, subjectId));
    const currentIds = memberships.map(team => team.id);
    let changed = false;
    for (const id of selectedIds.filter(id => !currentIds.includes(id))) {
      if (await this.applyMembershipChange(tx, actorId, id, subjectId, 'add')) changed = true;
    }
    for (const id of currentIds.filter(id => !selectedIds.includes(id))) {
      if (await this.applyMembershipChange(tx, actorId, id, subjectId, 'remove')) changed = true;
    }
    return changed;
  }

  async membership(actorId: string, teamId: string, subjectId: string, action: Exclude<MembershipAction, 'add'>) {
    return this.database.db.transaction(async tx => {
      await lockWorkspace(tx);
      const [actor] = await tx.select({ id: users.id, isAdmin: users.isAdmin }).from(users)
        .where(and(eq(users.id, actorId), eq(users.status, 'active')));
      if (!actor || (action === 'remove' && !actor.isAdmin)) throw new ForbiddenException();
      const changed = await this.applyMembershipChange(tx, actorId, teamId, subjectId, action);
      if (changed) await tx.update(users).set({ revision: sql`${users.revision} + 1` }).where(eq(users.id, subjectId));
      return this.view(tx, actor, teamId);
    });
  }
}
