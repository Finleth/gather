import { z } from 'zod';
import { name } from './fields';

export const frequencyPercent = z.int().min(5).max(150).multipleOf(5);
export const segmentPreference = z.strictObject({ segmentId: z.uuid(), teamId: z.uuid(), frequencyPercent });
export const segmentPreferences = z.array(segmentPreference)
  .refine(items => new Set(items.map(item => item.segmentId)).size === items.length, 'Select each segment once.');
export const unavailableDate = z.iso.date().refine(date => !date.startsWith('0000-'), 'Choose a valid calendar date.');
export const unavailableDates = z.array(unavailableDate)
  .refine(dates => new Set(dates).size === dates.length, 'Select each unavailable date once.');
export const preferenceSegment = z.strictObject({
  id: z.uuid(), name, teamId: z.uuid(), teamName: name, serviceId: z.uuid(), serviceName: name,
  staffingMode: z.enum(['count', 'all']),
});
export const participationView = z.strictObject({
  revision: z.int().positive(), segments: z.array(preferenceSegment), preferences: segmentPreferences,
  unavailableDates: unavailableDates.default([]),
});
export const participationUpdate = z.strictObject({
  expectedRevision: z.int().positive(), preferences: segmentPreferences, unavailableDates: unavailableDates.optional(),
});

export type SegmentPreference = z.infer<typeof segmentPreference>;
export type PreferenceSegment = z.infer<typeof preferenceSegment>;
export type ParticipationView = z.infer<typeof participationView>;
export type ParticipationUpdate = z.infer<typeof participationUpdate>;
