import { Icon } from '../_components/Icon';
import { compareTimes } from '../_scheduling/schedule';
import type { ScheduledEvent } from '../_scheduling/types';
import { TeamFilter } from '../_teams/TeamFilter';
import type { Team } from '../_teams/types';
import { RecurringServiceGroup } from './RecurringServices';
import type { RecurringService, Slot } from './types';

type Props = {
  services: RecurringService[];
  slots: Slot[];
  teams: Team[];
  events?: ScheduledEvent[];
  team: string;
  onFilter: (id: string) => void;
  editor?: {
    openService: (service?: RecurringService) => void;
    openSlot: (slot?: Slot, serviceId?: string) => void;
  };
};

export function ServicesView({ services, slots, teams, events, team, onFilter, editor }: Props) {
  const roles = slots.filter(slot => team === 'all' || slot.teamId === team)
    .sort((a, b) => compareTimes(a.time, b.time));

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow">SERVICES AND SEGMENTS</div>
        <h1>Services</h1>
        {editor && <p>Create a recurring service, then set each segment’s time, team and staffing.</p>}
      </div>
      <div className={editor ? 'heading-actions flex gap-2 compact:w-full' : undefined}>
        <TeamFilter value={team} teams={teams} label="Filter service segments by team" onChange={onFilter} />
        {editor && <button className="button primary" onClick={() => editor.openService()}><Icon name="plus" /> Add service</button>}
      </div>
    </div>
    {services.map(service => {
      const segments = roles.filter(slot => slot.serviceId === service.id);
      if (!editor && !segments.length) return null;
      return <RecurringServiceGroup key={service.id} service={service} roles={segments} teams={teams} events={events}
        onEditService={editor && (() => editor.openService(service))}
        onAddRole={editor && (() => editor.openSlot(undefined, service.id))}
        onEditRole={editor && (slot => editor.openSlot(slot))} />;
    })}
    {services.length === 0 && <p className="empty-state">No recurring services yet.</p>}
    {editor && events && <section className="note-panel">
      <span className="note-icon">✳</span>
      <p><strong>Frequency applies to fixed headcounts</strong><br />For segments with a fixed headcount, percentages guide the time between assignments. Segments set to All include everyone who opted into that segment and is available.</p>
    </section>}
  </>;
}
