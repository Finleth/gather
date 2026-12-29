import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../_accounts/api';
import { ServiceNotes } from './ServiceNotes';

jest.mock('../_accounts/api', () => ({
  ...jest.requireActual('../_accounts/api'), api: jest.fn(),
}));
const request = jest.mocked(api);
const occurrenceId = '676fbc45-cc56-4cb2-a6be-788fc2d00053';
const path = 'occurrences/' + occurrenceId + '/notes';
const entry = {
  revision: 1, text: 'Hymns 14 and 501\nhttps://example.org/hymns',
  updatedAt: '2027-01-02T18:00:00.000Z', author: { firstName: 'Alex', lastName: 'Lee' },
};

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ServiceNotes occurrenceId={occurrenceId} viewerId="member" /></QueryClientProvider>);
}

afterEach(() => request.mockReset());

it('displays the note and its links in their own area, separate from attribution and actions', async () => {
  request.mockResolvedValue({ current: entry });
  mount();

  const link = await screen.findByRole('link', { name: 'https://example.org/hymns' });
  const noteArea = link.closest('.service-note-area');
  expect(noteArea).not.toBeNull();
  expect(noteArea).toHaveTextContent(entry.text, { normalizeWhitespace: false });
  expect(within(screen.getByRole('region', { name: 'Service notes' })).getByText(/Alex Lee/)).toBeVisible();
  expect(noteArea).not.toContainElement(screen.getByText(/Alex Lee/));
  expect(noteArea).not.toContainElement(screen.getByRole('button', { name: 'Edit notes' }));
});

it('saves a shared multiline note and shows history only after the note changes', async () => {
  const edited = { ...entry, revision: 2, text: 'Hymn 14 only' };
  request.mockResolvedValueOnce({ current: null }).mockResolvedValueOnce({ current: entry })
    .mockResolvedValueOnce({ current: edited }).mockResolvedValueOnce({ items: [edited, entry] });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Add notes' }));
  expect(screen.queryByRole('button', { name: 'View history' })).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Notify assigned people' })).toBeChecked();
  fireEvent.change(screen.getByRole('textbox', { name: 'Service notes' }), { target: { value: entry.text } });
  fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
  expect(await screen.findByRole('link', { name: 'https://example.org/hymns' })).toHaveAttribute('href', 'https://example.org/hymns');
  expect(request).toHaveBeenCalledWith(path, { expectedRevision: 0, text: entry.text, notify: true }, 'PATCH');
  expect(screen.queryByRole('button', { name: 'View history' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit notes' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Service notes' }), { target: { value: edited.text } });
  fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'View history' }));
  expect(await screen.findByRole('list', { name: 'Note history' })).toHaveTextContent('Hymns 14 and 501');
});

it('preserves the draft when another member saves and requires review before retrying', async () => {
  request.mockResolvedValueOnce({ current: entry })
    .mockRejectedValueOnce(new ApiError(409, 'STALE_SERVICE_NOTES'))
    .mockResolvedValueOnce({ current: { ...entry, revision: 2, text: 'Hymn 50' } })
    .mockResolvedValueOnce({ current: { ...entry, revision: 3, text: 'Hymn 400' } });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit notes' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Service notes' }), { target: { value: 'Hymn 400' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Notify assigned people' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone updated the notes');
  expect(screen.getByRole('textbox')).toHaveValue('Hymn 400');
  expect(screen.getByRole('button', { name: 'Save notes' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Review latest' }));
  expect(await screen.findByText('Hymn 50')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
  await waitFor(() => expect(request).toHaveBeenLastCalledWith(path, {
    expectedRevision: 2, text: 'Hymn 400', notify: false,
  }, 'PATCH'));
  expect(await screen.findByText('Hymn 400')).toBeInTheDocument();
});
