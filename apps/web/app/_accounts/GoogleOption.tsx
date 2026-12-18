'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { serverAccounts } from './mode';
import { beginGoogle, googleEnabled } from './google';
import { ApiError, message } from './api';
import { googleProfiles, register, signInWithGoogle, storageError, useAccounts, type GoogleProfile } from './preview';

export function GoogleMark() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65Z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.28-3.14.76-4.59l-7.98-6.19A23.72 23.72 0 0 0 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19Z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
  </svg>;
}

type ChooseProfile = (profile: GoogleProfile) => void;

export function GoogleChoices({ linked = false, onChoose, onCancel }: {
  linked?: boolean; onChoose: ChooseProfile; onCancel: () => void;
}) {
  const accounts = useAccounts();
  const choices = googleProfiles.filter(profile => accounts.some(account => account.googleId === profile.id) === linked);

  return <div className="google-choices" role="group" aria-label="Sample Google accounts"
    onKeyDown={event => { if (event.key === 'Escape') onCancel(); }}>
    <div>
      <strong>Choose a sample Google account</strong>
      <button type="button" className="auth-link" onClick={onCancel}>Cancel</button>
    </div>
    {choices.map(profile => <button type="button" key={profile.id} onClick={() => onChoose(profile)}>
      <span aria-hidden="true">{profile.firstName[0]}{profile.lastName[0]}</span>
      <span>{profile.firstName} {profile.lastName}<small>{profile.email}</small></span>
    </button>)}
    {!choices.length && <p>All sample Google accounts are already linked.</p>}
  </div>;
}

export function GoogleOption({ signup = false, inviteToken }: { signup?: boolean; inviteToken?: string }) {
  const statusId = useId();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  function choose(profile: GoogleProfile) {
    try {
      if (signup) {
        const problem = register({ google: profile });
        if (problem) setError(problem);
        else {
          setChoosing(false);
          router.replace('/account');
        }
        return;
      }
      const url = signInWithGoogle(profile.id);
      if (url) router.replace(url);
      else setError('This account is no longer linked. Choose another account.');
    } catch {
      setError(storageError);
    }
  }

  async function start() {
    if (!serverAccounts) return setChoosing(true);
    if (signup && !inviteToken) return;
    setBusy(true);
    setError('');
    try {
      await beginGoogle(signup && inviteToken ? { intent: 'signup', inviteToken } : { intent: 'login' });
    } catch (error) {
      setError(signup && error instanceof ApiError && error.status === 403
        ? 'This invitation is no longer valid. Ask an admin for a new link.' : message(error));
      setBusy(false);
    }
  }

  const unavailable = serverAccounts && !googleEnabled;
  return <div className="google-option">
    <div className="auth-divider">or</div>
    {choosing ? <GoogleChoices linked={!signup} onChoose={choose}
      onCancel={() => { setChoosing(false); setError(''); }} /> :
      <button type="button" className="google-button" disabled={unavailable || busy}
        aria-describedby={unavailable ? statusId : undefined}
        onClick={start}>
        <GoogleMark /> Continue with Google
      </button>}
    {unavailable && <small id={statusId}>Unavailable</small>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
