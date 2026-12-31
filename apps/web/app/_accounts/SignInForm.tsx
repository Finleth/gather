'use client';

import { accountStatus } from '@gather/shared';
import { serverAccounts } from './mode';
import { api, ApiError, message, notifyIdentityChange } from './api';
import Link from 'next/link';
import { GoogleOption } from './GoogleOption';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../_components/Icon';
import { UsernameField, PasswordField } from './Fields';
import { signIn, storageError } from './preview';
import { takeScheduleReturn } from './schedule-return';

export function SignInForm() {
  const password = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const errorId = useId();
  const router = useRouter();

  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (serverAccounts) {
      setBusy(true);
      setError('');
      try {
        const user = accountStatus.parse(await api('auth/login', {
          username: String(data.get('username')).trim(), password: password.current?.value,
        }));
        notifyIdentityChange();
        router.replace(user.status === 'active' ? takeScheduleReturn() : '/account');
      } catch (error) {
        setError(error instanceof ApiError && [400, 401, 403].includes(error.status)
          ? 'Incorrect username or password.' : message(error));
        setBusy(false);
      }
      return;
    }
    try {
      const url = signIn(String(data.get('username')).trim());
      if (url) router.replace(url);
      else setError('We couldn’t sign you in. Check your username and try again.');
    } catch {
      setError(storageError);
    }
  }

  return <>
    <form method="post" className="auth-form" aria-describedby={error ? errorId : undefined} onSubmit={submit}>
      <UsernameField />
      <PasswordField inputRef={password} login />
      <Link className="auth-forgot" href="/forgot-password">Forgot password?</Link>
      {error && <p id={errorId} role="alert">{error}</p>}
      <button disabled={busy} className="auth-action">Sign in <Icon name="arrow" /></button>
    </form>
    <GoogleOption />
    {serverAccounts ? <p className="auth-foot">New to Gather? Use your invitation link to join.</p> : <>
    <p className="auth-foot">Have an invitation? <Link href="/join">Create an account</Link></p>
    <div className="auth-guide">
      <Icon name="people" />
      <div>Try <strong>alex</strong> or <strong>jordan</strong> with any sample password.</div>
    </div>
    </>}
  </>;
}
