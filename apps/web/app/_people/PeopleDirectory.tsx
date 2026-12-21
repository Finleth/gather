import { useState } from 'react';
import { Icon } from '../_components/Icon';
import type { Person } from './types';
import type { Team } from '../_teams/types';
import type { Slot } from '../_services/types';
import { Avatar } from './Avatar';
import { TeamFilter } from '../_teams/TeamFilter';
import { PeopleCard, usePeopleCardLayout } from './PeopleCard';

export function PersonEventBadges({ person, slots, expandable = true }: { person: Person; slots: Slot[]; expandable?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const events = person.slots.map(id => slots.find(slot => slot.id === id)).filter(slot => slot !== undefined);
  const maxVisible = 3;
  const overflow = events.length - maxVisible;
  const visibleEvents = expanded ? events : events.slice(0, maxVisible);

  if (events.length === 0) return <span className="text-xs text-soft">No events</span>;

  return (
    <span className="person-event-badges">
      {visibleEvents.map(event => <span className="soft-pill green-pill compact-pill" key={event.id}>{event.name}</span>)}
      {overflow > 0 && (expandable ? (
        <button type="button" className="soft-pill green-pill compact-pill person-event-more" aria-expanded={expanded} onClick={() => setExpanded(current => !current)}>
          {expanded ? 'Show less' : `+${overflow}`}
          <span className="sr-only">{expanded ? ` for ${person.name}` : ` more events for ${person.name}`}</span>
        </button>
      ) : <span className="soft-pill compact-pill">+{overflow} more</span>)}
    </span>
  );
}

function TeamBadges({ person, teams }: { person: Person; teams: Team[] }) {
  return <span className="flex flex-wrap gap-1">
    {teams.filter(team => person.teams.includes(team.id)).map(team => <span className="soft-pill green-pill compact-pill" key={team.id}>{team.shortName}</span>)}
  </span>;
}

function unavailableDates(person: Person) {
  return person.blackouts.length ? `${person.blackouts.length} ${person.blackouts.length === 1 ? 'date' : 'dates'}` : 'None';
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
  const cards = usePeopleCardLayout();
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
      <section className={`panel directory-panel${cards ? ' directory-cards-panel' : ''}`}>
        <div className="directory-toolbar">
          <h2>{people.length} {people.length === 1 ? 'person' : 'people'}</h2>
          <span className="soft-pill green-pill">{people.filter(person => person.active).length} active</span>
        </div>
        {people.length ? (cards ? <div className="people-cards">
          {people.map(person => <PeopleCard key={person.id} name={person.name} person={person} email={person.email}
            status={person.active ? 'active' : 'inactive'} onOpen={() => onEdit(person)}
            events={<PersonEventBadges person={person} slots={slots} expandable={false} />}
            teams={person.teams.length ? <TeamBadges person={person} teams={teams} /> : 'None'}
            unavailable={unavailableDates(person)} />)}
        </div> : (
          <div className="relative overflow-x-auto">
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
                      <TeamBadges person={person} teams={teams} />
                    </td>
                    <td>{unavailableDates(person)}</td>
                    <td>{person.active ? <span className="people-status-active"><i /> Active</span> : 'Inactive'}</td>
                    <td><button type="button" className="row-action" aria-label={`Edit ${person.name}`} onClick={() => onEdit(person)}><Icon name="edit" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )) : <p className="empty-state m-0">No people match this team.</p>}
      </section>
    </>
  );
}
