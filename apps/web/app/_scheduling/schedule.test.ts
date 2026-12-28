import { initialSlots } from '../_services/fixtures';
import { sampleEvents } from './sampleEvents';
import { eventPersonIds, filterSchedule, previewAssignmentNames } from './schedule';

it('finds only the viewer’s segment names and supports saved standalone assignments', () => {
  const legacy = { id: 'event', date: '2027-01-03', title: 'Welcome', time: '9:00 AM', personIds: ['me'] };
  expect(previewAssignmentNames(legacy, 'me')).toEqual(['Welcome']);
  const service = { ...legacy, segments: [
    { ...legacy, teamId: 'welcome', staffing: { mode: 'all' as const, count: 1 } },
    { ...legacy, id: 'second', title: 'Prelude', teamId: 'music', personIds: ['someone-else'],
      staffing: { mode: 'count' as const, count: 1 } },
  ] };
  expect(previewAssignmentNames(service, 'me')).toEqual(['Welcome']);
  expect(previewAssignmentNames(filterSchedule([service], [], 'music')[0], 'me')).toEqual([]);
});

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
