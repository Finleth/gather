import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OccurrenceView } from '@gather/shared';
import { api } from '../_accounts/api';
import { PrintScheduleDialog } from './PrintScheduleDialog';
import { generateSchedulePdf } from './generateSchedulePdf';

jest.mock('../_accounts/api', () => ({ api: jest.fn() }));
jest.mock('./generateSchedulePdf', () => ({ generateSchedulePdf: jest.fn() }));

const segment: OccurrenceView['segments'][number] = {
  id: '10000000-0000-4000-8000-000000000001', name: 'Pick up donuts', printName: 'Donuts',
  teamId: '20000000-0000-4000-8000-000000000001', teamName: 'Hospitality',
  startOffsetMinutes: -30, endOffsetMinutes: -25, staffing: { mode: 'count', count: 1 }, canceled: false,
  people: [{ id: '30000000-0000-4000-8000-000000000001', firstName: 'Sam', lastName: 'Brown' }],
};

function occurrence(id: string, name: string, status: OccurrenceView['status']): OccurrenceView {
  return { id, date: '2027-01-03', originalDate: '2027-01-03', timezone: 'America/Los_Angeles',
    name, status, time: '11:00', revision: 0, segments: [segment] };
}

it('previews and downloads the same PDF of published rosters, then releases it when the range changes', async () => {
  const mockApi = jest.mocked(api);
  mockApi.mockResolvedValue({ items: [
    occurrence('40000000-0000-4000-8000-000000000001~2027-01-03', 'Sunday morning', 'published'),
    occurrence('40000000-0000-4000-8000-000000000002~2027-01-03', 'Sunday evening', 'published'),
    occurrence('40000000-0000-4000-8000-000000000003~2027-01-03', 'Sunday draft', 'draft'),
  ] });
  const createObjectURL = jest.fn().mockReturnValueOnce('blob:quarter').mockReturnValueOnce('blob:general').mockReturnValueOnce('blob:month');
  const revokeObjectURL = jest.fn();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  jest.mocked(generateSchedulePdf).mockResolvedValue({ bytes: new Uint8Array([37, 80, 68, 70]), pageCount: 1 });
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = jest.fn();
  render(<QueryClientProvider client={client}>
    <PrintScheduleDialog viewerId={segment.people[0].id} month="2027-01-01" today="2027-01-01" onClose={onClose} />
  </QueryClientProvider>);
  const dialog = within(screen.getByRole('dialog', { name: 'Print schedule' }));
  expect(dialog.getByLabelText('Start date')).toHaveFocus();
  const preview = await dialog.findByTitle('Schedule PDF preview');
  expect(mockApi).toHaveBeenCalledWith('schedules?from=2027-01-01&to=2027-03-31&includeDrafts=false');
  expect(jest.mocked(generateSchedulePdf).mock.calls[0][0].map(service => service.name)).toEqual(['Sunday morning', 'Sunday evening']);
  expect(createObjectURL.mock.calls[0][0].type).toBe('application/pdf');
  expect(preview).toHaveAttribute('src', 'blob:quarter');
  expect(dialog.getByRole('link', { name: 'Open PDF to print' })).toHaveAttribute('href', 'blob:quarter');
  expect(dialog.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', 'blob:quarter');
  expect(dialog.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', 'Serving-schedule-2027-01-01-to-2027-03-31.pdf');

  const highlights = dialog.getByRole('checkbox', { name: 'Highlight my assignments' });
  expect(highlights).toBeChecked();
  const firstLabel = () => jest.mocked(generateSchedulePdf).mock.calls.at(-1)![0][0].rows[0].cells[0][0];
  expect(firstLabel()).toEqual({ text: 'Sam B.', highlighted: true });
  await user.click(highlights);
  expect(highlights).not.toBeChecked();
  expect(await dialog.findByTitle('Schedule PDF preview')).toHaveAttribute('src', 'blob:general');
  expect(dialog.getByRole('link', { name: 'Open PDF to print' })).toHaveAttribute('href', 'blob:general');
  expect(dialog.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', 'blob:general');
  expect(firstLabel()).toEqual({ text: 'Sam B.' });
  expect(mockApi).toHaveBeenCalledTimes(1);
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:quarter');

  fireEvent.change(dialog.getByLabelText('End date'), { target: { value: '2027-04-01' } });
  expect(dialog.getByRole('alert')).toHaveTextContent('at most three months');
  expect(dialog.queryByRole('link', { name: 'Download PDF' })).toBeNull();
  expect(dialog.queryByTitle('Schedule PDF preview')).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:general');
  await user.click(dialog.getByRole('button', { name: 'One month' }));
  expect(await dialog.findByTitle('Schedule PDF preview')).toHaveAttribute('src', 'blob:month');
  expect(firstLabel()).toEqual({ text: 'Sam B.' });
  expect(mockApi).toHaveBeenLastCalledWith('schedules?from=2027-01-01&to=2027-01-31&includeDrafts=false');
});
