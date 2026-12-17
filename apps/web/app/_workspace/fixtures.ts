import {
  type Person,
  type RecurringService,
  type Slot,
  type Team,
  type ServiceDraft,
  type ScheduledEvent,
} from './types';

export const initialTeams: Team[] = [
  { id: 'welcome', name: 'Welcome team', shortName: 'Welcome', color: '#688573' },
  { id: 'operations', name: 'Operations team', shortName: 'Operations', color: '#c17d58' },
  { id: 'music', name: 'Music team', shortName: 'Music', color: '#8682a1' },
];

export const initialServices: RecurringService[] = [
  { id: 'sunday-morning', name: 'Sunday morning service', day: 0, time: '8:30 AM', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 },
  { id: 'wednesday-evening', name: 'Wednesday evening', day: 3, time: '7:00 PM', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 },
];

export const initialSlots: Slot[] = [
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

export const initialPeople: Person[] = [
  { id: 'emily', name: 'Emily Chen', initials: 'EC', color: '#d9e7d8', email: 'emily.chen@example.com', frequency: { greeter: 100, prelude: 100, orchestra: 100, hymn4: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'hymn4'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'noah', name: 'Noah Williams', initials: 'NW', color: '#e8ded2', email: 'noah.williams@example.com', frequency: { greeter: 75, donuts: 75, prelude: 75, orchestra: 100, hymns: 100, hymn4: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'hymn4'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'maya', name: 'Maya Patel', initials: 'MP', color: '#e8dce2', email: 'maya.patel@example.com', frequency: { greeter: 50, donuts: 50, prelude: 100, orchestra: 100, hymns: 100, offertory: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'hymns', 'offertory'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'james', name: 'James Brooks', initials: 'JB', color: '#dbe3e9', email: 'james.brooks@example.com', frequency: { donuts: 100, prelude: 100, orchestra: 100, hymn4: 100, offertory: 100 }, slots: ['donuts', 'prelude', 'orchestra', 'hymns', 'hymn4', 'offertory'], teams: ['welcome', 'music'], blackouts: [], active: true },
  { id: 'olivia', name: 'Olivia Garcia', initials: 'OG', color: '#f0e6cf', email: 'olivia.garcia@example.com', frequency: { greeter: 75, donuts: 75, prelude: 100, orchestra: 100, offertory: 100 }, slots: ['greeter', 'donuts', 'prelude', 'orchestra', 'offertory'], teams: ['welcome', 'music'], blackouts: ['2026-12-18', '2026-12-19', '2026-12-20'], active: true },
  { id: 'ava', name: 'Ava Thompson', initials: 'AT', color: '#dce8e3', email: 'ava.thompson@example.com', frequency: { cleanup: 100 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
  { id: 'liam', name: 'Liam Davis', initials: 'LD', color: '#e9e0d7', email: 'liam.davis@example.com', frequency: { cleanup: 75 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
  { id: 'grace', name: 'Grace Wilson', initials: 'GW', color: '#e5e1ef', email: 'grace.wilson@example.com', frequency: { cleanup: 100 }, slots: ['setup', 'cleanup'], teams: ['operations'], blackouts: [], active: true },
];

export const defaultServiceDraft: ServiceDraft = { name: '', day: 0, time: '08:30', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 };

export function initialEvents(today: string): ScheduledEvent[] {
  function dateAt(offset: number, weekday: number) {
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() + offset);
    while (start.getUTCDay() !== weekday) start.setUTCDate(start.getUTCDate() + 1);
    return start.toISOString().slice(0, 10);
  }

  return [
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
}
