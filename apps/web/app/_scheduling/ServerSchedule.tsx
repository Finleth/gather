import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { occurrenceView, rosterCandidates, schedulesList, teamsList, type ActiveAccount, type OccurrenceView, type ScheduleGenerationSaved } from '@gather/shared';
import { api, ApiError } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { PreviewDialog } from '../_components/PreviewDialog';
import { TeamFilter } from '../_teams/TeamFilter';
import { EventRow, MonthCalendar } from './Calendar';
import { DatedServiceForm, type DatedServiceMode } from './DatedServiceForm';
import { GenerateScheduleDialog } from './GenerateScheduleDialog';
import { PrintScheduleDialog } from './PrintScheduleDialog';
import { PublishScheduleDialog, rosterError } from './PublishScheduleDialog';
import { ServiceNotes } from './ServiceNotes';
import { formatTimeInputValue, fullDate, monthDate, rosterStatusLabels, timeInMinutes } from './schedule';
import type { EventSegment, ScheduledEvent } from './types';

export function useSchedule(user: ActiveAccount, from: string, to: string, enabled: boolean, includeDrafts = user.isAdmin) {
  return useQuery({
    queryKey: ['schedules', user.id, includeDrafts, from, to], enabled: enabled && !!from && !!to,
    queryFn: async () => schedulesList.parse(await api(`schedules?from=${from}&to=${to}&includeDrafts=${includeDrafts}`)).items,
  });
}

function displayTime(time: string, offset = 0) {
  const minutes = timeInMinutes(time)! + offset;
  const withinDay = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(withinDay / 60)).padStart(2, '0');
  const mm = String(withinDay % 60).padStart(2, '0');
  const day = Math.floor(minutes / 1440);
  const label = formatTimeInputValue(hh + ':' + mm)!;
  return day === 0 ? label : label + (day < 0 ? ' previous day' : day === 1 ? ' next day' : ` +${day} days`);
}

export function OccurrenceRow({ item, showRosterStatus, onOpen }: {
  item: OccurrenceView; showRosterStatus: boolean; onOpen: () => void;
}) {
  const roster = new Map(item.segments.flatMap(segment => segment.people).map(person => [person.id, person]));
  const people = [...roster.values()].map(person => ({
    id: person.id, name: person.firstName + ' ' + person.lastName,
    initials: (person.firstName[0] ?? '') + (person.lastName[0] ?? ''), color: '#dbe7dd', avatarUrl: person.avatarUrl,
  }));
  const segments: EventSegment[] = item.segments.map(segment => ({
    id: segment.id, title: segment.name, time: displayTime(item.time, segment.startOffsetMinutes),
    personIds: segment.people.map(person => person.id), teamId: segment.teamId,
    staffing: { mode: segment.staffing.mode, count: segment.staffing.count ?? 1 },
  }));
  const event: ScheduledEvent = {
    id: item.id, date: item.date, time: displayTime(item.time), title: item.name, segments,
    oneOff: item.originalDate === null, personIds: people.map(person => person.id),
  };
  const status = showRosterStatus || item.status === 'canceled' ? item.status : undefined;
  const myAssignments = item.segments.filter(segment => segment.isMyAssignment).map(segment => segment.name);
  return <EventRow event={event} people={people} status={status} myAssignments={myAssignments} hasNotes={item.hasNotes} onClick={onOpen} />;
}

export function hasMyAssignment(item: OccurrenceView) {
  return item.segments.some(segment => segment.isMyAssignment);
}

