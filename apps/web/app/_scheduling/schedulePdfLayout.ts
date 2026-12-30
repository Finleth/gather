import { formatTimeInputValue } from './schedule';
import type { PrintLabel, PrintService } from './printSchedule';

export const landscapeLetter = [792, 612] as const;
export const scheduleMargin = 26;
const contentWidth = landscapeLetter[0] - 2 * scheduleMargin;
const contentTop = 57;
const contentBottom = 564;
const serviceGap = 13;
const pairedGap = 18;
const dateWidth = 54;
export const captionSize = 11;
export const captionLineHeight = 13;

type Measure = (text: string, size: number, bold: boolean) => number;
type Style = { fontSize: number; padding: number; wrap: boolean };
type Line = PrintLabel[];
type Row = { cells: Line[][]; monthStart: boolean };
type Table = {
  title: string[];
  time: string;
  widths: number[];
  headers: string[][];
  rows: Row[];
};
type PositionedTable = Table & { x: number; top: number };
const styles: Style[] = [
  { fontSize: 10, padding: 6, wrap: false },
  { fontSize: 10, padding: 4, wrap: false },
  { fontSize: 10, padding: 4, wrap: true },
  { fontSize: 9.5, padding: 4, wrap: true },
  { fontSize: 9, padding: 3, wrap: true },
];
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const captionHeight = (table: Table) => table.title.length * captionLineHeight + 4;
export const tableLineHeight = (fontSize: number) => fontSize + 2;
export const tableRowHeight = (lines: unknown[][], fontSize: number) =>
  Math.max(1, ...lines.map(cell => cell.length)) * tableLineHeight(fontSize) + 4;
export const tableHeaderHeight = (table: Table, fontSize: number) => captionHeight(table) + tableRowHeight(table.headers, fontSize);
const tableHeight = (table: Table, style: Style) =>
  tableHeaderHeight(table, style.fontSize) + table.rows.reduce((height, row) => height + tableRowHeight(row.cells, style.fontSize), 0);

function wrapText(tokens: PrintLabel[], width: number, measure: (label: PrintLabel) => number) {
  const lines: Line[] = [];
  const space = measure({ text: ' ' });
  let line: Line = [];
  let used = 0;
  for (const token of tokens) {
    const size = measure(token);
    if (line.length && used + space + size > width) {
      lines.push(line);
      line = [];
      used = 0;
    }
    if (size <= width) {
      used += (line.length ? space : 0) + size;
      line.push(token);
      continue;
    }
    // Split an exceptionally long label without losing its emphasis.
    let text = '';
    for (const letter of Array.from(token.text)) {
      if (text && measure({ ...token, text: text + letter }) > width) {
        lines.push([{ ...token, text }]);
        text = '';
      }
      text += letter;
    }
    line = [{ ...token, text }];
    used = measure(line[0]);
  }
  if (line.length) lines.push(line);
  return lines;
}

const words = (text: string) => text.trim().split(/\s+/);
const wrapHeading = (heading: string, width: number, measure: (text: string) => number) =>
  wrapText(words(heading).map(text => ({ text })), width, label => measure(label.text))
    .map(line => line.map(label => label.text).join(' '));
const withCommas = (labels: PrintLabel[]) => labels.map((label, index) => ({
  ...label, text: label.text.replace(/\s+/g, ' ') + (index < labels.length - 1 ? ',' : ''),
}));

function columnWidths(service: PrintService, style: Style, measure: Measure) {
  const space = measure(' ', style.fontSize, false);
  return service.columns.map(({ name }, column) => {
    const measureHeader = (text: string) => measure(text, style.fontSize, true);
    let preferred = measureHeader(name);
    let minimum = style.wrap ? Math.max(...words(name).map(measureHeader)) : preferred;
    for (const row of service.rows) {
      const labels = withCommas(row.cells[column]);
      const widths = labels.map(label => measure(label.text, style.fontSize, !!label.highlighted));
      preferred = Math.max(preferred, widths.reduce((sum, width) => sum + width, 0) + space * (labels.length - 1));
      minimum = Math.max(minimum, ...widths);
    }
    preferred += 2 * style.padding;
    minimum += 2 * style.padding;
    return { preferred, minimum: style.wrap ? minimum : preferred };
  });
}

