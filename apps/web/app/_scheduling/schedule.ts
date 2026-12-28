import { ordinalWeekday, serviceOccursOn, type OccurrenceView } from '@gather/shared';
import type { Person } from '../_people/types';
import type { Staffing, RecurringService, Slot } from '../_services/types';
import type { EventSegment, ScheduledEvent } from './types';

export { serviceOccursOn };

export const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export const fullDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' });

export type RosterStatus = OccurrenceView['status'];
export const rosterStatusLabels = {
  unassigned: 'Unassigned',
  draft: 'Draft',
  published: 'Published',
  canceled: 'Canceled',
} satisfies Record<RosterStatus, string>;
export const rosterStatuses = Object.keys(rosterStatusLabels) as RosterStatus[];

export function localDate() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

export function monthDate(date: string, offset: number, day = 1) {
  const value = new Date(date);
  value.setUTCMonth(value.getUTCMonth() + offset, day);
  return value.toISOString().slice(0, 10);
}

export function slotOccursOn(slot: Slot, date: Date, service?: RecurringService) {
  if (service && !serviceOccursOn(service, date)) return false;
  if (service?.repeatMode === 'monthly-date') return true;
  if (slot.repeatMode === 'monthly-date') return date.getUTCDate() === (slot.dayOfMonth ?? 1);
  if ((service?.day ?? slot.day) !== date.getUTCDay()) return false;
  const weeks = slot.weeksOfMonth ?? (slot.firstOnly ? [1] : [1, 2, 3, 4, 5]);
  return weeks.includes(ordinalWeekday(date));
}

export function slotRecurrenceLabel(slot: Slot, service?: RecurringService) {
  if (service?.repeatMode === 'monthly-date') return serviceRecurrenceLabel(service);
  if (slot.repeatMode === 'monthly-date') return `Monthly · day ${slot.dayOfMonth ?? 1}`;
  const roleWeeks = slot.weeksOfMonth ?? (slot.firstOnly ? [1] : [1, 2, 3, 4, 5]);
  const weeks = service?.repeatMode === 'weekday' ? roleWeeks.filter(week => service.weeksOfMonth.includes(week)) : roleWeeks;
  if (service?.repeatMode === 'weekday' && weeks.length === service.weeksOfMonth.length && weeks.every(week => service.weeksOfMonth.includes(week))) return serviceRecurrenceLabel(service);
  if (weeks.length === 0) return 'No service weeks selected';
  const weekday = dayNames[service?.day ?? slot.day];
  if (weeks.length === 5) return `Every ${weekday}`;
  const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
  return `${weeks.map(week => ordinals[week - 1]).join(' & ')} ${weekday}`;
}

export function serviceRecurrenceLabel(service: RecurringService) {
  if (service.repeatMode === 'monthly-date') return `Monthly · day ${service.dayOfMonth}`;
  if (service.weeksOfMonth.length === 5) return `Every ${dayNames[service.day]}`;
  const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
  return `${service.weeksOfMonth.map(week => ordinals[week - 1]).join(' & ')} ${dayNames[service.day]}`;
}

export function dateLabel(value: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
}

export function timeInMinutes(time: string) {
  const match = /^(\d{1,2})(?::([0-5]\d))?\s*([ap]\.?m\.?)?$/i.exec(time.trim());
  if (!match) return null;

  const [, hours, minutes = '0', period] = match;
  const hour = Number(hours);
  if (period) {
    if (hour < 1 || hour > 12) return null;
    const afternoonOffset = period.toLowerCase().startsWith('p') ? 12 : 0;
    return (hour % 12 + afternoonOffset) * 60 + Number(minutes);
  }
  return hour < 24 ? hour * 60 + Number(minutes) : null;
}

export function compareTimes(a: string, b: string) {
  const endOfDay = 24 * 60;
  return (timeInMinutes(a) ?? endOfDay) - (timeInMinutes(b) ?? endOfDay);
}

export function compareServices(a: RecurringService, b: RecurringService) {
  const aDay = a.repeatMode === 'monthly-date' ? dayNames.length + a.dayOfMonth : a.day;
  const bDay = b.repeatMode === 'monthly-date' ? dayNames.length + b.dayOfMonth : b.day;
  return aDay - bDay || compareTimes(a.time, b.time);
}

export function toTimeInputValue(time: string) {
  const minutes = timeInMinutes(time);
  if (minutes === null) return '';

  const hour = Math.floor(minutes / 60).toString().padStart(2, '0');
  const minute = (minutes % 60).toString().padStart(2, '0');
  return `${hour}:${minute}`;
}

