import { useState } from 'react';
import type { Person } from '../_people/types';
import type { Slot } from '../_services/types';
import type { ScheduledEvent } from './types';
import { Icon } from '../_components/Icon';
import { Avatar, type AvatarPerson } from '../_people/Avatar';
import { monthDate, dateLabel, eventStaffing, rosterStatusLabels, rosterStatuses, type RosterStatus } from './schedule';
import { CalendarDates, type CalendarMarker } from './CalendarDates';

export function MonthCalendar({ today, selectedDate, events, personal, showRosterStatus, onSelect, onMonthChange }: {
  today: string;
  selectedDate?: string;
  events: readonly { date: string; status?: RosterStatus; serving?: boolean }[];
  personal?: boolean;
  showRosterStatus?: boolean;
  onSelect: (date: string) => void;
  onMonthChange?: (monthStart: string) => void;
}) {
  const [overviewMonth, setOverviewMonth] = useState<string>();
  const baseDate = selectedDate ?? overviewMonth ?? today;
  const [cursor, setCursor] = useState<{ base: string; date: string }>();
  const focusedDate = cursor?.base === baseDate ? cursor.date : baseDate;
  const month = focusedDate;
  const monthStart = monthDate(month, 0);
  const monthEnd = monthDate(month, 1, 0);
  const scheduledDays = new Map<string, Set<CalendarMarker>>();
  const servingDays = new Set<string>();
  const visibleMarkers = new Set<CalendarMarker>();
  for (const event of events) {
    if (event.date < monthStart || event.date > monthEnd) continue;
    if (event.serving) servingDays.add(event.date);
    if (personal) continue;
    const marker = showRosterStatus && event.status ? event.status : 'scheduled';
    const markers = scheduledDays.get(event.date) ?? new Set<CalendarMarker>();
    markers.add(marker);
    scheduledDays.set(event.date, markers);
    visibleMarkers.add(marker);
  }
  const legend: CalendarMarker[] = personal ? [] : showRosterStatus
    ? rosterStatuses.filter(status => status !== 'canceled' || visibleMarkers.has(status)) : ['scheduled'];
  if (showRosterStatus && visibleMarkers.has('scheduled')) legend.push('scheduled');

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
          <div className="panel-kicker">{personal ? 'MY ASSIGNMENTS' : 'YOUR MONTH'}</div>
          <h2 aria-live="polite">{dateLabel(month, { month: 'long', year: 'numeric' })}</h2>
        </div>
        <div className="month-controls flex gap-1">
          <button onClick={() => changeMonth(-1)} aria-label="Previous month">‹</button>
          <button onClick={() => changeMonth(1)} aria-label="Next month">›</button>
        </div>
      </div>
      <CalendarDates today={today} focusedDate={focusedDate} selectedDate={selectedDate} scheduledDays={scheduledDays} servingDays={servingDays}
        onFocusDate={date => {
          setCursor({ base: baseDate, date });
          onMonthChange?.(monthDate(date, 0));
        }} onSelect={onSelect} />
      <div className="calendar-legend">
        <div className="calendar-legend-markers">
          {(personal || servingDays.size > 0) && <span>
            <span className="serving-day-sample" aria-hidden="true">21</span>
            You’re serving
          </span>}
          {legend.map(marker => <span key={marker}>
            <span className="schedule-status-marker" data-status={marker} aria-hidden="true" />
            {marker === 'scheduled' ? 'Service scheduled' : rosterStatusLabels[marker]}
          </span>)}
        </div>
        <button onClick={() => onSelect(today)}>
          {selectedDate ? 'Today' : <>Open calendar <Icon name="arrow" /></>}
        </button>
      </div>
    </section>
  );
}

export function EventRow({ event, people, slot, status, myAssignments, hasNotes, onClick }: {
  event: ScheduledEvent; people: (Pick<Person, 'id' | 'name'> & AvatarPerson)[];
  slot?: Slot; status?: RosterStatus; myAssignments?: string[]; hasNotes?: boolean; onClick: () => void;
}) {
  const staffing = eventStaffing(event, slot);
  const assigned = !status && people.length === 0 ? 'Unassigned' : people.length === 1 ? people[0].name : `${people.length} assigned`;
  const details = event.segments
    ? `${event.time} · ${event.oneOff ? 'One-off service · ' : ''}${event.segments.length} ${event.segments.length === 1 ? 'segment' : 'segments'}`
    : `${event.time} · ${staffing.mode === 'all' ? 'All available' : `${staffing.count} needed`}`;
  return <button className={`event-row ${event.segments ? 'service-event-row' : ''}`} onClick={onClick}>
    <span className="event-date flex flex-col items-center gap-0.5">
      <strong>{dateLabel(event.date, { day: '2-digit' })}</strong>
      <small>{dateLabel(event.date, { month: 'short' }).toUpperCase()}</small>
    </span>
    <span className="event-marker rounded-sm" style={{ background: slot?.color ?? '#b88361' }} />
    <span className="event-info flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong>{event.title}</strong>
        {hasNotes && <span className="inline-flex" title="Has service notes"><Icon name="services" /><span className="sr-only">Has service notes</span></span>}
        {status && <span className="event-status" data-status={status}>
          <span className="schedule-status-marker" data-status={status} aria-hidden="true" />
          {rosterStatusLabels[status]}
        </span>}
      </span>
      <small>{details}</small>
      {!!myAssignments?.length && <span className="event-my-assignment">
        <strong>You’re serving</strong> · {myAssignments.join(', ')}
      </span>}
    </span>
    <span className="assigned-person assigned-group">
      <span className="assigned-avatars" aria-hidden="true">
        {people.slice(0, 3).map(person => <Avatar key={person.id} person={person} size="small" />)}
      </span>
      <span>{assigned}</span>
    </span>
    <span className="event-open"><Icon name="arrow" /></span>
  </button>;
}
