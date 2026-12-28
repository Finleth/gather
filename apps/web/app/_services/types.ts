import type { AssignmentLink } from '@gather/shared';

export type Staffing = { mode: 'count' | 'all'; count: number };

export type RecurringService = {
  id: string;
  name: string;
  day: number;
  time: string;
  repeatMode: 'weekday' | 'monthly-date';
  weeksOfMonth: number[];
  dayOfMonth: number;
};

export type Slot = {
  id: string;
  name: string;
  printName?: string | null;
  serviceId: string;
  day: number;
  time: string;
  durationMinutes?: number;
  assignmentLink?: AssignmentLink | null;
  firstOnly: boolean;
  repeatMode?: 'weekday' | 'monthly-date';
  weeksOfMonth?: number[];
  dayOfMonth?: number;
  color: string;
  teamId: string;
  staffing: Staffing;
};

export type ServiceDraft = Omit<RecurringService, 'id'>;
