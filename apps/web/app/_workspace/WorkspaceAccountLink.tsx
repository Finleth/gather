import Link from 'next/link';
import type { PreviewAccount } from '../_accounts/preview';

export function WorkspaceAccountLink({ account, compact = false }: {
  account: PreviewAccount; compact?: boolean;
}) {
  const initials = (account.firstName[0] + (account.lastName[0] ?? '')).toUpperCase();
  return <Link
    href="/account"
    className={compact ? 'top-avatar no-underline' : 'account-button no-underline text-ink'}
    aria-label={compact ? 'Account settings' : `${account.firstName} ${account.lastName} account settings`}
    title="Account settings"
  >
    {compact ? initials : <>
      <span className="user-avatar">{initials}</span>
      <span><strong>{account.firstName} {account.lastName}</strong><small>Account settings</small></span>
      <span className="more">•••</span>
    </>}
  </Link>;
}
