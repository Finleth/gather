import type { Team } from './types';

export function TeamBadges({ teamIds, teams, empty }: { teamIds: string[]; teams: Team[]; empty?: string }) {
  const memberships = teams.filter(team => teamIds.includes(team.id));
  return <span className="flex flex-wrap gap-1">
    {memberships.length ? memberships.map(team => <span className="team-tag-chip soft-pill compact-pill" key={team.id}
      style={{ backgroundColor: `${team.color}20`, color: `color-mix(in srgb, ${team.color} 45%, black)` }}>
      {team.shortName}
    </span>) : empty}
  </span>;
}
