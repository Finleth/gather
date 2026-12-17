'use client';

import { api, message } from './api';
import { serverAccounts } from './mode';
import { useLinkToken } from './useLinkToken';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { GoogleOption } from './GoogleOption';
import { AuthLayout, BackToLogin } from './AuthLayout';
import { UsernameField } from './Fields';
import { PasswordForm } from './PasswordForm';

export function RequestReset() {
  const [sent, setSent] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (serverAccounts) {
      setBusy(true);
      try {
        await api('auth/forgot-password', { username: new FormData(event.currentTarget).get('username') });
      } catch (error) {
        setError(message(error));
        setBusy(false);
        return;
      }
    }
    setSent(true);
  }

  if (sent) return <AuthLayout title="Check your email"
    intro="If an account matches that username, we’ll send a reset link to its verified email address.">
    {!serverAccounts && <Link className="auth-action" href="/reset-password">Preview reset link</Link>}
    <BackToLogin />
  </AuthLayout>;

  return <AuthLayout title="Forgot password?" intro="Enter your username so we can send the link to the right person, even with a shared inbox.">
    <form method="post" className="auth-form" onSubmit={submit}>
      <UsernameField />
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="auth-action">Send reset link</button>
    </form>
    <GoogleOption />
    <BackToLogin />
  </AuthLayout>;
}

export function ResetPassword() {
  const [result, setResult] = useState('');

  const token = useLinkToken('token', serverAccounts);

  if (serverAccounts && !token) return <AuthLayout title="Password reset">
    {token === '' && <Link href="/forgot-password">Request a new reset link</Link>}
  </AuthLayout>;

  if (result) return <AuthLayout title="Password reset" intro={result}>
    <Link className="auth-action" href="/login">Back to sign in</Link>
  </AuthLayout>;

  return <AuthLayout title="Choose a password" intro={serverAccounts ? "Use at least 8 characters." : "Use at least 8 characters for your sample password."}>
    <PasswordForm mode="recovery" token={token} onComplete={signedOut => setResult(serverAccounts
      ? 'Your password has been updated. Sign in with your new password.' : signedOut
      ? 'You’ve been signed out. Sign in again to continue.'
      : 'That completes the preview. No password was saved.')} />
    <BackToLogin />
  </AuthLayout>;
}
