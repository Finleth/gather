import type { Team } from './types';

export function TeamFilter({ value, teams, label, onChange }: { value: string; teams: Team[]; label: string; onChange?: (value: string) => void }) {
  return <label className="page-filter"><span>Team</span><select aria-label={label} value={value} disabled={!onChange} onChange={event => onChange?.(event.target.value)}><option value="all">All teams</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>;
}
