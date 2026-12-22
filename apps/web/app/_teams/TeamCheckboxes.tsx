import type { Team } from './types';

export function TeamCheckboxes({ teams, selected, onChange, disabled, emptyMessage }: {
  teams: Pick<Team, 'id' | 'name'>[];
  selected: string[];
  onChange: (teamIds: string[]) => void;
  disabled?: boolean;
  emptyMessage?: string;
}) {
  return <fieldset className="slot-fieldset" disabled={disabled}>
    <legend>Teams</legend>
    {!teams.length && emptyMessage && <small className="field-hint">{emptyMessage}</small>}
    {teams.map(team => <label className="check-label" key={team.id}>
      <input type="checkbox" checked={selected.includes(team.id)} onChange={event => onChange(event.target.checked
        ? [...selected, team.id] : selected.filter(id => id !== team.id))} /> {team.name}
    </label>)}
  </fieldset>;
}
