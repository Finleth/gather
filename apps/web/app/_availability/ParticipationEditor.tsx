import { useState } from 'react';
import { Icon } from '../_components/Icon';
import { ProfileCard, ProfilePageHeader } from '../_people/PersonProfileLayout';
import type { Person } from '../_people/types';
import type { Team } from '../_teams/types';
import { TeamCheckboxes } from '../_teams/TeamCheckboxes';
import { SegmentOptions } from './SegmentPreferenceFields';
import { UnavailableDateFields } from './UnavailableDateFields';
import type { Slot, RecurringService } from '../_services/types';

export function ParticipationEditor({ person, teams, slots, services, onSave, selfService = false }: {
  person: Person; teams: Team[]; slots: Slot[]; services: RecurringService[]; onSave: (person: Person) => void; selfService?: boolean;
}) {
  const [draft, setDraft] = useState(person);
  const available = slots.filter(slot => draft.teams.includes(slot.teamId));

  const [firstName, ...lastNames] = person.name.split(' ');
  return <form className="person-profile-form" onSubmit={event => {
    event.preventDefault();
    onSave({ ...draft, slots: draft.slots.filter(id => available.some(slot => slot.id === id)) });
  }}>
    {!selfService && <ProfilePageHeader person={{ firstName, lastName: lastNames.join(' ') }} avatar={person} actions={
      <button type="submit" className="button primary">Save preferences <Icon name="check" /></button>
    } />}
    <div className={selfService ? 'account-section-panel' : 'person-profile-grid'}>
      {!selfService && <ProfileCard title="Account details" icon="profile">
        <dl className="grid gap-3 text-xs text-soft">
          <div><dt>Name</dt><dd className="m-0 mt-1 font-semibold text-deep">{person.name}</dd></div>
          <div><dt>Email</dt><dd className="m-0 mt-1 text-deep wrap-anywhere">{person.email}</dd></div>
          <div><dt>Status</dt><dd className="m-0 mt-1 text-deep">{person.active ? 'Active' : 'Inactive'}</dd></div>
        </dl>
      </ProfileCard>}
      <div className="profile-participation-column">
        <ProfileCard title="Teams" icon="teams" className="profile-teams">
          <TeamCheckboxes teams={teams} selected={draft.teams} onChange={teams => setDraft({ ...draft, teams })} />
        </ProfileCard>
        <ProfileCard title="Segments" icon="calendar" className="profile-segments" id="segments">
          <SegmentOptions segments={available.map(slot => ({ id: slot.id, name: slot.name, serviceId: slot.serviceId,
            serviceName: services.find(service => service.id === slot.serviceId)?.name ?? '', staffingMode: slot.staffing.mode }))}
            selectedIds={draft.slots} frequencies={draft.frequency}
            onToggle={(id, selected) => setDraft({ ...draft,
              slots: selected ? [...draft.slots, id] : draft.slots.filter(value => value !== id),
              frequency: { ...draft.frequency, [id]: draft.frequency[id] ?? 100 },
            })}
            onFrequency={(id, frequency) => setDraft({ ...draft, frequency: { ...draft.frequency, [id]: frequency } })} />
          <div className="border-t border-line pt-4">
            <UnavailableDateFields dates={draft.blackouts} onChange={blackouts => setDraft({ ...draft, blackouts })}
              hasUnsavedChanges={draft.blackouts.join() !== person.blackouts.join()} />
          </div>
        </ProfileCard>
      </div>
      {selfService && <div className="flex justify-end"><button type="submit" className="button primary">Save preferences</button></div>}
    </div>
  </form>;
}