function makeTable(service: PrintService, columns: ReturnType<typeof columnWidths>, start: number, end: number,
  width: number, style: Style, measure: Measure): Table {
  const available = width - dateWidth;
  const selected = columns.slice(start, end);
  const minimum = selected.reduce((sum, col) => sum + col.minimum, 0);
  const preferred = selected.reduce((sum, col) => sum + col.preferred, 0);
  const flexibility = preferred - minimum;
  const growth = flexibility ? Math.min(1, Math.max(0, (available - minimum) / flexibility)) : 0;
  const extra = Math.max(0, available - preferred) / selected.length;
  const widths = [dateWidth, ...selected.map(col => Math.min(available, col.minimum + growth * (col.preferred - col.minimum) + extra))];
  const timeVaries = service.rows.some(row => row.time !== service.rows[0].time);
  const time = timeVaries ? '' : formatTimeInputValue(service.rows[0].time) ?? '';
  const titleWidth = width - (time ? measure(time, captionSize, true) + 12 : 0);
  const cellWidth = (index: number) => widths[index + 1] - 2 * style.padding + 0.001;
  const wrapCell = (labels: PrintLabel[], index: number) =>
    wrapText(withCommas(labels), cellWidth(index), label => measure(label.text, style.fontSize, !!label.highlighted));
  return {
    title: wrapHeading(service.name + (start ? ' (continued)' : ''), titleWidth, text => measure(text, captionSize, true)),
    time,
    widths,
    headers: [['Date'], ...service.columns.slice(start, end).map(({ name }, index) =>
      wrapHeading(name, cellWidth(index), text => measure(text, style.fontSize, true)))],
    rows: service.rows.map(({ date, time, cells }, index) => ({
      cells: [
        [shortDate.format(new Date(date)), ...(timeVaries ? [formatTimeInputValue(time) ?? time] : [])].map(text => [{ text }]),
        ...cells.slice(start, end).map(wrapCell),
      ],
      monthStart: index > 0 && date.slice(0, 7) !== service.rows[index - 1].date.slice(0, 7),
    })),
  };
}

function makeSections(services: PrintService[], style: Style, measure: Measure, split: boolean) {
  const sections: Table[][] = [];
  const width = (contentWidth - pairedGap) / 2;
  const candidates = services.map(service => {
    const columns = columnWidths(service, style, measure);
    const fitsHalf = dateWidth + columns.reduce((sum, col) => sum + col.preferred, 0) <= width;
    return { service, columns, fitsHalf };
  });
  for (let index = 0; index < candidates.length; index++) {
    const { service, columns, fitsHalf } = candidates[index];
    const next = candidates[index + 1];
    if (fitsHalf && next?.fitsHalf) {
      const pair = [makeTable(service, columns, 0, columns.length, width, style, measure),
        makeTable(next.service, next.columns, 0, next.columns.length, width, style, measure)];
      if (pair.every(table => tableHeight(table, style) <= contentBottom - contentTop)) {
        sections.push(pair);
        index++;
        continue;
      }
    }
    let start = 0;
    let used = dateWidth;
    for (const [col, { minimum }] of columns.entries()) {
      if (used + minimum > contentWidth && col > start) {
        if (!split) return undefined;
        sections.push([makeTable(service, columns, start, col, contentWidth, style, measure)]);
        start = col;
        used = dateWidth;
      }
      used += minimum;
    }
    if (!split && used > contentWidth) return undefined;
    sections.push([makeTable(service, columns, start, columns.length, contentWidth, style, measure)]);
  }
  return sections;
}

function paginate(sections: Table[][], style: Style) {
  const { fontSize } = style;
  const pages: PositionedTable[][] = [[]];
  let top = contentTop;
  function newPage() {
    pages.push([]);
    top = contentTop;
  }
  for (const section of sections) {
    const height = Math.max(...section.map(table => tableHeight(table, style)));
    if (height <= contentBottom - contentTop) {
      if (top + height > contentBottom) newPage();
      pages.at(-1)!.push(...section.map((table, index) => ({
        ...table, top, x: scheduleMargin + index * (contentWidth + pairedGap) / 2,
      })));
      top += height + serviceGap;
      continue;
    }

    const [table] = section;
    const headingHeight = tableHeaderHeight(table, fontSize);
    const maxLines = Math.floor((contentBottom - contentTop - headingHeight - 4) / tableLineHeight(fontSize));
    const rows = table.rows.flatMap(row => {
      const lineCount = Math.max(...row.cells.map(cell => cell.length));
      return Array.from({ length: Math.ceil(lineCount / maxLines) }, (_, index) => ({
        monthStart: !index && row.monthStart,
        cells: [row.cells[0], ...row.cells.slice(1).map(cell => cell.slice(index * maxLines, (index + 1) * maxLines))],
      }));
    });
    let start = 0;
    while (start < rows.length) {
      if (top + headingHeight + tableRowHeight(rows[start].cells, fontSize) > contentBottom) newPage();
      let end = start;
      let bottom = top + headingHeight;
      while (end < rows.length && bottom + tableRowHeight(rows[end].cells, fontSize) <= contentBottom) {
        bottom += tableRowHeight(rows[end++].cells, fontSize);
      }
      pages.at(-1)!.push({ ...table, rows: rows.slice(start, end), x: scheduleMargin, top });
      top = bottom + serviceGap;
      start = end;
    }
  }
  return pages;
}

export function layoutSchedulePdf(services: PrintService[], measure: Measure) {
  for (const style of styles) {
    const sections = makeSections(services, style, measure, false);
    if (sections && sections.reduce((bottom, section) => bottom + Math.max(...section.map(table => tableHeight(table, style))) + serviceGap,
      contentTop - serviceGap) <= contentBottom) return { pages: paginate(sections, style), style };
  }
  const style = styles.at(-1)!;
  return { pages: paginate(makeSections(services, style, measure, true)!, style), style };
}
