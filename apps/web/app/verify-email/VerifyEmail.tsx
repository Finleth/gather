'use client';

import Link from 'next/link';
import { notifyIdentityChange } from '../_accounts/api';
import { useLinkToken } from '../_accounts/useLinkToken';
import { useState } from 'react';
import { accountStatus } from '@gather/shared';
import { AuthLayout } from '../_accounts/AuthLayout';

export default function VerifyEmail() {
  const token = useLinkToken('token');
  const [state, setState] = useState<'ready' | 'sending' | 'pending' | 'invalid' | 'retry'>('ready');

  async function confirm() {
    setState('sending');
    try {
      const result = await fetch('/api/auth/verify-email', {
        method: 'POST', body: JSON.stringify({ token }),
        headers: { 'Content-Type': 'application/json', 'X-Gather-Request': '1' },
      });
      if (result.status === 400) return setState('invalid');
      if (!result.ok || accountStatus.parse(await result.json()).status !== 'pending') {
        return setState('retry');
      }
      notifyIdentityChange();
      setState('pending');
    } catch {
      setState('retry');
    }
  }

  return <AuthLayout title="Confirm your email" notice="Local development · Mailpit">
    {state === 'pending' ? <><p role="status">Your email is verified. You’re waiting for admin approval.</p>
        <Link href="/account">View account status</Link></>
      : token === '' || state === 'invalid' ? <p role="alert">This link is invalid or expired. Request another verification email.</p>
      : <>
        <p className="auth-intro">Verify your email to send your request to the Gather admins.</p>
        {state === 'retry' && <p role="alert">Unable to verify your email. Try again later.</p>}
        <button className="auth-action" disabled={!token || state === 'sending'} onClick={confirm}>Verify email</button>
      </>}
  </AuthLayout>;
}
