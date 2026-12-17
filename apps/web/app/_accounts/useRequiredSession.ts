import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { usePreviewSession } from './preview';

export function useRequiredSession(page: 'dashboard' | 'account') {
  const router = useRouter();
  const session = usePreviewSession();
  const { account } = session;

  useEffect(() => {
    // The initial server render has no access to this tab's session.
    if (account === undefined) return;
    if (!account) router.replace('/login');
    else if (page === 'dashboard' && account.status !== 'active') router.replace('/account');
  }, [account, page, router]);

  return session;
}
