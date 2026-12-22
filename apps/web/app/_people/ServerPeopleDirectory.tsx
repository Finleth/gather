import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleDirectory, type ActiveAccount, type DirectoryPerson, type ManagedAccount, type ManagedDirectoryPerson, type ManagedProfile } from '@gather/shared';
import { api, notifyIdentityChange } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { TeamFilter } from '../_teams/TeamFilter';
import { TeamBadges } from '../_teams/TeamBadges';
import { AdminProfileDialog } from './AdminProfileDialog';
import { Avatar } from './Avatar';
import { MemberProfileDialog } from './MemberProfileDialog';
import { PeopleCard, usePeopleCardLayout } from './PeopleCard';

type DirectoryEntry = DirectoryPerson | ManagedDirectoryPerson;
const fullName = (account: DirectoryEntry) => `${account.firstName} ${account.lastName}`;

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

export function ServerPeopleDirectory({ user, accounts, filterTeamId, onFilterTeam, onInvite }: {
  user: ActiveAccount; accounts: ReturnType<typeof usePeopleDirectory>; filterTeamId: string; onFilterTeam: (id: string) => void; onInvite: () => void;
}) {
  const client = useQueryClient();
  const cards = usePeopleCardLayout();
  const [profileId, setProfileId] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const canManageAccess = user.isAdmin && accounts.data?.canManageAccess === true && !accounts.isError;
  const items = accounts.isError ? undefined : accounts.data?.items;
  const directory = canManageAccess ? items : items?.filter(account => account.status === 'active');
  const teams = accounts.isError ? [] : accounts.data?.teams ?? [];
  const selectedTeam = teams.some(team => team.id === filterTeamId) ? filterTeamId : 'all';
  const rows = directory?.filter(account => selectedTeam === 'all' || account.teamIds.includes(selectedTeam));
  const profile = directory?.find(account => account.id === profileId);
  const managedProfile = canManageAccess && profile && 'revision' in profile ? profile : undefined;
  const activeAdmins = directory?.filter(account => account.status === 'active' && account.isAdmin).length ?? 0;

  function openProfile(id: string) {
    setFeedback('');
    setProfileId(id);
  }

  async function refreshAccount(saved: ManagedAccount) {
    if (saved.id === user.id) {
      notifyIdentityChange();
      await client.invalidateQueries({ queryKey: ['me'] });
    }
    await Promise.all([client.invalidateQueries({ queryKey: ['people', user.id] }), client.invalidateQueries({ queryKey: ['teams', user.id] }),
      client.invalidateQueries({ queryKey: ['team', user.id] })]);
  }

  async function profileSaved(saved: ManagedProfile) {
    setProfileId(undefined);
    setFeedback('Profile updated.');
    await refreshAccount(saved);
  }

  return <>
    <div className="page-heading">
      <div><div className="eyebrow">SHARED DIRECTORY</div><h1>People</h1>
        <p>Browse the people in your church.</p></div>
      <div className="heading-actions flex gap-2 compact:w-full">
        <TeamFilter value={selectedTeam} teams={teams} label="Filter people by team" onChange={teams.length ? onFilterTeam : undefined} />
        {user.isAdmin && accounts.data?.canManageAccess !== false && <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>}
      </div>
    </div>
    <section className={`panel directory-panel account-access-panel${cards ? ' directory-cards-panel' : ''}`} aria-label="People directory">
      {rows && <div className="directory-toolbar flex-wrap gap-2">
        <h2>{rows.length} {rows.length === 1 ? 'person' : 'people'}</h2>
        {canManageAccess && <span className="text-xs text-soft">{activeAdmins} active {activeAdmins === 1 ? 'admin' : 'admins'}</span>}
      </div>}
      {feedback && <p role="status">{feedback}</p>}
      {accounts.isPending && <p className="empty-state">Loading accounts…</p>}
      {accounts.isError && <p role="alert">Unable to load accounts. <button className="text-button" onClick={() => accounts.refetch()}>Try again</button></p>}
      {rows && rows.length > 0 && (cards ? <div className="people-cards">
        {rows.map(account => <PeopleCard key={account.id} name={fullName(account)}
          person={{ initials: account.firstName[0] + account.lastName[0], color: '#e4e9e4' }}
          isViewer={account.id === user.id} email={canManageAccess && 'email' in account ? account.email : undefined}
          role={account.isAdmin ? 'Admin' : 'Member'} status={account.status} onOpen={() => openProfile(account.id)}
          teams={<TeamBadges teamIds={account.teamIds} teams={teams} empty="None" />} />)}
      </div> : <div className="relative overflow-x-auto">
        <table className="people-table">
          <thead><tr>
            <th scope="col">Person</th>
            <th scope="col">Events</th>
            <th scope="col">Teams</th>
            <th scope="col">Unavailable</th>
            <th scope="col">Role</th>
            <th scope="col">Status</th>
            {canManageAccess && <th scope="col"><span className="sr-only">Edit profile</span></th>}
          </tr></thead>
          <tbody>
            {rows.map(account => {
              const name = fullName(account);
              const suspended = account.status === 'suspended';
              const managed = canManageAccess && 'revision' in account ? account : undefined;
              return <tr key={account.id}>
                <th scope="row">
                  <DirectoryIdentity person={account} viewerId={user.id} email={managed?.email} />
                </th>
                <td>—</td><td><TeamBadges teamIds={account.teamIds} teams={teams} empty="None" /></td><td>—</td>
                <td>{account.isAdmin ? 'Admin' : 'Member'}</td>
                <td>{suspended ? 'Suspended' : <span className="people-status-active"><i /> Active</span>}</td>
                {managed && <td>
                  <button type="button" className="row-action" title="Edit profile" aria-label={`View profile for ${name}`}
                    onClick={() => openProfile(account.id)}><Icon name="edit" /></button>
                </td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div>)}
      {rows?.length === 0 && <p className="empty-state">{selectedTeam === 'all' ? 'No approved accounts.' : 'No people match this team.'}</p>}
    </section>
    <div className="approval-info"><span>i</span><p>Events and unavailable dates will appear here when connected.</p></div>
    {managedProfile && <AdminProfileDialog viewer={user} account={managedProfile} activeAdmins={activeAdmins}
      onClose={() => setProfileId(undefined)} onSaved={profileSaved} onAccessChanged={refreshAccount} />}
    {!canManageAccess && profile?.status === 'active' && <MemberProfileDialog person={profile} viewer={user} onClose={() => setProfileId(undefined)} />}
  </>;
}
