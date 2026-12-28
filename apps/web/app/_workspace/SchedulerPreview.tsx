'use client';

import { useState, useMemo, useEffect, useId, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Person } from '../_people/types';
import type { Staffing, RecurringService, Slot, ServiceDraft } from '../_services/types';
import type { EventSegment, ScheduledEvent } from '../_scheduling/types';
import { PreviewDialog } from '../_components/PreviewDialog';
import { Icon } from '../_components/Icon';
import { Avatar } from '../_people/Avatar';
import { PersonEventBadges, PeopleDirectory } from '../_people/PeopleDirectory';
import { PreviewTeams, TeamForm } from '../_teams/PreviewTeams';
import { PreviewSchedule } from '../_scheduling/PreviewSchedule';
import { PreviewCommitments } from '../_scheduling/TodayCommitments';
import { ServicesView } from '../_services/ServicesView';
import { profilePath } from '../_people/PersonProfileLayout';
import { ParticipationEditor } from '../_availability/ParticipationEditor';
import { ApprovalQueue } from '../_accounts/ApprovalQueue';
import { InviteLink } from '../_accounts/InviteLink';
import { signOut, type PreviewAccount } from '../_accounts/preview';
import { sectionFromHash, WorkspaceShell, type Section } from './WorkspaceShell';
import { fullDate, monthDate, dateLabel, compareTimes, compareServices, toTimeInputValue, formatTimeInputValue, eventStaffing, eventPersonIds, withSegments, enforceTeamAssignments, previewAssignmentNames } from '../_scheduling/schedule';
import { defaultServiceDraft } from '../_services/fixtures';
import { SegmentForm } from '../_services/SegmentForm';
import { usePreviewData } from './usePreviewData';
import { MonthCalendar, EventRow } from '../_scheduling/Calendar';
import { ServiceEditor } from '../_services/ServiceEditor';
import { ServiceSetupForm } from '../_services/RecurringServices';
import { buildSchedule } from '../_scheduling/generateSchedule';

