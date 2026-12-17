'use client';

import Link from 'next/link';
import { useState, useMemo, useEffect, type FormEvent } from 'react';
import { type Person, type Staffing, type RecurringService, type Slot, type Team, type EventSegment, type ServiceDraft, type ScheduledEvent } from './types';
import { Icon } from '../_components/Icon';
import { Avatar, PersonEventBadges, TeamFilter, PeopleDirectory } from './PeopleDirectory';
import { ParticipationEditor } from './ParticipationEditor';
import { ApprovalQueue } from './ApprovalQueue';
import { InviteLink } from './InviteLink';
import { signOut, type PreviewAccount } from '../_accounts/preview';
import { WorkspaceAccountLink } from './WorkspaceAccountLink';
import { fullDate, localDate, monthDate, dateLabel, compareTimes, compareServices, toTimeInputValue, formatTimeInputValue, eventStaffing, eventPersonIds, segmentTeamId, withSegments, enforceTeamAssignments, normalizeServiceEvents } from './schedule';
import { initialTeams, initialServices, initialSlots, initialPeople, defaultServiceDraft, initialEvents } from './fixtures';
import { MonthCalendar, EventRow } from './Calendar';
import { ServiceEditor } from './ServiceEditor';
import { ServiceSetupForm, RecurringServiceGroup } from './RecurringServices';
import { buildSchedule } from './generateSchedule';

type Section = 'Overview' | 'Schedule' | 'Teams' | 'People' | 'Services' | 'Approvals';

const workspaceNavigation = [
  { section: 'Overview', icon: 'overview' },
  { section: 'Schedule', icon: 'calendar' },
  { section: 'Teams', icon: 'people' },
  { section: 'People', icon: 'people' },
  { section: 'Services', icon: 'calendar' },
] as const;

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

