import { layoutSchedulePdf, landscapeLetter } from './schedulePdfLayout';
import type { PrintLabel, PrintService } from './printSchedule';

const measure = (text: string, size: number) => Array.from(text).length * size * 0.52;

function service(name: string, headings: string[], cells: (string | PrintLabel)[][], count = 13): PrintService {
  return {
    id: name, name,
    columns: headings.map((name, index) => ({ id: String(index), name, offset: index })),
    rows: Array.from({ length: count }, (_, index) => {
      const date = new Date(Date.UTC(2027, 0, 3 + 7 * index)).toISOString().slice(0, 10);
      return { id: date, date, time: '11:00', cells: cells.map(cell => cell.map(label => typeof label === 'string' ? { text: label } : label)) };
    }),
  };
}

it('fits a quarter on landscape Letter with different column widths and pairs smaller services', () => {
  const morning = service('Sunday morning', ['Donuts', 'Greeter', 'Prelude', 'Hymns 1–3', 'Orchestra', 'Offertory',
    'Closing hymn', 'Communion', 'Postlude'], [
    ['Cameron E.'], ['Riley C.'], ['Taylor B.'], ['Avery S.'], ['All'], ['Jordan V.'],
    ['Morgan R.'], ['—'], ['Morgan R.'],
  ]);
  const evening = service('Sunday evening', ['Congregational singing'], [['Jeffrey P.']]);
  const wednesday = service('Wednesday prayer meeting', ['Congregational singing'], [['Quinn H.']]);
  const { pages } = layoutSchedulePdf([morning, evening, wednesday], measure);
  expect(landscapeLetter).toEqual([792, 612]);
  expect(pages).toHaveLength(1);
  const [wide, left, right] = pages[0];
  expect(wide.rows[0].cells[1]).toEqual([[{ text: 'Cameron E.' }]]);
  expect(wide.widths[1]).toBeGreaterThan(wide.widths[2]);
  expect(left.top).toBe(right.top);
  expect(left.x).toBeLessThan(right.x);
  expect(pages[0].flatMap(table => table.rows)).toHaveLength(39);
});

it('splits wide schedules into continued tables and retains every assignee across pages', () => {
  const headings = Array.from({ length: 18 }, (_, index) => `Extra segment ${index + 1}`);
  const labels = Array.from({ length: 120 }, (_, index) => ({ text: `Volunteer ${index + 1} A.`, highlighted: index === 119 }));
  const crowded = service('Sunday morning', headings, headings.map((_, index) => index === 0 ? labels : ['Cameron E.']));
  const { pages, style } = layoutSchedulePdf([crowded], measure);
  expect(pages.length).toBeGreaterThan(1);
  expect(style.fontSize).toBeGreaterThanOrEqual(9);
  const tables = pages.flat();
  expect(tables.some(table => table.title.join(' ').includes('(continued)'))).toBe(true);
  expect(tables.every(table => table.headers[0][0] === 'Date')).toBe(true);
  const tokens = tables.filter(table => table.headers[1].join(' ') === headings[0])
    .flatMap(table => table.rows.flatMap(row => row.cells[1].flat()));
  expect(tokens.filter(token => token.highlighted).map(token => token.text)).toEqual(Array(13).fill('Volunteer 120 A.'));
  const names = tokens.map(token => token.text.replace(/,$/, ''));
  expect(names.filter(name => name === 'Volunteer 120 A.')).toHaveLength(13);
  expect(names.filter(name => name === 'Volunteer 1 A.')).toHaveLength(13);
  expect(tables.some(table => table.headers.some(lines => lines.join(' ') === headings.at(-1)))).toBe(true);
});

it('accounts for the bold label width when wrapping shared cells', () => {
  const fixture = service('Sunday', ['A', 'B'], [[{ text: 'Mine', highlighted: true }, 'Other'], ['Guest']], 1);
  const { pages } = layoutSchedulePdf([fixture], (text, _, bold) => text.length * (bold ? 50 : 40));
  const cell = pages[0][0].rows[0].cells[1];
  expect(cell).toEqual([[{ text: 'Mine,', highlighted: true }], [{ text: 'Other' }]]);
});