export function formatTimeInputValue(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;

  const [hours, minutes] = value.split(':');
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function eventStaffing(event: ScheduledEvent, slot?: Slot): Staffing {
  return event.staffing ?? slot?.staffing ?? { mode: 'count', count: 1 };
}

export function eventPersonIds(event: ScheduledEvent) {
  return [...new Set([...event.personIds, ...(event.segments?.flatMap(segment => segment.personIds) ?? [])])];
}

export function previewAssignmentNames(event: ScheduledEvent, viewerId: string) {
  return (event.segments ?? [event]).filter(segment => segment.personIds.includes(viewerId)).map(segment => segment.title);
}

export function segmentTeamId(segment: EventSegment, slots: Slot[]) {
  return segment.teamId ?? slots.find(slot => slot.id === segment.slotId)?.teamId;
}

export function withSegments(event: ScheduledEvent, segments: EventSegment[]): ScheduledEvent {
  return { ...event, segments, personIds: [...new Set(segments.flatMap(segment => segment.personIds))] };
}

export function filterSchedule(events: ScheduledEvent[], slots: Slot[], teamId: string) {
  return events.flatMap(event => {
    if (teamId === 'all') return [event];
    if (event.segments) {
      const segments = event.segments.filter(segment => segmentTeamId(segment, slots) === teamId);
      return segments.length ? [withSegments(event, segments)] : [];
    }
    const roleTeamId = event.slotId ? slots.find(slot => slot.id === event.slotId)?.teamId : undefined;
    return (roleTeamId ?? event.teamId) === teamId ? [event] : [];
  });
}

export function eventAssignments(event: ScheduledEvent, slots: Slot[]) {
  if (event.segments) return event.segments.flatMap(segment => {
    const teamId = segmentTeamId(segment, slots);
    return teamId ? segment.personIds.map(personId => ({ personId, teamId })) : [];
  });
  const teamId = slots.find(slot => slot.id === event.slotId)?.teamId ?? event.teamId;
  return teamId ? event.personIds.map(personId => ({ personId, teamId })) : [];
}

export function availableTeamMembers(people: Person[], teamId: string, date: string) {
  return people.filter(person => person.active && person.teams.includes(teamId) && !person.blackouts.includes(date));
}

export function enforceTeamAssignments(events: ScheduledEvent[], people: Person[], slots: Slot[], defaultTeamId: string) {
  return events.map(event => {
    // Older previews stored each one-off as a standalone assignment.
    if (event.oneOff && !event.segments) {
      const firstAssignee = people.find(person => event.personIds.includes(person.id));
      const teamId = event.teamId ?? firstAssignee?.teams[0] ?? defaultTeamId;
      const { id, title, date, time, personIds } = event;
      event = { id, title, date, time, oneOff: true, personIds, segments: [
        { id: `seg-${id}`, title, time, teamId, personIds, staffing: eventStaffing(event) },
      ] };
    }
    if (event.segments) {
      const segments = event.segments.map(segment => {
        const teamId = segmentTeamId(segment, slots);
        if (!teamId) return { ...segment, personIds: [] };
        const members = segment.slotId
          ? people.filter(person => person.teams.includes(teamId))
          : availableTeamMembers(people, teamId, event.date);
        const personIds = !segment.slotId && segment.staffing.mode === 'all'
          ? members.map(person => person.id)
          : segment.personIds.filter(id => members.some(person => person.id === id));
        return { ...segment, personIds };
      });
      return withSegments(event, segments);
    }
    const role = slots.find(slot => slot.id === event.slotId);
    const teamId = role?.teamId ?? event.teamId ?? defaultTeamId;
    return { ...event, teamId, personIds: event.personIds.filter(id => people.some(person => person.id === id && person.teams.includes(teamId))) };
  });
}

export function normalizeServiceEvents(events: ScheduledEvent[], slots: Slot[], services: RecurringService[]) {
  const results: ScheduledEvent[] = [];
  const grouped = new Map<string, ScheduledEvent>();
  for (const event of events) {
    const roleSlot = event.slotId ? slots.find(slot => slot.id === event.slotId) : undefined;
    const firstSegment = event.segments?.[0];
    const serviceId = event.serviceId ?? (firstSegment ? slots.find(slot => slot.id === firstSegment.slotId)?.serviceId : roleSlot?.serviceId);
    const service = services.find(item => item.id === serviceId);
    if (!event.oneOff && service && (event.segments || roleSlot)) {
      const segments = (event.segments ?? [{ id: `seg-${event.id}`, title: roleSlot!.name, time: event.time, slotId: roleSlot!.id, personIds: event.personIds, staffing: eventStaffing(event, roleSlot) }]).map(segment => ({
        ...segment,
        title: segment.slotId === 'orchestra' ? 'Orchestra · Hymns 1–3' : segment.slotId === 'hymns' ? 'Hymns 1–3' : segment.slotId === 'hymn4' ? 'Closing hymn' : segment.title,
      }));
      const key = `${service.id}:${event.date}`;
      const existing = grouped.get(key);
      const next: ScheduledEvent = existing ? {
        ...existing,
        segments: [...(existing.segments ?? []).filter(old => !segments.some(segment => segment.slotId === old.slotId)), ...segments],
        personIds: [...new Set([...(existing.personIds ?? []), ...event.personIds, ...segments.flatMap(segment => segment.personIds)])],
      } : {
        ...event,
        id: event.segments ? event.id : `service-${service.id}-${event.date}`,
        title: service.name,
        time: service.time,
        serviceId: service.id,
        slotId: undefined,
        staffing: undefined,
        personIds: [...new Set([...event.personIds, ...segments.flatMap(segment => segment.personIds)])],
        segments,
      };
      grouped.set(key, next);
    } else results.push(event);
  }
  return [...results, ...grouped.values()];
}
