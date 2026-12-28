import { z } from 'zod';
import { name } from './fields';

export const serviceRevision = z.int().positive();
const weeks = z.array(z.int().min(1).max(5)).max(5)
  .refine(values => new Set(values).size === values.length, 'Select unique weeks.');
const serviceFields = {
  name,
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  repeatMode: z.enum(['weekday', 'monthly-date']),
  day: z.int().min(0).max(6).nullable(),
  weeksOfMonth: weeks,
  dayOfMonth: z.int().min(1).max(31).nullable(),
};
function validRecurrence(input: { repeatMode: 'weekday' | 'monthly-date'; day: number | null; weeksOfMonth: number[]; dayOfMonth: number | null }) {
  return input.repeatMode === 'weekday'
    ? input.day !== null && input.weeksOfMonth.length > 0 && input.dayOfMonth === null
    : input.day === null && input.weeksOfMonth.length === 0 && input.dayOfMonth !== null;
}

export const serviceCreate = z.strictObject(serviceFields).refine(validRecurrence, 'Choose a valid recurrence.');
export const serviceUpdate = z.strictObject({ ...serviceFields, expectedRevision: serviceRevision }).refine(validRecurrence, 'Choose a valid recurrence.');
export const defaultSegmentDuration = 5;
export const segmentDuration = z.int().min(1).max(1440);
export const assignmentLink = z.strictObject({
  mode: z.enum(['preferred', 'required']),
  sourceSegmentIds: z.array(z.uuid()).min(1)
    .refine(ids => new Set(ids).size === ids.length, 'Choose each linked source only once.'),
});
export type AssignmentLink = z.infer<typeof assignmentLink>;
const segmentFields = {
  name,
  printName: name.nullish(),
  teamId: z.uuid(),
  startOffsetMinutes: z.int().min(-1439).max(1439),
  durationMinutes: segmentDuration.optional(),
  assignmentLink: assignmentLink.nullish(),
  weeksOfMonth: weeks.refine(values => values.length > 0, 'Select at least one week.'),
  staffing: z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('count'), count: z.int().positive().max(2147483647) }),
    z.strictObject({ mode: z.literal('all'), count: z.null() }),
  ]),
};
export const segmentCreate = z.strictObject(segmentFields);
export const segmentUpdate = segmentCreate.extend({ expectedRevision: serviceRevision });
export const segmentView = segmentCreate.extend({ id: z.uuid(), durationMinutes: segmentDuration });
export const serviceView = z.strictObject({ ...serviceFields, id: z.uuid(), revision: serviceRevision, segments: z.array(segmentView) })
  .refine(validRecurrence, 'Invalid recurrence.');
export const servicesList = z.strictObject({ items: z.array(serviceView) });

export type ServiceCreate = z.infer<typeof serviceCreate>;
export type ServiceUpdate = z.infer<typeof serviceUpdate>;
export type SegmentCreate = z.infer<typeof segmentCreate>;
export type ServiceView = z.infer<typeof serviceView>;
export type SegmentView = z.infer<typeof segmentView>;

export function ordinalWeekday(date: Date) {
  return Math.ceil(date.getUTCDate() / 7);
}

export function serviceOccursOn(service: Pick<ServiceView, 'repeatMode' | 'day' | 'dayOfMonth' | 'weeksOfMonth'>, date: Date) {
  return service.repeatMode === 'monthly-date'
    ? date.getUTCDate() === service.dayOfMonth
    : date.getUTCDay() === service.day && service.weeksOfMonth.includes(ordinalWeekday(date));
}
