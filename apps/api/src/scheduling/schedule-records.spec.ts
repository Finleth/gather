import { randomUUID } from 'node:crypto';
import { occurrenceViews, type ScheduleRecords } from './schedule-records';

it('marks only the viewer’s current published assignments, including when a working draft is visible', () => {
  const viewerId = randomUUID();
  const otherId = randomUUID();
  const occurrenceId = randomUUID();
  const publishedId = randomUUID();
  const draftId = randomUUID();
  const now = new Date();
  const service: ScheduleRecords['services'][number] = {
    id: occurrenceId, templateId: null, originalDate: null, date: '2027-01-03', time: '11:00',
    timezone: 'UTC', startAt: null, name: 'Sunday service', canceledAt: null,
    sourceRevision: null, manuallyEdited: false, revision: 1, hasNotes: false,
  };
  const segment: ScheduleRecords['segments'][number] = {
    id: randomUUID(), occurrenceId, templateSegmentId: null, teamId: randomUUID(), teamName: 'Music', name: 'Prelude', printName: null,
    startOffsetMinutes: 0, endOffsetMinutes: 5, startAt: null, endAt: null, staffingMode: 'count', targetCount: 1, canceledAt: null,
  };
  const draftOnly = { ...segment, id: randomUUID(), name: 'Closing' };
  const canceled = { ...segment, id: randomUUID(), canceledAt: now };
  const avatarVersion = randomUUID();
  function assignment(rosterId: string, segmentId: string, userId: string): ScheduleRecords['roster'][number] {
    return { id: randomUUID(), segmentId, rosterId, userId, source: 'manual',
      firstName: 'Avery', lastName: 'Chen', assignedBy: null, commitmentSegmentId: null,
      accountStatus: 'active', avatarVersion: userId === otherId ? avatarVersion : null };
  }
  const records: ScheduleRecords = {
    services: [service], segments: [segment, draftOnly, canceled],
    versions: [
      { id: publishedId, occurrenceId, status: 'published', createdAt: now, publishedAt: now },
      { id: draftId, occurrenceId, status: 'draft', createdAt: now, publishedAt: null },
    ],
    roster: [
      assignment(publishedId, segment.id, viewerId), assignment(draftId, segment.id, otherId),
      assignment(draftId, draftOnly.id, viewerId), assignment(publishedId, canceled.id, viewerId),
    ],
  };
  const [adminView] = occurrenceViews(records, true, viewerId);
  expect(adminView.status).toBe('draft');
  expect(adminView.segments[0].people).toEqual([{
    id: otherId, firstName: 'Avery', lastName: 'Chen', avatarUrl: `/api/people/${otherId}/avatar/${avatarVersion}`,
  }]);
  expect(adminView.segments.map(item => item.isMyAssignment)).toEqual([true, undefined, undefined]);
  const [publishedView] = occurrenceViews(records, false, viewerId);
  expect(publishedView.status).toBe('published');
  expect(publishedView.segments[0].people).toEqual([{ id: viewerId, firstName: 'Avery', lastName: 'Chen' }]);
  expect(publishedView.segments.map(item => item.isMyAssignment)).toEqual([true, undefined, undefined]);
  const [otherView] = occurrenceViews(records, true, otherId);
  expect(otherView.segments.every(item => !item.isMyAssignment)).toBe(true);
  const [canceledView] = occurrenceViews({ ...records, services: [{ ...service, canceledAt: now }] }, true, viewerId);
  expect(canceledView.segments.every(item => !item.isMyAssignment)).toBe(true);
});
