import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { teamCreate, teamDetails, teamsList, teamView, type ActiveAccount, type TeamCreate, type TeamView } from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { ProfileCard } from '../_people/PersonProfileLayout';

function teamError(error: unknown) {
  if (error instanceof ApiError && error.code === 'TEAM_NAME_TAKEN') return 'A team already has this name.';
  if (error instanceof ApiError && error.code === 'TEAM_HAS_MEMBERS') return 'Remove all members before deleting this team.';
  if (error instanceof ApiError && error.code === 'TEAM_HAS_SEGMENTS') return 'Remove or reassign the recurring segments before deleting this team.';
  if (error instanceof ApiError && error.code === 'STALE_REVISION') return 'This team changed. Reload the latest details and try again.';
  return message(error);
}

function TeamDialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);
  return <dialog ref={dialog} className="modal-card account-access-dialog" aria-labelledby={id}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id={id}>{title}</h2>{children}
  </dialog>;
}

export function ServerTeams({ viewer, onPeople, selfService = false }: { viewer: ActiveAccount; onPeople?: (id: string) => void; selfService?: boolean }) {
  const client = useQueryClient();
  const router = useRouter();
  const key = ['teams', viewer.id, viewer.isAdmin];
  const query = useQuery({ queryKey: key, queryFn: async () => teamsList.parse(await api('teams')), refetchInterval: 10000 });
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState<TeamView>();
  const [editor, setEditor] = useState<TeamView | null>();
  const [error, setError] = useState('');

  async function refresh() {
    await Promise.all([client.invalidateQueries({ queryKey: ['teams', viewer.id] }), client.invalidateQueries({ queryKey: ['people', viewer.id] }),
      client.invalidateQueries({ queryKey: ['me'] }), client.invalidateQueries({ queryKey: ['participation', viewer.id] })]);
  }

  async function membership(team: TeamView, action: 'join' | 'leave') {
    setBusy(true);
    setError('');
    await client.cancelQueries({ queryKey: key });
    const previous = client.getQueryData<{ items: TeamView[] }>(key);
    if (action === 'join' && previous) client.setQueryData(key, { items: previous.items.map(item => item.id === team.id
      ? { ...item, joined: true, memberCount: item.memberCount + 1 } : item) });
    try {
      const saved = teamView.parse(await api(`teams/${team.id}/${action}`, action === 'join' ? {} : { confirmed: true }));
      client.setQueryData<{ items: TeamView[] }>(key, current => current && ({ items: current.items.map(item => item.id === saved.id ? saved : item) }));
      setLeave(undefined);
    } catch (error) {
      if (previous) client.setQueryData(key, previous);
      setError(teamError(error));
      setLeave(undefined);
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  return <>
    {!selfService && <div className="page-heading">
      <div><div className="eyebrow">WORKSPACE</div><h1>Teams</h1><p>Join teams and browse their members.</p></div>
      <div className="heading-actions flex gap-2 compact:w-full">
        <button className={`button ${viewer.isAdmin ? 'secondary' : 'primary'}`} disabled={busy} onClick={() => router.push('/account#serving')}><Icon name="edit" /> My preferences</button>
        {viewer.isAdmin && <button className="button primary" onClick={() => setEditor(null)}><Icon name="plus" /> Add team</button>}
      </div>
    </div>}
    {query.isPending && <p className="empty-state">Loading teams…</p>}
    {query.isError && <p role="alert">Unable to load teams. <button className="text-button" onClick={() => query.refetch()}>Try again</button></p>}
    {error && <p role="alert" className="text-xs text-soft">{error}</p>}
    {query.data && !query.isError && (selfService ? <ProfileCard title="My teams" icon="people">
      {query.data.items.map(team => <div key={team.id} className="account-team-row">
        <span className="team-tag-chip" style={{ backgroundColor: team.color + '20' }}>{team.name}</span>
        <button type="button" className={`button ${team.joined ? 'secondary' : 'primary'} small-button`} disabled={busy}
          aria-label={`${team.joined ? 'Leave' : 'Join'} ${team.name}`} onClick={() => team.joined ? setLeave(team) : membership(team, 'join')}>
          {team.joined ? 'Leave team' : 'Join team'}
        </button>
      </div>)}
      <button type="button" className="text-button mt-3" onClick={() => router.push('/#teams')}>Browse teams <Icon name="arrow" /></button>
    </ProfileCard> : <div className="grid grid-cols-3 gap-3.5 compact:grid-cols-1 compact:gap-2.5">
      {query.data.items.map(team => <article className="panel slot-card flex flex-col items-start" key={team.id}>
        <div className="w-full mb-4 flex items-start justify-between">
          <span className="slot-glyph" style={{ background: team.color + '20', color: team.color }}><Icon name="people" /></span>
          {viewer.isAdmin && <button type="button" className="row-action" aria-label={`Edit ${team.name}`} title="Edit team" onClick={() => setEditor(team)}><Icon name="edit" /></button>}
        </div>
        <div className="panel-kicker">{team.memberCount} {team.memberCount === 1 ? 'MEMBER' : 'MEMBERS'}</div>
        <h2 className="wrap-anywhere">{team.name}</h2>
        <p className="flex-1 pb-5 leading-relaxed wrap-anywhere">{team.description || 'No description yet.'}</p>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <button className="text-button" aria-label={`View people in ${team.name}`} onClick={() => onPeople?.(team.id)}>View people <Icon name="arrow" /></button>
          <button className={`button ${team.joined ? 'secondary' : 'primary'} small-button`} disabled={busy}
            aria-label={`${team.joined ? 'Leave' : 'Join'} ${team.name}`} onClick={() => team.joined ? setLeave(team) : membership(team, 'join')}>
            {team.joined ? 'Leave team' : 'Join team'}
          </button>
        </div>
      </article>)}
    </div>)}
    {query.data?.items.length === 0 && <p className="empty-state">No teams yet.</p>}
    {leave && <TeamDialog title={`Leave ${leave.name}?`} busy={busy} onClose={() => setLeave(undefined)}>
      <p className="modal-intro">Your team membership and its segment preferences will be removed. You can join again whenever you’re ready.</p>
      <div className="flex justify-end gap-2 mt-5">
        <button className="button secondary" disabled={busy} onClick={() => setLeave(undefined)}>Cancel</button>
        <button className="button primary" disabled={busy} onClick={() => membership(leave, 'leave')}>Confirm leave</button>
      </div>
    </TeamDialog>}
    {viewer.isAdmin && editor !== undefined && <TeamEditor viewer={viewer} team={editor ?? undefined} onClose={() => setEditor(undefined)} onChanged={refresh} />}
  </>;
}

function TeamEditor({ viewer, team, onClose, onChanged }: { viewer: ActiveAccount; team?: TeamView; onClose: () => void; onChanged: () => Promise<void> }) {
  const client = useQueryClient();
  const detail = useQuery({ queryKey: ['team', viewer.id, viewer.isAdmin, team?.id], enabled: !!team,
    queryFn: async () => teamDetails.parse(await api(`teams/${team!.id}`)) });
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<TeamCreate>({ name: team?.name ?? '', shortName: team?.shortName ?? '', color: team?.color ?? '#688573', description: team?.description ?? '' });
  const [original, setOriginal] = useState(team);
  const [revision, setRevision] = useState(team?.revision ?? 0);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [confirmation, setConfirmation] = useState<{ action: 'delete' } | { action: 'remove'; id: string; name: string }>();

  function report(error: unknown) {
    setError(teamError(error));
    setStale(error instanceof ApiError && error.code === 'STALE_REVISION');
    if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ['me'] });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = teamCreate.safeParse({ ...draft, shortName: draft.shortName.trim() || draft.name.trim().slice(0, 40) });
    if (!parsed.success) { setError('Enter a valid team name and details.'); return; }
    setBusy(true);
    setError('');
    try {
      teamView.parse(await (team ? api(`teams/${team.id}`, { ...parsed.data, expectedRevision: revision }, 'PATCH') : api('teams', parsed.data)));
      await onChanged();
      onClose();
    } catch (error) { report(error); } finally { setBusy(false); }
  }

  async function confirm() {
    if (!team || !confirmation) return;
    setBusy(true);
    setError('');
    try {
      if (confirmation.action === 'delete') {
        await api(`teams/${team.id}?expectedRevision=${revision}`, {}, 'DELETE');
        await onChanged();
        onClose();
      } else {
        const saved = teamView.parse(await api(`admin/teams/${team.id}/members/${confirmation.id}/remove`, { confirmed: true }));
        // A membership change must not make an older team form overwrite a concurrent edit.
        if (saved.name === original?.name && saved.shortName === original.shortName && saved.color === original.color && saved.description === original.description) {
          setRevision(saved.revision);
        } else {
          setStale(true);
          setError('This team changed. Reload the latest details and try again.');
        }
        await Promise.all([detail.refetch(), onChanged()]);
      }
    } catch (error) { report(error); } finally { setConfirmation(undefined); setBusy(false); }
  }

  async function reload() {
    setBusy(true);
    const result = await detail.refetch();
    if (result.data && !result.isError) {
      const current = result.data;
      setDraft({ name: current.name, shortName: current.shortName, color: current.color, description: current.description ?? '' });
      setOriginal(current);
      setRevision(current.revision);
      setError('');
      setStale(false);
    } else setError('Unable to reload team. Try again.');
    setBusy(false);
  }

  return <TeamDialog title={team ? `Edit ${team.name}` : 'Add team'} busy={busy} onClose={onClose}>
    {confirmation ? <>
      <p className="modal-intro">{confirmation.action === 'delete' ? `Delete ${team?.name}?` : `Remove ${confirmation.name} from ${team?.name}? Their segment preferences for this team will be removed.`}</p>
      <div className="flex justify-end gap-2 mt-5">
        <button className="button secondary" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</button>
        <button className="button primary" disabled={busy} onClick={confirm}>{confirmation.action === 'delete' ? 'Delete team' : 'Confirm removal'}</button>
      </div>
    </> : <>
      <form className="modal-form" onSubmit={save}>
        <label>Team name<input required maxLength={100} autoFocus readOnly={busy} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Short name<input maxLength={40} placeholder="Same as team name" readOnly={busy} value={draft.shortName} onChange={event => setDraft({ ...draft, shortName: event.target.value })} /></label>
        <label>Description<input maxLength={500} readOnly={busy} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
        <label>Color<input type="color" disabled={busy} value={draft.color} onChange={event => setDraft({ ...draft, color: event.target.value })} /></label>
        {error && <p role="alert" className="text-xs">{error} {stale && <button type="button" className="text-button" disabled={busy} onClick={reload}>Reload latest</button>}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || stale}>{team ? 'Save changes' : 'Create team'}</button>
        </div>
      </form>
      {team && <section className="border-t border-line mt-5 pt-3">
        <h3 className="text-sm">Members</h3>
        {detail.isPending && <p className="text-xs text-soft">Loading members…</p>}
        {detail.isError && <p role="alert" className="text-xs">Unable to load members. <button className="text-button" onClick={() => detail.refetch()}>Try again</button></p>}
        {detail.data?.members.length === 0 && <p className="text-xs text-soft">No members yet.</p>}
        {detail.data?.members.map(person => <div key={person.id} className="flex items-center justify-between gap-2 py-2 text-xs">
          <span className="min-w-0 wrap-anywhere">{person.firstName} {person.lastName}{person.status === 'suspended' && ' (Suspended)'}</span>
          <button className="button secondary small-button" disabled={busy || stale} aria-label={`Remove ${person.firstName} ${person.lastName}`}
            onClick={() => setConfirmation({ action: 'remove', id: person.id, name: `${person.firstName} ${person.lastName}` })}>Remove</button>
        </div>)}
        <button className="button secondary small-button mt-3" disabled={busy || stale || detail.data?.memberCount !== 0}
          onClick={() => setConfirmation({ action: 'delete' })}>Delete team</button>
      </section>}
    </>}
  </TeamDialog>;
}
