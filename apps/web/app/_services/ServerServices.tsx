import { useModal } from '../_components/useModal';
import { useId, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { segmentCreate, serviceCreate, servicesList, serviceView, teamsList, type ActiveAccount, type SegmentView, type ServiceView } from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';
import { compareServices, formatTimeInputValue, timeInMinutes, toTimeInputValue } from '../_scheduling/schedule';
import type { Team } from '../_teams/types';
import { defaultServiceDraft } from './fixtures';
import { ServiceSetupForm } from './RecurringServices';
import { SegmentForm } from './SegmentForm';
import { ServicesView } from './ServicesView';
import type { RecurringService, ServiceDraft, Slot } from './types';

function displayService(service: ServiceView): RecurringService {
  return { id: service.id, name: service.name, time: formatTimeInputValue(service.time)!, repeatMode: service.repeatMode,
    day: service.day ?? 0, weeksOfMonth: service.weeksOfMonth, dayOfMonth: service.dayOfMonth ?? 1 };
}

function displaySegment(service: ServiceView, segment: SegmentView, teams: Team[]): Slot {
  const start = timeInMinutes(service.time)! + segment.startOffsetMinutes;
  const time = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`;
  return { id: segment.id, serviceId: service.id, name: segment.name, time: formatTimeInputValue(time)!, day: service.day ?? 0,
    durationMinutes: segment.durationMinutes, assignmentLink: segment.assignmentLink, printName: segment.printName,
    firstOnly: false, weeksOfMonth: segment.weeksOfMonth, repeatMode: 'weekday', teamId: segment.teamId,
    staffing: { mode: segment.staffing.mode, count: segment.staffing.count ?? 1 },
    color: teams.find(team => team.id === segment.teamId)?.color ?? '#688573' };
}

function serviceError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'STALE_REVISION') return 'This service changed. Reload the latest version to continue.';
    if (error.code === 'TEAM_NOT_AVAILABLE') return 'The selected team is no longer available. Choose another team.';
    if (error.code === 'SEGMENT_TIME_OUT_OF_DAY') return 'This service time would move a segment to another day. Adjust its segments first.';
    if (error.code === 'INVALID_LINK_SOURCE') return 'Choose single-person source segments from this service.';
    if (error.code === 'ASSIGNMENT_LINK_CYCLE') return 'A selected source already depends on this segment. Choose a different source.';
    if (error.code === 'LINK_REQUIRES_SINGLE_PERSON') return 'Remove this segment from any linked assignments before changing its staffing.';
    if (error.status === 404) return 'This service or segment has been removed.';
  }
  return message(error);
}

type Editor = { kind: 'service'; service?: ServiceView } | { kind: 'segment'; service: ServiceView; segment?: SegmentView };

export function ServerServices({ viewer }: { viewer: ActiveAccount }) {
  const client = useQueryClient();
  const key = ['services', viewer.id, viewer.isAdmin];
  const query = useQuery({ queryKey: key, queryFn: async () => servicesList.parse(await api('services')) });
  const catalog = useQuery({ queryKey: ['teams', viewer.id, viewer.isAdmin], queryFn: async () => teamsList.parse(await api('teams')) });
  const [team, setTeam] = useState('all');
  const [editor, setEditor] = useState<Editor>();
  const [editorVersion, setEditorVersion] = useState(0);
  const items = query.data?.items ?? [];
  const teams = catalog.data?.items ?? [];
  const services = items.map(displayService).sort(compareServices);
  const slots = items.flatMap(service => service.segments.map(segment => displaySegment(service, segment, teams)));

  async function changed(saved?: ServiceView, deletedId?: string) {
    await client.cancelQueries({ queryKey: key });
    client.setQueryData<{ items: ServiceView[] }>(key, current => {
      const items = current?.items.filter(item => item.id !== (saved?.id ?? deletedId)) ?? [];
      return { items: saved ? [...items, saved] : items };
    });
    setEditor(undefined);
    await client.invalidateQueries({ queryKey: key });
  }

  async function reload(): Promise<boolean> {
    const [result, refreshedTeams] = await Promise.all([query.refetch(), catalog.refetch()]);
    if (result.isError || refreshedTeams.isError || !editor?.service) return false;
    const current = result.data?.items.find(item => item.id === editor.service?.id);
    if (!current) { setEditor(undefined); return true; }
    if (editor.kind === 'segment') {
      const segment = current.segments.find(item => item.id === editor.segment?.id);
      if (editor.segment && !segment) { setEditor(undefined); return true; }
      setEditor({ kind: 'segment', service: current, segment });
    } else setEditor({ kind: 'service', service: current });
    setEditorVersion(version => version + 1);
    return true;
  }

  if ((query.isError && !query.data) || (catalog.isError && !catalog.data)) return <>
    <div className="page-heading"><h1>Services</h1></div>
    <p role="alert">Unable to load recurring services. <button className="text-button" onClick={() => { void query.refetch(); void catalog.refetch(); }}>Try again</button></p>
  </>;
  if (query.isPending || catalog.isPending) return <><div className="page-heading"><h1>Services</h1></div><p className="empty-state">Loading services…</p></>;
  return <>
    {(query.isError || catalog.isError) && <p role="alert">Unable to refresh recurring services. <button className="text-button" onClick={() => { void query.refetch(); void catalog.refetch(); }}>Try again</button></p>}
    <ServicesView services={services} slots={slots} teams={teams} team={teams.some(item => item.id === team) ? team : 'all'} onFilter={setTeam}
      editor={{
        openService: service => setEditor({ kind: 'service', service: items.find(item => item.id === service?.id) }),
        openSlot: (slot, serviceId) => {
          const service = items.find(item => item.id === (slot?.serviceId ?? serviceId));
          if (service) setEditor({ kind: 'segment', service, segment: service.segments.find(item => item.id === slot?.id) });
        },
      }} />
    {editor && <TemplateEditor key={editorVersion} editor={editor} teams={teams} onClose={() => setEditor(undefined)} onChanged={changed} onReload={reload} />}
  </>;
}

function TemplateEditor({ editor, teams, onClose, onChanged, onReload }: {
  editor: Editor; teams: Team[]; onClose: () => void; onChanged: (saved?: ServiceView, deletedId?: string) => Promise<void>; onReload: () => Promise<boolean>;
}) {
  const client = useQueryClient();
  const headingId = useId();
  const service = editor.service;
  const segment = editor.kind === 'segment' ? editor.segment : undefined;
  const [draft, setDraft] = useState<ServiceDraft>(() => service ? { ...displayService(service), time: service.time } : defaultServiceDraft);
  const [busy, setBusy] = useState(false);
  const dialog = useModal(onClose, !busy);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canDelete = editor.kind === 'service' ? !!service : !!segment;
  const path = service ? `services/${service.id}` : 'services';


  async function perform(action: () => Promise<void>) {
    if (busy || stale) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) {
      setError(serviceError(error));
      setStale(error instanceof ApiError && (error.code === 'STALE_REVISION' || error.code === 'TEAM_NOT_AVAILABLE' || error.status === 404));
      if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ['me'] });
    } finally { setBusy(false); }
  }

  function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const weekday = draft.repeatMode === 'weekday';
    const parsed = serviceCreate.safeParse({ name: draft.name, time: toTimeInputValue(draft.time), repeatMode: draft.repeatMode,
      day: weekday ? draft.day : null, weeksOfMonth: weekday ? draft.weeksOfMonth : [], dayOfMonth: weekday ? null : draft.dayOfMonth });
    if (!parsed.success) { setError('Enter a service name, valid time and recurrence.'); return; }
    void perform(async () => onChanged(serviceView.parse(await (service
      ? api(path, { ...parsed.data, expectedRevision: service.revision }, 'PATCH') : api(path, parsed.data)))));
  }

  function saveSegment(slot: Slot) {
    if (!service) return;
    const parsed = segmentCreate.safeParse({ name: slot.name, teamId: slot.teamId,
      startOffsetMinutes: timeInMinutes(slot.time)! - timeInMinutes(service.time)!, durationMinutes: slot.durationMinutes, weeksOfMonth: slot.weeksOfMonth,
      assignmentLink: slot.assignmentLink, printName: slot.printName,
      staffing: { mode: slot.staffing.mode, count: slot.staffing.mode === 'all' ? null : slot.staffing.count } });
    if (!parsed.success) { setError('Enter valid segment details.'); return; }
    const body = { ...parsed.data, expectedRevision: service.revision };
    void perform(async () => onChanged(serviceView.parse(await (segment
      ? api(`${path}/segments/${segment.id}`, body, 'PATCH') : api(`${path}/segments`, body)))));
  }

  function remove() {
    if (!service) return;
    void perform(async () => {
      const revision = `?expectedRevision=${service.revision}`;
      if (segment) await onChanged(serviceView.parse(await api(`${path}/segments/${segment.id}${revision}`, {}, 'DELETE')));
      else { await api(path + revision, {}, 'DELETE'); await onChanged(undefined, service.id); }
    });
  }

  async function reload() {
    setBusy(true);
    if (!await onReload()) setError('Unable to reload the service. Try again.');
    setBusy(false);
  }

  return <dialog {...dialog} className="modal-card account-access-dialog" aria-labelledby={headingId}>
    {confirmDelete ? <>
      <h2 id={headingId}>Delete {segment?.name ?? service?.name}?</h2>
      {editor.kind === 'service' && <p className="modal-intro">All recurring segments in this service will also be removed.</p>}
      {segment && service?.segments.some(item => item.assignmentLink?.sourceSegmentIds.includes(segment.id)) &&
        <p className="modal-intro">This removes the segment from linked assignments. Segments without another source will use normal rotation.</p>}
      <div className="flex justify-end gap-2 mt-5">
        <button className="button secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Back</button>
        <button className="button danger" disabled={busy || stale} onClick={remove}>Confirm deletion</button>
      </div>
    </> : <>
      <fieldset disabled={busy || stale} className="border-0 p-0 m-0 min-w-0">
        {editor.kind === 'service' ? <ServiceSetupForm headingId={headingId} draft={draft} onChange={setDraft} onSubmit={saveService} busy={busy || stale} />
          : <SegmentForm editDuration headingId={headingId} serviceId={editor.service.id} services={[displayService(editor.service)]} teams={teams}
            linkSources={editor.service.segments.filter(item => item.id !== segment?.id && item.staffing.count === 1)}
            slot={segment && displaySegment(editor.service, segment, teams)} onSave={saveSegment} busy={busy || stale} />}
      </fieldset>
      <div className="flex justify-between gap-2 mt-4">
        {canDelete && <button className="button danger-outline small-button" disabled={busy || stale} onClick={() => setConfirmDelete(true)}>{editor.kind === 'service' ? 'Delete service' : 'Delete segment'}</button>}
        <button className="button secondary small-button ml-auto" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </>}
    {error && <p className="text-xs mt-3" role="alert">{error} {stale && <button className="text-button" disabled={busy} onClick={reload}>Reload latest</button>}</p>}
  </dialog>;
}
