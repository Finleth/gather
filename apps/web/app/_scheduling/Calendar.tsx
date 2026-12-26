import { useState } from 'react';
import type { Person } from '../_people/types';
import type { Slot } from '../_services/types';
import type { ScheduledEvent } from './types';
import { Icon } from '../_components/Icon';
import { Avatar } from '../_people/Avatar';
import { monthDate, dateLabel, eventStaffing } from './schedule';
import { CalendarDates } from './CalendarDates';

export function MonthCalendar({ today, selectedDate, events, onSelect, onMonthChange }: {
  today: string;
  selectedDate?: string;
  events: readonly Pick<ScheduledEvent, 'date'>[];
  onSelect: (date: string) => void;
  onMonthChange?: (monthStart: string) => void;
}) {
  const [overviewMonth, setOverviewMonth] = useState<string>();
  const baseDate = selectedDate ?? overviewMonth ?? today;
  const [cursor, setCursor] = useState<{ base: string; date: string }>();
  const focusedDate = cursor?.base === baseDate ? cursor.date : baseDate;
  const month = focusedDate;
  const scheduledDays = new Set(events.map(event => event.date));

  function changeMonth(offset: number) {
    const next = monthDate(month, offset);
    setCursor(undefined);
    if (!selectedDate) {
      setOverviewMonth(next);
      onMonthChange?.(next);
    }
    else onSelect(next === monthDate(today, 0) ? today : next);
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
      <CalendarDates today={today} focusedDate={focusedDate} selectedDate={selectedDate} scheduledDays={scheduledDays}
        onFocusDate={date => {
          setCursor({ base: baseDate, date });
          onMonthChange?.(monthDate(date, 0));
        }} onSelect={onSelect} />
      <div className="calendar-legend">
        <span><i className="size-[5px] rounded-full bg-[#c28b69]" /> Service scheduled</span>
        <button onClick={() => onSelect(today)}>
          {selectedDate ? 'Today' : <>Open calendar <Icon name="arrow" /></>}
        </button>
      </div>
    </section>
  );
}

export function EventRow({ event, people, slot, status, onClick }: {
  event: ScheduledEvent; people: Pick<Person, 'id' | 'name' | 'initials' | 'color'>[];
  slot?: Slot; status?: 'Draft' | 'Canceled'; onClick: () => void;
}) {
  const staffing = eventStaffing(event, slot);
  const assigned = people.length === 0 ? 'Unassigned' : people.length === 1 ? people[0].name : `${people.length} assigned`;
  const details = event.segments
    ? `${event.time} · ${event.oneOff ? 'One-off service · ' : ''}${event.segments.length} ${event.segments.length === 1 ? 'segment' : 'segments'}`
    : `${event.time} · ${staffing.mode === 'all' ? 'All available' : `${staffing.count} needed`}`;
  return <button className={`event-row ${event.segments ? 'service-event-row' : ''}`} onClick={onClick}><span className="event-date flex flex-col items-center gap-0.5"><strong>{dateLabel(event.date, { day: '2-digit' })}</strong><small>{dateLabel(event.date, { month: 'short' }).toUpperCase()}</small></span><span className="event-marker rounded-sm" style={{ background: slot?.color ?? '#b88361' }} /><span className="event-info flex min-w-0 flex-1 flex-col gap-1"><strong>{event.title}</strong><small>{details}{status && ` · ${status}`}</small></span><span className="assigned-person assigned-group"><span className="assigned-avatars" aria-hidden="true">{people.slice(0, 3).map(person => <Avatar key={person.id} person={person} size="small" />)}</span><span>{assigned}</span></span><span className="event-open"><Icon name="arrow" /></span></button>;
}
