'use client';

import { googleProfile, googleRegister, type GoogleProfile } from '@gather/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AuthLayout } from '../../_accounts/AuthLayout';
import { api, ApiError, message, notifyIdentityChange } from '../../_accounts/api';
import { serverAccounts } from '../../_accounts/mode';
import { takeScheduleReturn } from '../../_accounts/schedule-return';

const destinations: Record<string, string> = {
  active: '/', account: '/account', linked: '/account#security', password: '/account#password-setup',
};
const problems: Record<string, string> = {
  unlinked: 'This Google account isn’t linked to Gather. Sign in with your username and password to link it, or use an invitation to join.',
  invite: 'This invitation is no longer valid. Ask an admin for a new link.',
  taken: 'This Google account is already registered or linked. Sign in with it or choose another account.',
  cancelled: 'You cancelled the Google sign-in. You can try again whenever you’re ready.',
  failed: 'We couldn’t complete Google sign-in. Please try again.',
};

export default function GoogleReturn() {
  const router = useRouter();
  const [result, setResult] = useState('');
  const [back, setBack] = useState('/login');
  const [profile, setProfile] = useState<GoogleProfile>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!serverAccounts) { router.replace('/login'); return; }
    const params = new URLSearchParams(window.location.hash.slice(1));
    const outcome = params.get('result') ?? 'failed';
    const intent = params.get('intent');
    const invite = params.get('invite');
    if (intent === 'signup' && invite) setBack('/join#invite=' + encodeURIComponent(invite));
    else if (intent === 'link' || intent === 'password') setBack('/account#security');
    const destination = Object.hasOwn(destinations, outcome) ? destinations[outcome] : undefined;
    if (destination) {
      if (outcome !== 'password') notifyIdentityChange();
      router.replace(outcome === 'active' ? takeScheduleReturn() : destination);
      return;
    }
    setResult(outcome);
    if (outcome === 'profile') void api('auth/google/profile').then(data => setProfile(googleProfile.parse(data)))
      .catch(() => setError('Google verification expired. Start again from your invitation.'));
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = googleRegister.safeParse({ firstName: data.get('firstName'), lastName: data.get('lastName') });
    if (!input.success) return setError('Enter your first and last name.');
    setBusy(true);
    setError('');
    try {
      await api('auth/google/register', input.data);
      notifyIdentityChange();
      router.replace('/account');
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.status === 403) setError('Google verification or your invitation expired. Start again from your invitation.');
      else if (error instanceof ApiError && error.status === 409) setError(problems.taken);
      else setError(message(error));
    }
  }

  if (!result) return <AuthLayout title="Connecting to Gather"><p role="status">Please wait…</p></AuthLayout>;
  if (result === 'profile') return <AuthLayout title="Complete your profile" intro="Add the missing name information from your Google profile.">
    {profile && <form method="post" className="auth-form" onSubmit={submit}>
      <div className="auth-pair">
        <label>First name<input name="firstName" autoComplete="given-name" defaultValue={profile.firstName} readOnly={Boolean(profile.firstName)} required maxLength={100} /></label>
        <label>Last name<input name="lastName" autoComplete="family-name" defaultValue={profile.lastName} readOnly={Boolean(profile.lastName)} required maxLength={100} /></label>
      </div>
      <label>Email<input type="email" value={profile.email} readOnly /></label>
      <button className="auth-action" disabled={busy}>Create account</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    <p className="auth-foot"><Link href={back}>Back to invitation</Link></p>
  </AuthLayout>;
  return <AuthLayout title="Google sign-in" intro={Object.hasOwn(problems, result) ? problems[result] : problems.failed}>
    <Link className="auth-action" href={back}>Try again</Link>
    {back !== '/login' && <p className="auth-foot"><Link href="/login">Back to sign in</Link></p>}
  </AuthLayout>;
}
