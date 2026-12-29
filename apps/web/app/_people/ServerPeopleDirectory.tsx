import { EmailText } from './EmailText';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleDirectory, type ActiveAccount, type DirectoryPerson, type ManagedDirectoryPerson } from '@gather/shared';
import { api } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { TeamFilter } from '../_teams/TeamFilter';
import { TeamBadges } from '../_teams/TeamBadges';
import { profilePath } from './PersonProfileLayout';
import { Avatar } from './Avatar';
import { PeopleCard, unavailableDateCountLabel, usePeopleCardLayout } from './PeopleCard';
import { EventBadges } from './EventBadges';
import { ServingDetails } from './ServingDetails';

type DirectoryEntry = DirectoryPerson | ManagedDirectoryPerson;
const fullName = (account: DirectoryEntry) => `${account.firstName} ${account.lastName}`;
const directoryAvatar = ({ firstName, lastName, avatarUrl }: DirectoryEntry) => ({
  initials: firstName[0] + lastName[0], color: '#e4e9e4', avatarUrl,
});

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
    <Avatar person={directoryAvatar(person)} />
    <span><strong>{fullName(person)}{person.id === viewerId && <small> (You)</small>}</strong>{email && <small><EmailText email={email} /></small>}</span>
  </div>;
}

export function ServerPeopleDirectory({ user, accounts, filterTeamId, onFilterTeam, onInvite }: {
  user: ActiveAccount; accounts: ReturnType<typeof usePeopleDirectory>; filterTeamId: string; onFilterTeam: (id: string) => void; onInvite: () => void;
}) {
  const router = useRouter();
  const cards = usePeopleCardLayout();
  const [expandedId, setExpandedId] = useState(() => typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('person'));
  const canManageAccess = user.isAdmin && accounts.data?.canManageAccess === true && !accounts.isError;
  const items = accounts.isError ? undefined : accounts.data?.items;
  const directory = canManageAccess ? items : items?.filter(account => account.status === 'active');
  const teams = accounts.isError ? [] : accounts.data?.teams ?? [];
  const selectedTeam = teams.some(team => team.id === filterTeamId) ? filterTeamId : 'all';
  const rows = directory?.filter(account => selectedTeam === 'all' || account.teamIds.includes(selectedTeam));
  const activeAdmins = directory?.filter(account => account.status === 'active' && account.isAdmin).length ?? 0;

  function openPerson(id: string) {
    if (id === user.id) router.push('/account');
    else if (canManageAccess) router.push(profilePath(id));
    else setExpandedId(current => current === id ? null : id);
  }

  function actionLabel(account: DirectoryEntry) {
    return account.id === user.id ? `My account for ${fullName(account)}` : canManageAccess
      ? `View profile for ${fullName(account)}` : `Serving details for ${fullName(account)}`;
  }

  return <>
    <div className="page-heading">
      <div><div className="eyebrow">SHARED DIRECTORY</div><h1>People</h1>
        <p>Browse the people in your church.</p></div>
      <div className="heading-actions flex gap-2 compact:w-full">
        <TeamFilter value={selectedTeam} teams={teams} label="Filter people by team" onChange={teams.length ? onFilterTeam : undefined} />
        <button className="button secondary" onClick={() => router.push('/account#serving')}>My preferences</button>
        {user.isAdmin && accounts.data?.canManageAccess !== false && <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>}
      </div>
    </div>
    <section className={`panel directory-panel account-access-panel${cards ? ' directory-cards-panel' : ''}`} aria-label="People directory">
      {rows && <div className="directory-toolbar flex-wrap gap-2">
        <h2>{rows.length} {rows.length === 1 ? 'person' : 'people'}</h2>
        {canManageAccess && <span className="text-xs text-soft">{activeAdmins} active {activeAdmins === 1 ? 'admin' : 'admins'}</span>}
      </div>}
      {accounts.isPending && <p className="empty-state">Loading accounts…</p>}
      {accounts.isError && <p role="alert">Unable to load accounts. <button className="text-button" onClick={() => accounts.refetch()}>Try again</button></p>}
      {rows && rows.length > 0 && (cards ? <div className="people-cards">
        {rows.map(account => <PeopleCard key={account.id} name={fullName(account)}
          person={directoryAvatar(account)}
          isViewer={account.id === user.id} email={canManageAccess && 'email' in account ? account.email : undefined}
          role={account.isAdmin ? 'Admin' : 'Member'} status={account.status} onOpen={() => openPerson(account.id)}
          actionLabel={actionLabel(account)} expanded={!canManageAccess && account.id !== user.id ? expandedId === account.id : undefined}
          events={<EventBadges name={fullName(account)} events={account.eventBadges} expandable={false} />}
          teams={<TeamBadges teamIds={account.teamIds} teams={teams} empty="None" />}
          unavailable={canManageAccess && 'unavailableDateCount' in account ? unavailableDateCountLabel(account.unavailableDateCount) : undefined}
          expandedContent={<ServingDetails name={fullName(account)} events={account.eventBadges} teams={teams} />} />)}
      </div> : <div className="relative overflow-x-auto">
        <table className="people-table">
          <thead><tr>
            <th scope="col" className="w-[24%]">Person</th>
            <th scope="col" className="w-[28%]">Serving</th>
            <th scope="col" className="w-[16%]">Teams</th>
            <th scope="col">Unavailable</th>
            <th scope="col">Role</th>
            <th scope="col">Status</th>
            <th scope="col" className="w-px"><span className="sr-only">{canManageAccess ? 'Edit profile' : 'Actions'}</span></th>
          </tr></thead>
          <tbody>
            {rows.map(account => {
              const name = fullName(account);
              const suspended = account.status === 'suspended';
              const managed = canManageAccess && 'revision' in account ? account : undefined;
              const own = account.id === user.id;
              const expandable = !canManageAccess && !own;
              const expanded = expandable && expandedId === account.id;
              const clickable = own || expandable;
              return <Fragment key={account.id}><tr className={[clickable && 'person-row-clickable', expanded && 'person-row-expanded'].filter(Boolean).join(' ')}
                onClick={clickable ? event => {
                  if (event.target instanceof Element && !event.target.closest('button')) openPerson(account.id);
                } : undefined}>
                <th scope="row">
                  <DirectoryIdentity person={account} viewerId={user.id} email={managed?.email} />
                </th>
                <td><EventBadges name={name} events={account.eventBadges} expandable={!expandable} /></td><td><TeamBadges teamIds={account.teamIds} teams={teams} empty="None" /></td>
                <td>{managed ? unavailableDateCountLabel(managed.unavailableDateCount) : '—'}</td>
                <td>{account.isAdmin ? 'Admin' : 'Member'}</td>
                <td>{suspended ? 'Suspended' : <span className="people-status-active"><i /> Active</span>}</td>
                <td>
                  <button type="button" className="directory-action" title={own ? 'My account' : expandable ? 'Serving details' : 'Edit profile'}
                    aria-label={actionLabel(account)} aria-expanded={expandable ? expanded : undefined} onClick={() => openPerson(account.id)}>
                    <Icon name={own ? 'settings' : expandable ? 'chevron' : 'edit'} />
                  </button>
                </td>
              </tr>{expanded && <tr className="serving-detail-row"><td colSpan={7}><ServingDetails name={name} events={account.eventBadges} teams={teams} /></td></tr>}</Fragment>;
            })}
          </tbody>
        </table>
      </div>)}
      {rows?.length === 0 && <p className="empty-state">{selectedTeam === 'all' ? 'No approved accounts.' : 'No people match this team.'}</p>}
    </section>
    <div className="approval-info"><span>i</span><p>Serving shows the recurring segments each person has opted into.</p></div>
  </>;
}
