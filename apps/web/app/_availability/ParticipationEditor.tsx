import { useState } from 'react';
import { Icon } from '../_components/Icon';
import { Avatar } from '../_people/Avatar';
import { dateLabel } from '../_scheduling/schedule';
import type { Person } from '../_people/types';
import type { Team } from '../_teams/types';
import type { Slot, RecurringService } from '../_services/types';

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
}

function UnavailableDates({ dates, onChange }: { dates: string[]; onChange: (dates: string[]) => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState('');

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
      <label>From<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>Through<input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    <button type="button" className="button secondary add-blackout" onClick={addRange}>Add unavailable range</button>
    {error && <span role="alert">{error}</span>}
    {dates.length > 0 && <div className="blackout-list -mt-1.5 flex flex-wrap gap-[5px]">
      {dates.map(date => <button type="button" key={date} aria-label={`Remove unavailable date ${date}`}
        onClick={() => onChange(dates.filter(value => value !== date))}>{dateLabel(date)} <span>×</span></button>)}
    </div>}
  </>;
}

export function ParticipationEditor({ person, teams, slots, services, onSave }: {
  person: Person; teams: Team[]; slots: Slot[]; services: RecurringService[]; onSave: (person: Person) => void;
}) {
  const [draft, setDraft] = useState(person);
  const available = slots.filter(slot => draft.teams.includes(slot.teamId));

  return <>
    <div className="modal-icon mint"><Avatar person={person} /></div>
    <div className="panel-kicker">SEGMENT PREFERENCES</div>
    <h2>{person.name}</h2>
    <p className="modal-intro">Choose segments for each service, set how often this person wants to serve and add unavailable dates.</p>
    <form className="modal-form" onSubmit={event => {
      event.preventDefault();
      onSave({ ...draft, slots: draft.slots.filter(id => available.some(slot => slot.id === id)) });
    }}>
      <fieldset className="slot-fieldset">
        <legend>Teams</legend>
        {teams.map(team => <label className="check-label" key={team.id}>
          <input type="checkbox" checked={draft.teams.includes(team.id)}
            onChange={() => setDraft({ ...draft, teams: toggle(draft.teams, team.id) })} /> {team.name}
        </label>)}
      </fieldset>
      <fieldset className="slot-fieldset">
        <legend>Open to these segments</legend>
        {!available.length && <small className="field-hint">Select a team to see available segments.</small>}
        {available.map(slot => {
          const selected = draft.slots.includes(slot.id);
          const frequency = draft.frequency[slot.id] ?? 100;
          return <div className="grid grid-cols-[minmax(120px,1fr)_minmax(110px,.8fr)] items-center gap-2.5" key={slot.id}>
            <label className="check-label">
              <input type="checkbox" checked={selected} onChange={() => setDraft({
                ...draft, slots: toggle(draft.slots, slot.id), frequency: { ...draft.frequency, [slot.id]: frequency },
              })} /> {slot.name} <small>{services.find(service => service.id === slot.serviceId)?.name}</small>
            </label>
            {slot.staffing.mode === 'all'
              ? <span className="text-right text-[8px] text-[#8b978e]">All eligible people are assigned</span>
              : selected && <label className="preference-frequency">
                <span>{frequency}%</span>
                <input aria-label={`${slot.name} frequency`} type="range" min="0" max="150" step="5" value={frequency}
                  onChange={event => setDraft({ ...draft, frequency: { ...draft.frequency, [slot.id]: Number(event.target.value) } })} />
              </label>}
          </div>;
        })}
      </fieldset>
      <small className="field-hint">100% is the standard rotation. Lower values mean fewer assignments.</small>
      <UnavailableDates dates={draft.blackouts} onChange={blackouts => setDraft({ ...draft, blackouts })} />
      <button className="button primary modal-submit" type="submit">Save preferences <Icon name="check" /></button>
    </form>
  </>;
}
