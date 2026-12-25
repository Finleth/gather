'use client';

import { serverAccounts } from '../_accounts/mode';
import { ServerWorkspace } from '../_workspace/ServerWorkspace';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '../_accounts/AuthLayout';
import { signOut, type PreviewAccount as PreviewAccountData } from '../_accounts/preview';
import { useRequiredSession } from '../_accounts/useRequiredSession';
import { AccountMenu } from '../_workspace/WorkspaceAccountLink';
import { ApplicationStatus } from './ApplicationStatus';
import { AccountSettings } from './AccountSettings';
import { usePreviewData } from '../_workspace/usePreviewData';
import { ParticipationEditor } from '../_availability/ParticipationEditor';
import { enforceTeamAssignments } from '../_scheduling/schedule';
import { PageTitle } from '../_components/PageTitle';
import { SkipLink } from '../_components/SkipLink';
import { SuccessToast } from '../_components/SuccessToast';

export default function Account() {
  return serverAccounts ? <ServerWorkspace settings /> : <PreviewAccount />;
}

function PreviewAccount() {
  const { account, accounts } = useRequiredSession('account');
  const router = useRouter();

  const applicant = useRef<string | null>(null);
  useEffect(() => {
    if (account?.status === 'active' && applicant.current === account.id) {
      router.replace('/');
    }
    applicant.current = account && account.status !== 'active' ? account.id : null;
  }, [account, router]);

  if (!account) return <main className="auth" aria-busy="true">Loading account…</main>;
  if (account.status !== 'active') return <ApplicationStatus account={account} onSignOut={signOut} />;
  return <div className="member-home">
    <PageTitle title="My account" />
    <SkipLink />
    <header>
      <Brand />
      <nav aria-label="Member navigation">
        <Link className="auth-link" href="/">Workspace</Link>
        <AccountMenu account={account} current onSignOut={signOut} />
      </nav>
    </header>
    <main className="member-content" id="main-content" tabIndex={-1} key={account.id}>
      <AccountSettings account={account} serving={<PreviewServing account={account} accounts={accounts} />} />
      <p className="auth-notice">Account preview · Sample details stay in this browser.</p>
    </main>
  </div>;
}

function PreviewServing({ account, accounts }: { account: PreviewAccountData; accounts: PreviewAccountData[] }) {
  const { today, people, setPeople, slots, services, workspaceTeams, setEvents } = usePreviewData(accounts);
  const [saved, setSaved] = useState(0);
  const person = people.find(item => item.id === account.id);
  if (!today || !person) return <p role="status">Loading serving preferences…</p>;
  return <>
    {saved > 0 && <SuccessToast key={saved} text="Preferences saved." />}
    <ParticipationEditor selfService person={person} teams={workspaceTeams} slots={slots} services={services} onSave={updated => {
      const next = people.map(item => item.id === updated.id ? updated : item);
      setPeople(next);
      setEvents(current => enforceTeamAssignments(current, next, slots, workspaceTeams[0]?.id ?? ''));
      setSaved(value => value + 1);
    }} />
  </>;
}
