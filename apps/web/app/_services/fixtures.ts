import type { RecurringService, Slot, ServiceDraft } from './types';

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

export const defaultServiceDraft: ServiceDraft = { name: '', day: 0, time: '08:30', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 };
