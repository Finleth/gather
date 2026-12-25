import { useId, useState } from 'react';
import { unavailableDate } from '@gather/shared';
import { PreviewDialog } from '../_components/PreviewDialog';
import { CalendarDates, type CalendarDateState } from '../_scheduling/CalendarDates';
import { dateLabel, localDate, monthDate } from '../_scheduling/schedule';

const dateFormat = { month: 'short', day: 'numeric', year: 'numeric' } as const;

export function UnavailableDatePicker({ dates, onSelect, onClose }: {
  dates: string[];
  onSelect: (start: string, end: string) => void;
  onClose: () => void;
}) {
  const headingId = useId();
  const [today] = useState(localDate);
  const [focusedDate, setFocusedDate] = useState(today);
  const [start, setStart] = useState<string>();
  const [end, setEnd] = useState<string>();
  const [hoveredDate, setHoveredDate] = useState<string>();
  const [error, setError] = useState('');
  const previous = unavailableDate.safeParse(monthDate(focusedDate, -1)).data;
  const next = unavailableDate.safeParse(monthDate(focusedDate, 1)).data;
  const rangeEnd = end ?? hoveredDate ?? focusedDate;
  const unavailable = new Set(dates);

  function dateState(date: string): CalendarDateState {
    const pressed = unavailable.has(date);
    if (date === start) return { pressed: true, label: 'start date', range: 'start' };
    if (start && date === rangeEnd) return { pressed: !!end || pressed, label: end ? 'end date' : 'end date preview', range: 'end' };
    if (start && ((start < date && date < rangeEnd) || (rangeEnd < date && date < start))) {
      return { pressed: !!end || pressed, label: end ? 'in selected range' : 'in range preview', range: 'inside' };
    }
    return { pressed, label: pressed ? 'unavailable' : undefined };
  }

  function focusDate(date: string) {
    setFocusedDate(date);
    setHoveredDate(undefined);
  }

  function chooseDate(date: string) {
    setError('');
    if (!start || end) {
      setStart(date);
      setEnd(undefined);
      focusDate(date);
      return;
    }
    const [from, through] = start <= date ? [start, date] : [date, start];
    if (Date.parse(through) - Date.parse(from) >= 366 * 86_400_000) {
      setError('Add up to 366 days at a time.');
      return;
    }
    setStart(from);
    setEnd(through);
  }

  return <PreviewDialog headingId={headingId} onClose={onClose}>
    <div className="blackout-calendar">
      <h2 id={headingId}>Choose unavailable dates</h2>
      <p className="blackout-calendar-instructions" aria-live="polite" aria-atomic="true">
        {!start ? 'Choose the first unavailable day.' : <>
          <strong>{dateLabel(start, dateFormat)}{end && end !== start && ` through ${dateLabel(end, dateFormat)}`}</strong>.
          {end ? ' Select Add.' : ' Choose an end date or select Add for one day.'}
        </>}
      </p>
      <div className="month-controls blackout-calendar-month">
        <button type="button" aria-label="Previous month" disabled={!previous} onClick={() => previous && focusDate(previous)}>‹</button>
        <p aria-live="polite">{dateLabel(focusedDate, { month: 'long', year: 'numeric' })}</p>
        <button type="button" aria-label="Next month" disabled={!next} onClick={() => next && focusDate(next)}>›</button>
      </div>
      <CalendarDates today={today} focusedDate={focusedDate} dateState={dateState} onHoverDate={setHoveredDate}
        onFocusDate={focusDate} onSelect={chooseDate} focusOnOpen />
      <div className="blackout-calendar-footer">
        {error && <p role="alert">{error}</p>}
        <button type="button" className="button primary" disabled={!start || !!error} onClick={() => start && onSelect(start, end ?? start)}>Add</button>
      </div>
    </div>
  </PreviewDialog>;
}
