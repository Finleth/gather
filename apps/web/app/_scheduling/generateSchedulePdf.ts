import {
  PDFDocument, type PDFOperator, popGraphicsState, pushGraphicsState, rectangle, rgb, setLineWidth,
  setStrokingColor, StandardFonts, stroke,
} from 'pdf-lib';
import type { PrintLabel, PrintService } from './printSchedule';
import {
  captionLineHeight, captionSize, landscapeLetter, layoutSchedulePdf, scheduleMargin, tableHeaderHeight,
  tableLineHeight, tableRowHeight,
} from './schedulePdfLayout';

const ink = rgb(0.11, 0.17, 0.14);
const muted = rgb(0.25, 0.33, 0.29);
const shade = rgb(0.89, 0.93, 0.9);
const assignmentFill = rgb(0.81, 0.95, 0.85);
const assignmentBorder = rgb(0, 0, 0);
const grid = rgb(0.69, 0.74, 0.71);
const divider = rgb(0.35, 0.43, 0.38);
const [pageWidth, pageHeight] = landscapeLetter;
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

export async function generateSchedulePdf(services: PrintService[], from: string, to: string, today: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Serving schedule');
  pdf.setLanguage('en');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const characterSet = new Set(regular.getCharacterSet());
  const canEncode = (text: string) => Array.from(text).every(letter => characterSet.has(letter.codePointAt(0)!));
  const images = new Map<string, { image: Awaited<ReturnType<typeof pdf.embedPng>>; left: number; ascent: number }>();
  let canvasContext: CanvasRenderingContext2D | undefined;

  function fallbackContext(size: number, strong: boolean) {
    if (!canvasContext) {
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('Unable to render text in the schedule PDF.');
      canvasContext = context;
    }
    canvasContext.font = `${strong ? 'bold ' : ''}${size}px Arial, sans-serif`;
    return canvasContext;
  }

  function measure(text: string, size: number, strong: boolean) {
    if (canEncode(text)) return (strong ? bold : regular).widthOfTextAtSize(text, size);
    return fallbackContext(size, strong).measureText(text).width;
  }

  const { pages, style: { fontSize, padding } } = layoutSchedulePdf(services, measure);
  const space = measure(' ', fontSize, false);
  const pageCount = pages.length;
  const dateRange = dateFormat.formatRange(new Date(from), new Date(to)).replace(/\s+/g, ' ');
  const printed = dateFormat.format(new Date(today));

  for (const [pageIndex, tables] of pages.entries()) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    const right = pageWidth - scheduleMargin;
    function line(x: number, top: number, endX: number, endTop: number, color = grid, thickness = 0.5) {
      page.drawLine({ start: { x, y: pageHeight - top }, end: { x: endX, y: pageHeight - endTop }, color, thickness });
    }

    async function label(text: string, x: number, baseline: number, size: number, strong = false, color = ink) {
      const y = pageHeight - baseline;
      if (canEncode(text)) {
        page.drawText(text, { x, y, size, color, font: strong ? bold : regular });
        return;
      }
      // Preserve names and headings outside the PDF's built-in font with browser font fallback.
      const key = JSON.stringify([text, size, strong]);
      let rendered = images.get(key);
      const scale = 4;
      if (!rendered) {
        const context = fallbackContext(size, strong);
        const metrics = context.measureText(text);
        const left = Math.max(0, metrics.actualBoundingBoxLeft) + 1;
        const ascent = metrics.actualBoundingBoxAscent + 1;
        context.canvas.width = Math.ceil((left + Math.max(metrics.width, metrics.actualBoundingBoxRight) + 1) * scale);
        context.canvas.height = Math.ceil((ascent + metrics.actualBoundingBoxDescent + 1) * scale);
        context.scale(scale, scale);
        fallbackContext(size, strong).fillStyle = '#1c2b24';
        context.fillText(text, left, ascent);
        rendered = { image: await pdf.embedPng(context.canvas.toDataURL('image/png')), left, ascent };
        images.set(key, rendered);
      }
      const { image, left, ascent } = rendered;
      page.drawImage(image, {
        x: x - left, y: y + ascent - image.height / scale, width: image.width / scale, height: image.height / scale,
      });
    }

    async function rightLabel(text: string, x: number, y: number, size: number, strong = false) {
      await label(text, x - measure(text, size, strong), y, size, strong, muted);
    }

    await label('Serving schedule', scheduleMargin, 39, 18, true);
    await rightLabel(dateRange + '   ·   All teams', right, 38, 11, true);
    line(scheduleMargin, 49, right, 49, ink, 1.2);

    for (const table of tables) {
      const tableRight = table.x + table.widths.reduce((sum, width) => sum + width, 0);
      for (const [index, titleLine] of table.title.entries()) {
        await label(titleLine, table.x, table.top + captionSize + index * captionLineHeight, captionSize, true);
      }
      await rightLabel(table.time, tableRight, table.top + captionSize, captionSize, true);
      let rowTop = table.top + tableHeaderHeight(table, fontSize) - tableRowHeight(table.headers, fontSize);
      const gridTop = rowTop;
      const headers = table.headers.map(cell => cell.map((text): PrintLabel[] => [{ text }]));
      const rows = [{ cells: headers, monthStart: false }, ...table.rows];
      const highlighted = rows.map(row => row.cells.map(cell => cell.some(tokens => tokens.some(token => token.highlighted))));
      const outlines: PDFOperator[] = [];
      for (const [rowIndex, row] of rows.entries()) {
        const height = tableRowHeight(row.cells, fontSize);
        if (!rowIndex) {
          page.drawRectangle({ x: table.x, y: pageHeight - rowTop - height, width: tableRight - table.x, height, color: shade });
        }
        const strongDivider = rowIndex < 2 || row.monthStart;
        line(table.x, rowTop, tableRight, rowTop, strongDivider ? divider : grid, strongDivider ? 0.85 : 0.5);
        let x = table.x;
        for (const [column, cell] of row.cells.entries()) {
          if (highlighted[rowIndex][column]) {
            // Inset exposed edges by one point. Neighbors meet at the grid line.
            const left = highlighted[rowIndex][column - 1] ? 0 : 1;
            const right = highlighted[rowIndex][column + 1] ? 0 : 1;
            const top = highlighted[rowIndex - 1]?.[column] ? 0 : 1;
            const bottom = highlighted[rowIndex + 1]?.[column] ? 0 : 1;
            const box = {
              x: x + left, y: pageHeight - rowTop - height + bottom,
              width: table.widths[column] - left - right, height: height - top - bottom,
            };
            page.drawRectangle({ ...box, color: assignmentFill });
            outlines.push(rectangle(box.x, box.y, box.width, box.height));
          }
          for (const [index, tokens] of cell.entries()) {
            let left = x + padding;
            const baseline = rowTop + fontSize + 2 + index * tableLineHeight(fontSize);
            for (const token of tokens) {
              const strong = !rowIndex || (!column && !index) || !!token.highlighted;
              await label(token.text, left, baseline, fontSize, strong);
              left += measure(token.text, fontSize, strong) + space;
            }
          }
          x += table.widths[column];
        }
        rowTop += height;
      }
      line(table.x, rowTop, tableRight, rowTop, divider, 0.85);
      let x = table.x;
      for (const width of table.widths.slice(0, -1)) {
        x += width;
        line(x, gridTop, x, rowTop, grid, 0.4);
      }
      // Stroke the whole path once above the grid, including month dividers.
      if (outlines.length) {
        page.pushOperators(pushGraphicsState(), setStrokingColor(assignmentBorder), setLineWidth(1.4),
          ...outlines, stroke(), popGraphicsState());
      }
    }
    await label('All = all available participants assigned   ·   Open = vacancy   ·   — = segment not scheduled', scheduleMargin, 585, 9, false, muted);
    const pageNumber = pageCount > 1 ? `   ·   Page ${pageIndex + 1} of ${pageCount}` : '';
    await rightLabel(`Prepared ${printed}   ·   Check Gather for updates${pageNumber}`, right, 585, 9);
  }
  return { bytes: await pdf.save(), pageCount };
}
