import type { Team } from './types';

export function TeamBadges({ teamIds, teams, empty }: { teamIds: string[]; teams: Team[]; empty?: string }) {
  const memberships = teams.filter(team => teamIds.includes(team.id));
  return <span className="flex flex-wrap gap-1">
    {memberships.length ? memberships.map(team => <span className="soft-pill green-pill compact-pill" key={team.id}>{team.shortName}</span>) : empty}
  </span>;
}
