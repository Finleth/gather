'use client';

import Link from 'next/link';
import { GoogleOption } from './GoogleOption';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Icon } from '../_components/Icon';
import { UsernameField, PasswordField } from './Fields';
import { signIn, storageError } from './preview';

export function SignInForm() {
  const [error, setError] = useState('');
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const url = signIn(String(data.get('username')).trim());
      if (url) router.replace(url);
      else setError('We couldn’t sign you in. Check your username and try again.');
    } catch {
      setError(storageError);
    }
  }

  return <>
    <form method="post" className="auth-form" onSubmit={submit}>
      <UsernameField />
      <PasswordField login />
      <Link className="auth-forgot" href="/forgot-password">Forgot password?</Link>
      {error && <p role="alert">{error}</p>}
      <button className="auth-action">Sign in <Icon name="arrow" /></button>
    </form>
    <GoogleOption />
    <p className="auth-foot">Have an invitation? <Link href="/join">Create an account</Link></p>
    <div className="auth-guide">
      <Icon name="people" />
      <div>Try <strong>alex</strong> or <strong>jordan</strong> with any sample password.</div>
    </div>
  </>;
}
