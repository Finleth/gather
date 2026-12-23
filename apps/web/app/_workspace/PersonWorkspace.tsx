'use client';

import { serverAccounts } from '../_accounts/mode';
import { useRequiredSession } from '../_accounts/useRequiredSession';
import SchedulerPreview from './SchedulerPreview';
import { ServerWorkspace } from './ServerWorkspace';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function PersonWorkspace({ personId }: { personId: string }) {
  return serverAccounts ? <ServerWorkspace personId={personId} /> : <PreviewPersonWorkspace personId={personId} />;
}

function PreviewPersonWorkspace({ personId }: { personId: string }) {
  const { account, accounts } = useRequiredSession('dashboard');
  const router = useRouter();
  const own = account?.id === personId;
  useEffect(() => {
    if (own) router.replace(window.location.hash === '#segments' ? '/account#serving' : '/account');
  }, [own, router]);
  if (own) return <main className="auth" aria-busy="true">Opening My account…</main>;
  if (account?.status !== 'active') return <main className="auth" aria-busy="true">Loading workspace…</main>;
  return <SchedulerPreview accounts={accounts} viewer={account} personId={personId} />;
}