function OccurrenceDetails({ item, viewerId, admin, teams, close, refresh }: {
  item: OccurrenceView; viewerId: string; admin: boolean; teams: { id: string; name: string }[]; close: () => void; refresh: (item: OccurrenceView) => void;
}) {
  const heading = useId();
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const dialogHeading = useRef<HTMLHeadingElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [edit, setEdit] = useState<{ segmentId: string; selected: string[] }>();
  const [serviceEdit, setServiceEdit] = useState<DatedServiceMode>();
  const serviceTrigger = useRef<HTMLButtonElement>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmWarnings, setConfirmWarnings] = useState(false);
  const [warnings, setWarnings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canceled = item.status === 'canceled';
  const canEdit = admin && !canceled;
  const showActions = !edit && !serviceEdit;
  const lifecycleAction = canceled ? 'restore' : 'cancel';
  const path = 'occurrences/' + item.id;
  const segment = item.segments.find(item => item.id === edit?.segmentId);
  const candidatePath = path + '/segments/' + edit?.segmentId;
  const candidates = useQuery({
    queryKey: ['roster-candidates', candidatePath], enabled: !!edit,
    queryFn: async () => rosterCandidates.parse(await api(candidatePath + '/candidates')).items,
  });
  const visiblePeople = new Map([...segment?.people ?? [], ...candidates.data ?? []].map(person => [person.id, person]));
  useEffect(() => {
    if (edit?.segmentId) editorHeading.current?.focus();
    else editTrigger.current?.focus();
  }, [edit?.segmentId]);

  async function mutate(suffix: string, success: string, userIds?: string[]) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = occurrenceView.parse(await api(path + suffix, userIds
        ? { expectedRevision: item.revision, userIds, confirmWarnings }
        : { expectedRevision: item.revision }, userIds ? 'PATCH' : undefined));
      refresh(saved);
      setEdit(undefined);
      setWarnings(false);
      setConfirmDiscard(false);
      setNotice(userIds && saved.revision === item.revision ? 'Assignments are up to date.' : success);
      if (!userIds) requestAnimationFrame(() => dialogHeading.current?.focus());
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'ASSIGNMENT_WARNINGS') setWarnings(true);
      else setError(rosterError(failure));
    } finally {
      setBusy(false);
    }
  }

  function openServiceForm(mode: DatedServiceMode, trigger: HTMLButtonElement) {
    serviceTrigger.current = trigger;
    setError('');
    setNotice('');
    setServiceEdit(mode);
  }

  function closeServiceForm() {
    setServiceEdit(undefined);
    requestAnimationFrame(() => (serviceTrigger.current?.isConnected ? serviceTrigger.current : dialogHeading.current)?.focus());
  }

  async function saveService(data: unknown, segment: boolean) {
    setBusy(true);
    setNotice('');
    try {
      const saved = occurrenceView.parse(await api(segment ? path + '/segments' : path, data, segment ? undefined : 'PATCH'));
      refresh(saved);
      closeServiceForm();
      setNotice(segment ? 'Segment added.' : 'Service updated.');
    } finally {
      setBusy(false);
    }
  }

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (edit) void mutate('/segments/' + edit.segmentId + '/assignments', 'Draft assignments saved.', edit.selected);
  }

  return <PreviewDialog headingId={heading} onClose={close} busy={busy}>
    <header className="mb-4">
      <div className="modal-icon mint"><Icon name="calendar" /></div>
      <h2 id={heading} className="wrap-anywhere" ref={dialogHeading} tabIndex={-1}>{item.name}</h2>
      <p className="modal-intro">{fullDate.format(new Date(item.date))} · {displayTime(item.time)} · {rosterStatusLabels[item.status]}</p>
      {canEdit && <div role="group" aria-label="Service editing" hidden={!showActions || confirmDiscard}>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="button secondary small-button" disabled={busy} onClick={event => openServiceForm('details', event.currentTarget)}>
            <Icon name="edit" /> Edit service
          </button>
          <button type="button" className="button secondary small-button" disabled={busy} onClick={event => openServiceForm('segment', event.currentTarget)}>
            <Icon name="plus" /> Add segment
          </button>
        </div>
      </div>}
    </header>
    <ServiceNotes key={item.id} occurrenceId={item.id} viewerId={viewerId} />
    <ul className="m-0 list-none border-t border-line p-0" aria-label="Service segments">
      {item.segments.map(segment => <li className="service-role-row occurrence-segment-row" key={segment.id}>
        <span className="service-role-time">{displayTime(item.time, segment.startOffsetMinutes)}</span>
        <div className="service-role-details">
          <h3>{segment.name}</h3>
          <p>{segment.teamName}</p>
          <p>{segment.canceled || canceled ? 'Canceled'
            : segment.staffing.mode === 'all' ? `${segment.people.length} assigned · All available`
              : `${segment.people.length} of ${segment.staffing.count} assigned`}</p>
          {canEdit && !segment.canceled && <button type="button" className="text-button"
            aria-label={`Edit assignments for ${segment.name}`} disabled={busy || !!edit || !!serviceEdit || confirmDiscard} onClick={event => {
              editTrigger.current = event.currentTarget;
              setConfirmWarnings(false);
              setWarnings(false);
              setError('');
              setNotice('');
              setEdit({ segmentId: segment.id, selected: segment.people.map(person => person.id) });
            }}>Edit assignments</button>}
        </div>
        {segment.people.length > 0 && <ul className="occurrence-assignees" role="list" aria-label="Assigned people">
          {segment.people.map(person => <li key={person.id}>{person.firstName} {person.lastName}</li>)}
        </ul>}
      </li>)}
    </ul>
    {!item.segments.length && <p className="empty-state">No segments in this service.</p>}
    {edit && segment && <form className="modal-form" onSubmit={saveEdit}>
      <h3 tabIndex={-1} ref={editorHeading}>Assignments for {segment.name}</h3>
      {candidates.isPending && <p role="status">Loading team members…</p>}
      {candidates.isError && <p role="alert">Unable to load team members. <button className="text-button" type="button" onClick={() => candidates.refetch()}>Try again</button></p>}
      <fieldset disabled={busy} className="slot-fieldset">
        <legend>Assign team members</legend>
        {!visiblePeople.size && candidates.isSuccess && <p>No active team members.</p>}
        {[...visiblePeople.values()].map(person => <label className="check-label" key={person.id}>
          <input type="checkbox" checked={edit.selected.includes(person.id)} onChange={event => {
            setWarnings(false);
            setConfirmWarnings(false);
            const checked = event.target.checked;
            setEdit({ ...edit, selected: checked ? [...edit.selected, person.id] : edit.selected.filter(id => id !== person.id) });
          }} />
          {person.firstName} {person.lastName}
        </label>)}
      </fieldset>
      {warnings && <label className="check-label">
        <input type="checkbox" checked={confirmWarnings} disabled={busy} onChange={event => setConfirmWarnings(event.target.checked)} />
        Confirm assignments despite a conflict, missing opt-in, or previous withdrawal.
      </label>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className="button secondary" type="button" disabled={busy} onClick={() => { setEdit(undefined); setError(''); }}>Cancel edit</button>
        <button className="button primary" type="submit" disabled={busy || !candidates.isSuccess || (warnings && !confirmWarnings)}>Save assignments</button>
      </div>
    </form>}
    {serviceEdit && <DatedServiceForm item={item} mode={serviceEdit} teams={teams} busy={busy} close={closeServiceForm} save={saveService} />}
    {admin && <div role="group" aria-label="Service and roster actions" hidden={!showActions} className="occurrence-footer mt-4 border-t border-line pt-4">
      {confirmDiscard ? <>
        <p className="mt-0 mb-2">Discard the unpublished assignments for this service?</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>Keep draft</button>
          <button type="button" className="button danger" disabled={busy} onClick={() => mutate('/discard-draft', 'Draft discarded.')}>Confirm discard</button>
        </div>
      </> : <div className="occurrence-footer-actions flex flex-wrap items-center gap-2">
        <button type="button" key={lifecycleAction} className={`button ${canceled ? 'secondary' : 'danger-outline'}`} disabled={busy}
          onClick={event => openServiceForm(lifecycleAction, event.currentTarget)}>
          {canceled ? 'Restore service' : 'Cancel service'}
        </button>
        {item.status === 'draft' && <div className="occurrence-roster-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirmDiscard(true)}>Discard draft</button>
          <button type="button" className="button primary" disabled={busy} onClick={() => mutate('/publish', 'Roster published.')}>Publish roster</button>
        </div>}
      </div>}
    </div>}
    {error && <p role="alert" className="mt-3">{error}</p>}
    <p role="status">{notice}</p>
  </PreviewDialog>;
}