export default function SchedulerPreview({ accounts, viewer }: {
  accounts: PreviewAccount[];
  viewer: PreviewAccount;
}) {
  const [today, setToday] = useState('');
  const loaded = Boolean(today);
  const [section, setSection] = useState<Section>('Overview');
  const approvals = accounts.filter(account => account.status === 'pending');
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
  const [scheduleTeamFilter, setScheduleTeamFilter] = useState('all');
  const [peopleTeamFilter, setPeopleTeamFilter] = useState('all');
  const [rolesTeamFilter, setRolesTeamFilter] = useState('all');
  const [modal, setModal] = useState<'generate' | 'oneoff' | 'service' | 'event' | 'slot' | 'profile' | 'team' | 'invite' | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [customStart, setRangeStart] = useState<string>();
  const [customEnd, setRangeEnd] = useState<string>();
  const rangeStart = customStart ?? today;
  const rangeEnd = customEnd ?? (today && monthDate(today, 2, 0));
  const [selectedDate, setSelectedDate] = useState('');
  const scheduleDate = selectedDate || today;
  const [serviceDraft, setServiceDraft] = useState<ServiceDraft>(defaultServiceDraft);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [slotDraft, setSlotDraft] = useState({ name: '', serviceId: initialServices[0].id, day: '0', time: '09:00', repeatMode: 'weekday' as 'weekday' | 'monthly-date', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: 'welcome' });
  const [teamDraft, setTeamDraft] = useState('');
  const [eventDraft, setEventDraft] = useState({ title: '', personIds: [] as string[], staffingMode: 'count', headcount: 1, useRoleDefault: true, segments: [] as EventSegment[] });
  const [profileDraft, setProfileDraft] = useState<Person | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  useEffect(() => {
    if (window.location.hash === '#approvals') setSection('Approvals');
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
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const teamSlots = slots;
  const teamPeople = people;
  const teamEvents = events;
  const nextEvents = useMemo(() => [...teamEvents].filter(event => event.date >= today).sort((a, b) => a.date.localeCompare(b.date) || compareTimes(a.time, b.time)), [teamEvents, today]);
  const scheduleEvents = useMemo(() => teamEvents.flatMap(event => {
    if (scheduleTeamFilter === 'all') return [event];
    if (event.segments) {
      const segments = event.segments.filter(segment => segmentTeamId(segment, slots) === scheduleTeamFilter);
      return segments.length ? [withSegments(event, segments)] : [];
    }
    const roleTeamId = event.slotId ? slots.find(slot => slot.id === event.slotId)?.teamId : undefined;
    return (roleTeamId ?? event.teamId) === scheduleTeamFilter ? [event] : [];
  }), [teamEvents, scheduleTeamFilter, slots]);
  const dayEvents = scheduleEvents.filter(event => event.date === scheduleDate).sort((a, b) => compareTimes(a.time, b.time));
  const directoryPeople = useMemo(() => people.filter(person => peopleTeamFilter === 'all' || person.teams.includes(peopleTeamFilter)), [people, peopleTeamFilter]);
  const orderedServices = useMemo(() => [...services].sort(compareServices), [services]);
  const visibleRoles = useMemo(() => slots
    .filter(slot => rolesTeamFilter === 'all' || slot.teamId === rolesTeamFilter)
    .sort((a, b) => compareTimes(a.time, b.time)), [slots, rolesTeamFilter]);
  const selectedRoleService = services.find(service => service.id === slotDraft.serviceId);
  const roleWeekChoices = selectedRoleService?.repeatMode === 'weekday' ? selectedRoleService.weeksOfMonth : [1, 2, 3, 4, 5];
  const currentEvent = events.find(event => event.id === selectedEvent);
  const currentEventSlot = currentEvent ? slots.find(slot => slot.id === currentEvent.slotId) : undefined;
  const currentEventDefaultStaffing: Staffing = currentEvent ? eventStaffing(currentEvent, currentEventSlot) : { mode: 'count', count: 1 };
  const effectiveEventMode = eventDraft.useRoleDefault ? currentEventDefaultStaffing.mode : eventDraft.staffingMode;

  function openSchedule(date = '') {
    setSelectedDate(date);
    setSection('Schedule');
    document.scrollingElement?.scrollTo(0, 0);
  }

  function notify(message: string) {
    setToast(message);
  }

  function generateSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const start = new Date(`${rangeStart}T12:00:00Z`);
    const end = new Date(`${rangeEnd}T12:00:00Z`);
    if (end < start) {
      notify('Choose an end date after the start date.');
      return;
    }
    const { candidates, generated } = buildSchedule({
      start, end, rangeStart, rangeEnd, events, services, teamSlots, teamPeople,
    });
    setEvents(candidates);
    setModal(null);
    openSchedule(section === 'Schedule' ? selectedDate : '');
    notify(generated.length ? `${generated.length} event${generated.length === 1 ? '' : 's'} added to the schedule.` : 'No open event slots in that date range.');
  }

  function createOneOffService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title')).trim();
    const date = String(data.get('date'));
    const time = formatTimeInputValue(String(data.get('time')));
    if (!title || !date || !time) return;
    const service: ScheduledEvent = { id: `one-${Date.now()}`, title, date, time, oneOff: true, segments: [], personIds: [] };
    setEvents(current => [...current, service]);
    setScheduleTeamFilter('all');
    setSelectedDate(date);
    openEvent(service);
  }

  function saveSegment(segment: EventSegment) {
    if (!currentEvent?.segments) return;
    function upsert(segments: EventSegment[]) {
      const next = segments.some(item => item.id === segment.id)
        ? segments.map(item => item.id === segment.id ? segment : item)
        : [...segments, segment];
      return next.sort((a, b) => compareTimes(a.time, b.time));
    }
    // Save the segment independently of any pending service name or assignment edits.
    setEvents(current => current.map(item => item.id === currentEvent.id ? withSegments(item, upsert(item.segments ?? [])) : item));
    setEventDraft(draft => ({ ...draft, segments: upsert(draft.segments) }));
  }

  function addService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const time = formatTimeInputValue(serviceDraft.time);
    if (time === null) {
      notify('Choose a valid service time.');
      return;
    }
    if (serviceDraft.repeatMode === 'weekday' && serviceDraft.weeksOfMonth.length === 0) {
      notify('Choose at least one week for this service.');
      return;
    }
    const service: RecurringService = { ...serviceDraft, id: selectedServiceId ?? `service-type-${Date.now()}`, name: serviceDraft.name.trim(), time };
    setServices(current => selectedServiceId ? current.map(item => item.id === selectedServiceId ? service : item) : [...current, service]);
    setSlots(current => current.map(slot => slot.serviceId === service.id ? { ...slot, day: service.day } : slot));
    setEvents(current => current.map(item => item.serviceId === service.id ? { ...item, title: service.name, time: service.time } : item));
    setModal(null);
    setSelectedServiceId(null);
    setServiceDraft(defaultServiceDraft);
    notify(selectedServiceId ? 'Service updated.' : 'Service created. Add recurring segments next.');
  }

  function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentEvent) return;
    if (currentEvent.segments) {
      setEvents(current => current.map(item => item.id === currentEvent.id
        ? withSegments({ ...item, title: eventDraft.title.trim() }, eventDraft.segments)
        : item));
      setModal(null);
      setSelectedEvent(null);
      notify('Service updated.');
      return;
    }
    const role = slots.find(slot => slot.id === currentEvent.slotId);
    const usesDefault = Boolean(role && eventDraft.useRoleDefault);
    const staffing: Staffing | undefined = !eventDraft.useRoleDefault
      ? { mode: eventDraft.staffingMode === 'all' ? 'all' : 'count', count: Math.max(1, Number(eventDraft.headcount) || 1) }
      : undefined;
    const targetStaffing = usesDefault && role ? role.staffing : staffing;
    const teamId = role?.teamId;
    const eligiblePeople = teamPeople.filter(person => person.active && teamId && person.teams.includes(teamId) && (!role || person.slots.includes(role.id)) && !person.blackouts.includes(currentEvent.date));
    const personIds = targetStaffing?.mode === 'all'
      ? eligiblePeople.map(person => person.id)
      : eventDraft.personIds.filter(personId => eligiblePeople.some(person => person.id === personId));
    setEvents(current => current.map(item => item.id === currentEvent.id ? { ...item, title: eventDraft.title.trim(), personIds, staffing } : item));
    setModal(null);
    setSelectedEvent(null);
    notify('Event updated.');
  }

  function addSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const time = formatTimeInputValue(slotDraft.time);
    if (time === null) {
      notify('Choose a valid segment time.');
      return;
    }
    const parentService = services.find(service => service.id === slotDraft.serviceId);
    if (!parentService) {
      notify('Create or choose a recurring service first.');
      return;
    }
    if (parentService.repeatMode === 'weekday' && !slotDraft.weeksOfMonth.some(week => parentService.weeksOfMonth.includes(week))) {
      notify('Choose at least one week when this service occurs.');
      return;
    }
    const staffing: Staffing = { mode: slotDraft.staffingMode === 'all' ? 'all' : 'count', count: Math.max(1, Number(slotDraft.headcount) || 1) };
    if (selectedSlotId) {
      const updatedSlots = slots.map(slot => slot.id === selectedSlotId ? { ...slot, name: slotDraft.name.trim(), serviceId: parentService.id, day: parentService.day, time, firstOnly: slotDraft.weeksOfMonth.length === 1 && slotDraft.weeksOfMonth[0] === 1, repeatMode: 'weekday' as const, weeksOfMonth: parentService.repeatMode === 'weekday' ? slotDraft.weeksOfMonth.filter(week => parentService.weeksOfMonth.includes(week)) : [1, 2, 3, 4, 5], dayOfMonth: 1, staffing, teamId: slotDraft.teamId } : slot);
      setSlots(updatedSlots);
      setEvents(current => enforceTeamAssignments(current, people, updatedSlots, workspaceTeams[0]?.id ?? ''));
    } else {
      const id = `slot-${Date.now()}`;
      setSlots(current => [...current, { id, name: slotDraft.name.trim(), serviceId: parentService.id, day: parentService.day, time, firstOnly: slotDraft.weeksOfMonth.length === 1 && slotDraft.weeksOfMonth[0] === 1, repeatMode: 'weekday', weeksOfMonth: parentService.repeatMode === 'weekday' ? slotDraft.weeksOfMonth.filter(week => parentService.weeksOfMonth.includes(week)) : [1, 2, 3, 4, 5], dayOfMonth: 1, color: workspaceTeams.find(team => team.id === slotDraft.teamId)?.color ?? '#688573', teamId: slotDraft.teamId, staffing }]);
    }
    setModal(null);
    setSelectedSlotId(null);
    setSlotDraft({ name: '', serviceId: services[0]?.id ?? '', day: String(services[0]?.day ?? 0), time: '09:00', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? 'welcome' });
    notify(selectedSlotId ? 'Recurring segment updated.' : 'Recurring segment created.');
  }

  function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = teamDraft.trim();
    if (!name) return;
    const id = `team-${Date.now()}`;
    const colors = ['#688573', '#c17d58', '#8682a1', '#68899a', '#b47b83'];
    const created = { id, name, shortName: name.split(/\s+/)[0].slice(0, 12), color: colors[workspaceTeams.length % colors.length] };
    setWorkspaceTeams(current => [...current, created]);
    setTeamDraft('');
    setModal(null);
    setSection('Overview');
    notify(`${name} created.`);
  }

  function saveProfile(updatedPerson: Person) {
    const updatedPeople = people.map(person => person.id === updatedPerson.id ? updatedPerson : person);
    setPeople(updatedPeople);
    setEvents(current => enforceTeamAssignments(current, updatedPeople, slots, workspaceTeams[0]?.id ?? ''));
    setModal(null);
    notify('Preferences saved.');
  }

  function openProfile(person: Person) {
    setProfileDraft({ ...person });
    setModal('profile');
  }

  function openEvent(row: ScheduledEvent) {
    // A filtered schedule row only contains the matching team's segments.
    const event = events.find(item => item.id === row.id) ?? row;
    setSelectedEvent(event.id);
    const role = slots.find(item => item.id === event.slotId);
    const staffing = eventStaffing(event, role);
    setEventDraft({ title: event.title, personIds: [...event.personIds], staffingMode: staffing.mode, headcount: staffing.count, useRoleDefault: Boolean(role && !event.staffing), segments: event.segments?.map(segment => ({ ...segment, personIds: [...segment.personIds] })) ?? [] });
    setModal('event');
  }

  function openService(service?: RecurringService) {
    setSelectedServiceId(service?.id ?? null);
    setServiceDraft(service ? { name: service.name, day: service.day, time: toTimeInputValue(service.time), repeatMode: service.repeatMode, weeksOfMonth: [...service.weeksOfMonth], dayOfMonth: service.dayOfMonth } : defaultServiceDraft);
    setModal('service');
  }

  function openSlot(slot?: Slot, parentServiceId?: string) {
    if (!services.length) {
      openService();
      return;
    }
    const serviceId = slot?.serviceId ?? parentServiceId ?? services[0].id;
    const parentService = services.find(service => service.id === serviceId);
    setSelectedSlotId(slot?.id ?? null);
    setSlotDraft(slot ? { name: slot.name, serviceId, day: String(parentService?.day ?? slot.day), time: toTimeInputValue(slot.time), repeatMode: 'weekday', weeksOfMonth: slot.weeksOfMonth ?? (slot.firstOnly ? [1] : parentService?.weeksOfMonth ?? [1, 2, 3, 4, 5]), dayOfMonth: 1, staffingMode: slot.staffing.mode, headcount: slot.staffing.count, teamId: slot.teamId } : { name: '', serviceId, day: String(parentService?.day ?? 0), time: '09:00', repeatMode: 'weekday', weeksOfMonth: parentService?.repeatMode === 'weekday' ? [...parentService.weeksOfMonth] : [1, 2, 3, 4, 5], dayOfMonth: 1, staffingMode: 'count', headcount: 1, teamId: workspaceTeams[0]?.id ?? 'welcome' });
    setModal('slot');
  }

  return (
    <main className="workspace flex min-h-screen">
      <aside className="sidebar">
        <a className="brand" href="#home" onClick={event => { event.preventDefault(); setSection('Overview'); }}>
          <span className="brand-mark"><Icon name="people" /></span>
          <span>gather<span className="brand-dot">.</span><small>team scheduling</small></span>
        </a>
        <div className="nav-label">WORKSPACE</div>
        <nav className="primary-nav workspace-nav" aria-label="Main navigation">
          {workspaceNavigation.map(({ section: item, icon }) => (
            <button
              key={item}
              className="nav-item"
              aria-label={item}
              aria-current={section === item ? 'page' : undefined}
              onClick={() => {
                if (item === 'Schedule') return openSchedule();
                setSection(item);
                document.scrollingElement?.scrollTo(0, 0);
              }}
            >
              <Icon name={icon} />
              <span className="nav-text">{item}</span>
              {item === 'Schedule' && <span className="nav-count">{nextEvents.length}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-label admin-label">ADMIN</div>
        <nav className="primary-nav" aria-label="Admin navigation">
          <button className="nav-item" aria-label="Account approvals" aria-current={section === 'Approvals' ? 'page' : undefined} onClick={() => setSection('Approvals')}><Icon name="check" /><span className="nav-text">Account approvals</span>{approvals.length > 0 && <span className="approval-count">{approvals.length}</span>}</button>
        </nav>
        <div className="mt-auto"><div className="help-card"><span className="help-icon">✳</span><strong>Need a hand?</strong><p>Learn how to get your team started.</p><button onClick={() => notify('Help center coming soon.')}>Visit help center <Icon name="arrow" /></button></div>
          <WorkspaceAccountLink account={viewer} />
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="topbar"><div className="mobile-brand"><span className="brand-mark"><Icon name="people" /></span> gather<span className="brand-dot">.</span></div><div className="ml-auto flex items-center gap-5 compact:gap-3"><Link href="/login" onClick={signOut} className="text-button no-underline">Sign out</Link><span className="saved-label"><i /> Saved just now</span><button className="icon-button" aria-label="Notifications" onClick={() => setSection('Approvals')}>♧{approvals.length > 0 && <i />}</button>
            <WorkspaceAccountLink account={viewer} compact />
          </div></header>
        <div className="mx-auto w-[min(1160px,calc(100%-88px))] flex-1 pt-[22px] pb-11 reduced:w-[calc(100%-60px)] narrow:w-[calc(100%-44px)] compact:w-[calc(100%-32px)] compact:pt-[15px]">
          <div className="preview-banner"><span className="preview-spark">✦</span><span><strong>Workspace preview</strong> · Changes are saved in this browser.</span><button onClick={() => { for (const key of Object.keys(localStorage)) {
            if (key.startsWith('community-scheduler-')) localStorage.removeItem(key);
          }
          signOut();
          window.location.reload(); }}>Reset demo</button></div>

          {section === 'Overview' && <>
            <div className="page-heading"><div><div className="eyebrow">{today && fullDate.format(new Date(today)).toUpperCase()}</div><h1>Good morning, {viewer.firstName} <span>✦</span></h1><p>Here’s what’s coming up.</p></div><button className="button primary" onClick={() => setModal('generate')}><Icon name="calendar" /> Generate schedule</button></div>
            <div className="grid grid-cols-[repeat(3,1fr)] gap-[15px] compact:grid-cols-1 compact:gap-[9px]">
              <div className="stat-card"><div className="stat-top"><span>Active people</span><span className="stat-icon green"><Icon name="people" /></span></div><div className="stat-value">{teamPeople.filter(person => person.active).length}<small> people</small></div><div className="stat-foot"><span className="tiny-avatars">{teamPeople.slice(0, 4).map(person => <Avatar key={person.id} person={person} size="small" />)}</span><span>Ready to be scheduled</span></div></div>
              <div className="stat-card"><div className="stat-top"><span>Upcoming events</span><span className="stat-icon peach"><Icon name="calendar" /></span></div><div className="stat-value">{nextEvents.length}<small> this month</small></div><div className="stat-foot"><span className="stat-note">Next up</span><strong>{nextEvents[0] ? dateLabel(nextEvents[0].date, { month: 'short', day: 'numeric' }) : '—'}</strong></div></div>
              <div className="stat-card"><div className="stat-top"><span>Pending approvals</span><span className="stat-icon lavender"><Icon name="check" /></span></div><div className="stat-value">{approvals.length}<small> {approvals.length === 1 ? 'request' : 'requests'}</small></div><div className="stat-foot"><button className="inline-link" onClick={() => setSection('Approvals')}>Review requests <Icon name="arrow" /></button></div></div>
            </div>
            <div className="mt-[15px] grid grid-cols-[minmax(0,1.5fr)_minmax(280px,.85fr)] gap-[15px] reduced:grid-cols-[minmax(0,1.3fr)_minmax(250px,.9fr)] narrow:grid-cols-[minmax(0,1.15fr)_minmax(220px,.85fr)] compact:mt-2.5 compact:grid-cols-1 compact:gap-2.5">
              <section className="panel schedule-panel"><div className="flex items-center justify-between gap-4"><div><div className="panel-kicker">UP NEXT</div><h2>Upcoming schedule</h2></div><button className="text-button" onClick={() => openSchedule()}>View schedule <Icon name="arrow" /></button></div>
                {nextEvents.slice(0, 5).map(event => <EventRow key={event.id} event={event} people={people.filter(person => eventPersonIds(event).includes(person.id))} slot={teamSlots.find(item => item.id === event.slotId)} onClick={() => openEvent(event)} />)}
                {nextEvents.length === 0 && <div className="empty-state">No events scheduled yet. Generate your first schedule to get started.</div>}
                <button className="panel-footer-button" onClick={() => setModal('generate')}>Generate a new schedule <Icon name="arrow" /></button>
              </section>
              {today && <MonthCalendar today={today} events={teamEvents} onSelect={openSchedule} />}
            </div>
            <div className="mt-[15px] grid grid-cols-[minmax(0,1.4fr)_minmax(270px,.9fr)] gap-[15px] narrow:grid-cols-1 compact:mt-2.5 compact:gap-2.5">
              <section className="panel team-panel">
                <div className="flex items-center justify-between gap-4">
                  <h2>People</h2>
                  <button className="text-button" onClick={() => setSection('People')}>Manage people <Icon name="arrow" /></button>
                </div>
                <div className="mt-2 divide-y divide-line">
                  {teamPeople.slice(0, 4).map(person => (
                    <div className="team-member" key={person.id}>
                      <button type="button" className="person-profile-link" onClick={() => openProfile(person)}>
                        <Avatar person={person} /> <span className="min-w-0 wrap-anywhere">{person.name}</span>
                      </button>
                      <PersonEventBadges person={person} slots={slots} />
                    </div>
                  ))}
                </div>
              </section>
              <section className="tip-card"><span className="tip-orbit">✳</span><div className="panel-kicker">A LITTLE NUDGE</div><h2>Keep the rotation feeling fair.</h2><p>Frequency is a preference. When availability gets tight, the schedule can still fill unstaffed segments first.</p><button onClick={() => setSection('Services')}>Review segment preferences <Icon name="arrow" /></button><div className="tip-decoration">✳</div></section>
            </div>
          </>}

          {section === 'Schedule' && <>
            <div className="page-heading flex-wrap">
              <div><h1>Schedule</h1><p>Select a day to see its services and assignments.</p></div>
              <div className="heading-actions flex flex-wrap gap-2 compact:w-full">
                <TeamFilter value={scheduleTeamFilter} teams={workspaceTeams} label="Filter schedule by team" onChange={setScheduleTeamFilter} />
                <button className="button secondary" onClick={() => setModal('oneoff')}><Icon name="plus" /> Add one-off service</button>
                <button className="button primary" onClick={() => setModal('generate')}><Icon name="calendar" /> Generate schedule</button>
              </div>
            </div>
            <div className="schedule-layout">
              <MonthCalendar today={today} selectedDate={scheduleDate} events={scheduleEvents} onSelect={setSelectedDate} />
              <section className="panel schedule-full" aria-labelledby="schedule-day">
                <div aria-live="polite">
                  <div className="panel-kicker">{dayEvents.length} {dayEvents.length === 1 ? 'SERVICE' : 'SERVICES'}</div>
                  <h2 id="schedule-day">{fullDate.format(new Date(scheduleDate))}</h2>
                </div>
                {dayEvents.map(event => <EventRow key={event.id} event={event} people={people.filter(person => eventPersonIds(event).includes(person.id))} slot={teamSlots.find(item => item.id === event.slotId)} onClick={() => openEvent(event)} />)}
                {dayEvents.length === 0 && <div className="empty-state">
                  {scheduleTeamFilter === 'all' ? 'No services scheduled for this day.' : 'No services scheduled for this team on this day.'}
                </div>}
              </section>
            </div>
          </>}

          {section === 'Teams' && <><div className="page-heading"><div><div className="eyebrow">FILTERS FOR PEOPLE AND SEGMENTS</div><h1>Teams</h1><p>Teams are tags for grouping people and recurring segments. Everyone stays in one shared directory and schedule.</p></div><button className="button primary" onClick={() => { setTeamDraft(''); setModal('team'); }}><Icon name="plus" /> Add a team tag</button></div><div className="grid grid-cols-[repeat(3,1fr)] gap-3.5 compact:grid-cols-1 compact:gap-2.5">{workspaceTeams.map(team => { const roleCount = slots.filter(slot => slot.teamId === team.id).length; const peopleCount = people.filter(person => person.teams.includes(team.id)).length; return <article className="panel slot-card workspace-team-card" key={team.id}><div className="mb-5 flex items-start justify-between"><span className="slot-glyph" style={{ background: `${team.color}20`, color: team.color }}><Icon name="people" /></span><button className="button secondary small-button" onClick={() => { setPeopleTeamFilter(team.id); setSection('People'); }}>Filter by tag <Icon name="arrow" /></button></div><div className="panel-kicker">TEAM TAG</div><h2>{team.name}</h2><p>Used to filter the shared schedule and directory</p><div className="mt-[18px] mb-3 h-px bg-[#f0f2ef]" /><div className="flex justify-between text-[9px] text-[#8b978e]"><span>{peopleCount} people</span><span>{roleCount} recurring {roleCount === 1 ? 'segment' : 'segments'}</span></div></article>; })}</div></>}

          {section === 'People' && <PeopleDirectory people={directoryPeople} teams={workspaceTeams} slots={slots} filterTeamId={peopleTeamFilter} onFilterTeam={setPeopleTeamFilter} onInvite={() => setModal('invite')} onEdit={openProfile} />}

          {section === 'Services' && <>
            <div className="page-heading"><div><div className="eyebrow">SERVICES AND SEGMENTS</div><h1>Services</h1><p>Create a recurring service, then add segments so people can choose when they’re available.</p></div><div className="heading-actions flex gap-2 compact:w-full"><TeamFilter value={rolesTeamFilter} teams={workspaceTeams} label="Filter service segments by team" onChange={setRolesTeamFilter} /><button className="button primary" onClick={() => openService()}><Icon name="plus" /> Add service</button></div></div>
            {orderedServices.map(service => <RecurringServiceGroup key={service.id} service={service} roles={visibleRoles.filter(slot => slot.serviceId === service.id)} teams={workspaceTeams} events={nextEvents} onEditService={() => openService(service)} onAddRole={() => openSlot(undefined, service.id)} onEditRole={slot => openSlot(slot)} />)}
            <section className="note-panel"><span className="note-icon">✳</span><p><strong>Frequency applies to fixed headcounts</strong><br />For segments with a fixed headcount, percentages guide the time between assignments. Segments set to All include everyone who opted into that segment and is available.</p></section>
          </>}

          {section === 'Approvals' && <ApprovalQueue accounts={accounts} onInvite={() => setModal('invite')} notify={notify} />}
        </div>
        <footer className="app-footer"><span>gather<span className="brand-dot">.</span></span><span>Made for teams that serve together.</span></footer>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setModal(null); setSelectedEvent(null); } }}><section className="modal-card" role="dialog" aria-modal="true">
        <button className="modal-close" aria-label="Close" onClick={() => { setModal(null); setSelectedEvent(null); }}><Icon name="close" /></button>
        {modal === 'generate' && <><div className="modal-icon mint"><Icon name="calendar" /></div><div className="panel-kicker">MAKE A NEW ROTATION</div><h2>Generate schedule</h2><p className="modal-intro">Fill open dates for recurring segments across all teams. You can review and adjust assignments after.</p><form onSubmit={generateSchedule} className="modal-form"><label>Start date<input required type="date" value={rangeStart} onChange={event => setRangeStart(event.target.value)} /></label><label>End date<input required type="date" value={rangeEnd} onChange={event => setRangeEnd(event.target.value)} /></label><div className="form-note">{teamSlots.length} recurring {teamSlots.length === 1 ? 'segment' : 'segments'} · {teamPeople.filter(person => person.active).length} active people</div><button className="button primary modal-submit" type="submit">Generate schedule <Icon name="arrow" /></button></form></>}
        {modal === 'invite' && <InviteLink />}
        {modal === 'service' && <ServiceSetupForm draft={serviceDraft} onChange={setServiceDraft} onSubmit={addService} />}
        {modal === 'oneoff' && <>
          <div className="modal-icon mint"><Icon name="calendar" /></div>
          <div className="panel-kicker">SCHEDULE</div>
          <h2>One-off service</h2>
          <p className="modal-intro">Choose a date and start time. Then add segments for each team.</p>
          <form className="modal-form" onSubmit={createOneOffService}>
            <label>Service name<input required autoFocus pattern={'.*\\S.*'} name="title" placeholder="e.g. Christmas Eve service" /></label>
            <div className="form-row">
              <label>Date<input required name="date" type="date" min={today} defaultValue={scheduleDate < today ? today : scheduleDate} /></label>
              <label>Time<input required name="time" type="time" defaultValue="11:30" /></label>
            </div>
            <button className="button primary modal-submit" type="submit">Create service <Icon name="arrow" /></button>
          </form>
        </>}
        {modal === 'event' && currentEvent?.segments ? <ServiceEditor
          event={currentEvent} title={eventDraft.title} segments={eventDraft.segments}
          people={people} slots={slots} teams={workspaceTeams} events={events}
          onTitleChange={title => setEventDraft({ ...eventDraft, title })}
          onSegmentsChange={segments => setEventDraft({ ...eventDraft, segments })}
          onSaveSegment={saveSegment} onSubmit={saveEvent}
        /> : modal === 'event' && currentEvent && <><div className="modal-icon mint"><Icon name="edit" /></div><div className="panel-kicker">{dateLabel(currentEvent.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div><h2>Edit assignment</h2><p className="modal-intro">Rename it or update who’s assigned. You can leave the event unassigned.</p><form onSubmit={saveEvent} className="modal-form"><label>Event or segment name<input required value={eventDraft.title} onChange={event => setEventDraft({ ...eventDraft, title: event.target.value })} /></label><label>Staffing for this date<select value={eventDraft.useRoleDefault ? 'default' : eventDraft.staffingMode} onChange={change => setEventDraft({ ...eventDraft, useRoleDefault: change.target.value === 'default', staffingMode: change.target.value === 'all' ? 'all' : 'count', headcount: change.target.value === 'default' ? currentEventDefaultStaffing.count : eventDraft.headcount })}><option value="default">Use segment default</option><option value="count">Override: set a number</option><option value="all">Override: all available</option></select></label>{effectiveEventMode === 'all' ? <div className="form-note">All opted-in people from this team who are available will be assigned. Frequency preferences don’t apply.</div> : <fieldset className="slot-fieldset"><legend>People assigned</legend>{teamPeople.filter(person => person.active && Boolean(currentEvent.slotId && person.slots.includes(currentEvent.slotId) && person.teams.includes(slots.find(slot => slot.id === currentEvent.slotId)?.teamId ?? ''))).map(person => <label key={person.id} className="check-label"><input type="checkbox" checked={eventDraft.personIds.includes(person.id)} onChange={change => setEventDraft({ ...eventDraft, personIds: change.target.checked ? [...eventDraft.personIds, person.id] : eventDraft.personIds.filter(id => id !== person.id) })} /> {person.name}</label>)}</fieldset>}<div className="form-note">{currentEvent.time} · Recurring segment</div><button className="button primary modal-submit" type="submit">Save changes <Icon name="check" /></button></form></>}
        {modal === 'slot' && <>
          <div className="modal-icon lavender"><Icon name="people" /></div>
          <div className="panel-kicker">RECURRING SCHEDULES</div>
          <h2>{selectedSlotId ? 'Edit recurring segment' : 'New recurring segment'}</h2>
          <p className="modal-intro">Choose when this segment recurs, then set the usual number of people or assign everyone who opted in.</p>
          <form onSubmit={addSlot} className="modal-form">
            <label>Service<select required value={slotDraft.serviceId} onChange={event => { const service = services.find(item => item.id === event.target.value); setSlotDraft({ ...slotDraft, serviceId: event.target.value, day: String(service?.day ?? 0), weeksOfMonth: service?.repeatMode === 'weekday' ? [...service.weeksOfMonth] : [1, 2, 3, 4, 5] }); }}>{orderedServices.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
            <label>Segment name<input required autoFocus placeholder="e.g. Congregational singing" value={slotDraft.name} onChange={event => setSlotDraft({ ...slotDraft, name: event.target.value })} /></label>
            <label>Team tag<select value={slotDraft.teamId} onChange={event => setSlotDraft({ ...slotDraft, teamId: event.target.value })}>{workspaceTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
            <label>Segment time<input type="time" required value={slotDraft.time} onChange={event => setSlotDraft({ ...slotDraft, time: event.target.value })} /></label>
            {selectedRoleService?.repeatMode === 'weekday' ? <fieldset className="slot-fieldset"><legend>Include this segment on service weeks</legend><div className="slot-chips flex max-w-[230px] flex-wrap gap-1">{roleWeekChoices.map(week => <label className="check-label" key={week}><input type="checkbox" checked={slotDraft.weeksOfMonth.includes(week)} onChange={change => setSlotDraft({ ...slotDraft, weeksOfMonth: change.target.checked ? [...slotDraft.weeksOfMonth, week].sort() : slotDraft.weeksOfMonth.filter(value => value !== week) })} /> {['1st', '2nd', '3rd', '4th', '5th'][week - 1]}</label>)}</div><small className="field-hint">Uncheck weeks when this segment shouldn’t be included, such as Orchestra weeks.</small></fieldset> : <div className="form-note">This segment follows the service’s monthly date.</div>}
            <label>Staffing<select value={slotDraft.staffingMode} onChange={event => setSlotDraft({ ...slotDraft, staffingMode: event.target.value })}><option value="count">Set a number</option><option value="all">All available people</option></select></label>
            {slotDraft.staffingMode === 'count' ? <label>Number of people per event<input min="1" max={Math.max(teamPeople.length, 1)} type="number" value={slotDraft.headcount} onChange={event => setSlotDraft({ ...slotDraft, headcount: Number(event.target.value) })} /></label> : <div className="form-note">Everyone who opts into this segment and has no blackout will be assigned. Percentages won’t be used.</div>}
            <button className="button primary modal-submit" type="submit">{selectedSlotId ? 'Save segment' : 'Create segment'} <Icon name="arrow" /></button>
          </form>
        </>}
        {modal === 'team' && <><div className="modal-icon mint"><Icon name="people" /></div><div className="panel-kicker">GROW YOUR COMMUNITY</div><h2>Add a team tag</h2><p className="modal-intro">Create a tag that you can use to group people and recurring segments in the shared workspace.</p><form onSubmit={addTeam} className="modal-form"><label>Team name<input required autoFocus placeholder="e.g. Greeters" value={teamDraft} onChange={event => setTeamDraft(event.target.value)} /></label><div className="form-note">People can have multiple tags.</div><button className="button primary modal-submit" type="submit">Create tag <Icon name="arrow" /></button></form></>}
        {modal === 'profile' && profileDraft && <ParticipationEditor
          person={profileDraft} teams={workspaceTeams} slots={slots} services={services} onSave={saveProfile}
        />}
      </section></div>}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </main>
  );
}
