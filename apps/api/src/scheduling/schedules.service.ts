import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, between, eq, isNull, or } from 'drizzle-orm';
import { type datedSegmentCreate, type datedServiceChange, type publishRange, type rosterEdit, type serviceNotesEdit, type ScheduleGeneration, type ScheduleQuery } from '@gather/shared';
import type { z } from 'zod';
import { DatabaseService, type Transaction } from '../database/database.service';
import { occurrences, scheduleGenerationRequests, users } from '../database/schema';
import { lockAdminWorkspace, lockWorkspace } from '../database/workspace-lock';
import { PushService } from '../notifications/push.service';
import { ServicesService } from '../services/services.service';
import { projectedViews, resolveOccurrence, toScheduleTemplates } from './calendar-occurrences';
import { readServingCommitments } from './serving-commitments';
import { addDatedSegment, changeDatedService } from './dated-services';
import { projectOccurrences } from './generate-drafts';
import { fingerprint, planGeneration } from './generation-state';
import { discardRoster, editableSegment, editRoster, publishRosters, requireRevision, teamCandidates, verifyPublishRange } from './roster-actions';
import { churchTimezone, occurrenceViews, readScheduleRecords } from './schedule-records';
import { materialize, recordRosterChange, saveDrafts } from './save-drafts';
import { notifyServiceNotes, readServiceNoteRevisions, requireNotesRevision, writeServiceNote } from './service-notes';

const snapshot = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

@Injectable()
export class SchedulesService {
  constructor(private readonly database: DatabaseService, private readonly templates: ServicesService, private readonly push: PushService) {}

  async list(viewer: { id: string; isAdmin: boolean }, { from, to, teamId, includeDrafts }: ScheduleQuery) {
    if (includeDrafts === 'true' && !viewer.isAdmin) throw new ForbiddenException();
    return this.database.db.transaction(async tx => {
      const records = await readScheduleRecords(tx, or(between(occurrences.date, from, to), between(occurrences.originalDate, from, to)));
      const projected = projectOccurrences(from, to, await churchTimezone(tx), toScheduleTemplates(await this.templates.read(tx)), records.services);
      const items = [...occurrenceViews(records, includeDrafts === 'true', viewer.id), ...await projectedViews(tx, projected)]
        .filter(item => item.date >= from && item.date <= to)
        .map(item => teamId ? { ...item, segments: item.segments.filter(segment => segment.teamId === teamId) } : item)
        .filter(item => !teamId || item.segments.length > 0)
        .sort((left, right) => (left.date + left.time + left.id).localeCompare(right.date + right.time + right.id));
      return { items };
    }, snapshot);
  }

  async commitments(userId: string, date: string) {
    return this.database.db.transaction(tx => readServingCommitments(tx, userId, date), snapshot);
  }

  private resolve(tx: Transaction, id: string) {
    return resolveOccurrence(tx, id, template => this.templates.read(tx, template));
  }

  async details(isAdmin: boolean, id: string) {
    return this.database.db.transaction(async tx => {
      const { records, projection } = await this.resolve(tx, id);
      if (projection) return (await projectedViews(tx, [projection]))[0];
      return occurrenceViews(records, isAdmin)[0];
    }, snapshot);
  }

  async notes(id: string) {
    return this.database.db.transaction(async tx => {
      const { records } = await this.resolve(tx, id);
      const [service] = records.services;
      const [current] = service ? await readServiceNoteRevisions(tx, service.id, true) : [];
      return { current: current ?? null };
    }, snapshot);
  }

  async notesHistory(id: string) {
    return this.database.db.transaction(async tx => {
      const { records } = await this.resolve(tx, id);
      const [service] = records.services;
      return { items: service ? await readServiceNoteRevisions(tx, service.id, false) : [] };
    }, snapshot);
  }

