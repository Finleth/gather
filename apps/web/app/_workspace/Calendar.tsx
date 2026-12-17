import { useState } from 'react';
import { type Person, type Slot, type ScheduledEvent } from './types';
import { Icon } from '../_components/Icon';
import { Avatar } from './PeopleDirectory';
import { weekdays, fullDate, monthDate, dateLabel, eventStaffing } from './schedule';

export function MonthCalendar({ today, selectedDate, events, onSelect }: {
  today: string;
  selectedDate?: string;
  events: ScheduledEvent[];
  onSelect: (date: string) => void;
}) {
  const [overviewMonth, setOverviewMonth] = useState<string>();
  const month = selectedDate ?? overviewMonth ?? today;
  const firstDay = new Date(monthDate(month, 0)).getUTCDay();
  const days = new Date(monthDate(month, 1, 0)).getUTCDate();
  const scheduledDays = new Set(events.map(event => event.date));

  function changeMonth(offset: number) {
    const next = monthDate(month, offset);
    if (!selectedDate) setOverviewMonth(next);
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
      <div className="mt-[19px] grid grid-cols-7 text-center text-[8px] font-bold text-[#a4ada6]">
        {weekdays.map(day => <span key={day}>{day}</span>)}
      </div>
      <div className="dates-grid mt-[9px] grid grid-cols-7 gap-y-1 text-center">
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
              onClick={() => onSelect(date)}
            >
              {day}{scheduled && <i />}
            </button>
          );
        })}
      </div>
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
  const details = event.oneOff && event.segments
    ? `${event.time} · One-off service · ${event.segments.length} ${event.segments.length === 1 ? 'segment' : 'segments'}`
    : event.segments ? `${event.time} · ${event.segments.length} segments · ${people.length} people assigned` : `${event.time} · ${staffing.mode === 'all' ? 'All available' : `${staffing.count} needed`}`;
  return <button className={`event-row ${event.segments ? 'service-event-row' : ''}`} onClick={onClick}><div className="event-date flex w-[31px] flex-none flex-col items-center gap-0.5"><strong>{dateLabel(event.date, { day: '2-digit' })}</strong><small>{dateLabel(event.date, { month: 'short' }).toUpperCase()}</small></div><span className="h-[29px] w-[3px] flex-none rounded-sm" style={{ background: slot?.color ?? '#b88361' }} /><span className="event-info flex min-w-0 flex-1 flex-col gap-1"><strong>{event.title}</strong><small>{details}</small></span><span className="assigned-person assigned-group">{people.slice(0, 3).map(person => <Avatar key={person.id} person={person} size="small" />)}<span>{assigned}</span></span><span className="event-open"><Icon name="arrow" /></span></button>;
}
