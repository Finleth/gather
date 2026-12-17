export type Person = {
  id: string;
  name: string;
  initials: string;
  color: string;
  email: string;
  frequency: Record<string, number>;
  slots: string[];
  teams: string[];
  blackouts: string[];
  active: boolean;
};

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
  serviceId: string;
  day: number;
  time: string;
  firstOnly: boolean;
  repeatMode?: 'weekday' | 'monthly-date';
  weeksOfMonth?: number[];
  dayOfMonth?: number;
  color: string;
  teamId: string;
  staffing: Staffing;
};

export type Team = { id: string; name: string; shortName: string; color: string };

export type EventSegment = {
  id: string;
  title: string;
  time: string;
  personIds: string[];
  staffing: Staffing;
} & ({ slotId: string; teamId?: never } | { teamId: string; slotId?: never });

export type ServiceDraft = Omit<RecurringService, 'id'>;

export type ScheduledEvent = {
  id: string;
  title: string;
  date: string;
  time: string;
  personIds: string[];
  slotId?: string;
  teamId?: string;
  serviceId?: string;
  staffing?: Staffing;
  segments?: EventSegment[];
  oneOff?: boolean;
};
