import { useEffect, useMemo, useState } from 'react';
import type { PreviewAccount } from '../_accounts/preview';
import { initialPeople } from '../_people/fixtures';
import type { Person } from '../_people/types';
import { initialEvents } from '../_scheduling/fixtures';
import { enforceTeamAssignments, localDate, normalizeServiceEvents } from '../_scheduling/schedule';
import type { ScheduledEvent } from '../_scheduling/types';
import { initialServices, initialSlots } from '../_services/fixtures';
import type { RecurringService, Slot } from '../_services/types';
import { initialTeams } from '../_teams/fixtures';
import type { Team } from '../_teams/types';

function loadState<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function useSaveState(loaded: boolean, key: string, value: unknown) {
  useEffect(() => {
    if (loaded) window.localStorage.setItem(key, JSON.stringify(value));
  }, [loaded, key, value]);
}

export function usePreviewData(accounts: PreviewAccount[]) {
  const [today, setToday] = useState('');
  const loaded = Boolean(today);
  const [savedPeople, setPeople] = useState<Person[]>(initialPeople);
  const people = useMemo(() => {
    const members = accounts.filter(account => account.status === 'active');
    const existing = new Map(savedPeople.map(person => [person.id, person]));
    for (const member of members) {
      existing.set(member.id, {
        color: '#d9e7d8', frequency: {}, slots: [], teams: [], blackouts: [], active: true,
        ...existing.get(member.id),
        id: member.id, name: `${member.firstName} ${member.lastName}`, email: member.email,
        initials: member.firstName[0] + member.lastName[0],
      });
    }
    return Array.from(existing.values());
  }, [accounts, savedPeople]);
  const [slots, setSlots] = useState<Slot[]>(initialSlots);
  const [services, setServices] = useState<RecurringService[]>(initialServices);
  const [events, setEvents] = useState<ScheduledEvent[]>([]);
  const [workspaceTeams, setWorkspaceTeams] = useState<Team[]>(initialTeams);

  useEffect(() => {
    const currentDate = localDate();
    setToday(currentDate);
    const savedPeople = loadState('community-scheduler-v8-people', initialPeople);
    const savedServices = loadState('community-scheduler-v1-services', initialServices);
    const oldSlots = loadState('community-scheduler-v9-roles', loadState('community-scheduler-v8-roles', initialSlots));
    const savedSlots = oldSlots.map<Slot>(slot => ({
      ...slot,
      serviceId: slot.serviceId ?? (slot.day === 3 ? 'wednesday-evening' : 'sunday-morning'),
      name: slot.id === 'orchestra' ? 'Orchestra · Hymns 1–3' : slot.id === 'hymns' ? 'Hymns 1–3' : slot.id === 'hymn4' ? 'Closing hymn' : slot.name,
      repeatMode: 'weekday',
      weeksOfMonth: slot.weeksOfMonth ?? (slot.firstOnly ? [1] : slot.id === 'orchestra' ? [1, 3] : slot.id === 'hymns' ? [2, 4, 5] : [1, 2, 3, 4, 5]),
      dayOfMonth: slot.dayOfMonth ?? 1,
    }));
    const savedTeams = loadState('community-scheduler-v8-teams', initialTeams);
    const oldEvents = loadState('community-scheduler-v9-events', loadState('community-scheduler-v8-events', initialEvents(currentDate)));
    const savedEvents = normalizeServiceEvents(oldEvents, savedSlots, savedServices);
    setPeople(savedPeople);
    setSlots(savedSlots);
    setServices(savedServices);
    setEvents(enforceTeamAssignments(savedEvents, savedPeople, savedSlots, savedTeams[0]?.id ?? ''));
    setWorkspaceTeams(savedTeams);
  }, []);
  useEffect(() => {
    if (!today) return;
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(localDate()), midnight.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [today]);
  useSaveState(loaded, 'community-scheduler-v8-people', people);
  useSaveState(loaded, 'community-scheduler-v9-roles', slots);
  useSaveState(loaded, 'community-scheduler-v1-services', services);
  useSaveState(loaded, 'community-scheduler-v9-events', events);
  useSaveState(loaded, 'community-scheduler-v8-teams', workspaceTeams);

  return { today, people, setPeople, slots, setSlots, services, setServices,
    events, setEvents, workspaceTeams, setWorkspaceTeams };
}
