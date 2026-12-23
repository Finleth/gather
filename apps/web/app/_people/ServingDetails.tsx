import type { EventBadge } from '@gather/shared';
import { dayNames, formatTimeInputValue } from '../_scheduling/schedule';
import { TeamBadges } from '../_teams/TeamBadges';
import type { Team } from '../_teams/types';

function recurrence(details: NonNullable<EventBadge['details']>) {
  if (details.repeatMode === 'monthly-date') return `Monthly · day ${details.dayOfMonth}`;
  const day = dayNames[details.day ?? 0];
  if (!details.weeksOfMonth.length) return 'No service weeks selected';
  if (details.weeksOfMonth.length === 5) return `Every ${day}`;
  const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
  return `${details.weeksOfMonth.map(week => ordinals[week - 1]).join(' & ')} ${day}`;
}

export function ServingDetails({ name, events, teams }: { name: string; events: EventBadge[]; teams: Team[] }) {
  const groups = new Map<string, EventBadge[]>();
  for (const event of events) {
    const key = event.details?.serviceId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return <section className="serving-details" aria-label={`Serving details for ${name}`}>
    {events.length === 0 ? <p className="text-xs text-soft m-0">No segments selected.</p> : [...groups].map(([key, segments]) => (
      <div key={key} className="serving-details-group">
        <h3 className="serving-details-heading">{segments[0].details?.serviceName ?? 'Serving preferences'}</h3>
        <ul className="serving-details-list flex flex-col">
          {segments.map(segment => <li key={segment.id}>
            <span className="serving-time">{segment.details && formatTimeInputValue(segment.details.time)}</span>
            <strong className="serving-segment-name">{segment.name}</strong>
            {segment.details && <div className="serving-meta">
              <TeamBadges teams={teams} teamIds={[segment.details.teamId]} />
              <span>{recurrence(segment.details)}</span>
            </div>}
          </li>)}
        </ul>
      </div>
    ))}
  </section>;
}
