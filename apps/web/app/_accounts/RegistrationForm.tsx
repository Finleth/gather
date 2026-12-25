'use client';

import { registration } from '@gather/shared';
import { serverAccounts } from './mode';
import { api, ApiError, message, notifyIdentityChange } from './api';
import { useLinkToken } from './useLinkToken';
import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PasswordField, ProfileFields, UsernameField, readProfile } from './Fields';
import { GoogleOption } from './GoogleOption';
import { register, storageError } from './preview';
import { Icon } from '../_components/Icon';

export function RegistrationForm() {
  const password = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const router = useRouter();

  const inviteToken = useLinkToken('invite', serverAccounts);
  const [busy, setBusy] = useState(false);

  if (serverAccounts && !inviteToken) return inviteToken === undefined
    ? <p role="status">Checking invitation…</p>
    : <p>Ask an admin for an invitation link to create an account.</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUsernameError('');
    setError('');
    const data = new FormData(event.currentTarget);
    const username = String(data.get('username')).trim();
    const email = String(data.get('email')).trim();
    if (serverAccounts) {
      const input = registration.safeParse({
        ...readProfile(data), username, email, inviteToken, password: password.current?.value,
      });
      if (!input.success) return setError('Please check your details and use a password of 8 to 256 characters.');
      setBusy(true);
      setError('');
      try {
        await api('auth/register', input.data);
        notifyIdentityChange();
        router.replace('/account');
      } catch (error) {
        setBusy(false);
        if (error instanceof ApiError && error.status === 409) setUsernameError('That username is taken. Choose another one.');
        else if (error instanceof ApiError && error.status === 403) setError('This invitation is no longer valid. Ask an admin for a new link.');
        else setError(message(error));
      }
      return;
    }
    try {
      const problem = register({ ...readProfile(data), email, username });
      if (problem?.startsWith('That username') || problem?.startsWith('Choose a username')) setUsernameError(problem);
      else if (problem) setError(problem);
      else router.replace('/account');
    } catch {
      setError(storageError);
    }
  }

  return <>
    <form method="post" className="auth-form" onSubmit={submit}>
      <UsernameField error={usernameError} />
      <ProfileFields />
      <PasswordField inputRef={password} hint={`Use at least 8 characters for your ${serverAccounts ? 'password' : 'sample password'}.`} />
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="auth-action">Create account <Icon name="arrow" /></button>
    </form>
    <GoogleOption signup inviteToken={inviteToken} />
  </>;
}
