import { useState } from 'react';
import { Icon } from '../_components/Icon';
import { initialServices, initialSlots, initialTeams } from './fixtures';
import { buildSchedule } from './generateSchedule';
import { TeamFilter } from './PeopleDirectory';
import { RecurringServiceGroup } from './RecurringServices';
import { compareTimes, fullDate, monthDate, segmentTeamId } from './schedule';
import type { ScheduledEvent } from './types';

// Generate from templates only. The preview's saved events contain volunteer IDs.
export function sampleEvents(today: string) {
  const rangeEnd = monthDate(today, 2, 0);
  return buildSchedule({
    start: new Date(today), end: new Date(rangeEnd), rangeStart: today, rangeEnd,
    events: [], services: initialServices, teamSlots: initialSlots, teamPeople: [],
  }).candidates;
}

export function SampleTeams({ onSchedule }: { onSchedule: (teamId: string) => void }) {
  return <>
    <div className="page-heading">
      <div><div className="eyebrow">WORKSPACE</div><h1>Teams</h1><p>Explore the recurring segments each team covers.</p></div>
    </div>
    <div className="grid grid-cols-3 gap-3.5 compact:grid-cols-1 compact:gap-2.5">
      {initialTeams.map(team => {
        const slots = initialSlots.filter(slot => slot.teamId === team.id);
        return <article className="panel slot-card flex flex-col items-start" key={team.id}>
          <span className="slot-glyph mb-4" style={{ background: team.color + '20', color: team.color }}><Icon name="people" /></span>
          <div className="panel-kicker">{slots.length} RECURRING SEGMENTS</div>
          <h2>{team.name}</h2>
          <p className="flex-1 pb-5 leading-relaxed">{slots.map(slot => slot.name).join(' · ')}</p>
          <button className="text-button" aria-label={'View schedule for ' + team.name} onClick={() => onSchedule(team.id)}>
            View schedule <Icon name="arrow" />
          </button>
        </article>;
      })}
    </div>
  </>;
}

export function SampleServices({ events }: { events: ScheduledEvent[] }) {
  const [team, setTeam] = useState('all');
  const roles = initialSlots.filter(slot => team === 'all' || slot.teamId === team)
    .sort((a, b) => compareTimes(a.time, b.time));
  return <>
    <div className="page-heading">
      <div><div className="eyebrow">SERVICES AND SEGMENTS</div><h1>Services</h1></div>
      <TeamFilter value={team} teams={initialTeams} label="Filter service segments by team" onChange={setTeam} />
    </div>
    {initialServices.map(service => {
      const segments = roles.filter(slot => slot.serviceId === service.id);
      return segments.length > 0 && <RecurringServiceGroup key={service.id} service={service}
        roles={segments} teams={initialTeams} events={events} />;
    })}
  </>;
}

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
