import { z } from 'zod';
import { name } from './fields';

export const frequencyPercent = z.int().min(5).max(150).multipleOf(5);
export const segmentPreference = z.strictObject({ segmentId: z.uuid(), teamId: z.uuid(), frequencyPercent });
export const segmentPreferences = z.array(segmentPreference)
  .refine(items => new Set(items.map(item => item.segmentId)).size === items.length, 'Select each segment once.');
export const preferenceSegment = z.strictObject({
  id: z.uuid(), name, teamId: z.uuid(), teamName: name, serviceId: z.uuid(), serviceName: name,
  staffingMode: z.enum(['count', 'all']),
});
export const participationView = z.strictObject({
  revision: z.int().positive(), segments: z.array(preferenceSegment), preferences: segmentPreferences,
});
export const participationUpdate = z.strictObject({ expectedRevision: z.int().positive(), preferences: segmentPreferences });

export type SegmentPreference = z.infer<typeof segmentPreference>;
export type PreferenceSegment = z.infer<typeof preferenceSegment>;
export type ParticipationView = z.infer<typeof participationView>;
export type ParticipationUpdate = z.infer<typeof participationUpdate>;
