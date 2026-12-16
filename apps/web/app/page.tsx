'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

type Person = {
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

type Staffing = { mode: 'count' | 'all'; count: number };

type RecurringService = {
  id: string;
  name: string;
  day: number;
  time: string;
  repeatMode: 'weekday' | 'monthly-date';
  weeksOfMonth: number[];
  dayOfMonth: number;
};

type Slot = {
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

type Team = { id: string; name: string; shortName: string; color: string };

type EventSegment = {
  id: string;
  title: string;
  time: string;
  slotId: string;
  personIds: string[];
  staffing: Staffing;
};

type ServiceDraft = Omit<RecurringService, 'id'>;

type ScheduledEvent = {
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

type Section = 'Overview' | 'Schedule' | 'Teams' | 'People' | 'Services' | 'Approvals';

const workspaceNavigation = [
  { section: 'Overview', icon: 'overview' },
  { section: 'Schedule', icon: 'calendar' },
  { section: 'Teams', icon: 'people' },
  { section: 'People', icon: 'people' },
  { section: 'Services', icon: 'calendar' },
] as const;

const initialTeams: Team[] = [
  { id: 'welcome', name: 'Welcome team', shortName: 'Welcome', color: '#688573' },
  { id: 'operations', name: 'Operations team', shortName: 'Operations', color: '#c17d58' },
  { id: 'music', name: 'Music team', shortName: 'Music', color: '#8682a1' },
];

const initialServices: RecurringService[] = [
  { id: 'sunday-morning', name: 'Sunday morning service', day: 0, time: '8:30 AM', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 },
  { id: 'wednesday-evening', name: 'Wednesday evening', day: 3, time: '7:00 PM', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 },
];

const initialSlots: Slot[] = [
  { id: 'greeter', name: 'Greeter', serviceId: 'sunday-morning', day: 0, time: '8:30 AM', firstOnly: false, color: '#688573', teamId: 'welcome', staffing: { mode: 'count', count: 1 } },
  { id: 'donuts', name: 'Pick up donuts', serviceId: 'sunday-morning', day: 0, time: '8:00 AM', firstOnly: false, color: '#8682a1', teamId: 'welcome', staffing: { mode: 'count', count: 1 } },
  { id: 'setup', name: 'Room setup', serviceId: 'sunday-morning', day: 0, time: '8:30 AM', firstOnly: false, color: '#c17d58', teamId: 'operations', staffing: { mode: 'all', count: 1 } },
  { id: 'cleanup', name: 'Room reset', serviceId: 'wednesday-evening', day: 3, time: '7:00 PM', firstOnly: false, color: '#d4a16e', teamId: 'operations', staffing: { mode: 'count', count: 2 } },
  { id: 'prelude', name: 'Prelude', serviceId: 'sunday-morning', day: 0, time: '8:45 AM', firstOnly: false, color: '#8682a1', teamId: 'music', staffing: { mode: 'count', count: 1 } },
  { id: 'orchestra', name: 'Orchestra · Hymns 1–3', serviceId: 'sunday-morning', day: 0, time: '9:00 AM', firstOnly: false, repeatMode: 'weekday', weeksOfMonth: [1, 3], color: '#8682a1', teamId: 'music', staffing: { mode: 'all', count: 1 } },
  { id: 'hymns', name: 'Hymns 1–3', serviceId: 'sunday-morning', day: 0, time: '9:00 AM', firstOnly: false, repeatMode: 'weekday', weeksOfMonth: [2, 4, 5], color: '#8682a1', teamId: 'music', staffing: { mode: 'count', count: 1 } },
  { id: 'hymn4', name: 'Closing hymn', serviceId: 'sunday-morning', day: 0, time: '9:25 AM', firstOnly: false, color: '#8682a1', teamId: 'music', staffing: { mode: 'count', count: 1 } },
  { id: 'offertory', name: 'Offertory', serviceId: 'sunday-morning', day: 0, time: '9:45 AM', firstOnly: false, color: '#8682a1', teamId: 'music', staffing: { mode: 'count', count: 1 } },
  { id: 'communion', name: 'Communion', serviceId: 'sunday-morning', day: 0, time: '10:00 AM', firstOnly: true, repeatMode: 'weekday', weeksOfMonth: [1], color: '#c17d58', teamId: 'operations', staffing: { mode: 'count', count: 2 } },
];

const initialPeople: Person[] = [
  { id: 'emily', name: 'Emily Chen', initials: 'EC', color: '#d9e7d8', email: 'emily.chen@example.com', frequency: { greeter: 100, prelude: 100, orchestra: 100, hymn4: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'hymn4'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'noah', name: 'Noah Williams', initials: 'NW', color: '#e8ded2', email: 'noah.williams@example.com', frequency: { greeter: 75, donuts: 75, prelude: 75, orchestra: 100, hymns: 100, hymn4: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'hymn4'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'maya', name: 'Maya Patel', initials: 'MP', color: '#e8dce2', email: 'maya.patel@example.com', frequency: { greeter: 50, donuts: 50, prelude: 100, orchestra: 100, hymns: 100, offertory: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'offertory'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'james', name: 'James Brooks', initials: 'JB', color: '#dbe3e9', email: 'james.brooks@example.com', frequency: { donuts: 100, prelude: 100, orchestra: 100, hymn4: 100, offertory: 100 }, slots: ['donuts', 'prelude', 'orchestra', 'hymns', 'hymn4', 'offertory'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'olivia', name: 'Olivia Garcia', initials: 'OG', color: '#f0e6cf', email: 'olivia.garcia@example.com', frequency: { greeter: 75, donuts: 75, prelude: 100, orchestra: 100, offertory: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'offertory'], teams: ['welcome', 'music'], blackouts: ['2026-12-18', '2026-12-19', '2026-12-20'], active: true },
  { id: 'ava', name: 'Ava Thompson', initials: 'AT', color: '#dce8e3', email: 'ava.thompson@example.com', frequency: { cleanup: 100 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
  { id: 'liam', name: 'Liam Davis', initials: 'LD', color: '#e9e0d7', email: 'liam.davis@example.com', frequency: { cleanup: 75 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
  { id: 'grace', name: 'Grace Wilson', initials: 'GW', color: '#e5e1ef', email: 'grace.wilson@example.com', frequency: { cleanup: 100 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
];

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const today = '2026-12-14';
const defaultServiceDraft: ServiceDraft = { name: '', day: 0, time: '08:30', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 };

function dateAt(offset: number, weekday: number) {
  const start = new Date(`${today}T12:00:00`);
  start.setDate(start.getDate() + offset);
  while (start.getDay() !== weekday) start.setDate(start.getDate() + 1);
  return start.toISOString().slice(0, 10);
}

function slotOccursOn(slot: Slot, date: Date, service?: RecurringService) {
  if (service && !serviceOccursOn(service, date)) return false;
  if (service?.repeatMode === 'monthly-date') return true;
  if (slot.repeatMode === 'monthly-date') return date.getUTCDate() === (slot.dayOfMonth ?? 1);
  if ((service?.day ?? slot.day) !== date.getUTCDay()) return false;
  const weeks = slot.weeksOfMonth ?? (slot.firstOnly ? [1] : [1, 2, 3, 4, 5]);
  return weeks.includes(Math.ceil(date.getUTCDate() / 7));
}

function slotRecurrenceLabel(slot: Slot, service?: RecurringService) {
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

function serviceOccursOn(service: RecurringService, date: Date) {
  if (service.repeatMode === 'monthly-date') return date.getUTCDate() === service.dayOfMonth;
  if (date.getUTCDay() !== service.day) return false;
  return service.weeksOfMonth.includes(Math.ceil(date.getUTCDate() / 7));
}

function serviceRecurrenceLabel(service: RecurringService) {
  if (service.repeatMode === 'monthly-date') return `Monthly · day ${service.dayOfMonth}`;
  if (service.weeksOfMonth.length === 5) return `Every ${dayNames[service.day]}`;
  const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
  return `${service.weeksOfMonth.map(week => ordinals[week - 1]).join(' & ')} ${dayNames[service.day]}`;
}

const initialEvents: ScheduledEvent[] = [
  { id: 'service-1', title: 'Sunday morning service', serviceId: 'sunday-morning', date: dateAt(0, 0), time: '8:30 AM', personIds: [], segments: [
    { id: 'seg-greeters-1', title: 'Greeters', time: '8:15 AM', slotId: 'greeter', personIds: ['emily', 'noah'], staffing: { mode: 'count', count: 2 } },
    { id: 'seg-donuts-1', title: 'Pick up donuts', time: '8:00 AM', slotId: 'donuts', personIds: ['maya'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-setup-1', title: 'Room setup', time: '8:00 AM', slotId: 'setup', personIds: ['ava', 'liam', 'grace'], staffing: { mode: 'all', count: 1 } },
    { id: 'seg-prelude-1', title: 'Prelude', time: '8:45 AM', slotId: 'prelude', personIds: ['maya'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-orchestra-1', title: 'Orchestra · Hymns 1–3', time: '9:00 AM', slotId: 'orchestra', personIds: ['emily', 'noah', 'maya', 'james', 'olivia'], staffing: { mode: 'all', count: 1 } },
    { id: 'seg-hymn4-1', title: 'Closing hymn', time: '9:25 AM', slotId: 'hymn4', personIds: ['emily'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-offertory-1', title: 'Offertory', time: '9:45 AM', slotId: 'offertory', personIds: ['james'], staffing: { mode: 'count', count: 1 } },
  ] },
  { id: 'service-2', title: 'Sunday morning service', serviceId: 'sunday-morning', date: dateAt(7, 0), time: '8:30 AM', personIds: [], segments: [
    { id: 'seg-greeters-2', title: 'Greeters', time: '8:15 AM', slotId: 'greeter', personIds: ['maya', 'olivia'], staffing: { mode: 'count', count: 2 } },
    { id: 'seg-donuts-2', title: 'Pick up donuts', time: '8:00 AM', slotId: 'donuts', personIds: ['james'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-setup-2', title: 'Room setup', time: '8:00 AM', slotId: 'setup', personIds: ['ava', 'liam', 'grace'], staffing: { mode: 'all', count: 1 } },
    { id: 'seg-prelude-2', title: 'Prelude', time: '8:45 AM', slotId: 'prelude', personIds: ['noah'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-hymns-2', title: 'Hymns 1–3', time: '9:00 AM', slotId: 'hymns', personIds: ['maya'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-hymn4-2', title: 'Closing hymn', time: '9:25 AM', slotId: 'hymn4', personIds: ['maya'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-offertory-2', title: 'Offertory', time: '9:45 AM', slotId: 'offertory', personIds: ['olivia'], staffing: { mode: 'count', count: 1 } },
  ] },
  { id: 'service-3', title: 'Sunday morning service', serviceId: 'sunday-morning', date: dateAt(14, 0), time: '8:30 AM', personIds: [], segments: [
    { id: 'seg-greeters-3', title: 'Greeters', time: '8:15 AM', slotId: 'greeter', personIds: ['emily', 'james'], staffing: { mode: 'count', count: 2 } },
    { id: 'seg-donuts-3', title: 'Pick up donuts', time: '8:00 AM', slotId: 'donuts', personIds: ['noah'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-setup-3', title: 'Room setup', time: '8:00 AM', slotId: 'setup', personIds: ['ava', 'liam', 'grace'], staffing: { mode: 'all', count: 1 } },
    { id: 'seg-prelude-3', title: 'Prelude', time: '8:45 AM', slotId: 'prelude', personIds: ['james'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-orchestra-3', title: 'Orchestra · Hymns 1–3', time: '9:00 AM', slotId: 'orchestra', personIds: ['emily', 'noah', 'maya', 'james', 'olivia'], staffing: { mode: 'all', count: 1 } },
    { id: 'seg-hymn4-3', title: 'Closing hymn', time: '9:25 AM', slotId: 'hymn4', personIds: ['noah'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-offertory-3', title: 'Offertory', time: '9:45 AM', slotId: 'offertory', personIds: ['maya'], staffing: { mode: 'count', count: 1 } },
    { id: 'seg-communion-3', title: 'Communion', time: '10:00 AM', slotId: 'communion', personIds: ['ava', 'grace'], staffing: { mode: 'count', count: 2 } },
  ] },
  { id: 'wednesday-1', title: 'Wednesday evening', serviceId: 'wednesday-evening', date: dateAt(0, 3), time: '7:00 PM', personIds: ['ava', 'grace'], segments: [{ id: 'seg-cleanup-1', title: 'Room reset', time: '7:00 PM', slotId: 'cleanup', personIds: ['ava', 'grace'], staffing: { mode: 'count', count: 2 } }] },
  { id: 'wednesday-2', title: 'Wednesday evening', serviceId: 'wednesday-evening', date: dateAt(7, 3), time: '7:00 PM', personIds: ['liam', 'grace'], segments: [{ id: 'seg-cleanup-2', title: 'Room reset', time: '7:00 PM', slotId: 'cleanup', personIds: ['liam', 'grace'], staffing: { mode: 'count', count: 2 } }] },
];

const initialApprovals = [
  { id: 'a1', name: 'Sophie Turner', email: 'sophie.turner@example.com', requested: 'Today' },
  { id: 'a2', name: 'Ethan Moore', email: 'ethan.moore@example.com', requested: 'Yesterday' },
];

function dateLabel(value: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
}

function timeInMinutes(time: string) {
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

function compareTimes(a: string, b: string) {
  const endOfDay = 24 * 60;
  return (timeInMinutes(a) ?? endOfDay) - (timeInMinutes(b) ?? endOfDay);
}

function compareServices(a: RecurringService, b: RecurringService) {
  const aDay = a.repeatMode === 'monthly-date' ? dayNames.length + a.dayOfMonth : a.day;
  const bDay = b.repeatMode === 'monthly-date' ? dayNames.length + b.dayOfMonth : b.day;
  return aDay - bDay || compareTimes(a.time, b.time);
}

function toTimeInputValue(time: string) {
  const minutes = timeInMinutes(time);
  if (minutes === null) return '';

  const hour = Math.floor(minutes / 60).toString().padStart(2, '0');
  const minute = (minutes % 60).toString().padStart(2, '0');
  return `${hour}:${minute}`;
}

function formatTimeInputValue(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;

  const [hours, minutes] = value.split(':');
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
}

function eventStaffing(event: ScheduledEvent, slot?: Slot): Staffing {
  return event.staffing ?? slot?.staffing ?? { mode: 'count', count: 1 };
}

function eventPersonIds(event: ScheduledEvent) {
  return [...new Set([...event.personIds, ...(event.segments?.flatMap(segment => segment.personIds) ?? [])])];
}

function eventAssignments(event: ScheduledEvent, slots: Slot[]) {
  const assignments = event.segments?.flatMap(segment => {
    const teamId = slots.find(slot => slot.id === segment.slotId)?.teamId;
    return teamId ? segment.personIds.map(personId => ({ personId, teamId })) : [];
  }) ?? [];
  const roleTeamId = event.slotId ? slots.find(slot => slot.id === event.slotId)?.teamId : undefined;
  const teamId = event.oneOff ? event.teamId ?? roleTeamId : roleTeamId ?? event.teamId;
  if (teamId) assignments.push(...event.personIds.map(personId => ({ personId, teamId })));
  return assignments;
}

function enforceTeamAssignments(events: ScheduledEvent[], people: Person[], slots: Slot[], defaultTeamId: string) {
  return events.map(event => {
    if (event.segments) {
      const segments = event.segments.map(segment => {
        const role = slots.find(slot => slot.id === segment.slotId);
        return { ...segment, personIds: role ? segment.personIds.filter(id => people.some(person => person.id === id && person.teams.includes(role.teamId))) : [] };
      });
      return { ...event, segments, personIds: [...new Set(segments.flatMap(segment => segment.personIds))] };
    }
    const role = slots.find(slot => slot.id === event.slotId);
    const firstAssignee = people.find(person => event.personIds.includes(person.id));
    const teamId = event.oneOff ? event.teamId ?? firstAssignee?.teams[0] ?? defaultTeamId : role?.teamId ?? event.teamId ?? defaultTeamId;
    return { ...event, teamId, personIds: event.personIds.filter(id => people.some(person => person.id === id && person.teams.includes(teamId))) };
  });
}

function normalizeServiceEvents(events: ScheduledEvent[], slots: Slot[], services: RecurringService[]) {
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

function Icon({ name }: { name: string }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    people: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1L7.3 9.6l1.7.6a8 8 0 0 1 1.7-1L11 7.4h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 1.9Z" transform="translate(-1 -1)"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chevron: <path d="m6 9 6 6 6-6" />,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  };
  return <svg {...common}>{paths[name] ?? paths.overview}</svg>;
}

function Avatar({ person, size = 'normal' }: { person?: Person; size?: 'small' | 'normal' }) {
  return <span className={`avatar ${size}`} style={{ background: person?.color ?? '#e4e9e4' }}>{person?.initials ?? '?'}</span>;
}

function TeamFilter({ value, teams, label, onChange }: { value: string; teams: Team[]; label: string; onChange: (value: string) => void }) {
  return <label className="page-filter"><span>Team</span><select aria-label={label} value={value} onChange={event => onChange(event.target.value)}><option value="all">All teams</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>;
}

function loadState<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

export default function Home() {
  const [section, setSection] = useState<Section>('Overview');
  const [people, setPeople] = useState<Person[]>(initialPeople);
  const [slots, setSlots] = useState<Slot[]>(initialSlots);
  const [services, setServices] = useState<RecurringService[]>(initialServices);
  const [events, setEvents] = useState<ScheduledEvent[]>(initialEvents);
  const [workspaceTeams, setWorkspaceTeams] = useState<Team[]>(initialTeams);
  const [scheduleTeamFilter, setScheduleTeamFilter] = useState('all');
  const [peopleTeamFilter, setPeopleTeamFilter] = useState('all');
  const [rolesTeamFilter, setRolesTeamFilter] = useState('all');
  const [approvals, setApprovals] = useState(initialApprovals);
  const [modal, setModal] = useState<'generate' | 'oneoff' | 'service' | 'event' | 'slot' | 'profile' | 'team' | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [rangeStart, setRangeStart] = useState(today);
  const [rangeEnd, setRangeEnd] = useState('2027-01-31');
  const [oneOff, setOneOff] = useState({ title: '', date: '2026-12-20', time: '11:30 AM', staffingMode: 'count', headcount: 1, teamId: initialTeams[0].id });
  const [serviceDraft, setServiceDraft] = useState<ServiceDraft>(defaultServiceDraft);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [slotDraft, setSlotDraft] = useState({ name: '', serviceId: initialServices[0].id, day: '0', time: '09:00', repeatMode: 'weekday' as 'weekday' | 'monthly-date', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: 'welcome' });
  const [teamDraft, setTeamDraft] = useState('');
  const [eventDraft, setEventDraft] = useState({ title: '', personIds: [] as string[], staffingMode: 'count', headcount: 1, useRoleDefault: true, teamId: initialTeams[0].id, segments: [] as EventSegment[] });
  const [profileDraft, setProfileDraft] = useState<Person | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [blackoutRange, setBlackoutRange] = useState({ start: '', end: '' });
  const [monthOffset, setMonthOffset] = useState(0);

  useEffect(() => {
    const savedPeople = loadState('community-scheduler-v8-people', initialPeople);
    const savedServices = loadState('community-scheduler-v1-services', initialServices);
    const oldSlots = loadState('community-scheduler-v9-roles', loadState('community-scheduler-v8-roles', initialSlots));
    const savedSlots = oldSlots.map<Slot>(slot => ({
      ...slot,
      serviceId: slot.serviceId ?? (slot.day === 3 ? 'wednesday-evening' : 'sunday-morning'),
      name: slot.id === 'orchestra' ? 'Orchestra · Hymns 1–3' : slot.id === 'hymns' ? 'Hymns 1–3' : slot.id === 'hymn4' ? 'Closing hymn' : slot.name,
      repeatMode: 'weekday',
      weeksOfMonth: slot.weeksOfMonth ?? (slot.firstOnly ? [1] : slot.id === 'orchestra' ? [1, 3] : slot.id === 'hymns' ? [2, 4, 5] : [1, 2, 3, 4, 5]),
      dayOfMonth: slot.dayOfMonth ?? 1,
    }));
    const savedTeams = loadState('community-scheduler-v8-teams', initialTeams);
    const oldEvents = loadState('community-scheduler-v9-events', loadState('community-scheduler-v8-events', initialEvents));
    const savedEvents = normalizeServiceEvents(oldEvents, savedSlots, savedServices);
    setPeople(savedPeople);
    setSlots(savedSlots);
    setServices(savedServices);
    setEvents(enforceTeamAssignments(savedEvents, savedPeople, savedSlots, savedTeams[0]?.id ?? ''));
    setWorkspaceTeams(savedTeams);
    setApprovals(loadState('community-scheduler-v8-approvals', initialApprovals));
  }, []);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v8-people', JSON.stringify(people)); }, [people]);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v9-roles', JSON.stringify(slots)); }, [slots]);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v1-services', JSON.stringify(services)); }, [services]);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v9-events', JSON.stringify(events)); }, [events]);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v8-teams', JSON.stringify(workspaceTeams)); }, [workspaceTeams]);
  useEffect(() => { window.localStorage.setItem('community-scheduler-v8-approvals', JSON.stringify(approvals)); }, [approvals]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const currentTeam: Team = { id: 'all', name: 'All teams', shortName: 'All', color: '#688573' };
  const teamSlots = slots;
  const teamPeople = people;
  const teamEvents = events;
  const nextEvents = useMemo(() => [...teamEvents].filter(event => event.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)), [teamEvents]);
  const scheduleEvents = useMemo(() => nextEvents.flatMap(event => {
    if (scheduleTeamFilter === 'all') return [event];
    if (event.segments) {
      const segments = event.segments.filter(segment => slots.find(slot => slot.id === segment.slotId)?.teamId === scheduleTeamFilter);
      return segments.length ? [{ ...event, segments, personIds: [...new Set(segments.flatMap(segment => segment.personIds))] }] : [];
    }
    const roleTeamId = event.slotId ? slots.find(slot => slot.id === event.slotId)?.teamId : undefined;
    return (event.oneOff ? event.teamId ?? roleTeamId : roleTeamId ?? event.teamId) === scheduleTeamFilter ? [event] : [];
  }), [nextEvents, scheduleTeamFilter, slots]);
  const directoryPeople = useMemo(() => people.filter(person => peopleTeamFilter === 'all' || person.teams.includes(peopleTeamFilter)), [people, peopleTeamFilter]);
  const orderedServices = useMemo(() => [...services].sort(compareServices), [services]);
  const visibleRoles = useMemo(() => slots
    .filter(slot => rolesTeamFilter === 'all' || slot.teamId === rolesTeamFilter)
    .sort((a, b) => compareTimes(a.time, b.time)), [slots, rolesTeamFilter]);
  const selectedRoleService = services.find(service => service.id === slotDraft.serviceId);
  const roleWeekChoices = selectedRoleService?.repeatMode === 'weekday' ? selectedRoleService.weeksOfMonth : [1, 2, 3, 4, 5];
  const currentEvent = events.find(event => event.id === selectedEvent);
  const currentEventSlot = currentEvent ? slots.find(slot => slot.id === currentEvent.slotId) : undefined;
  const currentEventDefaultStaffing: Staffing = currentEvent ? eventStaffing(currentEvent, currentEventSlot) : { mode: 'count', count: 1 };
  const effectiveEventMode = currentEvent?.oneOff ? eventDraft.staffingMode : eventDraft.useRoleDefault ? currentEventDefaultStaffing.mode : eventDraft.staffingMode;
  const calendarDate = new Date(Date.UTC(2026, 11 + monthOffset, 1));
  const calendarDays = Array.from({ length: new Date(Date.UTC(calendarDate.getUTCFullYear(), calendarDate.getUTCMonth() + 1, 0)).getUTCDate() }, (_, index) => index + 1);
  const firstDay = calendarDate.getUTCDay();
  const titleMonth = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(calendarDate);

  function notify(message: string) {
    setToast(message);
  }

  function generateSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const start = new Date(`${rangeStart}T12:00:00Z`);
    const end = new Date(`${rangeEnd}T12:00:00Z`);
    if (end < start) {
      notify('Choose an end date after the start date.');
      return;
    }
    let candidates = events.filter(item => {
      if (!item.serviceId || item.date < rangeStart || item.date > rangeEnd) return true;
      const service = services.find(candidate => candidate.id === item.serviceId);
      return !service || serviceOccursOn(service, new Date(`${item.date}T12:00:00Z`));
    });
    const generated: ScheduledEvent[] = [];
    const lastAssigned = new Map<string, string>();
    teamEvents.filter(item => item.date < rangeStart).forEach(item => eventAssignments(item, teamSlots).forEach(({ personId, teamId }) => {
      const key = `${teamId}:${personId}`;
      if (!lastAssigned.has(key) || lastAssigned.get(key)! < item.date) lastAssigned.set(key, item.date);
    }));
    for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
      const dateString = date.toISOString().slice(0, 10);
      const todaysServices = services.filter(service => serviceOccursOn(service, date));
      for (const service of todaysServices) {
        const serviceIndex = candidates.findIndex(item => item.date === dateString && item.serviceId === service.id);
        const existingService = serviceIndex >= 0 ? candidates[serviceIndex] : undefined;
        const recurringSlotIds = new Set(teamSlots.filter(slot => slot.serviceId === service.id && slotOccursOn(slot, date, service)).map(slot => slot.id));
        const segments = (existingService?.segments ?? []).filter(segment => recurringSlotIds.has(segment.slotId));
        const serviceEvent: ScheduledEvent = {
          ...(existingService ?? { id: `service-${service.id}-${dateString}`, date: dateString }),
          title: service.name,
          time: service.time,
          serviceId: service.id,
          personIds: [...new Set(segments.flatMap(segment => segment.personIds))],
          segments,
        };
        if (serviceIndex >= 0) candidates[serviceIndex] = serviceEvent;
        else candidates.push(serviceEvent);
        if (!existingService) generated.push(serviceEvent);
      }
      const matchingSlots = teamSlots.filter(slot => {
        const service = services.find(item => item.id === slot.serviceId);
        return Boolean(service && todaysServices.some(item => item.id === service.id) && slotOccursOn(slot, date, service));
      })
        .sort((a, b) => {
          const aEvent = candidates.find(item => item.date === dateString && item.serviceId === a.serviceId);
          const bEvent = candidates.find(item => item.date === dateString && item.serviceId === b.serviceId);
          const aMode = aEvent?.segments?.find(segment => segment.slotId === a.id)?.staffing.mode ?? a.staffing.mode;
          const bMode = bEvent?.segments?.find(segment => segment.slotId === b.id)?.staffing.mode ?? b.staffing.mode;
          return Number(bMode === 'all') - Number(aMode === 'all') || a.time.localeCompare(b.time);
        });
      const todayEvents = candidates.filter(item => item.date === dateString);
      const assignedToday = new Map<string, number>();
      todayEvents.forEach(item => eventAssignments(item, teamSlots).filter(({ personId }) => teamPeople.some(person => person.id === personId && person.active && !person.blackouts.includes(dateString))).forEach(({ personId, teamId }) => {
        const key = `${teamId}:${personId}`;
        assignedToday.set(key, (assignedToday.get(key) ?? 0) + 1);
        lastAssigned.set(key, dateString);
      }));
      for (const slot of matchingSlots) {
        const service = services.find(item => item.id === slot.serviceId);
        const existingService = service ? candidates.find(item => item.date === dateString && item.serviceId === service.id) : undefined;
        const existingSegment = existingService?.segments?.find(segment => segment.slotId === slot.id);
        const existing = service ? undefined : candidates.find(item => item.date === dateString && item.slotId === slot.id);
        const staffing = existingSegment?.staffing ?? (existing ? eventStaffing(existing, slot) : slot.staffing);
        const available = teamPeople.filter(person => person.active && person.teams.includes(slot.teamId) && person.slots.includes(slot.id) && !person.blackouts.includes(dateString));
        const availableIds = new Set(available.map(person => person.id));
        const currentIds = existingSegment?.personIds ?? existing?.personIds ?? [];
        const retainedIds = currentIds.filter(personId => availableIds.has(personId));
        let selected: Person[] = [];
        let assignedIds: string[];
        if (staffing.mode === 'all') {
          assignedIds = available.map(person => person.id);
        } else {
          const eligibleCount = teamPeople.filter(person => person.active && person.teams.includes(slot.teamId) && person.slots.includes(slot.id)).length;
          const selectedWeeks = slot.weeksOfMonth ?? (slot.firstOnly ? [1] : [1, 2, 3, 4, 5]);
          const serviceWeeks = service?.repeatMode === 'weekday' ? service.weeksOfMonth : [1, 2, 3, 4, 5];
          const recurringWeeks = selectedWeeks.filter(week => serviceWeeks.includes(week));
          const occurrenceDays = service?.repeatMode === 'monthly-date' || slot.repeatMode === 'monthly-date' ? 30 : 28 / Math.max(recurringWeeks.length, 1);
          const targetCount = Math.max(staffing.count, 1);
          const keptIds = retainedIds.slice(0, targetCount);
          const remaining = Math.max(targetCount - keptIds.length, 0);
          selected = [...available].map(person => {
            const assignmentKey = `${slot.teamId}:${person.id}`;
            const lastDate = lastAssigned.get(assignmentKey);
            const daysSince = lastDate ? (start.getTime() - new Date(`${lastDate}T12:00:00Z`).getTime()) / 86400000 + (date.getTime() - start.getTime()) / 86400000 : 36500;
            const baseInterval = occurrenceDays * eligibleCount / targetCount;
            const targetInterval = baseInterval * 100 / Math.max(person.frequency[slot.id] ?? 100, 1);
            const sameDayPenalty = 1 + (assignedToday.get(assignmentKey) ?? 0) * 4;
            return { person, score: (daysSince / Math.max(targetInterval, 1)) / sameDayPenalty };
          }).filter(candidate => !keptIds.includes(candidate.person.id)).sort((a, b) => b.score - a.score).slice(0, remaining).map(candidate => candidate.person);
          assignedIds = [...keptIds, ...selected.map(person => person.id)];
        }
        if (existing && currentIds.length === assignedIds.length && currentIds.every((id, index) => id === assignedIds[index])) continue;
        if (existingSegment && currentIds.length === assignedIds.length && currentIds.every((id, index) => id === assignedIds[index])) continue;
        if (service && existingService) {
          const segment: EventSegment = { id: existingSegment?.id ?? `seg-${dateString}-${slot.id}`, title: existingSegment?.title ?? slot.name, time: existingSegment?.time ?? slot.time, slotId: slot.id, personIds: assignedIds, staffing };
          const updatedSegments = (existingService.segments ?? []).map(item => item.slotId === slot.id ? segment : item).concat(existingSegment ? [] : [segment]);
          const updatedService: ScheduledEvent = { ...existingService, segments: updatedSegments, personIds: [...new Set(updatedSegments.flatMap(item => item.personIds))] };
          const serviceIndex = candidates.findIndex(item => item.id === updatedService.id);
          if (serviceIndex >= 0) candidates[serviceIndex] = updatedService;
          generated.push(updatedService);
          assignedIds.filter(personId => !currentIds.includes(personId)).forEach(personId => {
            const assignmentKey = `${slot.teamId}:${personId}`;
            assignedToday.set(assignmentKey, (assignedToday.get(assignmentKey) ?? 0) + 1);
            lastAssigned.set(assignmentKey, dateString);
          });
          continue;
        }
        const updated: ScheduledEvent = existing
          ? { ...existing, personIds: assignedIds }
          : { id: `g-${dateString}-${slot.id}`, title: slot.name, date: dateString, time: slot.time, personIds: assignedIds, slotId: slot.id };
        generated.push(updated);
        if (existing) {
          const index = candidates.findIndex(item => item.id === existing.id);
          candidates[index] = updated;
        } else candidates.push(updated);
        assignedIds.filter(personId => !currentIds.includes(personId)).forEach(personId => {
          const assignmentKey = `${slot.teamId}:${personId}`;
          assignedToday.set(assignmentKey, (assignedToday.get(assignmentKey) ?? 0) + 1);
          lastAssigned.set(assignmentKey, dateString);
        });
      }
    }
    setEvents(candidates);
    setModal(null);
    setSection('Schedule');
    notify(generated.length ? `${generated.length} event${generated.length === 1 ? '' : 's'} added to the schedule.` : 'No open event slots in that date range.');
  }

  function addOneOff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = `one-${Date.now()}`;
    if (!oneOff.teamId || !workspaceTeams.some(team => team.id === oneOff.teamId)) {
      notify('Choose a team for this event.');
      return;
    }
    const available = teamPeople.filter(person => person.active && person.teams.includes(oneOff.teamId) && !person.blackouts.includes(oneOff.date));
    const currentDayIds = teamEvents.filter(item => item.date === oneOff.date).flatMap(item => eventPersonIds(item));
    const recentAssignments = teamEvents.filter(item => item.date <= oneOff.date).flatMap(item => eventPersonIds(item).map(personId => ({ personId, date: item.date })));
    const count = Math.max(1, Number(oneOff.headcount) || 1);
    const selected = oneOff.staffingMode === 'all' ? available : [...available]
      .map(person => {
        const lastDate = recentAssignments.filter(item => item.personId === person.id).map(item => item.date).sort().at(-1);
        const daysSince = lastDate ? (new Date(`${oneOff.date}T12:00:00Z`).getTime() - new Date(`${lastDate}T12:00:00Z`).getTime()) / 86400000 : 36500;
        const sameDayPenalty = 1 + currentDayIds.filter(personId => personId === person.id).length * 4;
        return { person, score: daysSince / sameDayPenalty };
      }).sort((a, b) => b.score - a.score).slice(0, count).map(candidate => candidate.person);
    const staffing: Staffing = { mode: oneOff.staffingMode === 'all' ? 'all' : 'count', count };
    setEvents(current => [...current, { id, title: oneOff.title.trim(), date: oneOff.date, time: oneOff.time, personIds: selected.map(person => person.id), staffing, teamId: oneOff.teamId, oneOff: true }]);
    setModal(null);
    setOneOff({ title: '', date: '2026-12-20', time: '11:30 AM', staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? '' });
    notify('One-off event added.');
  }

  function addService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const time = formatTimeInputValue(serviceDraft.time);
    if (time === null) {
      notify('Choose a valid service time.');
      return;
    }
    if (serviceDraft.repeatMode === 'weekday' && serviceDraft.weeksOfMonth.length === 0) {
      notify('Choose at least one week for this service.');
      return;
    }
    const service: RecurringService = { ...serviceDraft, id: selectedServiceId ?? `service-type-${Date.now()}`, name: serviceDraft.name.trim(), time };
    setServices(current => selectedServiceId ? current.map(item => item.id === selectedServiceId ? service : item) : [...current, service]);
    setSlots(current => current.map(slot => slot.serviceId === service.id ? { ...slot, day: service.day } : slot));
    setEvents(current => current.map(item => item.serviceId === service.id ? { ...item, title: service.name, time: service.time } : item));
    setModal(null);
    setSelectedServiceId(null);
    setServiceDraft(defaultServiceDraft);
    notify(selectedServiceId ? 'Service updated.' : 'Service created. Add recurring roles to it next.');
  }

  function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentEvent) return;
    if (currentEvent.segments) {
      const segments = eventDraft.segments.map(segment => {
        const role = slots.find(slot => slot.id === segment.slotId);
        return { ...segment, personIds: role ? segment.personIds.filter(personId => people.some(person => person.id === personId && person.teams.includes(role.teamId))) : [] };
      });
      const personIds = [...new Set(segments.flatMap(segment => segment.personIds))];
      setEvents(current => current.map(item => item.id === currentEvent.id ? { ...item, title: eventDraft.title.trim(), segments, personIds } : item));
      setModal(null);
      setSelectedEvent(null);
      notify('Service updated.');
      return;
    }
    const role = slots.find(slot => slot.id === currentEvent.slotId);
    const usesDefault = Boolean(role && eventDraft.useRoleDefault);
    const staffing: Staffing | undefined = currentEvent.oneOff || !eventDraft.useRoleDefault
      ? { mode: eventDraft.staffingMode === 'all' ? 'all' : 'count', count: Math.max(1, Number(eventDraft.headcount) || 1) }
      : undefined;
    const targetStaffing = usesDefault && role ? role.staffing : staffing;
    const teamId = currentEvent.oneOff ? eventDraft.teamId : role?.teamId;
    const eligiblePeople = teamPeople.filter(person => person.active && teamId && person.teams.includes(teamId) && (!role || currentEvent.oneOff || person.slots.includes(role.id)) && !person.blackouts.includes(currentEvent.date));
    const personIds = targetStaffing?.mode === 'all'
      ? eligiblePeople.map(person => person.id)
      : eventDraft.personIds.filter(personId => eligiblePeople.some(person => person.id === personId));
    setEvents(current => current.map(item => item.id === currentEvent.id ? { ...item, title: eventDraft.title.trim(), teamId: currentEvent.oneOff ? teamId : item.teamId, personIds, staffing } : item));
    setModal(null);
    setSelectedEvent(null);
    notify('Event updated.');
  }

  function addSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const time = formatTimeInputValue(slotDraft.time);
    if (time === null) {
      notify('Choose a valid role time.');
      return;
    }
    const parentService = services.find(service => service.id === slotDraft.serviceId);
    if (!parentService) {
      notify('Create or choose a recurring service first.');
      return;
    }
    if (parentService.repeatMode === 'weekday' && !slotDraft.weeksOfMonth.some(week => parentService.weeksOfMonth.includes(week))) {
      notify('Choose at least one week when this service occurs.');
      return;
    }
    const staffing: Staffing = { mode: slotDraft.staffingMode === 'all' ? 'all' : 'count', count: Math.max(1, Number(slotDraft.headcount) || 1) };
    if (selectedSlotId) {
      const updatedSlots = slots.map(slot => slot.id === selectedSlotId ? { ...slot, name: slotDraft.name.trim(), serviceId: parentService.id, day: parentService.day, time, firstOnly: slotDraft.weeksOfMonth.length === 1 && slotDraft.weeksOfMonth[0] === 1, repeatMode: 'weekday' as const, weeksOfMonth: parentService.repeatMode === 'weekday' ? slotDraft.weeksOfMonth.filter(week => parentService.weeksOfMonth.includes(week)) : [1, 2, 3, 4, 5], dayOfMonth: 1, staffing, teamId: slotDraft.teamId } : slot);
      setSlots(updatedSlots);
      setEvents(current => enforceTeamAssignments(current, people, updatedSlots, workspaceTeams[0]?.id ?? ''));
    } else {
      const id = `slot-${Date.now()}`;
      setSlots(current => [...current, { id, name: slotDraft.name.trim(), serviceId: parentService.id, day: parentService.day, time, firstOnly: slotDraft.weeksOfMonth.length === 1 && slotDraft.weeksOfMonth[0] === 1, repeatMode: 'weekday', weeksOfMonth: parentService.repeatMode === 'weekday' ? slotDraft.weeksOfMonth.filter(week => parentService.weeksOfMonth.includes(week)) : [1, 2, 3, 4, 5], dayOfMonth: 1, color: workspaceTeams.find(team => team.id === slotDraft.teamId)?.color ?? currentTeam.color, teamId: slotDraft.teamId, staffing }]);
    }
    setModal(null);
    setSelectedSlotId(null);
    setSlotDraft({ name: '', serviceId: services[0]?.id ?? '', day: String(services[0]?.day ?? 0), time: '09:00', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? 'welcome' });
    notify(selectedSlotId ? 'Recurring role updated.' : 'Recurring role created.');
  }

  function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = teamDraft.trim();
    if (!name) return;
    const id = `team-${Date.now()}`;
    const colors = ['#688573', '#c17d58', '#8682a1', '#68899a', '#b47b83'];
    const created = { id, name, shortName: name.split(/\s+/)[0].slice(0, 12), color: colors[workspaceTeams.length % colors.length] };
    setWorkspaceTeams(current => [...current, created]);
    setTeamDraft('');
    setModal(null);
    setSection('Overview');
    notify(`${name} created.`);
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profileDraft) return;
    const updatedPerson = { ...profileDraft, slots: profileDraft.slots.filter(slotId => {
      const slot = slots.find(item => item.id === slotId);
      return Boolean(slot && profileDraft.teams.includes(slot.teamId));
    }) };
    setPeople(current => current.map(person => person.id === updatedPerson.id ? updatedPerson : person));
    setEvents(current => current.map(item => {
      if (item.segments) {
        const segments = item.segments.map(segment => {
          const slot = slots.find(candidate => candidate.id === segment.slotId);
          return slot && !updatedPerson.teams.includes(slot.teamId) ? { ...segment, personIds: segment.personIds.filter(id => id !== updatedPerson.id) } : segment;
        });
        return { ...item, segments, personIds: [...new Set(segments.flatMap(segment => segment.personIds))] };
      }
      const role = slots.find(slot => slot.id === item.slotId);
      const teamId = item.oneOff ? item.teamId ?? role?.teamId : role?.teamId ?? item.teamId;
      return teamId && !updatedPerson.teams.includes(teamId) ? { ...item, personIds: item.personIds.filter(id => id !== updatedPerson.id) } : item;
    }));
    setModal(null);
    notify('Preferences saved.');
  }

  function approveAccount(id: string) {
    setApprovals(current => current.filter(account => account.id !== id));
    notify('Account approved. They can now sign in.');
  }

  function openProfile(person: Person) {
    setProfileDraft({ ...person });
    setBlackoutRange({ start: '', end: '' });
    setModal('profile');
  }

  function openEvent(event: ScheduledEvent) {
    setSelectedEvent(event.id);
    const role = slots.find(item => item.id === event.slotId);
    const staffing = eventStaffing(event, role);
    const assignedPerson = people.find(person => event.personIds.includes(person.id));
    setEventDraft({ title: event.title, personIds: [...event.personIds], staffingMode: staffing.mode, headcount: staffing.count, useRoleDefault: Boolean(role && !event.staffing), teamId: event.teamId ?? role?.teamId ?? assignedPerson?.teams[0] ?? workspaceTeams[0]?.id ?? '', segments: event.segments?.map(segment => ({ ...segment, personIds: [...segment.personIds] })) ?? [] });
    setModal('event');
  }

  function openService(service?: RecurringService) {
    setSelectedServiceId(service?.id ?? null);
    setServiceDraft(service ? { name: service.name, day: service.day, time: toTimeInputValue(service.time), repeatMode: service.repeatMode, weeksOfMonth: [...service.weeksOfMonth], dayOfMonth: service.dayOfMonth } : defaultServiceDraft);
    setModal('service');
  }

  function openSlot(slot?: Slot, parentServiceId?: string) {
    if (!services.length) {
      openService();
      return;
    }
    const serviceId = slot?.serviceId ?? parentServiceId ?? services[0].id;
    const parentService = services.find(service => service.id === serviceId);
    setSelectedSlotId(slot?.id ?? null);
    setSlotDraft(slot ? { name: slot.name, serviceId, day: String(parentService?.day ?? slot.day), time: toTimeInputValue(slot.time), repeatMode: 'weekday', weeksOfMonth: slot.weeksOfMonth ?? (slot.firstOnly ? [1] : parentService?.weeksOfMonth ?? [1, 2, 3, 4, 5]), dayOfMonth: 1, staffingMode: slot.staffing.mode, headcount: slot.staffing.count, teamId: slot.teamId } : { name: '', serviceId, day: String(parentService?.day ?? 0), time: '09:00', repeatMode: 'weekday', weeksOfMonth: parentService?.repeatMode === 'weekday' ? [...parentService.weeksOfMonth] : [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? 'welcome' });
    setModal('slot');
  }

  return (
    <main className="workspace flex min-h-screen">
      <aside className="sidebar">
        <a className="brand" href="#home" onClick={event => { event.preventDefault(); setSection('Overview'); }}>
          <span className="brand-mark"><Icon name="people" /></span>
          <span>gather<span className="brand-dot">.</span><small>team scheduling</small></span>
        </a>
        <div className="nav-label">WORKSPACE</div>
        <nav className="primary-nav workspace-nav" aria-label="Main navigation">
          {workspaceNavigation.map(({ section: item, icon }) => (
            <button
              key={item}
              className="nav-item"
              aria-label={item}
              aria-current={section === item ? 'page' : undefined}
              onClick={() => { setSection(item); document.scrollingElement?.scrollTo(0, 0); }}
            >
              <Icon name={icon} />
              <span className="nav-text">{item}</span>
              {item === 'Schedule' && <span className="nav-count">{nextEvents.length}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-label admin-label">ADMIN</div>
        <nav className="primary-nav" aria-label="Admin navigation">
          <button className="nav-item" aria-label="Account approvals" aria-current={section === 'Approvals' ? 'page' : undefined} onClick={() => setSection('Approvals')}><Icon name="check" /><span className="nav-text">Account approvals</span>{approvals.length > 0 && <span className="approval-count">{approvals.length}</span>}</button>
          <button className="nav-item" aria-label="Settings" onClick={() => notify('Workspace settings are coming next.')}><Icon name="settings" /><span className="nav-text">Settings</span></button>
        </nav>
        <div className="mt-auto"><div className="help-card"><span className="help-icon">✳</span><strong>Need a hand?</strong><p>Learn how to get your team started.</p><button onClick={() => notify('Help center coming soon.')}>Visit help center <Icon name="arrow" /></button></div><button className="account-button" onClick={() => notify('Signed in as Jordan Rivera · Admin')}><span className="user-avatar">JR</span><span><strong>Jordan Rivera</strong><small>Administrator</small></span><span className="more">•••</span></button></div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="topbar"><div className="mobile-brand"><span className="brand-mark"><Icon name="people" /></span> gather<span className="brand-dot">.</span></div><div className="breadcrumb">{currentTeam.name} <span>/</span> <strong>{section}</strong></div><div className="ml-auto flex items-center gap-5 compact:gap-3"><span className="saved-label"><i /> Saved just now</span><button className="icon-button" aria-label="Notifications" onClick={() => setSection('Approvals')}>♧{approvals.length > 0 && <i />}</button><button className="top-avatar" onClick={() => notify('Signed in as Jordan Rivera · Admin')}>JR</button></div></header>
        <div className="mx-auto w-[min(1160px,calc(100%-88px))] flex-1 pt-[22px] pb-11 reduced:w-[calc(100%-60px)] narrow:w-[calc(100%-44px)] compact:w-[calc(100%-32px)] compact:pt-[15px]">
          <div className="preview-banner"><span className="preview-spark">✦</span><span><strong>Workspace preview</strong> · Changes are saved in this browser.</span><button onClick={() => { localStorage.clear(); window.location.reload(); }}>Reset demo</button></div>

          {section === 'Overview' && <>
            <div className="page-heading"><div><div className="eyebrow">MONDAY, DECEMBER 14, 2026</div><h1>Good morning, Jordan <span>✦</span></h1><p>Here’s what’s happening across your teams.</p></div><button className="button primary" onClick={() => setModal('generate')}><Icon name="calendar" /> Generate schedule</button></div>
            <div className="grid grid-cols-[repeat(3,1fr)] gap-[15px] compact:grid-cols-1 compact:gap-[9px]">
              <div className="stat-card"><div className="stat-top"><span>Active people</span><span className="stat-icon green"><Icon name="people" /></span></div><div className="stat-value">{teamPeople.filter(person => person.active).length}<small> people</small></div><div className="stat-foot"><span className="tiny-avatars">{teamPeople.slice(0, 4).map(person => <Avatar key={person.id} person={person} size="small" />)}</span><span>Ready to be scheduled</span></div></div>
              <div className="stat-card"><div className="stat-top"><span>Upcoming events</span><span className="stat-icon peach"><Icon name="calendar" /></span></div><div className="stat-value">{nextEvents.length}<small> this month</small></div><div className="stat-foot"><span className="stat-note">Next up</span><strong>{nextEvents[0] ? dateLabel(nextEvents[0].date, { month: 'short', day: 'numeric' }) : '—'}</strong></div></div>
              <div className="stat-card"><div className="stat-top"><span>Pending approvals</span><span className="stat-icon lavender"><Icon name="check" /></span></div><div className="stat-value">{approvals.length}<small> {approvals.length === 1 ? 'request' : 'requests'}</small></div><div className="stat-foot"><button className="inline-link" onClick={() => setSection('Approvals')}>Review requests <Icon name="arrow" /></button></div></div>
            </div>
            <div className="mt-[15px] grid grid-cols-[minmax(0,1.5fr)_minmax(280px,.85fr)] gap-[15px] reduced:grid-cols-[minmax(0,1.3fr)_minmax(250px,.9fr)] narrow:grid-cols-[minmax(0,1.15fr)_minmax(220px,.85fr)] compact:mt-2.5 compact:grid-cols-1 compact:gap-2.5">
              <section className="panel schedule-panel"><div className="flex items-center justify-between gap-4"><div><div className="panel-kicker">UP NEXT</div><h2>Upcoming schedule</h2></div><button className="text-button" onClick={() => setSection('Schedule')}>View schedule <Icon name="arrow" /></button></div>
                {nextEvents.slice(0, 5).map(event => <EventRow key={event.id} event={event} people={people.filter(person => eventPersonIds(event).includes(person.id))} slot={teamSlots.find(item => item.id === event.slotId)} onClick={() => openEvent(event)} />)}
                {nextEvents.length === 0 && <div className="empty-state">No events scheduled yet. Generate your first schedule to get started.</div>}
                <button className="panel-footer-button" onClick={() => setModal('generate')}>Generate a new schedule <Icon name="arrow" /></button>
              </section>
              <section className="panel mini-calendar"><div className="flex items-center justify-between gap-4"><div><div className="panel-kicker">YOUR MONTH</div><h2>{titleMonth}</h2></div><div className="month-controls flex gap-1"><button onClick={() => setMonthOffset(value => value - 1)} aria-label="Previous month">‹</button><button onClick={() => setMonthOffset(value => value + 1)} aria-label="Next month">›</button></div></div>
                <div className="grid grid-cols-[repeat(7,1fr)] text-center mt-[19px] text-[8px] font-bold text-[#a4ada6]">{weekdays.map(day => <span key={day}>{day}</span>)}</div><div className="grid grid-cols-[repeat(7,1fr)] text-center dates-grid mt-[9px] gap-y-1">{Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}{calendarDays.map(day => { const dayString = `${calendarDate.getUTCFullYear()}-${String(calendarDate.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; const hasEvent = teamEvents.some(event => event.date === dayString); return <button key={day} className={`${dayString === today ? 'today' : ''} ${hasEvent ? 'has-event' : ''}`} onClick={() => { setSection('Schedule'); }}>{day}{hasEvent && <i />}</button>; })}</div>
                <div className="calendar-legend"><span><i className="size-[5px] rounded-full bg-[#c28b69]" /> Event scheduled</span><button onClick={() => setSection('Schedule')}>Open calendar <Icon name="arrow" /></button></div>
              </section>
            </div>
            <div className="mt-[15px] grid grid-cols-[minmax(0,1.4fr)_minmax(270px,.9fr)] gap-[15px] narrow:grid-cols-1 compact:mt-2.5 compact:gap-2.5">
              <section className="panel team-panel">
                <div className="flex items-center justify-between gap-4">
                  <div><div className="panel-kicker">PEOPLE ACROSS TEAMS</div><h2>{currentTeam.name}</h2></div>
                  <button className="text-button" onClick={() => setSection('People')}>Manage people <Icon name="arrow" /></button>
                </div>
                <div className="mt-2 divide-y divide-line">
                  {teamPeople.slice(0, 4).map(person => (
                    <div className="team-member" key={person.id}>
                      <button type="button" className="person-profile-link" onClick={() => openProfile(person)}>
                        <Avatar person={person} /> <span className="min-w-0 wrap-anywhere">{person.name}</span>
                      </button>
                      <PersonEventBadges person={person} slots={slots} />
                    </div>
                  ))}
                </div>
              </section>
              <section className="tip-card"><span className="tip-orbit">✳</span><div className="panel-kicker">A LITTLE NUDGE</div><h2>Keep the rotation feeling fair.</h2><p>Frequency is a preference. When availability gets tight, the schedule can still fill open roles first.</p><button onClick={() => setSection('Services')}>Review role preferences <Icon name="arrow" /></button><div className="tip-decoration">✳</div></section>
            </div>
          </>}

          {section === 'Schedule' && <><div className="page-heading"><div><div className="eyebrow">ACROSS YOUR TEAMS</div><h1>Schedule</h1><p>View services and events with assignments from every team.</p></div><div className="heading-actions flex gap-2 compact:w-full"><TeamFilter value={scheduleTeamFilter} teams={workspaceTeams} label="Filter schedule by team" onChange={setScheduleTeamFilter} /><button className="button secondary" onClick={() => { setOneOff({ title: '', date: '2026-12-20', time: '11:30 AM', staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? '' }); setModal('oneoff'); }}><Icon name="plus" /> Add one-off event</button><button className="button primary" onClick={() => setModal('generate')}><Icon name="calendar" /> Generate schedule</button></div></div><section className="panel schedule-full"><div className="flex items-center justify-between gap-4"><div><div className="panel-kicker">UPCOMING</div><h2>{scheduleEvents.length} scheduled events</h2></div><span className="soft-pill">Changes save automatically</span></div>{scheduleEvents.map(event => <EventRow key={event.id} event={event} people={people.filter(person => eventPersonIds(event).includes(person.id))} slot={teamSlots.find(item => item.id === event.slotId)} onClick={() => openEvent(event)} />)}{scheduleEvents.length === 0 && <div className="empty-state">Your schedule is clear. Generate a schedule or add an individual event.</div>}</section></>}

          {section === 'Teams' && <><div className="page-heading"><div><div className="eyebrow">FILTERS FOR PEOPLE AND ROLES</div><h1>Teams</h1><p>Teams are tags for grouping people and recurring roles. Everyone stays in one shared directory and schedule.</p></div><button className="button primary" onClick={() => { setTeamDraft(''); setModal('team'); }}><Icon name="plus" /> Add a team tag</button></div><div className="grid grid-cols-[repeat(3,1fr)] gap-3.5 compact:grid-cols-1 compact:gap-2.5">{workspaceTeams.map(team => { const roleCount = slots.filter(slot => slot.teamId === team.id).length; const peopleCount = people.filter(person => person.teams.includes(team.id)).length; return <article className="panel slot-card workspace-team-card" key={team.id}><div className="mb-5 flex items-start justify-between"><span className="slot-glyph" style={{ background: `${team.color}20`, color: team.color }}><Icon name="people" /></span><button className="button secondary small-button" onClick={() => { setPeopleTeamFilter(team.id); setSection('People'); }}>Filter by tag <Icon name="arrow" /></button></div><div className="panel-kicker">TEAM TAG</div><h2>{team.name}</h2><p>Used to filter the shared schedule and directory</p><div className="mt-[18px] mb-3 h-px bg-[#f0f2ef]" /><div className="flex justify-between text-[9px] text-[#8b978e]"><span>{peopleCount} people</span><span>{roleCount} recurring roles</span></div></article>; })}</div></>}

          {section === 'People' && <PeopleDirectory people={directoryPeople} teams={workspaceTeams} slots={slots} filterTeamId={peopleTeamFilter} onFilterTeam={setPeopleTeamFilter} onInvite={() => notify('Self-signup is part of account setup. New signups will appear here for approval.')} onEdit={openProfile} />}

          {section === 'Services' && <>
            <div className="page-heading"><div><div className="eyebrow">SERVICES AND ROLES</div><h1>Services</h1><p>Set up a recurring service first, then add roles within it so people can choose the times they’re available.</p></div><div className="heading-actions flex gap-2 compact:w-full"><TeamFilter value={rolesTeamFilter} teams={workspaceTeams} label="Filter service roles by team" onChange={setRolesTeamFilter} /><button className="button primary" onClick={() => openService()}><Icon name="plus" /> Add service</button></div></div>
            {orderedServices.map(service => <RecurringServiceGroup key={service.id} service={service} roles={visibleRoles.filter(slot => slot.serviceId === service.id)} teams={workspaceTeams} events={teamEvents} onEditService={() => openService(service)} onAddRole={() => openSlot(undefined, service.id)} onEditRole={slot => openSlot(slot)} />)}
            <section className="note-panel"><span className="note-icon">✳</span><p><strong>Frequency applies to fixed headcounts</strong><br />For roles with a set number of people, percentages guide the interval between assignments. Roles set to All assign everyone who opted into that service and is available.</p></section>
          </>}

          {section === 'Approvals' && <><div className="page-heading"><div><div className="eyebrow">KEEPING YOUR SPACE PRIVATE</div><h1>Account approvals</h1><p>Review new accounts before they can join the workspace.</p></div></div><section className="panel approvals-panel"><div className="directory-toolbar"><div><div className="panel-kicker">WAITING FOR REVIEW</div><h2>{approvals.length} pending {approvals.length === 1 ? 'request' : 'requests'}</h2></div><span className="approval-shield">⌑</span></div>{approvals.map(account => <div className="approval-row" key={account.id}><span className="avatar approval-avatar">{account.name.split(' ').map(part => part[0]).join('')}</span><span className="member-copy flex min-w-0 flex-1 flex-col gap-1"><strong>{account.name}</strong><small>{account.email} · Requested {account.requested.toLowerCase()}</small></span><button className="button secondary small-button" onClick={() => { setApprovals(current => current.filter(item => item.id !== account.id)); notify('Signup declined.'); }}>Decline</button><button className="button primary small-button" onClick={() => approveAccount(account.id)}><Icon name="check" /> Approve</button></div>)}{approvals.length === 0 && <div className="empty-state">You’re all caught up. New signups will appear here for admin review.</div>}</section><div className="approval-info"><span>i</span><p>Approved people can sign in, choose the recurring roles they’re open to, set how often they want to serve, and add unavailable dates.</p></div></>}
        </div>
        <footer className="app-footer"><span>gather<span className="brand-dot">.</span></span><span>Made for teams that serve together.</span></footer>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setModal(null); setSelectedEvent(null); } }}><section className="modal-card" role="dialog" aria-modal="true">
        <button className="modal-close" aria-label="Close" onClick={() => { setModal(null); setSelectedEvent(null); }}><Icon name="close" /></button>
        {modal === 'generate' && <><div className="modal-icon mint"><Icon name="calendar" /></div><div className="panel-kicker">MAKE A NEW ROTATION</div><h2>Generate schedule</h2><p className="modal-intro">Fill open dates for recurring roles across all teams. You can review and adjust assignments after.</p><form onSubmit={generateSchedule} className="modal-form"><label>Start date<input required type="date" value={rangeStart} onChange={event => setRangeStart(event.target.value)} /></label><label>End date<input required type="date" value={rangeEnd} onChange={event => setRangeEnd(event.target.value)} /></label><div className="form-note">{teamSlots.length} recurring roles · {teamPeople.filter(person => person.active).length} active people</div><button className="button primary modal-submit" type="submit">Generate schedule <Icon name="arrow" /></button></form></>}
        {modal === 'service' && <ServiceSetupForm draft={serviceDraft} onChange={setServiceDraft} onSubmit={addService} />}
        {modal === 'oneoff' && <><div className="modal-icon peach"><Icon name="plus" /></div><div className="panel-kicker">ADD SOMETHING EXTRA</div><h2>One-off event</h2><p className="modal-intro">Choose a team for the event. Only people in that team can be assigned.</p><form onSubmit={addOneOff} className="modal-form"><label>Event or role name<input required autoFocus placeholder="e.g. Holiday meal setup" value={oneOff.title} onChange={event => setOneOff({ ...oneOff, title: event.target.value })} /></label><label>Team<select required value={oneOff.teamId} onChange={event => setOneOff({ ...oneOff, teamId: event.target.value })}>{workspaceTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label><div className="form-row"><label>Date<input required type="date" value={oneOff.date} onChange={event => setOneOff({ ...oneOff, date: event.target.value })} /></label><label>Time<input required value={oneOff.time} onChange={event => setOneOff({ ...oneOff, time: event.target.value })} /></label></div><label>Staffing<select value={oneOff.staffingMode} onChange={event => setOneOff({ ...oneOff, staffingMode: event.target.value })}><option value="count">Set a number</option><option value="all">All available people</option></select></label>{oneOff.staffingMode === 'count' && <label>Number of people<input min="1" max={Math.max(teamPeople.filter(person => person.teams.includes(oneOff.teamId)).length, 1)} type="number" value={oneOff.headcount} onChange={event => setOneOff({ ...oneOff, headcount: Number(event.target.value) })} /></label>}<div className="form-note">{teamPeople.filter(person => person.active && person.teams.includes(oneOff.teamId)).length} active people in this team · unavailable people won’t be assigned</div><button className="button primary modal-submit" type="submit">Add event <Icon name="arrow" /></button></form></>}
        {modal === 'event' && currentEvent?.segments ? <ServiceEditor event={currentEvent} title={eventDraft.title} segments={eventDraft.segments} people={people} slots={slots} teams={workspaceTeams} onTitleChange={title => setEventDraft({ ...eventDraft, title })} onSegmentsChange={segments => setEventDraft({ ...eventDraft, segments })} onSubmit={saveEvent} /> : modal === 'event' && currentEvent && <><div className="modal-icon mint"><Icon name="edit" /></div><div className="panel-kicker">{dateLabel(currentEvent.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div><h2>Edit assignment</h2><p className="modal-intro">Rename it or update who’s assigned. You can leave the event unassigned.</p><form onSubmit={saveEvent} className="modal-form"><label>Event or role name<input required value={eventDraft.title} onChange={event => setEventDraft({ ...eventDraft, title: event.target.value })} /></label>{currentEvent.oneOff && <label>Team<select required value={eventDraft.teamId} onChange={change => setEventDraft({ ...eventDraft, teamId: change.target.value })}>{workspaceTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}{!currentEvent.oneOff && <label>Staffing for this date<select value={eventDraft.useRoleDefault ? 'default' : eventDraft.staffingMode} onChange={change => setEventDraft({ ...eventDraft, useRoleDefault: change.target.value === 'default', staffingMode: change.target.value === 'all' ? 'all' : 'count', headcount: change.target.value === 'default' ? currentEventDefaultStaffing.count : eventDraft.headcount })}><option value="default">Use role default</option><option value="count">Override: set a number</option><option value="all">Override: all available</option></select></label>}{effectiveEventMode === 'all' ? <div className="form-note">All opted-in people from this team who are available will be assigned. Frequency preferences don’t apply.</div> : <fieldset className="slot-fieldset"><legend>People assigned</legend>{teamPeople.filter(person => person.active && (currentEvent.oneOff ? person.teams.includes(eventDraft.teamId) : Boolean(currentEvent.slotId && person.slots.includes(currentEvent.slotId) && person.teams.includes(slots.find(slot => slot.id === currentEvent.slotId)?.teamId ?? '')))).map(person => <label key={person.id} className="check-label"><input type="checkbox" checked={eventDraft.personIds.includes(person.id)} onChange={change => setEventDraft({ ...eventDraft, personIds: change.target.checked ? [...eventDraft.personIds, person.id] : eventDraft.personIds.filter(id => id !== person.id) })} /> {person.name}</label>)}</fieldset>}<div className="form-note">{currentEvent.time}{currentEvent.oneOff ? ' · One-off event' : ' · Recurring role'}</div><button className="button primary modal-submit" type="submit">Save changes <Icon name="check" /></button></form></>}
        {modal === 'slot' && <>
          <div className="modal-icon lavender"><Icon name="people" /></div>
          <div className="panel-kicker">RECURRING SCHEDULES</div>
          <h2>{selectedSlotId ? 'Edit recurring role' : 'New recurring role'}</h2>
          <p className="modal-intro">Choose when this role recurs, then set the usual number of people or assign everyone who opted in.</p>
          <form onSubmit={addSlot} className="modal-form">
            <label>Service<select required value={slotDraft.serviceId} onChange={event => { const service = services.find(item => item.id === event.target.value); setSlotDraft({ ...slotDraft, serviceId: event.target.value, day: String(service?.day ?? 0), weeksOfMonth: service?.repeatMode === 'weekday' ? [...service.weeksOfMonth] : [1, 2, 3, 4, 5] }); }}>{orderedServices.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
            <label>Role name<input required autoFocus placeholder="e.g. Congregational singing" value={slotDraft.name} onChange={event => setSlotDraft({ ...slotDraft, name: event.target.value })} /></label>
            <label>Team tag<select value={slotDraft.teamId} onChange={event => setSlotDraft({ ...slotDraft, teamId: event.target.value })}>{workspaceTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
            <label>Role time<input type="time" required value={slotDraft.time} onChange={event => setSlotDraft({ ...slotDraft, time: event.target.value })} /></label>
            {selectedRoleService?.repeatMode === 'weekday' ? <fieldset className="slot-fieldset"><legend>Include this role on service weeks</legend><div className="slot-chips flex max-w-[230px] flex-wrap gap-1">{roleWeekChoices.map(week => <label className="check-label" key={week}><input type="checkbox" checked={slotDraft.weeksOfMonth.includes(week)} onChange={change => setSlotDraft({ ...slotDraft, weeksOfMonth: change.target.checked ? [...slotDraft.weeksOfMonth, week].sort() : slotDraft.weeksOfMonth.filter(value => value !== week) })} /> {['1st', '2nd', '3rd', '4th', '5th'][week - 1]}</label>)}</div><small className="field-hint">Uncheck weeks when this role shouldn’t be included, such as Orchestra weeks.</small></fieldset> : <div className="form-note">This role follows the service’s monthly date.</div>}
            <label>Staffing<select value={slotDraft.staffingMode} onChange={event => setSlotDraft({ ...slotDraft, staffingMode: event.target.value })}><option value="count">Set a number</option><option value="all">All available people</option></select></label>
            {slotDraft.staffingMode === 'count' ? <label>Number of people per event<input min="1" max={Math.max(teamPeople.length, 1)} type="number" value={slotDraft.headcount} onChange={event => setSlotDraft({ ...slotDraft, headcount: Number(event.target.value) })} /></label> : <div className="form-note">Everyone who opts into this role and has no blackout will be assigned. Percentages won’t be used.</div>}
            <button className="button primary modal-submit" type="submit">{selectedSlotId ? 'Save role' : 'Create role'} <Icon name="arrow" /></button>
          </form>
        </>}
        {modal === 'team' && <><div className="modal-icon mint"><Icon name="people" /></div><div className="panel-kicker">GROW YOUR COMMUNITY</div><h2>Add a team tag</h2><p className="modal-intro">Create a tag that you can use to group people and recurring roles in the shared workspace.</p><form onSubmit={addTeam} className="modal-form"><label>Team name<input required autoFocus placeholder="e.g. Greeters" value={teamDraft} onChange={event => setTeamDraft(event.target.value)} /></label><div className="form-note">People can have multiple tags. All teams still share one directory and calendar.</div><button className="button primary modal-submit" type="submit">Create tag <Icon name="arrow" /></button></form></>}
        {modal === 'profile' && profileDraft && <><div className="modal-icon mint"><Avatar person={profileDraft} /></div><div className="panel-kicker">ROLE PREFERENCES</div><h2>{profileDraft.name}</h2><p className="modal-intro">Choose roles separately for each service, set how often they want to serve, and add unavailable date ranges.</p><form onSubmit={saveProfile} className="modal-form"><fieldset className="slot-fieldset"><legend>Teams</legend>{workspaceTeams.map(team => <label className="check-label" key={team.id}><input type="checkbox" checked={profileDraft.teams.includes(team.id)} onChange={event => setProfileDraft({ ...profileDraft, teams: event.target.checked ? [...profileDraft.teams, team.id] : profileDraft.teams.filter(id => id !== team.id) })} /> {team.name}</label>)}</fieldset><fieldset className="slot-fieldset"><legend>Open to these roles</legend>{slots.filter(slot => profileDraft.teams.includes(slot.teamId)).map(slot => <div className="grid grid-cols-[minmax(120px,1fr)_minmax(110px,.8fr)] items-center gap-2.5" key={slot.id}><label className="check-label"><input type="checkbox" checked={profileDraft.slots.includes(slot.id)} onChange={event => setProfileDraft({ ...profileDraft, slots: event.target.checked ? [...profileDraft.slots, slot.id] : profileDraft.slots.filter(id => id !== slot.id), frequency: { ...profileDraft.frequency, [slot.id]: profileDraft.frequency[slot.id] ?? 100 } })} /> {slot.name} <small>{services.find(service => service.id === slot.serviceId)?.name}</small></label>{slot.staffing.mode === 'all' ? <span className="text-right text-[8px] text-[#8b978e]">All eligible people are assigned</span> : profileDraft.slots.includes(slot.id) && <label className="preference-frequency"><span>{profileDraft.frequency[slot.id] ?? 100}%</span><input aria-label={`${slot.name} frequency`} type="range" min="0" max="150" step="5" value={profileDraft.frequency[slot.id] ?? 100} onChange={event => setProfileDraft({ ...profileDraft, frequency: { ...profileDraft.frequency, [slot.id]: Number(event.target.value) } })} /></label>}</div>)}</fieldset><div className="field-label">Unavailable date range</div><div className="form-row"><label>From<input type="date" value={blackoutRange.start} onChange={event => setBlackoutRange({ ...blackoutRange, start: event.target.value })} /></label><label>Through<input type="date" value={blackoutRange.end} onChange={event => setBlackoutRange({ ...blackoutRange, end: event.target.value })} /></label></div><button type="button" className="button secondary add-blackout" onClick={() => { if (!blackoutRange.start || !blackoutRange.end || blackoutRange.end < blackoutRange.start) { notify('Choose a valid unavailable date range.'); return; } const days: string[] = []; const cursor = new Date(`${blackoutRange.start}T12:00:00Z`); const end = new Date(`${blackoutRange.end}T12:00:00Z`); while (cursor <= end) { days.push(cursor.toISOString().slice(0, 10)); cursor.setUTCDate(cursor.getUTCDate() + 1); } setProfileDraft({ ...profileDraft, blackouts: Array.from(new Set([...profileDraft.blackouts, ...days])).sort() }); setBlackoutRange({ start: '', end: '' }); }}>Add unavailable range</button>{profileDraft.blackouts.length > 0 && <div className="blackout-list -mt-1.5 flex flex-wrap gap-[5px]">{profileDraft.blackouts.map(date => <button type="button" key={date} onClick={() => setProfileDraft({ ...profileDraft, blackouts: profileDraft.blackouts.filter(value => value !== date) })}>{dateLabel(date)} <span>×</span></button>)}</div>}<small className="field-hint">100% is the standard rotation. Lower values mean fewer assignments.</small><button className="button primary modal-submit" type="submit">Save preferences <Icon name="check" /></button></form></>}
      </section></div>}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </main>
  );
}

function EventRow({ event, people, slot, onClick }: { event: ScheduledEvent; people: Person[]; slot?: Slot; onClick: () => void }) {
  const staffing = eventStaffing(event, slot);
  const assigned = people.length === 0 ? 'Unassigned' : people.length === 1 ? people[0].name : `${people.length} assigned`;
  const details = event.segments ? `${event.segments.length} segments · ${people.length} people assigned` : `${event.time} · ${staffing.mode === 'all' ? 'All available' : `${staffing.count} needed`}${event.oneOff ? ' · One-off' : ''}`;
  return <button className={`event-row ${event.segments ? 'service-event-row' : ''}`} onClick={onClick}><div className="event-date flex w-[31px] flex-none flex-col items-center gap-0.5"><strong>{dateLabel(event.date, { day: '2-digit' })}</strong><small>{dateLabel(event.date, { month: 'short' }).toUpperCase()}</small></div><span className="h-[29px] w-[3px] flex-none rounded-sm" style={{ background: slot?.color ?? '#b88361' }} /><span className="event-info flex min-w-0 flex-1 flex-col gap-1"><strong>{event.title}</strong><small>{details}</small></span><span className="assigned-person assigned-group">{people.slice(0, 3).map(person => <Avatar key={person.id} person={person} size="small" />)}<span>{assigned}</span></span><span className="event-open"><Icon name="arrow" /></span></button>;
}

function ServiceEditor({ event, title, segments, people, slots, teams, onTitleChange, onSegmentsChange, onSubmit }: {
  event: ScheduledEvent;
  title: string;
  segments: EventSegment[];
  people: Person[];
  slots: Slot[];
  teams: Team[];
  onTitleChange: (value: string) => void;
  onSegmentsChange: (next: EventSegment[]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <><div className="modal-icon mint"><Icon name="calendar" /></div><div className="panel-kicker">{dateLabel(event.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div><h2>Edit service</h2><p className="modal-intro">A single service can include segments from several teams. Update assignments on each segment.</p><form onSubmit={onSubmit} className="modal-form"><label>Service name<input required value={title} onChange={change => onTitleChange(change.target.value)} /></label><div className="service-segments-editor grid gap-[9px]">{segments.map((segment, index) => {
    const role = slots.find(slot => slot.id === segment.slotId);
    const team = teams.find(item => item.id === role?.teamId);
    const eligible = people.filter(person => person.active && person.teams.includes(role?.teamId ?? '') && person.slots.includes(segment.slotId) && !person.blackouts.includes(event.date));
    return <section className="service-segment-editor" key={segment.id}><div className="service-segment-heading flex items-center gap-[11px]"><span className="segment-time">{segment.time}</span><div><strong>{segment.title}</strong><small>{team?.name ?? 'Team'} · {segment.staffing.mode === 'all' ? 'Everyone available' : `${segment.staffing.count} ${segment.staffing.count === 1 ? 'person' : 'people'}`}</small></div></div>{segment.staffing.mode === 'all' ? <div className="mt-[9px] ml-[69px] text-[9px] leading-normal text-[#758279]">{segment.personIds.map(id => people.find(person => person.id === id)?.name).filter(Boolean).join(' · ') || 'No eligible people'}</div> : <div className="mt-2.5 ml-[69px] grid grid-cols-2 gap-x-2.5 gap-y-1">{eligible.map(person => <label className="check-label" key={person.id}><input type="checkbox" checked={segment.personIds.includes(person.id)} onChange={change => onSegmentsChange(segments.map((item, itemIndex) => itemIndex === index ? { ...item, personIds: change.target.checked ? [...item.personIds, person.id] : item.personIds.filter(id => id !== person.id) } : item))} /> {person.name}</label>)}</div>}</section>;
  })}</div><button className="button primary modal-submit" type="submit">Save service <Icon name="check" /></button></form></>;
}

function ServiceSetupForm({ draft, onChange, onSubmit }: { draft: ServiceDraft; onChange: (draft: ServiceDraft) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const repeatsByWeekday = draft.repeatMode === 'weekday';

  return (
    <>
      <div className="modal-icon mint"><Icon name="calendar" /></div>
      <div className="panel-kicker">RECURRING SERVICES</div>
      <h2>Set up a service</h2>
      <p className="modal-intro">A service groups recurring roles and gives people a clear context for their preferences.</p>
      <form onSubmit={onSubmit} className="modal-form">
        <label>Service name<input required autoFocus placeholder="e.g. Sunday evening service" value={draft.name} onChange={event => onChange({ ...draft, name: event.target.value })} /></label>
        <label>
          Repeats
          <select value={draft.repeatMode} onChange={event => onChange({ ...draft, repeatMode: event.target.value as ServiceDraft['repeatMode'] })}>
            <option value="weekday">On selected weeks of a weekday</option>
            <option value="monthly-date">On a specific day each month</option>
          </select>
        </label>
        <div className="form-row">
          {repeatsByWeekday ? (
            <label>
              Weekday
              <select value={draft.day} onChange={event => onChange({ ...draft, day: Number(event.target.value) })}>
                {dayNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            </label>
          ) : (
            <label>Day of month<input required type="number" min="1" max="31" value={draft.dayOfMonth} onChange={event => onChange({ ...draft, dayOfMonth: Number(event.target.value) })} /></label>
          )}
          <label>Time<input type="time" required value={draft.time} onChange={event => onChange({ ...draft, time: event.target.value })} /></label>
        </div>
        {repeatsByWeekday ? (
          <fieldset className="slot-fieldset">
            <legend>Weeks of the month</legend>
            <div className="slot-chips flex max-w-[230px] flex-wrap gap-1">
              {['1st', '2nd', '3rd', '4th', '5th'].map((ordinal, index) => {
                const week = index + 1;
                return (
                  <label className="check-label" key={week}>
                    <input type="checkbox" checked={draft.weeksOfMonth.includes(week)} onChange={event => onChange({ ...draft, weeksOfMonth: event.target.checked ? [...draft.weeksOfMonth, week].sort() : draft.weeksOfMonth.filter(value => value !== week) })} /> {ordinal}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <div className="form-note">A day that doesn’t occur in a month, such as the 31st, is skipped that month.</div>
        )}
        <button className="button primary modal-submit" type="submit">Save service <Icon name="check" /></button>
      </form>
    </>
  );
}

function RecurringServiceGroup({ service, roles, teams, events, onEditService, onAddRole, onEditRole }: { service: RecurringService; roles: Slot[]; teams: Team[]; events: ScheduledEvent[]; onEditService: () => void; onAddRole: () => void; onEditRole: (slot: Slot) => void }) {
  const [expanded, setExpanded] = useState(false);
  const rolesId = useId();
  const toggleLabel = expanded ? 'Hide roles' : 'Show roles';

  return (
    <section className="panel recurring-service-group">
      <div className="recurring-service-heading flex items-start justify-between gap-[18px] compact:flex-col">
        <div className="min-w-0">
          <div className="panel-kicker">SERVICE · {serviceRecurrenceLabel(service).toUpperCase()}</div>
          <div className="flex items-center gap-0.5">
            <h2 className="wrap-anywhere">{service.name}</h2>
            <button
              type="button"
              className="service-roles-toggle"
              aria-expanded={expanded}
              aria-controls={rolesId}
              aria-label={`${toggleLabel} for ${service.name}`}
              onClick={() => setExpanded(current => !current)}
            >
              <Icon name="chevron" />
            </button>
          </div>
          <p>{service.repeatMode === 'monthly-date' ? `Day ${service.dayOfMonth} of each month` : dayNames[service.day]} · {service.time} · {roles.length} {roles.length === 1 ? 'role' : 'roles'}</p>
        </div>
        <div className="heading-actions flex gap-2 compact:w-full">
          <button className="button secondary small-button" onClick={onEditService}><Icon name="edit" /> Edit service</button>
          <button className="button primary small-button" onClick={onAddRole}><Icon name="plus" /> Add role</button>
        </div>
      </div>
      <div id={rolesId} className="mt-4" hidden={!expanded}>
        {expanded && (roles.length ? (
          <ol className="m-0 list-none border-t border-line p-0" role="list" aria-label={`${service.name} roles`}>
            {roles.map(slot => {
              const teamName = teams.find(team => team.id === slot.teamId)?.name.replace(/ team$/i, '') ?? 'Team';
              const staffingLabel = slot.staffing.mode === 'all'
                ? 'All available people'
                : `${slot.staffing.count} ${slot.staffing.count === 1 ? 'person' : 'people'} per event`;
              const upcomingCount = events.filter(event => event.date >= today && event.segments?.some(segment => segment.slotId === slot.id)).length;
              return (
                <li className="service-role-row" key={slot.id}>
                  <span className="service-role-time">{slot.time}</span>
                  <div className="service-role-details">
                    <h3>{slot.name}</h3>
                    <p>{teamName} · {slotRecurrenceLabel(slot, service)}</p>
                  </div>
                  <p className="service-role-staffing">
                    <span>{staffingLabel}</span>
                    <span>{upcomingCount} upcoming</span>
                  </p>
                  <button className="row-action" aria-label={`Edit ${slot.name}`} onClick={() => onEditRole(slot)}><Icon name="edit" /></button>
                </li>
              );
            })}
          </ol>
        ) : <div className="empty-state service-empty-state">No recurring roles in this service yet. Add one to let people set service-specific preferences.</div>)}
      </div>
    </section>
  );
}

function PersonEventBadges({ person, slots }: { person: Person; slots: Slot[] }) {
  const [expanded, setExpanded] = useState(false);
  const events = person.slots.map(id => slots.find(slot => slot.id === id)).filter(slot => slot !== undefined);
  const maxVisible = 3;
  const overflow = events.length - maxVisible;
  const visibleEvents = expanded ? events : events.slice(0, maxVisible);

  if (events.length === 0) return <span className="text-xs text-soft">No events</span>;

  return (
    <div className="person-event-badges">
      {visibleEvents.map(event => <span className="soft-pill green-pill compact-pill" key={event.id}>{event.name}</span>)}
      {overflow > 0 && (
        <button type="button" className="soft-pill green-pill compact-pill person-event-more" aria-expanded={expanded} onClick={() => setExpanded(current => !current)}>
          {expanded ? 'Show less' : `+${overflow}`}
          <span className="sr-only">{expanded ? ` for ${person.name}` : ` more events for ${person.name}`}</span>
        </button>
      )}
    </div>
  );
}

function PeopleDirectory({ people, teams, slots, filterTeamId, onFilterTeam, onInvite, onEdit }: {
  people: Person[];
  teams: Team[];
  slots: Slot[];
  filterTeamId: string;
  onFilterTeam: (teamId: string) => void;
  onInvite: () => void;
  onEdit: (person: Person) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">SHARED DIRECTORY</div>
          <h1>People</h1>
          <p>See which events each person is assigned to.</p>
        </div>
        <div className="heading-actions flex gap-2 compact:w-full">
          <TeamFilter value={filterTeamId} teams={teams} label="Filter people by team" onChange={onFilterTeam} />
          <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>
        </div>
      </div>
      <section className="panel directory-panel">
        <div className="directory-toolbar">
          <h2>{people.length} {people.length === 1 ? 'person' : 'people'}</h2>
          <span className="soft-pill green-pill">{people.filter(person => person.active).length} active</span>
        </div>
        {people.length ? (
          <div className="overflow-x-auto">
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="w-2/5">Events</th>
                  <th scope="col">Teams</th>
                  <th scope="col">Unavailable</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Edit profile</span></th>
                </tr>
              </thead>
              <tbody>
                {people.map(person => (
                  <tr key={person.id}>
                    <th scope="row">
                      <div className="table-person">
                        <Avatar person={person} />
                        <span><strong>{person.name}</strong><small>{person.email}</small></span>
                      </div>
                    </th>
                    <td><PersonEventBadges person={person} slots={slots} /></td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {teams.filter(team => person.teams.includes(team.id)).map(team => <span className="soft-pill green-pill compact-pill" key={team.id}>{team.shortName}</span>)}
                      </div>
                    </td>
                    <td>{person.blackouts.length ? `${person.blackouts.length} ${person.blackouts.length === 1 ? 'date' : 'dates'}` : 'None'}</td>
                    <td>{person.active ? <span className="people-status-active"><i /> Active</span> : 'Inactive'}</td>
                    <td><button type="button" className="row-action" aria-label={`Edit ${person.name}`} onClick={() => onEdit(person)}><Icon name="edit" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="empty-state m-0">No people match this team.</p>}
      </section>
    </>
  );
}