  async saveNotes(actorId: string, id: string, { expectedRevision, text, notify }: z.infer<typeof serviceNotesEdit>) {
    const { current, noticeGroup } = await this.database.db.transaction(async tx => {
      // Use the scheduling lock so projection, publication, and access changes are serialized with note saves.
      await lockWorkspace(tx);
      const [actor] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, actorId), eq(users.status, 'active')));
      if (!actor) throw new ForbiddenException();
      const { records, projection, sourceRevision } = await this.resolve(tx, id);
      const [service] = records.services;
      const [previous] = service ? await readServiceNoteRevisions(tx, service.id, true) : [];
      requireNotesRevision(previous, expectedRevision);
      if (text === (previous?.text ?? '')) return { current: previous ?? null };
      const occurrenceId = service?.id ?? await materialize(tx, projection!, sourceRevision!);
      const current = await writeServiceNote(tx, occurrenceId, actorId, expectedRevision + 1, text);
      const noticeGroup = notify && !service?.canceledAt
        ? await notifyServiceNotes(tx, occurrenceId, actorId, current.revision)
        : undefined;
      return { current, noticeGroup };
    });
    if (noticeGroup) await this.push.sendScheduleNotice(noticeGroup);
    return { current };
  }

  async candidates(id: string, segmentId: string) {
    return this.database.db.transaction(async tx => {
      const { records, projection } = await this.resolve(tx, id);
      const segment = projection ? projection.segments.find(item => item.templateSegmentId === segmentId)
        : editableSegment(records, segmentId);
      if (!segment) throw new NotFoundException();
      return { items: await teamCandidates(tx, segment.teamId) };
    }, snapshot);
  }

  async edit(actorId: string, id: string, segmentId: string, input: z.infer<typeof rosterEdit>) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const { records, projection, sourceRevision } = await this.resolve(tx, id);
      requireRevision(records.services[0]?.revision ?? 0, input.expectedRevision);
      if (projection && !input.userIds.length) return (await projectedViews(tx, [projection]))[0];
      const scoped = projection
        ? await readScheduleRecords(tx, eq(occurrences.id, await materialize(tx, projection, sourceRevision!)))
        : records;
      await editRoster(tx, actorId, scoped, segmentId, input);
      return occurrenceViews(await readScheduleRecords(tx, eq(occurrences.id, scoped.services[0].id)), true)[0];
    });
  }

  async changeService(actorId: string, id: string, input: z.infer<typeof datedServiceChange>) {
    const { view, noticeGroup } = await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const { records, projection, sourceRevision } = await this.resolve(tx, id);
      requireRevision(records.services[0]?.revision ?? 0, input.expectedRevision);
      if (projection) {
        if (input.kind === 'restore') return { view: (await projectedViews(tx, [projection]))[0] };
        const snapshot = input.kind === 'details' ? { ...projection, name: input.name, date: input.date, time: input.time } : projection;
        const occurrenceId = await materialize(tx, snapshot, sourceRevision!, input.kind === 'cancel');
        await recordRosterChange(tx, actorId, occurrenceId, input.kind === 'cancel' ? 'cancel' : 'edit-service');
        return { view: occurrenceViews(await readScheduleRecords(tx, eq(occurrences.id, occurrenceId)), true)[0] };
      }
      const noticeGroup = await changeDatedService(tx, actorId, records, input);
      const [view] = occurrenceViews(await readScheduleRecords(tx, eq(occurrences.id, records.services[0].id)), true);
      return { view, noticeGroup };
    });
    if (noticeGroup) await this.push.sendScheduleNotice(noticeGroup);
    return view;
  }

  async addSegment(actorId: string, id: string, input: z.infer<typeof datedSegmentCreate>) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const { records, projection, sourceRevision } = await this.resolve(tx, id);
      requireRevision(records.services[0]?.revision ?? 0, input.expectedRevision);
      const scoped = projection
        ? await readScheduleRecords(tx, eq(occurrences.id, await materialize(tx, projection, sourceRevision!)))
        : records;
      await addDatedSegment(tx, actorId, scoped, input);
      return occurrenceViews(await readScheduleRecords(tx, eq(occurrences.id, scoped.services[0].id)), true)[0];
    });
  }

  async transition(actorId: string, id: string, revision: number, action: 'publish' | 'discard') {
    const { view, noticeGroup } = await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const { records, projection } = await this.resolve(tx, id);
      if (projection) throw new ConflictException({ code: 'STALE_ROSTER' });
      const [item] = records.services;
      requireRevision(item.revision, revision);
      if (item.canceledAt && action === 'publish') throw new ConflictException({ code: 'SERVICE_CANCELED' });
      const result = action === 'publish' ? await publishRosters(tx, actorId, records) : await discardRoster(tx, actorId, records);
      const [view] = occurrenceViews(await readScheduleRecords(tx, eq(occurrences.id, item.id)), true);
      return { view, noticeGroup: result?.noticeGroup };
    });
    if (noticeGroup) await this.push.sendScheduleNotice(noticeGroup);
    return view;
  }

  async publishRange(actorId: string, input: z.infer<typeof publishRange>) {
    const { published, noticeGroup } = await this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const all = await readScheduleRecords(tx, and(between(occurrences.date, input.from, input.to), isNull(occurrences.canceledAt)));
      return publishRosters(tx, actorId, verifyPublishRange(all, input.occurrences));
    });
    if (noticeGroup) await this.push.sendScheduleNotice(noticeGroup);
    return { published };
  }

  async preview(actorId: string, input: ScheduleGeneration) {
    return this.database.db.transaction(async tx => {
      const { preview } = await planGeneration(tx, actorId, input, await this.templates.read(tx));
      return { ...preview, idempotencyKey: randomUUID() };
    }, snapshot);
  }

  async generate(actorId: string, input: Extract<ScheduleGeneration, { previewOnly: false }>, key: string) {
    return this.database.db.transaction(async tx => {
      await lockAdminWorkspace(tx, actorId);
      const request = fingerprint(input);
      const [replay] = await tx.select().from(scheduleGenerationRequests).where(and(
        eq(scheduleGenerationRequests.actorId, actorId), eq(scheduleGenerationRequests.key, key),
      ));
      if (replay) {
        if (replay.fingerprint === request) return replay.result;
        throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'Use a new key for a different assignment request.' });
      }
      const planned = await planGeneration(tx, actorId, input, await this.templates.read(tx));
      if (planned.preview.previewToken !== input.previewToken) {
        throw new ConflictException({ code: 'STALE_PREVIEW', message: 'The schedule changed. Preview it again before saving.' });
      }
      const result = await saveDrafts(tx, actorId, input.mode, planned);
      await tx.insert(scheduleGenerationRequests).values({ actorId, key, fingerprint: request, result });
      return result;
    });
  }
}