export default function SchedulerPreview({ accounts, viewer, personId }: {
  accounts: PreviewAccount[];
  viewer: PreviewAccount;
  personId?: string;
}) {
  const router = useRouter();
  const { today, people, setPeople, slots, setSlots, services, setServices,
    events, setEvents, workspaceTeams, setWorkspaceTeams } = usePreviewData(accounts);
  const [section, setSection] = useState<Section>('Overview');
  const approvals = accounts.filter(account => account.status === 'pending');
  const [scheduleTeamFilter, setScheduleTeamFilter] = useState('all');
  const [peopleTeamFilter, setPeopleTeamFilter] = useState('all');
  const [rolesTeamFilter, setRolesTeamFilter] = useState('all');
  const modalHeading = useId();
  const rangeErrorId = useId();
  const [rangeError, setRangeError] = useState('');
  const [modal, setModal] = useState<'generate' | 'oneoff' | 'service' | 'event' | 'slot' | 'team' | 'invite' | null>(null);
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
  const [segment, setSegment] = useState<{ slot?: Slot; serviceId: string }>();
  const [eventDraft, setEventDraft] = useState({ title: '', personIds: [] as string[], staffingMode: 'count', headcount: 1, useRoleDefault: true, segments: [] as EventSegment[] });
  const profile = people.find(person => person.id === personId);

  useEffect(() => {
    setSection(sectionFromHash(window.location.hash, true));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const nextEvents = useMemo(() => [...events].filter(event => event.date >= today).sort((a, b) => a.date.localeCompare(b.date) || compareTimes(a.time, b.time)), [events, today]);
  const nextAssignments = nextEvents.map(event => ({ event, names: previewAssignmentNames(event, viewer.id) }))
    .filter(item => item.names.length > 0);
  const directoryPeople = useMemo(() => people.filter(person => peopleTeamFilter === 'all' || person.teams.includes(peopleTeamFilter)), [people, peopleTeamFilter]);
  const orderedServices = useMemo(() => [...services].sort(compareServices), [services]);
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
      setRangeError('Choose an end date after the start date.');
      return;
    }
    setRangeError('');
    const { candidates, generated } = buildSchedule({
      start, end, rangeStart, rangeEnd, events, services, teamSlots: slots, teamPeople: people,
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
    const eligiblePeople = people.filter(person => person.active && teamId && person.teams.includes(teamId) && (!role || person.slots.includes(role.id)) && !person.blackouts.includes(currentEvent.date));
    const personIds = targetStaffing?.mode === 'all'
      ? eligiblePeople.map(person => person.id)
      : eventDraft.personIds.filter(personId => eligiblePeople.some(person => person.id === personId));
    setEvents(current => current.map(item => item.id === currentEvent.id ? { ...item, title: eventDraft.title.trim(), personIds, staffing } : item));
    setModal(null);
    setSelectedEvent(null);
    notify('Event updated.');
  }

  function saveSlot(saved: Slot) {
    if (segment?.slot) {
      const updated = slots.map(slot => slot.id === saved.id ? saved : slot);
      setSlots(updated);
      setEvents(current => enforceTeamAssignments(current, people, updated, workspaceTeams[0]?.id ?? ''));
    } else {
      setSlots(current => [...current, saved]);
    }
    setModal(null);
    notify(segment?.slot ? 'Recurring segment updated.' : 'Recurring segment created.');
  }

  function addTeam(name: string) {
    const id = `team-${Date.now()}`;
    const colors = ['#688573', '#c17d58', '#8682a1', '#68899a', '#b47b83'];
    const created = { id, name, shortName: name.split(/\s+/)[0].slice(0, 12), color: colors[workspaceTeams.length % colors.length] };
    setWorkspaceTeams(current => [...current, created]);
    setModal(null);
    setSection('Overview');
    notify(`${name} created.`);
  }

  function saveProfile(updatedPerson: Person) {
    const updatedPeople = people.map(person => person.id === updatedPerson.id ? updatedPerson : person);
    setPeople(updatedPeople);
    setEvents(current => enforceTeamAssignments(current, updatedPeople, slots, workspaceTeams[0]?.id ?? ''));
    notify('Preferences saved.');
  }

  function openProfile(person: Person) {
    router.push(person.id === viewer.id ? '/account' : profilePath(person.id));
  }

  function navigate(next: Section) {
    if (personId) return router.push(next === 'Overview' ? '/' : '/#' + next.toLowerCase());
    if (next === 'Schedule') openSchedule();
    else setSection(next);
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
    setSegment({ slot, serviceId });
    setModal('slot');
  }

  return (
    <>
      <WorkspaceShell viewer={viewer} section={personId ? 'People' : section} title={personId ? 'Person profile' : undefined} admin pending={approvals.length} upcoming={nextAssignments.length}
        onSignOut={signOut}
        navigate={navigate}
        help={<div className="help-card"><span className="help-icon" aria-hidden="true">✳</span><strong>Need a hand?</strong>
          <p>Learn how to get your team started.</p>
          <button onClick={() => notify('Help center coming soon.')}>Visit help center <Icon name="arrow" /></button>
        </div>}
        toolbar={<>
          <span className="saved-label"><i /> Saved just now</span>
          <button className="text-button mobile-approvals" aria-current={section === 'Approvals' ? 'page' : undefined} onClick={() => navigate('Approvals')}>Approvals {!!approvals.length && <span className="approval-count">{approvals.length}</span>}</button>
          <button className="icon-button" aria-label="Notifications" onClick={() => navigate('Approvals')}><Icon name="bell" />{approvals.length > 0 && <i />}</button>
        </>}>
          <div className="preview-banner"><span className="preview-spark" aria-hidden="true">✦</span><span><strong>Workspace preview</strong> · Changes are saved in this browser.</span><button onClick={() => { for (const key of Object.keys(localStorage)) {
            if (key.startsWith('community-scheduler-')) localStorage.removeItem(key);
          }
          signOut();
          window.location.reload(); }}>Reset demo</button></div>

          {personId ? (today ? profile ? <ParticipationEditor key={profile.id} person={profile} teams={workspaceTeams} slots={slots} services={services} onSave={saveProfile} />
            : <><Link href="/#people" className="text-button profile-back">Back to People</Link><p className="empty-state">This profile is not available.</p></>
            : <p role="status" className="empty-state">Loading profile…</p>) : <>
          {section === 'Overview' && <>
            <div className="page-heading"><div><div className="eyebrow">{today && fullDate.format(new Date(today)).toUpperCase()}</div><h1>Good morning, {viewer.firstName} <span aria-hidden="true">✦</span></h1><p>Here’s what’s coming up.</p></div><button className="button primary" onClick={() => setModal('generate')}><Icon name="calendar" /> Generate schedule</button></div>
            <PreviewCommitments userId={viewer.id} events={events} slots={slots} teams={workspaceTeams} />
            <div className="summary-grid">
              <div className="stat-card"><div className="stat-top"><span>Active people</span><span className="stat-icon green"><Icon name="people" /></span></div><div className="stat-value">{people.filter(person => person.active).length}<small> people</small></div><div className="stat-foot"><span className="tiny-avatars">{people.slice(0, 4).map(person => <Avatar key={person.id} person={person} size="small" />)}</span><span>Ready to be scheduled</span></div></div>
              <div className="stat-card"><div className="stat-top"><span>My upcoming services</span><span className="stat-icon peach"><Icon name="calendar" /></span></div><div className="stat-value">{nextAssignments.length}</div><div className="stat-foot"><span className="stat-note">Next up</span><strong>{nextAssignments[0] ? dateLabel(nextAssignments[0].event.date, { month: 'short', day: 'numeric' }) : '—'}</strong></div></div>
              <div className="stat-card"><div className="stat-top"><span>Pending approvals</span><span className="stat-icon lavender"><Icon name="check" /></span></div><div className="stat-value">{approvals.length}<small> {approvals.length === 1 ? 'request' : 'requests'}</small></div><div className="stat-foot"><button className="inline-link" onClick={() => setSection('Approvals')}>Review requests <Icon name="arrow" /></button></div></div>
            </div>
            <div className="overview-schedule">
              <section className="panel schedule-panel"><div className="flex items-center justify-between gap-4"><div><div className="panel-kicker">UP NEXT</div><h2>My upcoming assignments</h2></div><button className="text-button" onClick={() => openSchedule()}>View schedule <Icon name="arrow" /></button></div>
                {nextAssignments.slice(0, 5).map(({ event, names }) => <EventRow key={event.id} event={event} myAssignments={names}
                  people={people.filter(person => eventPersonIds(event).includes(person.id))}
                  slot={slots.find(item => item.id === event.slotId)} onClick={() => openEvent(event)} />)}
                {nextAssignments.length === 0 && <div className="empty-state">No upcoming assignments.</div>}
                <button className="panel-footer-button" onClick={() => setModal('generate')}>Generate a new schedule <Icon name="arrow" /></button>
              </section>
              {today && <MonthCalendar today={today} personal
                events={events.map(event => ({ date: event.date, serving: previewAssignmentNames(event, viewer.id).length > 0 }))}
                onSelect={openSchedule} />}
            </div>
            <div className="overview-people">
              <section className="panel team-panel">
                <div className="flex items-center justify-between gap-4">
                  <h2>People</h2>
                  <button className="text-button" onClick={() => setSection('People')}>Manage people <Icon name="arrow" /></button>
                </div>
                <div className="mt-2 divide-y divide-line">
                  {people.slice(0, 4).map(person => (
                    <div className="team-member" key={person.id}>
                      <button type="button" className="person-profile-link" onClick={() => openProfile(person)}>
                        <Avatar person={person} /> <span className="min-w-0 wrap-anywhere">{person.name}</span>
                      </button>
                      <PersonEventBadges person={person} slots={slots} />
                    </div>
                  ))}
                </div>
              </section>
              <section className="tip-card"><span className="tip-orbit" aria-hidden="true">✳</span><div className="panel-kicker">A LITTLE NUDGE</div><h2>Keep the rotation feeling fair.</h2><p>Frequency is a preference. When availability gets tight, the schedule can still fill unstaffed segments first.</p><button onClick={() => setSection('Services')}>Review segment preferences <Icon name="arrow" /></button><div className="tip-decoration" aria-hidden="true">✳</div></section>
            </div>
          </>}

          {section === 'Schedule' && <PreviewSchedule
            viewerId={viewer.id} today={today} date={scheduleDate} filter={scheduleTeamFilter} teams={workspaceTeams}
            slots={slots} people={people} events={events} onFilter={setScheduleTeamFilter}
            onSelect={setSelectedDate} onOpen={openEvent} onAdd={() => setModal('oneoff')}
            onGenerate={() => setModal('generate')}
          />}

          {section === 'Teams' && <PreviewTeams teams={workspaceTeams} slots={slots} people={people}
            onAdd={() => setModal('team')} onFilter={id => { setPeopleTeamFilter(id); setSection('People'); }} />}

          {section === 'People' && <PeopleDirectory people={directoryPeople} teams={workspaceTeams} slots={slots} viewerId={viewer.id} filterTeamId={peopleTeamFilter} onFilterTeam={setPeopleTeamFilter} onInvite={() => setModal('invite')} onEdit={openProfile} />}

          {section === 'Services' && <ServicesView services={orderedServices} slots={slots} teams={workspaceTeams}
            events={nextEvents} team={rolesTeamFilter} onFilter={setRolesTeamFilter}
            editor={{ openService, openSlot }} />}

          {section === 'Approvals' && <ApprovalQueue accounts={accounts} onInvite={() => setModal('invite')} notify={notify} />}
          </>}
      </WorkspaceShell>

      {modal && <PreviewDialog headingId={modalHeading} onClose={() => { setModal(null); setSelectedEvent(null); setRangeError(''); }}>
        {modal === 'generate' && <><div className="modal-icon mint"><Icon name="calendar" /></div><div className="panel-kicker">MAKE A NEW ROTATION</div><h2 id={modalHeading}>Generate schedule</h2><p className="modal-intro">Fill open dates for recurring segments across all teams. You can review and adjust assignments after.</p><form onSubmit={generateSchedule} className="modal-form"><label>Start date<input required type="date" value={rangeStart} onChange={event => { setRangeStart(event.target.value); setRangeError(''); }} /></label><label>End date<input required type="date" value={rangeEnd} aria-invalid={!!rangeError || undefined} aria-describedby={rangeError ? rangeErrorId : undefined} onChange={event => { setRangeEnd(event.target.value); setRangeError(''); }} /></label>{rangeError && <p id={rangeErrorId} role="alert">{rangeError}</p>}<div className="form-note">{slots.length} recurring {slots.length === 1 ? 'segment' : 'segments'} · {people.filter(person => person.active).length} active people</div><button className="button primary modal-submit" type="submit">Generate schedule <Icon name="arrow" /></button></form></>}
        {modal === 'invite' && <InviteLink headingId={modalHeading} />}
        {modal === 'service' && <ServiceSetupForm headingId={modalHeading} draft={serviceDraft} onChange={setServiceDraft} onSubmit={addService} />}
        {modal === 'oneoff' && <>
          <div className="modal-icon mint"><Icon name="calendar" /></div>
          <div className="panel-kicker">SCHEDULE</div>
          <h2 id={modalHeading}>One-off service</h2>
          <p className="modal-intro">Choose a date and start time. Then add segments for each team.</p>
          <form className="modal-form" onSubmit={createOneOffService}>
            <label>Service name<input required autoFocus data-initial-focus pattern={'.*\\S.*'} name="title" placeholder="e.g. Christmas Eve service" /></label>
            <div className="form-row">
              <label>Date<input required name="date" type="date" min={today} defaultValue={scheduleDate < today ? today : scheduleDate} /></label>
              <label>Time<input required name="time" type="time" defaultValue="11:30" /></label>
            </div>
            <button className="button primary modal-submit" type="submit">Create service <Icon name="arrow" /></button>
          </form>
        </>}
        {modal === 'event' && currentEvent?.segments ? <ServiceEditor headingId={modalHeading}
          event={currentEvent} title={eventDraft.title} segments={eventDraft.segments}
          people={people} slots={slots} teams={workspaceTeams} events={events}
          onTitleChange={title => setEventDraft({ ...eventDraft, title })}
          onSegmentsChange={segments => setEventDraft({ ...eventDraft, segments })}
          onSaveSegment={saveSegment} onSubmit={saveEvent}
        /> : modal === 'event' && currentEvent && <><div className="modal-icon mint"><Icon name="edit" /></div><div className="panel-kicker">{dateLabel(currentEvent.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div><h2 id={modalHeading}>Edit assignment</h2><p className="modal-intro">Rename it or update who’s assigned. You can leave the event unassigned.</p><form onSubmit={saveEvent} className="modal-form"><label>Event or segment name<input required value={eventDraft.title} onChange={event => setEventDraft({ ...eventDraft, title: event.target.value })} /></label><label>Staffing for this date<select value={eventDraft.useRoleDefault ? 'default' : eventDraft.staffingMode} onChange={change => setEventDraft({ ...eventDraft, useRoleDefault: change.target.value === 'default', staffingMode: change.target.value === 'all' ? 'all' : 'count', headcount: change.target.value === 'default' ? currentEventDefaultStaffing.count : eventDraft.headcount })}><option value="default">Use segment default</option><option value="count">Override: set a number</option><option value="all">Override: all available</option></select></label>{effectiveEventMode === 'all' ? <div className="form-note">All opted-in people from this team who are available will be assigned. Frequency preferences don’t apply.</div> : <fieldset className="slot-fieldset"><legend>People assigned</legend>{people.filter(person => person.active && Boolean(currentEvent.slotId && person.slots.includes(currentEvent.slotId) && person.teams.includes(slots.find(slot => slot.id === currentEvent.slotId)?.teamId ?? ''))).map(person => <label key={person.id} className="check-label"><input type="checkbox" checked={eventDraft.personIds.includes(person.id)} onChange={change => setEventDraft({ ...eventDraft, personIds: change.target.checked ? [...eventDraft.personIds, person.id] : eventDraft.personIds.filter(id => id !== person.id) })} /> {person.name}</label>)}</fieldset>}<div className="form-note">{currentEvent.time} · Recurring segment</div><button className="button primary modal-submit" type="submit">Save changes <Icon name="check" /></button></form></>}
        {modal === 'slot' && segment && <SegmentForm headingId={modalHeading} {...segment} services={orderedServices}
          teams={workspaceTeams} peopleCount={people.length} onSave={saveSlot} />}
        {modal === 'team' && <TeamForm headingId={modalHeading} onSave={addTeam} />}
      </PreviewDialog>}
      {toast && <div className="toast" role="status"><span aria-hidden="true">✓</span>{toast}</div>}
    </>
  );
}
