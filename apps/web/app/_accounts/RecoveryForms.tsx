'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GoogleOption } from './GoogleOption';
import { AuthLayout, BackToLogin } from './AuthLayout';
import { UsernameField } from './Fields';
import { PasswordForm } from './PasswordForm';

export function RequestReset() {
  const [sent, setSent] = useState(false);

  if (sent) return <AuthLayout title="Check your email"
    intro="If an account matches that username, we’ll send a reset link to its verified email address.">
    <Link className="auth-action" href="/reset-password">Preview reset link</Link>
    <BackToLogin />
  </AuthLayout>;

  return <AuthLayout title="Forgot password?" intro="Enter your username so we can send the link to the right person, even with a shared inbox.">
    <form method="post" className="auth-form" onSubmit={event => { event.preventDefault(); setSent(true); }}>
      <UsernameField />
      <button className="auth-action">Send reset link</button>
    </form>
    <GoogleOption />
    <BackToLogin />
  </AuthLayout>;
}

export function ResetPassword() {
  const [result, setResult] = useState('');

  if (result) return <AuthLayout title="Password reset" intro={result}>
    <Link className="auth-action" href="/login">Back to sign in</Link>
  </AuthLayout>;

  return <AuthLayout title="Choose a password" intro="Use at least 8 characters for your sample password.">
    <PasswordForm mode="recovery" onComplete={signedOut => setResult(signedOut
      ? 'You’ve been signed out. Sign in again to continue.'
      : 'That completes the preview. No password was saved.')} />
    <BackToLogin />
  </AuthLayout>;
}
