import { Icon } from '../_components/Icon';
import { initialSlots } from '../_services/fixtures';
import { initialTeams } from './fixtures';

export function SampleTeams({ onSchedule }: { onSchedule: (teamId: string) => void }) {
  return <>
    <div className="page-heading">
      <div><div className="eyebrow">WORKSPACE</div><h1>Teams</h1><p>Explore the recurring segments each team covers.</p></div>
    </div>
    <div className="grid grid-cols-3 gap-3.5 compact:grid-cols-1 compact:gap-2.5">
      {initialTeams.map(team => {
        const slots = initialSlots.filter(slot => slot.teamId === team.id);
        return <article className="panel slot-card flex flex-col items-start" key={team.id}>
          <span className="slot-glyph mb-4" style={{ background: team.color + '20', color: team.color }}><Icon name="people" /></span>
          <div className="panel-kicker">{slots.length} RECURRING SEGMENTS</div>
          <h2>{team.name}</h2>
          <p className="flex-1 pb-5 leading-relaxed">{slots.map(slot => slot.name).join(' · ')}</p>
          <button className="text-button" aria-label={'View schedule for ' + team.name} onClick={() => onSchedule(team.id)}>
            View schedule <Icon name="arrow" />
          </button>
        </article>;
      })}
    </div>
  </>;
}
