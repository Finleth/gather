import { initialSlots } from '../_services/fixtures';
import { initialTeams } from '../_teams/fixtures';
import { compareTimes, fullDate, segmentTeamId } from './schedule';
import type { ScheduledEvent } from './types';

export function SampleDay({ date, events }: { date: string; events: ScheduledEvent[] }) {
  const services = events.filter(event => event.date === date);
  return <section className="panel schedule-full" aria-labelledby="schedule-day">
    <div aria-live="polite">
      <div className="panel-kicker">{services.length} {services.length === 1 ? 'SERVICE' : 'SERVICES'}</div>
      <h2 id="schedule-day">{fullDate.format(new Date(date))}</h2>
    </div>
    {services.map(service => <div key={service.id}>
      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
        <strong>{service.title} · {service.time}</strong><span className="soft-pill green-pill">Unassigned</span>
      </div>
      <ol className="m-0 list-none border-t border-line p-0" aria-label={service.title + ' segments'}>
        {service.segments?.slice().sort((a, b) => compareTimes(a.time, b.time)).map(segment => {
          const team = initialTeams.find(item => item.id === segmentTeamId(segment, initialSlots));
          const { mode, count } = segment.staffing;
          return <li className="service-role-row" key={segment.id}>
            <span className="service-role-time">{segment.time}</span>
            <div className="service-role-details"><h3>{segment.title}</h3><p>{team?.name}</p></div>
            <span className="service-role-staffing">{mode === 'all' ? 'All available' : count + ' needed'}</span>
          </li>;
        })}
      </ol>
    </div>)}
    {!services.length && <div className="empty-state">No sample services for this day.</div>}
  </section>;
}
