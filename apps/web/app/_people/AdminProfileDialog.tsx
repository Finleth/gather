import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminProfileUpdate, managedAccount, managedProfile, type AccountAccessUpdate, type ActiveAccount, type AdminProfileUpdate, type ManagedAccount, type ManagedProfile } from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';
import { readProfile } from '../_accounts/Fields';
import { TeamCheckboxes } from '../_teams/TeamCheckboxes';

type Action = 'promote' | 'demote' | 'suspend' | 'reactivate';
const actionDetails = {
  promote: { title: 'Make an admin', description: 'This account will be able to manage the workspace and other accounts.', success: 'Admin access granted.' },
  demote: { title: 'Make a member', description: 'This account will lose administrative permissions.', success: 'Admin access removed.' },
  suspend: { title: 'Suspend account', description: 'This account will be signed out of all devices and cannot sign in until reactivated.', success: 'Account suspended.' },
  reactivate: { title: 'Reactivate account', description: 'This account will be able to sign in again with its current role.', success: 'Account reactivated.' },
};

export function AdminProfileDialog({ viewer, account, activeAdmins, onClose, onSaved, onAccessChanged }: {
  viewer: ActiveAccount; account: ManagedAccount; activeAdmins: number; onClose: () => void;
  onSaved: (profile: ManagedProfile) => Promise<void>; onAccessChanged: (account: ManagedAccount) => Promise<void>;
}) {
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Action>();
  const path = `admin/users/${account.id}/profile`;
  const profile = useQuery({
    queryKey: ['admin-profile', viewer.id, viewer.isAdmin, account.id],
    queryFn: async () => managedProfile.parse(await api(path)),
  });
  const forbidden = profile.error instanceof ApiError && profile.error.status === 403;
  const unavailable = forbidden || (profile.error instanceof ApiError && profile.error.status === 404);

  useEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);

  useEffect(() => {
    if (forbidden) void client.invalidateQueries({ queryKey: ['me'] });
  }, [forbidden, client]);

  async function reload() {
    const result = await profile.refetch();
    if (result.isError) throw result.error;
    return result.data!;
  }

  async function changeAccess(input: AccountAccessUpdate) {
    try {
      const saved = managedAccount.parse(await api(`admin/users/${account.id}/access`, input, 'PATCH'));
      await onAccessChanged(saved);
      return saved;
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) await client.invalidateQueries({ queryKey: ['me'] });
      await client.invalidateQueries({ queryKey: ['people', viewer.id] });
      throw error;
    }
  }

  const person = profile.data ?? account;
  return <dialog ref={dialog} className="modal-card account-access-dialog" aria-labelledby="person-profile-title"
    onCancel={event => {
      event.preventDefault();
      if (busy) return;
      if (action) setAction(undefined);
      else onClose();
    }}>
    <h2 id="person-profile-title">Profile for {person.firstName} {person.lastName}</h2>
    {profile.isPending && <p role="status">Loading profile…</p>}
    {profile.isError && (!profile.data || unavailable) && <p role="alert">
      {unavailable ? 'This profile is no longer available.' : <>Unable to load profile. <button className="text-button" onClick={() => profile.refetch()}>Try again</button></>}
    </p>}
    {profile.data && !unavailable ? <ProfileForm initial={profile.data} activeAdmins={activeAdmins} busy={busy} setBusy={setBusy}
      action={action} setAction={setAction}
      onClose={onClose} reload={reload} onAccessChange={changeAccess} onSave={async input => {
        try {
          const saved = managedProfile.parse(await api(path, input, 'PATCH'));
          await onSaved(saved);
        } catch (error) {
          if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ['me'] });
          throw error;
        }
      }} /> : <div className="flex justify-end mt-5"><button className="button secondary" onClick={onClose}>Close</button></div>}
  </dialog>;
}

