import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { fullDate, monthDate, rosterStatusLabels, rosterStatuses, weekdays, type RosterStatus } from './schedule';

export type CalendarMarker = RosterStatus | 'scheduled';
const calendarMarkers: CalendarMarker[] = [...rosterStatuses, 'scheduled'];

export type CalendarDateState = {
  pressed: boolean;
  label?: string;
  range?: 'start' | 'inside' | 'end';
};

export function CalendarDates({ today, focusedDate, selectedDate, scheduledDays, servingDays, onFocusDate, onSelect, focusOnOpen, dateState, onHoverDate }: {
  today: string;
  focusedDate: string;
  selectedDate?: string;
  scheduledDays?: ReadonlyMap<string, ReadonlySet<CalendarMarker>>;
  servingDays?: ReadonlySet<string>;
  onFocusDate: (date: string) => void;
  onSelect: (date: string) => void;
  focusOnOpen?: boolean;
  dateState?: (date: string) => CalendarDateState;
  onHoverDate?: (date: string | undefined) => void;
}) {
  const dates = useRef<HTMLDivElement>(null);
  const keyboardHint = useId();
  const moveFocus = useRef(false);
  const firstDay = new Date(monthDate(focusedDate, 0)).getUTCDay();
  const days = new Date(monthDate(focusedDate, 1, 0)).getUTCDate();

  useLayoutEffect(() => {
    if (moveFocus.current) {
      dates.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
      moveFocus.current = false;
    }
  }, [focusedDate]);

  function moveDate(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const next = new Date(date);
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -next.getUTCDay(), End: 6 - next.getUTCDay() };
    if (event.key in offsets) next.setUTCDate(next.getUTCDate() + offsets[event.key]);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const offset = event.key === 'PageUp' ? -1 : 1;
      const last = new Date(date);
      last.setUTCMonth(last.getUTCMonth() + offset + 1, 0);
      next.setUTCMonth(next.getUTCMonth() + offset, Math.min(next.getUTCDate(), last.getUTCDate()));
    } else return;
    event.preventDefault();
    const nextDate = next.toISOString().slice(0, 10);
    if (nextDate === focusedDate || nextDate < '0001-01-01' || nextDate > '9999-12-31') return;
    moveFocus.current = true;
    onFocusDate(nextDate);
  }

  return <>
    <div className="mt-[19px] grid grid-cols-7 text-center text-xs font-bold text-soft" aria-hidden="true">
      {weekdays.map(day => <span key={day}>{day}</span>)}
    </div>
    <div ref={dates} className="dates-grid mt-[9px] grid grid-cols-7 gap-y-1 text-center" role="group" aria-label="Calendar dates" aria-describedby={keyboardHint}>
      {Array.from({ length: firstDay }, (_, index) => <span key={index} />)}
      {Array.from({ length: days }, (_, index) => {
        const day = index + 1;
        const date = monthDate(focusedDate, 0, day);
        const statuses = scheduledDays?.get(date);
        const markers = statuses ? calendarMarkers.filter(status => statuses.has(status)) : [];
        const focused = date === focusedDate;
        const state = dateState?.(date);
        const serving = servingDays?.has(date);
        const label = [fullDate.format(new Date(date)),
          ...markers.map(marker => marker === 'scheduled' ? 'service scheduled' : rosterStatusLabels[marker]),
          serving && 'You’re serving', state?.label].filter(Boolean).join(', ');
        return <button type="button" key={date}
          aria-label={label}
          aria-current={date === today ? 'date' : undefined}
          aria-pressed={state?.pressed ?? (selectedDate ? date === selectedDate : undefined)}
          data-range={state?.range}
          data-serving={serving ? '' : undefined}
          tabIndex={focused ? 0 : -1}
          data-initial-focus={focusOnOpen && focused ? '' : undefined}
          onFocus={() => onFocusDate(date)}
          onPointerEnter={() => onHoverDate?.(date)}
          onPointerLeave={() => onHoverDate?.(undefined)}
          onKeyDown={event => moveDate(event, date)}
          onClick={() => onSelect(date)}
        >
          {day}{markers.length > 0 && <span className="calendar-day-markers" aria-hidden="true">
            {markers.map(marker => <span key={marker} className="schedule-status-marker" data-status={marker} />)}
          </span>}
        </button>;
      })}
    </div>
    <p className="sr-only" id={keyboardHint}>Use arrow keys to move by day or week, Home and End to move within a week, and Page Up or Page Down to move by month. Press Enter or Space to select a date.</p>
  </>;
}
