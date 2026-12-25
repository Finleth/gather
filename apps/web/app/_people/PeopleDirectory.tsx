import { EmailText } from './EmailText';
import { Icon } from '../_components/Icon';
import type { Person } from './types';
import type { Team } from '../_teams/types';
import type { Slot } from '../_services/types';
import { Avatar } from './Avatar';
import { TeamFilter } from '../_teams/TeamFilter';
import { TeamBadges } from '../_teams/TeamBadges';
import { PeopleCard, usePeopleCardLayout } from './PeopleCard';
import { EventBadges } from './EventBadges';

export function PersonEventBadges({ person, slots, expandable = true }: { person: Person; slots: Slot[]; expandable?: boolean }) {
  const events = person.slots.map(id => slots.find(slot => slot.id === id)).filter(slot => slot !== undefined);
  return <EventBadges name={person.name} events={events} expandable={expandable} />;
}

function unavailableDates(person: Person) {
  return person.blackouts.length ? `${person.blackouts.length} ${person.blackouts.length === 1 ? 'date' : 'dates'}` : 'None';
}

export function PeopleDirectory({ people, teams, slots, viewerId, filterTeamId, onFilterTeam, onInvite, onEdit }: {
  people: Person[];
  teams: Team[];
  slots: Slot[];
  viewerId: string;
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
          <p>See which segments each person is open to serving in.</p>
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
            isViewer={person.id === viewerId} actionLabel={person.id === viewerId ? `My account for ${person.name}` : undefined}
            status={person.active ? 'active' : 'inactive'} onOpen={() => onEdit(person)}
            events={<PersonEventBadges person={person} slots={slots} expandable={false} />}
            teams={<TeamBadges teamIds={person.teams} teams={teams} empty="None" />}
            unavailable={unavailableDates(person)} />)}
        </div> : (
          <div className="relative overflow-x-auto">
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col" className="w-[24%]">Person</th>
                  <th scope="col" className="w-[28%]">Serving</th>
                  <th scope="col" className="w-[16%]">Teams</th>
                  <th scope="col">Unavailable</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="w-px"><span className="sr-only">Edit profile</span></th>
                </tr>
              </thead>
              <tbody>
                {people.map(person => (
                  <tr key={person.id}>
                    <th scope="row">
                      <div className="table-person">
                        <Avatar person={person} />
                        <span><strong>{person.name}{person.id === viewerId && <small> (You)</small>}</strong><small><EmailText email={person.email} /></small></span>
                      </div>
                    </th>
                    <td><PersonEventBadges person={person} slots={slots} /></td>
                    <td>
                      <TeamBadges teamIds={person.teams} teams={teams} />
                    </td>
                    <td>{unavailableDates(person)}</td>
                    <td>{person.active ? <span className="people-status-active"><i /> Active</span> : 'Inactive'}</td>
                    <td><button type="button" className="directory-action" aria-label={person.id === viewerId ? `My account for ${person.name}` : `Edit ${person.name}`}
                      onClick={() => onEdit(person)}><Icon name={person.id === viewerId ? 'settings' : 'edit'} /></button></td>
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
