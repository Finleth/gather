/** @jest-environment node */
import { PDFDocument, PDFPage, rectangle, rgb, setLineWidth, setStrokingColor, StandardFonts, stroke } from 'pdf-lib';
import { generateSchedulePdf } from './generateSchedulePdf';

it('generates a landscape Letter PDF with text for an ordinary quarter', async () => {
  const { bytes, pageCount } = await generateSchedulePdf([{
    id: 'service', name: 'Sunday morning',
    columns: [{ id: 'greeter', name: 'Greeter', offset: 0 }],
    rows: [{ id: 'jan-3', date: '2027-01-03', time: '11:00', cells: [[{ text: 'José R.' }]] }],
  }], '2027-01-01', '2027-03-31', '2026-12-28');
  const pdf = await PDFDocument.load(bytes);
  expect(pageCount).toBe(1);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
  expect(pdf.getTitle()).toBe('Serving schedule');
});

it('shares one black border between adjacent assignments across columns and across months', async () => {
  const rectangles = jest.spyOn(PDFPage.prototype, 'drawRectangle');
  const paths = jest.spyOn(PDFPage.prototype, 'pushOperators');
  const mine = [{ text: 'Sam B.', highlighted: true }];
  const other = [{ text: 'Pat C.' }];
  try {
    await generateSchedulePdf([{
      id: 'service', name: 'Sunday morning',
      columns: ['Piano', 'Choir', 'Greeter'].map(name => ({ id: name, name, offset: 0 })),
      rows: [
        { id: 'jan-31', date: '2027-01-31', time: '11:00', cells: [mine, mine, other] },
        { id: 'feb-7', date: '2027-02-07', time: '11:00', cells: [mine, other, mine] },
      ],
    }], '2027-01-01', '2027-03-31', '2026-12-28');
    const boxes = rectangles.mock.calls.map(([options]) => options!).slice(1); // Skip the header.
    expect(boxes).toHaveLength(4);
    const [first, beside, below, isolated] = boxes;
    expect(first.x! + first.width!).toBeCloseTo(beside.x!);
    expect(below.y! + below.height!).toBeCloseTo(first.y!);
    expect(isolated.y! + isolated.height!).toBeLessThan(first.y!);
    expect(isolated.x!).toBeGreaterThan(beside.x! + beside.width!);
    const outline = paths.mock.calls.at(-1)!.map(String);
    expect(outline).toEqual(expect.arrayContaining([
      setStrokingColor(rgb(0, 0, 0)), setLineWidth(1.4),
      ...boxes.map(box => rectangle(box.x!, box.y!, box.width!, box.height!)), stroke(),
    ].map(String)));
    expect(outline.filter(operator => operator === String(stroke()))).toHaveLength(1);
  } finally {
    rectangles.mockRestore();
    paths.mockRestore();
  }
});

it('fills assigned cells and bolds only the assigned label in a shared cell', async () => {
  const rectangles = jest.spyOn(PDFPage.prototype, 'drawRectangle');
  const text = jest.spyOn(PDFPage.prototype, 'drawText');
  try {
    await generateSchedulePdf([{
      id: 'service', name: 'Sunday morning',
      columns: ['Greeter', 'Choir', 'Piano'].map(name => ({ id: name, name, offset: 0 })),
      rows: [{ id: 'jan-3', date: '2027-01-03', time: '11:00', cells: [
        [{ text: 'Alex A.' }, { text: 'Sam B.', highlighted: true }, { text: 'Open' }],
        [{ text: 'All', highlighted: true }], [{ text: 'Pat C.' }],
      ] }],
    }], '2027-01-01', '2027-03-31', '2026-12-28');
    const boxes = rectangles.mock.calls.map(([options]) => options!).slice(1);
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box.color).toEqual(rgb(0.81, 0.95, 0.85));
    }
    const font = (name: string) => text.mock.calls.find(([label]) => label.includes(name))?.[1]?.font?.name;
    expect(font('Alex A.')).toBe(StandardFonts.Helvetica);
    expect(font('Sam B.')).toBe(StandardFonts.HelveticaBold);
    expect(font('Open')).toBe(StandardFonts.Helvetica);
    expect(font('Pat C.')).toBe(StandardFonts.Helvetica);
    expect(text.mock.calls.find(([label]) => label === 'All')?.[1]?.font?.name).toBe(StandardFonts.HelveticaBold);
  } finally {
    rectangles.mockRestore();
    text.mockRestore();
  }
});
