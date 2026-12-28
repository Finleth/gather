import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { defaultSegmentDuration, serviceView, servicesList, type AssignmentLink, type SegmentCreate, type SegmentView, type ServiceCreate, type ServiceUpdate } from '@gather/shared';
import { DatabaseService, type Transaction } from '../database/database.service';
import { auditLog, segmentTemplates, serviceTemplates, teams } from '../database/schema';
import { reconcileSegmentPreferences } from '../database/segment-preferences';
import { lockAdminWorkspace } from '../database/workspace-lock';

function minutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function validSegmentTime(time: string, offset: number) {
  const start = minutes(time) + offset;
  return start >= 0 && start < 1440;
}

function serviceValues(input: ServiceCreate) {
  const { name, time, repeatMode, day, dayOfMonth } = input;
  return { name, time, repeatMode, day, dayOfMonth, weeksOfMonth: [...input.weeksOfMonth].sort() };
}

function validateAssignmentLink(segments: SegmentView[], segmentId: string | undefined,
  staffing: SegmentCreate['staffing'], link: AssignmentLink | null) {
  if (staffing.count !== 1 && (link || segments.some(segment =>
    segmentId && segment.assignmentLink?.sourceSegmentIds.includes(segmentId)))) {
    throw new BadRequestException({ code: 'LINK_REQUIRES_SINGLE_PERSON', message: 'Linked assignments require single-person staffing for each segment.' });
  }
  if (!link) return;
  const byId = new Map(segments.map(segment => [segment.id, segment]));
  if (link.sourceSegmentIds.some(id => byId.get(id)?.staffing.count !== 1)) {
    throw new BadRequestException({ code: 'INVALID_LINK_SOURCE', message: 'Choose single-person source segments within this service.' });
  }
  const pending = [...link.sourceSegmentIds];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === segmentId) throw new BadRequestException({ code: 'ASSIGNMENT_LINK_CYCLE', message: 'Linked assignments cannot form a cycle.' });
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...(byId.get(id)?.assignmentLink?.sourceSegmentIds ?? []));
  }
}

@Injectable()
export class ServicesService {
  constructor(private readonly database: DatabaseService) {}

  async read(tx: Transaction, id?: string) {
    const services = await tx.select().from(serviceTemplates).where(and(isNull(serviceTemplates.deletedAt), id ? eq(serviceTemplates.id, id) : undefined))
      .orderBy(serviceTemplates.day, serviceTemplates.dayOfMonth, serviceTemplates.time, serviceTemplates.id);
    const segments = await tx.select().from(segmentTemplates).where(and(isNull(segmentTemplates.deletedAt), id ? eq(segmentTemplates.serviceId, id) : undefined))
      .orderBy(segmentTemplates.startOffsetMinutes, segmentTemplates.name, segmentTemplates.id);
    return services.map(service => serviceView.parse({
      id: service.id, name: service.name, time: service.time.slice(0, 5), repeatMode: service.repeatMode,
      day: service.day, weeksOfMonth: service.weeksOfMonth, dayOfMonth: service.dayOfMonth, revision: service.revision,
      segments: segments.filter(segment => service.id === segment.serviceId).map(segment => ({
        id: segment.id, name: segment.name, teamId: segment.teamId, weeksOfMonth: segment.weeksOfMonth,
        ...(segment.printName && { printName: segment.printName }),
        startOffsetMinutes: segment.startOffsetMinutes, durationMinutes: segment.durationMinutes,
        assignmentLink: segment.assignmentLink,
        staffing: { mode: segment.staffingMode, count: segment.targetCount },
      })),
    }));
  }

  private async view(tx: Transaction, id: string) {
    const [service] = await this.read(tx, id);
    if (!service) throw new NotFoundException();
    return service;
  }

  async list() {
    return servicesList.parse({ items: await this.database.db.transaction(tx => this.read(tx), { isolationLevel: 'repeatable read', accessMode: 'read only' }) });
  }

