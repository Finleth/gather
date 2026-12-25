import { useId, useState } from 'react';
import { Icon } from '../_components/Icon';
import { ProfileCard, ProfilePageHeader } from '../_people/PersonProfileLayout';
import { dateLabel } from '../_scheduling/schedule';
import type { Person } from '../_people/types';
import type { Team } from '../_teams/types';
import { TeamCheckboxes } from '../_teams/TeamCheckboxes';
import { SegmentOptions } from './SegmentPreferenceFields';
import type { Slot, RecurringService } from '../_services/types';

function UnavailableDates({ dates, onChange }: { dates: string[]; onChange: (dates: string[]) => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState('');
  const errorId = useId();

  function addRange() {
    if (!start || !end || end < start) {
      setError('Choose a valid unavailable date range.');
      return;
    }
    const days = new Set(dates);
    const cursor = new Date(`${start}T12:00:00Z`);
    const last = new Date(`${end}T12:00:00Z`);
    while (cursor <= last) {
      days.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    onChange(Array.from(days).sort());
    setStart('');
    setEnd('');
    setError('');
  }

  return <>
    <div className="field-label">Unavailable date range</div>
    <div className="form-row">
      <label>From<input type="date" aria-invalid={!!error || undefined} aria-describedby={error ? errorId : undefined} value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>Through<input type="date" aria-invalid={!!error || undefined} aria-describedby={error ? errorId : undefined} value={end} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    <button type="button" className="button secondary add-blackout" onClick={addRange}>Add unavailable range</button>
    {error && <span id={errorId} role="alert">{error}</span>}
    {dates.length > 0 && <div className="blackout-list -mt-1.5 flex flex-wrap gap-[5px]">
      {dates.map(date => <button type="button" key={date} aria-label={`Remove unavailable date ${date}`}
        onClick={() => onChange(dates.filter(value => value !== date))}>{dateLabel(date)} <span>×</span></button>)}
    </div>}
  </>;
}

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
          <div className="person-profile-fields border-t border-line pt-4">
            <UnavailableDates dates={draft.blackouts} onChange={blackouts => setDraft({ ...draft, blackouts })} />
          </div>
        </ProfileCard>
      </div>
      {selfService && <div className="flex justify-end"><button type="submit" className="button primary">Save preferences</button></div>}
    </div>
  </form>;
}
