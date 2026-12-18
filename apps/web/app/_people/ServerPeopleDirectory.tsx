import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { managedAccount, peopleDirectory, type AccountAccessUpdate, type ActiveAccount, type DirectoryPerson, type ManagedAccount } from '@gather/shared';
import { api, ApiError, message, notifyIdentityChange } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { TeamFilter } from '../_teams/TeamFilter';
import { Avatar } from './Avatar';

type Action = 'promote' | 'demote' | 'suspend' | 'reactivate';
type Selection = { account: ManagedAccount; action: Action };
type DirectoryEntry = DirectoryPerson | ManagedAccount;
const fullName = (account: DirectoryEntry) => `${account.firstName} ${account.lastName}`;
const actionDetails = {
  promote: { title: 'Make an admin', description: 'This account will be able to manage the workspace and other accounts.', success: 'Admin access granted.' },
  demote: { title: 'Make a member', description: 'This account will lose administrative permissions.', success: 'Admin access removed.' },
  suspend: { title: 'Suspend account', description: 'This account will be signed out of all devices and cannot sign in until reactivated.', success: 'Account suspended.' },
  reactivate: { title: 'Reactivate account', description: 'This account will be able to sign in again with its current role.', success: 'Account reactivated.' },
};

export function usePeopleDirectory(user: ActiveAccount, enabled: boolean) {
  const client = useQueryClient();
  const accounts = useQuery({
    queryKey: ['people', user.id, user.isAdmin], enabled,
    queryFn: async () => peopleDirectory.parse(await api('people')),
    refetchInterval: 10000,
  });
  const canManageAccess = accounts.data?.canManageAccess;
  useEffect(() => {
    if (canManageAccess !== undefined && canManageAccess !== user.isAdmin) {
      void client.invalidateQueries({ queryKey: ['me'] });
    }
  }, [canManageAccess, user.isAdmin, client]);
  return accounts;
}

export function DirectoryIdentity({ person, viewerId, email }: { person: DirectoryEntry; viewerId: string; email?: string }) {
  return <div className="table-person">
    <Avatar person={{ initials: person.firstName[0] + person.lastName[0], color: '#e4e9e4' }} />
    <span><strong>{fullName(person)}{person.id === viewerId && <small> (You)</small>}</strong>{email && <small>{email}</small>}</span>
  </div>;
}

