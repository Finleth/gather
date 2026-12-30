import type { OccurrenceView } from '@gather/shared';
import { printableServices, printRangeError } from './printSchedule';

type Segment = OccurrenceView['segments'][number];
const emily = { id: 'emily', firstName: 'Emily', lastName: 'Lee' };
const otherEmily = { id: 'other-emily', firstName: 'Emily', lastName: 'Lopez' };

function segment(id: string, details: Partial<Segment> = {}): Segment {
  return { id, name: id, teamId: 'music', teamName: 'Music', startOffsetMinutes: 0, endOffsetMinutes: 5,
    staffing: { mode: 'count', count: 1 }, canceled: false, people: [], ...details };
}

function occurrence(date: string, segments: Segment[], details: Partial<OccurrenceView> = {}): OccurrenceView {
  return { id: 'sunday~' + date, date, originalDate: date, time: '11:00', timezone: 'America/Los_Angeles',
    name: 'Sunday morning', status: 'published', revision: 0, segments, ...details };
}

it('keeps recurring services and segments distinct, even when their print names match', () => {
  const hymns = segment('hymns', { name: 'Hymns 1–3', printName: 'Hymns', people: [emily] });
  const orchestra = segment('orchestra', { printName: 'Hymns', staffing: { mode: 'all', count: null }, people: [otherEmily] });
  const communion = segment('communion', { name: 'Communion', startOffsetMinutes: 45, people: [otherEmily],
    staffing: { mode: 'count', count: 2 } });
  const prelude = segment('prelude', { name: 'Prelude', startOffsetMinutes: -5 });
  const [sunday, secondService] = printableServices([
    occurrence('2027-02-07', [orchestra, communion, prelude, segment('Canceled', { canceled: true })]),
    occurrence('2027-01-31', [hymns, prelude]),
    occurrence('2027-02-14', [segment('Draft only')], { status: 'draft' }),
    occurrence('2027-02-21', [segment('Unpublished')], { status: 'unassigned' }),
    occurrence('2027-02-28', [segment('Canceled service')], { status: 'canceled' }),
    occurrence('2027-03-07', [hymns], { id: 'another-sunday~2027-03-07' }),
  ]);
  expect(sunday.columns.map(column => [column.id, column.name])).toEqual([
    ['prelude', 'Prelude'], ['hymns', 'Hymns'], ['orchestra', 'Hymns'], ['communion', 'Communion'],
  ]);
  expect(sunday.rows.map(row => ({ ...row, cells: row.cells.map(cell => cell.map(label => label.text)) }))).toEqual([
    { id: 'sunday~2027-01-31', date: '2027-01-31', time: '11:00', cells: [['Open'], ['Emily Le.'], ['—'], ['—']] },
    { id: 'sunday~2027-02-07', date: '2027-02-07', time: '11:00', cells: [['Open'], ['—'], ['All'], ['Emily Lo.', 'Open']] },
  ]);
  expect(secondService.id).toBe('another-sunday');
});

it('shows empty all-available segments as open and preserves multiple names', () => {
  const [service] = printableServices([occurrence('2027-01-03', [
    segment('Orchestra', { staffing: { mode: 'all', count: null } }),
    segment('Communion', { staffing: { mode: 'count', count: 2 }, people: [
      { id: 'maya', firstName: 'Maya', lastName: 'Patel' }, emily,
    ] }),
  ])]);
  expect(service.rows[0].cells.map(cell => cell.map(label => label.text))).toEqual([['Emily L.', 'Maya P.'], ['Open']]);
});

it('marks only the viewer by ID, including All when assigned, and skips canceled segments and vacancies', () => {
  const sameName = { ...emily, id: 'another-emily' };
  const all = { mode: 'all', count: null } as const;
  const [service] = printableServices([
    occurrence('2027-01-03', [
      segment('A', { people: [sameName, emily], staffing: { mode: 'count', count: 3 } }),
      segment('B', { people: [emily], staffing: all }),
      segment('C', { people: [sameName], staffing: all }),
    ]),
    occurrence('2027-01-10', [
      segment('A', { people: [emily], canceled: true }),
      segment('B', { staffing: all }),
    ]),
  ], emily.id);
  expect(service.rows[0].cells).toEqual([
    [{ text: 'Emily Lee' }, { text: 'Emily Lee', highlighted: true }, { text: 'Open' }],
    [{ text: 'All', highlighted: true }], [{ text: 'All' }],
  ]);
  expect(service.rows[1].cells).toEqual([[{ text: '—' }], [{ text: 'Open' }], [{ text: '—' }]]);
});

it('accepts an inclusive three-month date range and rejects longer, reversed and invalid ranges', () => {
  expect(printRangeError('2027-01-01', '2027-03-31')).toBeUndefined();
  expect(printRangeError('2026-12-15', '2027-03-14')).toBeUndefined();
  expect(printRangeError('2027-01-01', '2027-04-01')).toMatch(/three months/);
  expect(printRangeError('2027-02-01', '2027-01-31')).toMatch(/on or after/);
  expect(printRangeError('2027-02-29', '2027-03-01')).toMatch(/valid dates/);
});
