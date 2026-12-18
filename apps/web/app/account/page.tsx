'use client';

import { serverAccounts } from '../_accounts/mode';
import { ServerWorkspace } from '../_workspace/ServerWorkspace';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '../_accounts/AuthLayout';
import { signOut } from '../_accounts/preview';
import { useRequiredSession } from '../_accounts/useRequiredSession';
import { AccountMenu } from '../_workspace/WorkspaceAccountLink';
import { ApplicationStatus } from './ApplicationStatus';
import { AccountSettings } from './AccountSettings';

export default function Account() {
  return serverAccounts ? <ServerWorkspace settings /> : <PreviewAccount />;
}

function PreviewAccount() {
  const { account } = useRequiredSession('account');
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
  return <main className="member-home">
    <header>
      <Brand />
      <nav aria-label="Member navigation">
        <Link className="auth-link" href="/">Workspace</Link>
        <AccountMenu account={account} current onSignOut={signOut} />
      </nav>
    </header>
    <div className="member-content" key={account.id}>
      <AccountSettings account={account} />
      <p className="auth-notice">Account preview · Sample details stay in this browser.</p>
    </div>
  </main>;
}
