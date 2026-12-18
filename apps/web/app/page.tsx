'use client';

import { serverAccounts } from './_accounts/mode';
import { ServerWorkspace } from './_workspace/ServerWorkspace';

import { useRequiredSession } from './_accounts/useRequiredSession';
import SchedulerPreview from './_workspace/SchedulerPreview';

export default function Dashboard() {
  return serverAccounts ? <ServerWorkspace /> : <PreviewDashboard />;
}

function PreviewDashboard() {
  const { accounts, account } = useRequiredSession('dashboard');
  if (account?.status !== 'active') {
    return <main className="auth" aria-busy="true">Loading workspace…</main>;
  }
  return <SchedulerPreview accounts={accounts} viewer={account} />;
}
