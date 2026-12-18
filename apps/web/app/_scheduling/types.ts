import type { Staffing } from '../_services/types';

export type EventSegment = {
  id: string;
  title: string;
  time: string;
  personIds: string[];
  staffing: Staffing;
} & ({ slotId: string; teamId?: never } | { teamId: string; slotId?: never });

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
