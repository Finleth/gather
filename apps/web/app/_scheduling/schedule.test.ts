import { initialSlots } from '../_services/fixtures';
import { sampleEvents } from './sampleEvents';
import { eventPersonIds, filterSchedule } from './schedule';

it('generates unassigned sample services through next month across a year boundary', () => {
  const events = sampleEvents('2026-12-31');
  expect(events[0].date).toBe('2027-01-03');
  expect(events.at(-1)?.date).toBe('2027-01-31');
  expect(events.every(event => event.segments?.length)).toBe(true);
  expect(events.flatMap(eventPersonIds)).toEqual([]);
});

it('filters recurring segments by team without changing the original schedule', () => {
  const events = sampleEvents('2027-01-03');
  const welcome = filterSchedule(events, initialSlots, 'welcome');
  expect(welcome.every(event => event.serviceId === 'sunday-morning')).toBe(true);
  expect(welcome[0].segments?.map(segment => segment.slotId).sort()).toEqual(['donuts', 'greeter']);
  expect(events[0].segments?.some(segment => segment.slotId === 'prelude')).toBe(true);
  expect(filterSchedule(events, initialSlots, 'all')).toEqual(events);
});
