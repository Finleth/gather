'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PasswordField, ProfileFields, UsernameField, readProfile } from './Fields';
import { GoogleOption } from './GoogleOption';
import { register, storageError } from './preview';
import { Icon } from '../_components/Icon';

export function RegistrationForm() {
  const [error, setError] = useState('');
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get('username')).trim();
    const email = String(data.get('email')).trim();
    try {
      const problem = register({ ...readProfile(data), email, username });
      if (problem) setError(problem);
      else router.replace('/account');
    } catch {
      setError(storageError);
    }
  }

  return <>
    <form method="post" className="auth-form" onSubmit={submit}>
      <UsernameField />
      <ProfileFields />
      <PasswordField />
      <small>Use at least 8 characters for your sample password.</small>
      {error && <p role="alert">{error}</p>}
      <button className="auth-action">Create account <Icon name="arrow" /></button>
    </form>
    <GoogleOption signup />
  </>;
}
