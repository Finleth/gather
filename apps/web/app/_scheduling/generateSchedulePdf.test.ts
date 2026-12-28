/** @jest-environment node */
import { PDFDocument } from 'pdf-lib';
import { generateSchedulePdf } from './generateSchedulePdf';

it('generates a landscape Letter PDF with text for an ordinary quarter', async () => {
  const { bytes, pageCount } = await generateSchedulePdf([{
    id: 'service', name: 'Sunday morning',
    columns: [{ id: 'greeter', name: 'Greeter', offset: 0 }],
    rows: [{ id: 'jan-3', date: '2027-01-03', time: '11:00', cells: [['José R.']] }],
  }], '2027-01-01', '2027-03-31', '2026-12-28');
  const pdf = await PDFDocument.load(bytes);
  expect(pageCount).toBe(1);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
  expect(pdf.getTitle()).toBe('Serving schedule');
});
