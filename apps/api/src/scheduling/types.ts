import type { SegmentView, ServiceView } from '@gather/shared';

type SegmentTiming = { startOffsetMinutes: number; endOffsetMinutes: number };

export type ScheduleTemplate = Omit<ServiceView, 'revision' | 'segments'> & {
  segments: (Omit<SegmentView, 'durationMinutes'> & SegmentTiming)[];
};

export type ScheduleAssignment = {
  userId: string;
  source: 'automatic' | 'manual' | 'volunteer';
  commitmentSegmentId?: string;
};
export type ScheduleInterval = { start: number; end: number };

export type ScheduleSegment = SegmentTiming & {
  id: string;
  templateSegmentId: string | null;
  name: string;
  teamId: string;
  staffing: SegmentView['staffing'];
  canceled: boolean;
  assignments: readonly ScheduleAssignment[];
  withdrawnUserIds: readonly string[];
  // Persisted instants take precedence over wall time for existing commitments.
  interval?: ScheduleInterval;
};

export type ScheduleOccurrence = {
  id: string;
  templateId: string | null;
  originalDate: string | null;
  date: string;
  time: string;
  startAt?: number;
  timezone: string;
  name: string;
  status: 'draft' | 'published' | 'canceled';
  segments: readonly ScheduleSegment[];
};

export type SchedulePerson = {
  id: string;
  active: boolean;
  teamIds: readonly string[];
  preferences: Readonly<Partial<Record<string, number>>>;
  optedInAt?: Readonly<Partial<Record<string, number>>>;
  unavailableDates: readonly string[];
  sabbaticals: readonly { from: string; to: string | null }[];
};

export type GenerationInput = {
  from: string;
  to: string;
  mode: 'fill' | 'regenerate' | 'reset';
  timezone: string;
  templates: readonly ScheduleTemplate[];
  // Include commitments outside the edit range for overlap checks and rotation history.
  occurrences: readonly ScheduleOccurrence[];
  people: readonly SchedulePerson[];
};
