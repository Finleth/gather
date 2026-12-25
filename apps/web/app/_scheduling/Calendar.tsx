import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Person } from '../_people/types';
import type { Slot } from '../_services/types';
import type { ScheduledEvent } from './types';
import { Icon } from '../_components/Icon';
import { Avatar } from '../_people/Avatar';
import { weekdays, fullDate, monthDate, dateLabel, eventStaffing } from './schedule';

export function MonthCalendar({ today, selectedDate, events, onSelect }: {
  today: string;
  selectedDate?: string;
  events: ScheduledEvent[];
  onSelect: (date: string) => void;
}) {
  const [overviewMonth, setOverviewMonth] = useState<string>();
  const baseDate = selectedDate ?? overviewMonth ?? today;
  const [cursor, setCursor] = useState<{ base: string; date: string }>();
  const focusedDate = cursor?.base === baseDate ? cursor.date : baseDate;
  const month = focusedDate;
  const dates = useRef<HTMLDivElement>(null);
  const keyboardHint = useId();
  const moveFocus = useRef(false);

  useLayoutEffect(() => {
    if (moveFocus.current) {
      dates.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
      moveFocus.current = false;
    }
  }, [focusedDate]);
  const firstDay = new Date(monthDate(month, 0)).getUTCDay();
  const days = new Date(monthDate(month, 1, 0)).getUTCDate();
  const scheduledDays = new Set(events.map(event => event.date));

  function changeMonth(offset: number) {
    const next = monthDate(month, offset);
    setCursor(undefined);
    if (!selectedDate) setOverviewMonth(next);
    else onSelect(next === monthDate(today, 0) ? today : next);
  }

  function moveDate(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const next = new Date(date);
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -next.getUTCDay(), End: 6 - next.getUTCDay() };
    if (event.key in offsets) next.setUTCDate(next.getUTCDate() + offsets[event.key]);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const day = next.getUTCDate();
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + (event.key === 'PageUp' ? -1 : 1));
      const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(day, last));
    } else return;
    event.preventDefault();
    const nextDate = next.toISOString().slice(0, 10);
    if (nextDate === focusedDate) return;
    moveFocus.current = true;
    setCursor({ base: baseDate, date: nextDate });
  }

  return (
    <section className="panel mini-calendar">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="panel-kicker">YOUR MONTH</div>
          <h2 aria-live="polite">{dateLabel(month, { month: 'long', year: 'numeric' })}</h2>
        </div>
        <div className="month-controls flex gap-1">
          <button onClick={() => changeMonth(-1)} aria-label="Previous month">‹</button>
          <button onClick={() => changeMonth(1)} aria-label="Next month">›</button>
        </div>
      </div>
      <div className="mt-[19px] grid grid-cols-7 text-center text-xs font-bold text-soft">
        {weekdays.map(day => <span key={day}>{day}</span>)}
      </div>
      <div ref={dates} className="dates-grid mt-[9px] grid grid-cols-7 gap-y-1 text-center" role="group" aria-label="Calendar dates" aria-describedby={keyboardHint}>
        {Array.from({ length: firstDay }, (_, index) => <span key={index} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const date = monthDate(month, 0, day);
          const scheduled = scheduledDays.has(date);
          return (
            <button
              key={date}
              aria-label={fullDate.format(new Date(date)) + (scheduled ? ', service scheduled' : '')}
              aria-current={date === today ? 'date' : undefined}
              aria-pressed={selectedDate ? date === selectedDate : undefined}
              tabIndex={date === focusedDate ? 0 : -1}
              onFocus={() => setCursor({ base: baseDate, date })}
              onKeyDown={event => moveDate(event, date)}
              onClick={() => onSelect(date)}
            >
              {day}{scheduled && <i />}
            </button>
          );
        })}
      </div>
      <p className="sr-only" id={keyboardHint}>Use arrow keys to move by day or week, Home and End to move within a week, and Page Up or Page Down to move by month. Press Enter or Space to select a date.</p>
      <div className="calendar-legend">
        <span><i className="size-[5px] rounded-full bg-[#c28b69]" /> Service scheduled</span>
        <button onClick={() => onSelect(today)}>
          {selectedDate ? 'Today' : <>Open calendar <Icon name="arrow" /></>}
        </button>
      </div>
    </section>
  );
}

export function EventRow({ event, people, slot, onClick }: { event: ScheduledEvent; people: Person[]; slot?: Slot; onClick: () => void }) {
  const staffing = eventStaffing(event, slot);
  const assigned = people.length === 0 ? 'Unassigned' : people.length === 1 ? people[0].name : `${people.length} assigned`;
  const details = event.segments
    ? `${event.time} · ${event.oneOff ? 'One-off service · ' : ''}${event.segments.length} ${event.segments.length === 1 ? 'segment' : 'segments'}`
    : `${event.time} · ${staffing.mode === 'all' ? 'All available' : `${staffing.count} needed`}`;
  return <button className={`event-row ${event.segments ? 'service-event-row' : ''}`} onClick={onClick}><span className="event-date flex flex-col items-center gap-0.5"><strong>{dateLabel(event.date, { day: '2-digit' })}</strong><small>{dateLabel(event.date, { month: 'short' }).toUpperCase()}</small></span><span className="event-marker rounded-sm" style={{ background: slot?.color ?? '#b88361' }} /><span className="event-info flex min-w-0 flex-1 flex-col gap-1"><strong>{event.title}</strong><small>{details}</small></span><span className="assigned-person assigned-group"><span className="assigned-avatars" aria-hidden="true">{people.slice(0, 3).map(person => <Avatar key={person.id} person={person} size="small" />)}</span><span>{assigned}</span></span><span className="event-open"><Icon name="arrow" /></span></button>;
}
