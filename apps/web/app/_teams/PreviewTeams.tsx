import { useState } from 'react';
import { Icon } from '../_components/Icon';
import type { Person } from '../_people/types';
import type { Slot } from '../_services/types';
import type { Team } from './types';

export function PreviewTeams({ teams, people, slots, onAdd, onFilter }: {
  teams: Team[];
  people: Person[];
  slots: Slot[];
  onAdd: () => void;
  onFilter: (teamId: string) => void;
}) {
  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow">FILTERS FOR PEOPLE AND SEGMENTS</div>
        <h1>Teams</h1>
        <p>Teams are tags for grouping people and recurring segments. Everyone stays in one shared directory and schedule.</p>
      </div>
      <button className="button primary" onClick={onAdd}><Icon name="plus" /> Add a team tag</button>
    </div>
    <div className="grid grid-cols-[repeat(3,1fr)] gap-3.5 compact:grid-cols-1 compact:gap-2.5">
      {teams.map(team => {
        const roleCount = slots.filter(slot => slot.teamId === team.id).length;
        const peopleCount = people.filter(person => person.teams.includes(team.id)).length;
        return <article className="panel slot-card workspace-team-card" key={team.id}>
          <div className="mb-5 flex items-start justify-between">
            <span className="slot-glyph" style={{ background: team.color + '20', color: team.color }}><Icon name="people" /></span>
            <button className="button secondary small-button" onClick={() => onFilter(team.id)}>Filter by tag <Icon name="arrow" /></button>
          </div>
          <div className="panel-kicker">TEAM TAG</div>
          <h2>{team.name}</h2>
          <p>Used to filter the shared schedule and directory</p>
          <div className="mt-[18px] mb-3 h-px bg-[#f0f2ef]" />
          <div className="flex justify-between text-[9px] text-[#8b978e]">
            <span>{peopleCount} people</span>
            <span>{roleCount} recurring {roleCount === 1 ? 'segment' : 'segments'}</span>
          </div>
        </article>;
      })}
    </div>
  </>;
}

export function TeamForm({ onSave }: { onSave: (name: string) => void }) {
  const [draft, setDraft] = useState('');
  return <>
    <div className="modal-icon mint"><Icon name="people" /></div>
    <div className="panel-kicker">GROW YOUR COMMUNITY</div>
    <h2>Add a team tag</h2>
    <p className="modal-intro">Create a tag that you can use to group people and recurring segments in the shared workspace.</p>
    <form className="modal-form" onSubmit={event => {
      event.preventDefault();
      if (draft.trim()) onSave(draft.trim());
    }}>
      <label>Team name<input required autoFocus placeholder="e.g. Greeters" value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <div className="form-note">People can have multiple tags.</div>
      <button className="button primary modal-submit" type="submit">Create tag <Icon name="arrow" /></button>
    </form>
  </>;
}
