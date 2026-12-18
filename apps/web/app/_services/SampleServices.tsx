import { useState } from 'react';
import type { ScheduledEvent } from '../_scheduling/types';
import { initialTeams } from '../_teams/fixtures';
import { initialServices, initialSlots } from './fixtures';
import { ServicesView } from './ServicesView';

export function SampleServices({ events }: { events: ScheduledEvent[] }) {
  const [team, setTeam] = useState('all');
  return <ServicesView services={initialServices} slots={initialSlots} teams={initialTeams}
    events={events} team={team} onFilter={setTeam} />;
}
