import { render, screen, within } from '@testing-library/react';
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

it('shows a serving highlight alongside roster statuses and keeps it on the selected date', () => {
  const date = '2026-12-23';
  render(<MonthCalendar today={date} selectedDate={date} showRosterStatus onSelect={jest.fn()} events={[
    { date, status: 'draft', serving: true },
    { date, status: 'published' },
    { date: '2026-12-24', status: 'published' },
  ]} />);

  const day = screen.getByRole('button', { name: /December 23, 2026, Draft, Published, You’re serving/i, pressed: true });
  expect(day).toHaveAttribute('data-serving');
  expect(day).toHaveAttribute('aria-current', 'date');
  expect(day.querySelectorAll('[data-status]')).toHaveLength(2);
  expect(within(day).getByText('23')).not.toHaveClass('serving-day-number');
  const otherDay = screen.getByRole('button', { name: /December 24, 2026, Published$/i });
  expect(otherDay).not.toHaveAttribute('data-serving');
  expect(screen.getByText('You’re serving')).toBeVisible();
});