function savedMessage({ created, updated }: ScheduleGenerationSaved) {
  const changes = [created ? `${created} ${created === 1 ? 'draft' : 'drafts'} created` : '',
    updated ? `${updated} ${updated === 1 ? 'draft' : 'drafts'} updated` : ''].filter(Boolean);
  return changes.length ? changes.join(' and ') + '.' : 'No draft changes were needed.';
}

export function ServerSchedule({ viewer, today, date, team, linkedOccurrence, onCloseLinked, onSelect, onFilter }: {
  viewer: ActiveAccount; today: string; date: string; team: string;
  linkedOccurrence?: string; onCloseLinked: () => void;
  onSelect: (date: string) => void; onFilter: (team: string) => void;
}) {
  const client = useQueryClient();
  const [month, setMonth] = useState<{ date: string; start: string }>();
  const monthStart = month?.date === date ? month.start : monthDate(date, 0);
  const calendar = useSchedule(viewer, monthStart, monthDate(monthStart, 1, 0), true);
  const selectedMonth = monthDate(date, 0);
  const selected = useSchedule(viewer, selectedMonth, monthDate(selectedMonth, 1, 0), monthStart !== selectedMonth);
  const daily = monthStart === selectedMonth ? calendar : selected;
  const teams = useQuery({ queryKey: ['teams', viewer.id, viewer.isAdmin],
    queryFn: async () => teamsList.parse(await api('teams')) });
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [details, setDetails] = useState<OccurrenceView>();
  const linked = useQuery({
    queryKey: ['linked-occurrence', viewer.id, linkedOccurrence], enabled: !!linkedOccurrence,
    queryFn: async () => occurrenceView.parse(await api('occurrences/' + linkedOccurrence)),
    staleTime: 0,
  });
  const openService = details ?? (linkedOccurrence ? linked.data : undefined);
  function closeDetails() {
    setDetails(undefined);
    if (linkedOccurrence) onCloseLinked();
  }
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const filter = teams.data?.items.some(item => item.id === team) ? team : 'all';
  const filtered = (items: OccurrenceView[] = []) => filter === 'all' ? items : items
    .map(item => ({ ...item, segments: item.segments.filter(segment => segment.teamId === filter) }))
    .filter(item => item.segments.length > 0);
  const visible = filtered(daily.data).filter(item => item.date === date);
  const calendarEvents = filtered(calendar.data).map(item => ({
    date: item.date, status: item.status, serving: hasMyAssignment(item),
  }));

  function saved(result: ScheduleGenerationSaved) {
    setNotice(savedMessage(result));
    setGenerating(false);
    if (result.firstDate) onSelect(result.firstDate);
    void client.invalidateQueries({ queryKey: ['schedules', viewer.id] });
  }

  return <>
    <div className="page-heading flex-wrap">
      <div><h1>Schedule</h1><p>Select a day to see its services and assignments.</p></div>
      <div className="heading-actions flex flex-wrap gap-2 compact:w-full">
        <TeamFilter value={filter} teams={teams.data?.items ?? []} label="Filter schedule by team" onChange={teams.isSuccess ? onFilter : undefined} />
        <button className="button secondary" onClick={() => setPrinting(true)}>Print schedule</button>
        {viewer.isAdmin && <>
          <button className="button secondary" onClick={() => { setNotice(''); setPublishing(true); }}>Publish schedule</button>
          <button className="button primary" onClick={() => { setNotice(''); setGenerating(true); }}><Icon name="calendar" /> Auto-assign</button>
        </>}
      </div>
    </div>
    <div role="status" className={notice ? 'toast' : 'sr-only'}>{notice}</div>
    {teams.isError && <p role="alert">Unable to load teams. <button className="text-button" onClick={() => teams.refetch()}>Retry teams</button></p>}
    {calendar.isError && monthStart !== selectedMonth && <p role="alert">Unable to load this month. <button className="text-button" onClick={() => calendar.refetch()}>Retry calendar</button></p>}
    <div className="schedule-layout">
      <MonthCalendar today={today} selectedDate={date} events={calendarEvents} showRosterStatus={viewer.isAdmin} onSelect={onSelect}
        onMonthChange={start => setMonth(current => current?.date === date && current.start === start ? current : { date, start })} />
      <section className="panel schedule-full" aria-labelledby="schedule-day">
        <div aria-live="polite">
          {daily.data && <div className="panel-kicker">{visible.length} {visible.length === 1 ? 'SERVICE' : 'SERVICES'}</div>}
          <h2 id="schedule-day">{fullDate.format(new Date(date))}</h2>
        </div>
        {visible.map(item => <OccurrenceRow key={item.id} item={item} showRosterStatus={viewer.isAdmin}
          onOpen={() => setDetails(daily.data?.find(service => service.id === item.id))} />)}
        {daily.isError ? <p role="alert" className="empty-state">Unable to load the schedule. <button className="text-button" onClick={() => daily.refetch()}>Try again</button></p>
          : daily.isPending ? <p role="status" className="empty-state">Loading services…</p>
            : !visible.length && <p className="empty-state">{filter === 'all' ? 'No services scheduled for this day.' : 'No services scheduled for this team on this day.'}</p>}
      </section>
    </div>
    {generating && <GenerateScheduleDialog today={today} onClose={() => setGenerating(false)} onSaved={saved} />}
    {printing && <PrintScheduleDialog viewerId={viewer.id} month={monthStart} today={today} onClose={() => setPrinting(false)} />}
    {publishing && <PublishScheduleDialog date={date} close={() => setPublishing(false)} published={count => {
      setNotice(`${count} ${count === 1 ? 'roster' : 'rosters'} published.`);
      setPublishing(false);
      void client.invalidateQueries({ queryKey: ['notifications', viewer.id] });
      void client.invalidateQueries({ queryKey: ['schedules', viewer.id] });
    }} />}
    {linkedOccurrence && !openService && <div className="panel empty-state">
      {linked.isError ? <p role="alert">Unable to open the service. <button type="button" className="text-button"
        onClick={() => linked.refetch()}>Try again</button></p> : <p role="status">Opening service…</p>}
      <button type="button" className="text-button" onClick={closeDetails}>Close</button>
    </div>}
    {openService && <OccurrenceDetails key={openService.id} item={openService} viewerId={viewer.id} admin={viewer.isAdmin}
      teams={teams.data?.items ?? []} close={closeDetails} refresh={item => {
      if (item.date !== openService.date) onSelect(item.date);
      setDetails(item);
      if (linkedOccurrence) void client.invalidateQueries({ queryKey: ['linked-occurrence', viewer.id] });
      void client.invalidateQueries({ queryKey: ['notifications', viewer.id] });
      void client.invalidateQueries({ queryKey: ['schedules', viewer.id] });
    }} />}
  </>;
}
