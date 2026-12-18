import type { ScheduledEvent } from './types';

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
