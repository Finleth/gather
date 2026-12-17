import { useState } from 'react';
import Link from 'next/link';
import { AuthLayout } from '../_accounts/AuthLayout';
import { updateAccount, storageError, type PreviewAccount } from '../_accounts/preview';

export function ApplicationStatus({ account, onSignOut }: { account: PreviewAccount; onSignOut: () => void }) {
  const [resent, setResent] = useState(false);
  const [error, setError] = useState('');
  const exit = <button className="auth-link" onClick={onSignOut}>Sign out</button>;

  if (account.status === 'unverified') {
    function verify() {
      try {
        updateAccount(account.id, { status: 'pending' });
      } catch {
        setError(storageError);
      }
    }

    return <AuthLayout title="Check your email" intro={<>Use the link sent to <strong>{account.email}</strong> to verify your address and submit your request for approval.</>}>
      <button className="auth-action" onClick={verify}>Preview verification link</button>
      {error && <p role="alert">{error}</p>}
      <p className="auth-foot" role="status">{resent ? 'Verification email resent (preview).' : 'Didn’t get the email? '}
        {!resent && <button className="auth-link" onClick={() => setResent(true)}>Resend email</button>}
      </p>
      <p className="auth-foot">{exit}</p>
    </AuthLayout>;
  }

  const pending = account.status === 'pending';
  return <AuthLayout title={pending ? 'Awaiting approval' : 'Request declined'}
    intro={pending ? 'Your email is verified. A workspace administrator will review your request. This page will update automatically.'
      : 'An administrator declined your request. Contact your team if you think this was a mistake.'}>
    <div className="auth-guide">
      <div>To review this request, <Link href="/login" target="_blank" rel="noopener">open sign-in in a new tab</Link>. Sign in as <strong>jordan</strong> and find {account.firstName} {account.lastName} under Account approvals.</div>
    </div>
    <p className="auth-foot">{exit}</p>
  </AuthLayout>;
}
