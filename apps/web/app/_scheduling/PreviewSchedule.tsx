import { Icon } from '../_components/Icon';
import type { Person } from '../_people/types';
import type { Slot } from '../_services/types';
import { TeamFilter } from '../_teams/TeamFilter';
import type { Team } from '../_teams/types';
import { EventRow, MonthCalendar } from './Calendar';
import { compareTimes, eventPersonIds, filterSchedule, fullDate, previewAssignmentNames } from './schedule';
import type { ScheduledEvent } from './types';

type Props = {
  viewerId: string;
  today: string;
  date: string;
  filter: string;
  teams: Team[];
  slots: Slot[];
  people: Person[];
  events: ScheduledEvent[];
  onFilter: (id: string) => void;
  onSelect: (date: string) => void;
  onOpen: (event: ScheduledEvent) => void;
  onAdd: () => void;
  onGenerate: () => void;
};

export function PreviewSchedule({
  viewerId, today, date, filter, teams, slots, people, events, onFilter, onSelect, onOpen, onAdd, onGenerate,
}: Props) {
  const visible = filterSchedule(events, slots, filter).map(event => {
    const myAssignments = previewAssignmentNames(event, viewerId);
    return { ...event, myAssignments, serving: myAssignments.length > 0 };
  });
  const dayEvents = visible.filter(event => event.date === date).sort((a, b) => compareTimes(a.time, b.time));
  return <>
    <div className="page-heading flex-wrap">
      <div><h1>Schedule</h1><p>Select a day to see its services and assignments.</p></div>
      <div className="heading-actions flex flex-wrap gap-2 compact:w-full">
        <TeamFilter value={filter} teams={teams} label="Filter schedule by team" onChange={onFilter} />
        <button className="button secondary" onClick={onAdd}><Icon name="plus" /> Add one-off service</button>
        <button className="button primary" onClick={onGenerate}><Icon name="calendar" /> Generate schedule</button>
      </div>
    </div>
    <div className="schedule-layout">
      <MonthCalendar today={today} selectedDate={date} events={visible} onSelect={onSelect} />
      <section className="panel schedule-full" aria-labelledby="schedule-day">
        <div aria-live="polite">
          <div className="panel-kicker">{dayEvents.length} {dayEvents.length === 1 ? 'SERVICE' : 'SERVICES'}</div>
          <h2 id="schedule-day">{fullDate.format(new Date(date))}</h2>
        </div>
        {dayEvents.map(event => <EventRow key={event.id} event={event} myAssignments={event.myAssignments}
          people={people.filter(person => eventPersonIds(event).includes(person.id))}
          slot={slots.find(item => item.id === event.slotId)} onClick={() => onOpen(event)} />)}
        {dayEvents.length === 0 && <div className="empty-state">
          {filter === 'all' ? 'No services scheduled for this day.' : 'No services scheduled for this team on this day.'}
        </div>}
      </section>
    </div>
  </>;
}