  async details(id: string) {
    return this.database.db.transaction(tx => this.view(tx, id), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  private async current(tx: Transaction, actorId: string, id: string, expectedRevision: number) {
    await lockAdminWorkspace(tx, actorId);
    const service = await this.view(tx, id);
    if (service.revision !== expectedRevision) throw new ConflictException({ code: 'STALE_REVISION', message: 'Service changed. Reload and try again.' });
    return service;
  }

  private async audit(tx: Transaction, actorId: string, serviceId: string, action: string, segmentId?: string) {
    await tx.insert(auditLog).values({ actorId, entityType: 'service', entityId: serviceId, relatedEntityId: segmentId, action });
  }

  async create(actorId: string, input: ServiceCreate) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const [created] = await tx.insert(serviceTemplates).values(serviceValues(input)).returning({ id: serviceTemplates.id });
      await this.audit(tx, actorId, created.id, 'service.create');
      return this.view(tx, created.id);
    });
  }

  async update(actorId: string, id: string, input: ServiceUpdate) {
    return this.database.db.transaction(async tx => {
      const current = await this.current(tx, actorId, id, input.expectedRevision);
      if (current.segments.some(segment => !validSegmentTime(input.time, segment.startOffsetMinutes))) {
        throw new ConflictException({ code: 'SEGMENT_TIME_OUT_OF_DAY', message: 'Changing this service time would move a segment to another day.' });
      }
      const values = serviceValues(input);
      if (JSON.stringify(values) === JSON.stringify(serviceValues(current))) return current;
      await tx.update(serviceTemplates).set({ ...values, revision: current.revision + 1 }).where(eq(serviceTemplates.id, id));
      await this.audit(tx, actorId, id, 'service.update');
      return this.view(tx, id);
    });
  }

  async delete(actorId: string, id: string, expectedRevision: number) {
    await this.database.db.transaction(async tx => {
      const current = await this.current(tx, actorId, id, expectedRevision);
      const deletedAt = new Date();
      await reconcileSegmentPreferences(tx, actorId, current.segments.map(segment => segment.id), 'remove');
      await tx.update(segmentTemplates).set({ deletedAt }).where(and(eq(segmentTemplates.serviceId, id), isNull(segmentTemplates.deletedAt)));
      await tx.update(serviceTemplates).set({ deletedAt, revision: current.revision + 1 }).where(eq(serviceTemplates.id, id));
      await this.audit(tx, actorId, id, 'service.delete');
    });
  }

  async saveSegment(actorId: string, id: string, input: SegmentCreate & { expectedRevision: number }, segmentId?: string) {
    return this.database.db.transaction(async tx => {
      const current = await this.current(tx, actorId, id, input.expectedRevision);
      const existing = current.segments.find(segment => segment.id === segmentId);
      if (segmentId && !existing) throw new NotFoundException();
      if (!validSegmentTime(current.time, input.startOffsetMinutes)) throw new BadRequestException('Choose a segment time on the service day.');
      if (current.repeatMode === 'weekday' && !input.weeksOfMonth.some(week => current.weeksOfMonth.includes(week))) {
        throw new BadRequestException('Choose at least one week when the service occurs.');
      }
      const [team] = await tx.select({ id: teams.id }).from(teams).where(and(eq(teams.id, input.teamId), isNull(teams.deletedAt)));
      if (!team) throw new ConflictException({ code: 'TEAM_NOT_AVAILABLE', message: 'The selected team is no longer available.' });
      const { name, teamId, startOffsetMinutes, staffing } = input;
      const printName = input.printName === undefined ? existing?.printName ?? null : input.printName;
      const durationMinutes = input.durationMinutes ?? existing?.durationMinutes ?? defaultSegmentDuration;
      const assignmentLink = input.assignmentLink === undefined ? existing?.assignmentLink ?? null : input.assignmentLink;
      validateAssignmentLink(current.segments, segmentId, staffing, assignmentLink);
      const weeksOfMonth = [...input.weeksOfMonth].sort();
      if (existing && existing.name === name && (existing.printName ?? null) === printName
        && existing.teamId === teamId && existing.startOffsetMinutes === startOffsetMinutes
        && existing.durationMinutes === durationMinutes && JSON.stringify(existing.weeksOfMonth) === JSON.stringify(weeksOfMonth)
        && existing.staffing.mode === staffing.mode && existing.staffing.count === staffing.count
        && existing.assignmentLink?.mode === assignmentLink?.mode
        && JSON.stringify(existing.assignmentLink?.sourceSegmentIds) === JSON.stringify(assignmentLink?.sourceSegmentIds)) return current;
      const values = { name, printName, teamId, startOffsetMinutes, durationMinutes, weeksOfMonth, assignmentLink,
        staffingMode: staffing.mode, targetCount: staffing.count };
      if (existing) {
        if (existing.teamId !== teamId) await reconcileSegmentPreferences(tx, actorId, [existing.id], 'remove');
        else if (existing.staffing.mode !== staffing.mode && staffing.mode === 'all') {
          await reconcileSegmentPreferences(tx, actorId, [existing.id], 'reset-frequency');
        }
        await tx.update(segmentTemplates).set(values).where(eq(segmentTemplates.id, existing.id));
        await this.audit(tx, actorId, id, 'segment.update', existing.id);
      } else {
        const [created] = await tx.insert(segmentTemplates).values({ ...values, serviceId: id }).returning({ id: segmentTemplates.id });
        await this.audit(tx, actorId, id, 'segment.create', created.id);
      }
      await tx.update(serviceTemplates).set({ revision: current.revision + 1 }).where(eq(serviceTemplates.id, id));
      return this.view(tx, id);
    });
  }

  async deleteSegment(actorId: string, id: string, segmentId: string, expectedRevision: number) {
    return this.database.db.transaction(async tx => {
      const current = await this.current(tx, actorId, id, expectedRevision);
      if (!current.segments.some(segment => segment.id === segmentId)) throw new NotFoundException();
      for (const segment of current.segments) {
        const link = segment.assignmentLink;
        if (!link?.sourceSegmentIds.includes(segmentId)) continue;
        const sourceSegmentIds = link.sourceSegmentIds.filter(id => id !== segmentId);
        await tx.update(segmentTemplates).set({ assignmentLink: sourceSegmentIds.length ? { ...link, sourceSegmentIds } : null })
          .where(eq(segmentTemplates.id, segment.id));
        await this.audit(tx, actorId, id, 'segment.update', segment.id);
      }
      await reconcileSegmentPreferences(tx, actorId, [segmentId], 'remove');
      await tx.update(segmentTemplates).set({ deletedAt: new Date() }).where(eq(segmentTemplates.id, segmentId));
      await tx.update(serviceTemplates).set({ revision: current.revision + 1 }).where(eq(serviceTemplates.id, id));
      await this.audit(tx, actorId, id, 'segment.delete', segmentId);
      return this.view(tx, id);
    });
  }
}
