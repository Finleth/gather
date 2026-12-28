import { render, screen } from '@testing-library/react';
import { MonthCalendar } from './Calendar';

it('shows each roster status once on a mixed day and explains the markers', () => {
  const date = '2026-12-23';
  render(<MonthCalendar today={date} selectedDate={date} showRosterStatus onSelect={jest.fn()} events={[
    { date, status: 'published' },
    { date, status: 'draft' },
    { date, status: 'unassigned' },
    { date, status: 'draft' },
    { date: '2026-12-24', status: 'canceled' },
  ]} />);

  const mixedDay = screen.getByRole('button', { name: /December 23, 2026, Unassigned, Draft, Published/i, pressed: true });
  expect(Array.from(mixedDay.querySelectorAll('[data-status]'), marker => marker.getAttribute('data-status')))
    .toEqual(['unassigned', 'draft', 'published']);
  for (const label of ['Unassigned', 'Draft', 'Published', 'Canceled']) {
    expect(screen.getByText(label)).toBeVisible();
  }
  expect(screen.getByRole('button', { name: /December 24, 2026, Canceled/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /December 25, 2026$/i }).querySelector('[data-status]')).toBeNull();
});