export function ServerPeopleDirectory({ user, accounts, onInvite }: {
  user: ActiveAccount; accounts: ReturnType<typeof usePeopleDirectory>; onInvite: () => void;
}) {
  const client = useQueryClient();
  const [selection, setSelection] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const canManageAccess = user.isAdmin && accounts.data?.canManageAccess === true && !accounts.isError;
  const items = accounts.isError ? undefined : accounts.data?.items;
  const rows = canManageAccess ? items : items?.filter(account => account.status === 'active');
  const activeAdmins = rows?.filter(account => account.status === 'active' && account.isAdmin).length ?? 0;

  async function confirm() {
    if (!selection || !canManageAccess) return;
    const { account, action } = selection;
    const input: AccountAccessUpdate = {
      status: action === 'suspend' ? 'suspended' : action === 'reactivate' ? 'active' : account.status,
      isAdmin: action === 'promote' || (action !== 'demote' && account.isAdmin),
      expectedRevision: account.revision,
    };
    setBusy(true);
    setFeedback(undefined);
    try {
      managedAccount.parse(await api(`admin/users/${account.id}/access`, input, 'PATCH'));
      if (account.id === user.id) {
        notifyIdentityChange();
        await client.invalidateQueries({ queryKey: ['me'] });
      }
      setFeedback({ text: actionDetails[action].success });
    } catch (error) {
      setFeedback({ text: error instanceof ApiError && error.status === 409
        ? error.code === 'ACTIVE_ADMIN_MINIMUM'
          ? 'At least two active admins must remain. Promote another member first.'
          : 'This account changed. Review the latest details and try again.'
        : message(error), error: true });
      if (error instanceof ApiError && error.status === 403) await client.invalidateQueries({ queryKey: ['me'] });
    } finally {
      await client.invalidateQueries({ queryKey: ['people', user.id] });
      setBusy(false);
      setSelection(undefined);
    }
  }

  return <>
    <div className="page-heading">
      <div><div className="eyebrow">SHARED DIRECTORY</div><h1>People</h1>
        <p>Browse the people in your church.</p></div>
      <div className="heading-actions flex gap-2 compact:w-full">
        <TeamFilter value="all" teams={[]} label="Filter people by team" />
        {user.isAdmin && accounts.data?.canManageAccess !== false && <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>}
      </div>
    </div>
    <section className="panel directory-panel account-access-panel" aria-label="People directory">
      {rows && <div className="directory-toolbar flex-wrap gap-2">
        <h2>{rows.length} {rows.length === 1 ? 'person' : 'people'}</h2>
        {canManageAccess && <span className="text-xs text-soft">{activeAdmins} active {activeAdmins === 1 ? 'admin' : 'admins'}</span>}
      </div>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      {accounts.isPending && <p className="empty-state">Loading accounts…</p>}
      {accounts.isError && <p role="alert">Unable to load accounts. <button className="text-button" onClick={() => accounts.refetch()}>Try again</button></p>}
      {rows && rows.length > 0 && <div className="overflow-x-auto">
        <table className="people-table">
          <thead><tr>
            <th scope="col">Person</th>
            <th scope="col">Events</th>
            <th scope="col">Teams</th>
            <th scope="col">Unavailable</th>
            <th scope="col">Role</th>
            <th scope="col">Status</th>
            {canManageAccess && <th scope="col"><span className="sr-only">Account actions</span></th>}
          </tr></thead>
          <tbody>
            {rows.map(account => {
              const name = fullName(account);
              const suspended = account.status === 'suspended';
              const protectedAdmin = account.isAdmin && !suspended && activeAdmins <= 2;
              const managed = canManageAccess && 'revision' in account ? account : undefined;
              return <tr key={account.id}>
                <th scope="row">
                  <DirectoryIdentity person={account} viewerId={user.id} email={managed?.email} />
                </th>
                <td>—</td><td>—</td><td>—</td>
                <td>{account.isAdmin ? 'Admin' : 'Member'}</td>
                <td>{suspended ? 'Suspended' : <span className="people-status-active"><i /> Active</span>}</td>
                {managed && <td>
                  <div className="flex flex-wrap gap-2">
                    <button className="button secondary small-button" disabled={busy || protectedAdmin}
                      aria-label={account.isAdmin ? `Make ${name} a member` : `Make ${name} an admin`}
                      onClick={() => setSelection({ account: managed, action: account.isAdmin ? 'demote' : 'promote' })}>
                      {account.isAdmin ? 'Make member' : 'Make admin'}
                    </button>
                    <button className="button secondary small-button" disabled={busy || protectedAdmin}
                      aria-label={`${suspended ? 'Reactivate' : 'Suspend'} ${name}`}
                      onClick={() => setSelection({ account: managed, action: suspended ? 'reactivate' : 'suspend' })}>
                      {suspended ? 'Reactivate' : 'Suspend'}
                    </button>
                  </div>
                </td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
      {rows?.length === 0 && <p className="empty-state">No approved accounts.</p>}
    </section>
    <div className="approval-info"><span>i</span><p>{canManageAccess && 'Keep at least two active admins before removing admin access. '}Events, teams and unavailable dates will appear here when connected.</p></div>
    {canManageAccess && selection && <AccessConfirmation selection={selection} busy={busy} onCancel={() => setSelection(undefined)} onConfirm={confirm} />}
  </>;
}

function AccessConfirmation({ selection, busy, onCancel, onConfirm }: {
  selection: Selection; busy: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);
  const { account, action } = selection;
  const details = actionDetails[action];
  return <dialog ref={dialog} className="modal-card account-access-dialog" aria-labelledby="access-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="access-dialog-title">{details.title}</h2>
    <p className="modal-intro"><strong>{fullName(account)}</strong> · {account.email}</p>
    <p className="modal-intro">{details.description}</p>
    <div className="flex justify-end gap-2 mt-5">
      <button className="button secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      <button className="button primary" disabled={busy} onClick={onConfirm}>{busy ? 'Saving…' : 'Confirm'}</button>
    </div>
  </dialog>;
}
