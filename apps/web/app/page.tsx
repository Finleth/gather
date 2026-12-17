'use client';

import { useRequiredSession } from './_accounts/useRequiredSession';
import SchedulerPreview from './_workspace/SchedulerPreview';

export default function Dashboard() {
  const { accounts, account } = useRequiredSession('dashboard');
  if (account?.status !== 'active') {
    return <main className="auth" aria-busy="true">Loading workspace…</main>;
  }
  return <SchedulerPreview accounts={accounts} viewer={account} />;
}
