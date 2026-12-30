import { z } from 'zod';
import { unavailableDate } from './participation';
import { segmentDuration, segmentView } from './services';
import { profilePhotoUrl } from './users';

const rangeFields = { from: unavailableDate, to: unavailableDate };

export function scheduleRangeError({ from, to }: { from: string; to: string }) {
  if (from > to) return 'Choose an end date on or after the start date.';
  const anniversary = new Date(from);
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
  if (new Date(to) >= anniversary) return 'Choose a range of at most twelve months.';
}

function validRange(input: { from: string; to: string }) {
  return !scheduleRangeError(input);
}

export const scheduleRange = z.strictObject(rangeFields).refine(validRange, 'Choose a valid range of at most twelve months.');
export const scheduleQuery = z.strictObject({
  ...rangeFields, teamId: z.uuid().optional(), includeDrafts: z.enum(['true', 'false']).optional(),
}).refine(validRange, 'Choose a valid range of at most twelve months.');
export const generationMode = z.enum(['fill', 'regenerate', 'reset']);
const previewToken = z.string().regex(/^[a-f0-9]{64}$/);

const generationFields = { ...rangeFields, mode: generationMode };
export const scheduleGeneration = z.discriminatedUnion('previewOnly', [
  z.strictObject({ ...generationFields, previewOnly: z.literal(true) }),
  z.strictObject({ ...generationFields, previewOnly: z.literal(false), previewToken }),
]).refine(validRange, 'Choose a valid range of at most twelve months.');

const nonnegative = z.int().nonnegative();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const person = z.strictObject({ id: z.uuid(), firstName: z.string(), lastName: z.string() });
const datedSegment = z.strictObject({
  id: z.uuid(), name: z.string(), teamId: z.uuid(), teamName: z.string(),
  printName: segmentView.shape.printName,
  startOffsetMinutes: z.int(), endOffsetMinutes: z.int(), staffing: segmentView.shape.staffing,
  canceled: z.boolean(), people: z.array(person.extend({ avatarUrl: profilePhotoUrl.optional() })),
  isMyAssignment: z.literal(true).optional(),
});
export const occurrenceReference = z.union([z.uuid(), z.string().refine(value => {
  const [template, date, extra] = value.split('~');
  return extra === undefined && z.uuid().safeParse(template).success && unavailableDate.safeParse(date).success;
})]);
export const rosterRevision = z.strictObject({ expectedRevision: nonnegative });
export const serviceNotesMaxLength = 4000;
export const serviceNotesEdit = rosterRevision.extend({
  text: z.string().max(serviceNotesMaxLength).refine(text => !text.includes(String.fromCharCode(0))).trim(),
  notify: z.boolean().default(true),
});
const serviceNoteRevision = z.strictObject({
  revision: z.int().positive(), text: z.string(), updatedAt: z.iso.datetime(),
  author: person.pick({ firstName: true, lastName: true }),
});
export const serviceNotesView = z.strictObject({ current: serviceNoteRevision.nullable() });
export const serviceNotesHistory = z.strictObject({ items: z.array(serviceNoteRevision) });
export type ServiceNoteRevision = z.infer<typeof serviceNoteRevision>;
const occurrenceRevision = z.strictObject({ id: occurrenceReference, revision: nonnegative });
export const publishRange = z.strictObject({
  ...rangeFields, occurrences: z.array(occurrenceRevision),
}).refine(validRange, 'Choose a valid range of at most twelve months.');
export const rosterEdit = rosterRevision.extend({
  userIds: z.array(z.uuid()).refine(ids => new Set(ids).size === ids.length, 'Choose each person once.'),
  confirmWarnings: z.boolean().optional(),
});
export const datedServiceChange = z.discriminatedUnion('kind', [
  rosterRevision.extend({ kind: z.literal('details'), name: z.string().trim().min(1).max(100), date: unavailableDate, time }),
  rosterRevision.extend({ kind: z.enum(['cancel', 'restore']) }),
]);
export const datedSegmentCreate = rosterRevision.extend({
  name: z.string().trim().min(1).max(100), teamId: z.uuid(), startOffsetMinutes: z.int().min(-1439).max(1439),
  durationMinutes: segmentDuration, staffing: segmentView.shape.staffing,
});

export const rosterCandidates = z.strictObject({ items: z.array(person) });

export const occurrenceView = z.strictObject({
  id: occurrenceReference, date: unavailableDate, originalDate: unavailableDate.nullable(), time, timezone: z.string(),
  name: z.string(), status: z.enum(['unassigned', 'draft', 'published', 'canceled']), revision: nonnegative,
  hasPublishedRoster: z.boolean().optional(), hasNotes: z.literal(true).optional(),
  segments: z.array(datedSegment),
});
export const schedulesList = z.strictObject({ items: z.array(occurrenceView) });
export const servingCommitments = z.strictObject({ items: z.array(z.strictObject({
  id: z.uuid(), name: z.string(), serviceName: z.string(), teamName: z.string(),
  startAt: z.iso.datetime(), endAt: z.iso.datetime(), serviceEndAt: z.iso.datetime(),
})) });
export const scheduleGenerationPreview = z.strictObject({
  wouldCreate: nonnegative, wouldUpdate: nonnegative, skippedPublished: nonnegative, skippedExceptions: nonnegative,
  shortages: z.array(z.strictObject({
    date: unavailableDate, occurrenceName: z.string(), segmentName: z.string(), remaining: z.int().positive(),
  })),
  conflicts: z.array(z.strictObject({
    date: unavailableDate, occurrenceName: z.string(), segmentName: z.string().nullable(), time, timezone: z.string(),
    reason: z.enum(['ambiguous', 'nonexistent']),
  })),
  previewToken: previewToken.nullable(),
  idempotencyKey: z.uuid(),
});
export const scheduleGenerationSaved = z.strictObject({
  created: nonnegative, updated: nonnegative, firstDate: unavailableDate.nullable(),
  occurrences: z.array(occurrenceView.pick({ id: true, revision: true })),
});

export type ScheduleQuery = z.infer<typeof scheduleQuery>;
export type ScheduleGeneration = z.infer<typeof scheduleGeneration>;
export type ScheduleGenerationPreview = z.infer<typeof scheduleGenerationPreview>;
export type ScheduleGenerationSaved = z.infer<typeof scheduleGenerationSaved>;
export type OccurrenceView = z.infer<typeof occurrenceView>;
export type ServingCommitment = z.infer<typeof servingCommitments>['items'][number];