function ProfileForm({ initial, activeAdmins, busy, setBusy, action, setAction, onClose, reload, onSave, onAccessChange }: {
  initial: ManagedProfile; activeAdmins: number; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void;
  action?: Action; setAction: (action?: Action) => void;
  reload: () => Promise<ManagedProfile>; onSave: (input: AdminProfileUpdate) => Promise<void>;
  onAccessChange: (input: AccountAccessUpdate) => Promise<ManagedAccount>;
}) {
  const [draft, setDraft] = useState(initial);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean; stale?: boolean }>();
  const name = `${initial.firstName} ${initial.lastName}`;
  const suspended = draft.status === 'suspended';
  const protectedAdmin = draft.isAdmin && !suspended && activeAdmins <= 2;
  const accessDisabled = busy || protectedAdmin || feedback?.stale;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = adminProfileUpdate.safeParse({ ...readProfile(new FormData(event.currentTarget)), expectedRevision: draft.revision, teamIds: draft.teamIds });
    if (!input.success) {
      setFeedback({ error: true, text: 'Enter a first and last name of up to 100 characters and a phone number of up to 40 characters.' });
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      await onSave(input.data);
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setFeedback({ error: true, stale, text: stale ? 'This profile changed. Reload the latest details to discard your draft and try again.' : message(error) });
    } finally {
      setBusy(false);
    }
  }

  async function reloadLatest() {
    setBusy(true);
    try {
      setDraft(await reload());
      setFeedback(undefined);
    } catch (error) {
      setFeedback({ error: true, stale: true, text: message(error) });
    } finally {
      setBusy(false);
    }
  }

  async function confirmAccess() {
    if (!action) return;
    const input: AccountAccessUpdate = {
      status: action === 'suspend' ? 'suspended' : action === 'reactivate' ? 'active' : draft.status,
      isAdmin: action === 'promote' || (action !== 'demote' && draft.isAdmin),
      expectedRevision: draft.revision,
    };
    setBusy(true);
    setFeedback(undefined);
    try {
      const saved = await onAccessChange(input);
      setDraft(current => ({ ...current, status: saved.status, isAdmin: saved.isAdmin, revision: saved.revision }));
      setFeedback({ text: actionDetails[action].success });
    } catch (error) {
      const conflict = error instanceof ApiError && error.status === 409;
      const minimum = conflict && error.code === 'ACTIVE_ADMIN_MINIMUM';
      setFeedback({ error: true, stale: conflict && !minimum, text: minimum
        ? 'At least two active admins must remain. Promote another member first.'
        : conflict ? 'This account changed. Reload the latest details to discard your draft and try again.' : message(error) });
    } finally {
      setAction(undefined);
      setBusy(false);
    }
  }

  if (action) return <section className="mt-4" aria-labelledby="access-confirm-title">
    <h3 id="access-confirm-title" className="text-sm font-bold text-deep mb-2">{actionDetails[action].title}</h3>
    <p className="modal-intro">{actionDetails[action].description}</p>
    <div className="flex justify-end gap-2 mt-5">
      <button type="button" className="button secondary" disabled={busy} onClick={() => setAction(undefined)} autoFocus>Cancel</button>
      <button type="button" className="button primary" disabled={busy} onClick={confirmAccess}>{busy ? 'Saving…' : 'Confirm'}</button>
    </div>
  </section>;

  return <>
    <form className="modal-form" method="post" autoComplete="off" onSubmit={save}>
      <div className="form-row">
        <label>First name<input name="firstName" value={draft.firstName} required maxLength={100} pattern=".*\S.*" readOnly={busy} autoFocus
          onChange={event => setDraft({ ...draft, firstName: event.target.value })} /></label>
        <label>Last name<input name="lastName" value={draft.lastName} required maxLength={100} pattern=".*\S.*" readOnly={busy}
          onChange={event => setDraft({ ...draft, lastName: event.target.value })} /></label>
      </div>
      <label>Email<input type="email" value={draft.email} readOnly /></label>
      <label>Phone<input type="tel" name="phone" value={draft.phone ?? ''} placeholder="Not provided" maxLength={40} readOnly={busy}
        onChange={event => setDraft({ ...draft, phone: event.target.value })} /></label>
      <TeamCheckboxes teams={draft.teams} selected={draft.teamIds} disabled={busy} emptyMessage="No teams available."
        onChange={teamIds => setDraft({ ...draft, teamIds })} />
      <section className="grid gap-2 border-t border-line pt-4" aria-labelledby="account-access-title">
        <h3 id="account-access-title" className="text-sm font-bold text-deep">Account access</h3>
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-soft">Role <strong className="block text-deep mt-1">{draft.isAdmin ? 'Admin' : 'Member'}</strong></div>
          <button type="button" className="button secondary small-button" disabled={accessDisabled}
            aria-label={draft.isAdmin ? `Make ${name} a member` : `Make ${name} an admin`}
            onClick={() => setAction(draft.isAdmin ? 'demote' : 'promote')}>{draft.isAdmin ? 'Make member' : 'Make admin'}</button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-soft">Status <strong className="block text-deep mt-1">{suspended ? 'Suspended' : 'Active'}</strong></div>
          <button type="button" className="button secondary small-button" disabled={accessDisabled}
            aria-label={`${suspended ? 'Reactivate' : 'Suspend'} ${name}`}
            onClick={() => setAction(suspended ? 'reactivate' : 'suspend')}>{suspended ? 'Reactivate' : 'Suspend'}</button>
        </div>
        {protectedAdmin && <p className="text-xs text-soft">At least two active admins must remain.</p>}
      </section>
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className="text-xs">{feedback.text} {feedback.stale && <button type="button" className="text-button" disabled={busy} onClick={reloadLatest}>Reload latest</button>}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || feedback?.stale}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  </>;
}
