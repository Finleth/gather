import { useState } from 'react';
import { Icon } from '../_components/Icon';
import type { Person, Team, Slot } from './types';

export function Avatar({ person, size = 'normal' }: { person?: Person; size?: 'small' | 'normal' }) {
  return <span className={`avatar ${size}`} style={{ background: person?.color ?? '#e4e9e4' }}>{person?.initials ?? '?'}</span>;
}

export function TeamFilter({ value, teams, label, onChange }: { value: string; teams: Team[]; label: string; onChange: (value: string) => void }) {
  return <label className="page-filter"><span>Team</span><select aria-label={label} value={value} onChange={event => onChange(event.target.value)}><option value="all">All teams</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>;
}

export function PersonEventBadges({ person, slots }: { person: Person; slots: Slot[] }) {
  const [expanded, setExpanded] = useState(false);
  const events = person.slots.map(id => slots.find(slot => slot.id === id)).filter(slot => slot !== undefined);
  const maxVisible = 3;
  const overflow = events.length - maxVisible;
  const visibleEvents = expanded ? events : events.slice(0, maxVisible);

  if (events.length === 0) return <span className="text-xs text-soft">No events</span>;

  return (
    <div className="person-event-badges">
      {visibleEvents.map(event => <span className="soft-pill green-pill compact-pill" key={event.id}>{event.name}</span>)}
      {overflow > 0 && (
        <button type="button" className="soft-pill green-pill compact-pill person-event-more" aria-expanded={expanded} onClick={() => setExpanded(current => !current)}>
          {expanded ? 'Show less' : `+${overflow}`}
          <span className="sr-only">{expanded ? ` for ${person.name}` : ` more events for ${person.name}`}</span>
        </button>
      )}
    </div>
  );
}

export function PeopleDirectory({ people, teams, slots, filterTeamId, onFilterTeam, onInvite, onEdit }: {
  people: Person[];
  teams: Team[];
  slots: Slot[];
  filterTeamId: string;
  onFilterTeam: (teamId: string) => void;
  onInvite: () => void;
  onEdit: (person: Person) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">SHARED DIRECTORY</div>
          <h1>People</h1>
          <p>See which events each person is assigned to.</p>
        </div>
        <div className="heading-actions flex gap-2 compact:w-full">
          <TeamFilter value={filterTeamId} teams={teams} label="Filter people by team" onChange={onFilterTeam} />
          <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>
        </div>
      </div>
      <section className="panel directory-panel">
        <div className="directory-toolbar">
          <h2>{people.length} {people.length === 1 ? 'person' : 'people'}</h2>
          <span className="soft-pill green-pill">{people.filter(person => person.active).length} active</span>
        </div>
        {people.length ? (
          <div className="overflow-x-auto">
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="w-2/5">Events</th>
                  <th scope="col">Teams</th>
                  <th scope="col">Unavailable</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Edit profile</span></th>
                </tr>
              </thead>
              <tbody>
                {people.map(person => (
                  <tr key={person.id}>
                    <th scope="row">
                      <div className="table-person">
                        <Avatar person={person} />
                        <span><strong>{person.name}</strong><small>{person.email}</small></span>
                      </div>
                    </th>
                    <td><PersonEventBadges person={person} slots={slots} /></td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {teams.filter(team => person.teams.includes(team.id)).map(team => <span className="soft-pill green-pill compact-pill" key={team.id}>{team.shortName}</span>)}
                      </div>
                    </td>
                    <td>{person.blackouts.length ? `${person.blackouts.length} ${person.blackouts.length === 1 ? 'date' : 'dates'}` : 'None'}</td>
                    <td>{person.active ? <span className="people-status-active"><i /> Active</span> : 'Inactive'}</td>
                    <td><button type="button" className="row-action" aria-label={`Edit ${person.name}`} onClick={() => onEdit(person)}><Icon name="edit" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="empty-state m-0">No people match this team.</p>}
      </section>
    </>
  );
}

