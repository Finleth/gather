'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountStatus, type ActiveAccount } from '@gather/shared';
import { AccountSettings } from '../account/AccountSettings';
import { ProfilePhotoSettings } from '../account/ProfilePhotoSettings';
import { ServerPersonProfile, MyAccountAccess } from '../_people/ServerPersonProfile';
import { MemberSegmentPreferences } from '../_availability/ServerSegmentPreferences';
import { ServerTeams } from '../_teams/ServerTeams';
import { AuthLayout } from '../_accounts/AuthLayout';
import { api, listenForIdentityChanges, me, message, notifyIdentityChange } from '../_accounts/api';
import { MemberWorkspace } from './MemberWorkspace';
import { PushSettings } from '../_pwa/PushSettings';
import { rememberSchedule } from '../_accounts/schedule-return';

export function ServerWorkspace({ settings = false, personId }: { settings?: boolean; personId?: string }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: {
    queries: { retry: false, gcTime: 0, refetchOnWindowFocus: true },
    mutations: { retry: false, gcTime: 0 },
  } }));
  return <QueryClientProvider client={client}><ProtectedPage settings={settings} personId={personId} /></QueryClientProvider>;
}

function ProtectedPage({ settings, personId }: { settings: boolean; personId?: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const waiting = useRef(false);
  const [error, setError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const session = useQuery({
    queryKey: ['me'], queryFn: me,
    enabled: !sessionExpired,
    refetchInterval: query => query.state.data?.status === 'active' ? 60000 : 5000,
  });
  const user = session.data;
  const legacyProfile = user?.status === 'active' && personId && (personId === user.id || !user.isAdmin);
  useEffect(() => {
    if (!legacyProfile || !user || user.status !== 'active') return;
    router.replace(personId === user.id
      ? (window.location.hash === '#segments' ? '/account#serving' : '/account')
      : `/?person=${encodeURIComponent(personId!)}#people`);
  }, [legacyProfile, personId, router, user]);

  useEffect(() => {
    const refresh = () => { void client.invalidateQueries(); };
    const expired = () => {
      rememberSchedule(new URL(window.location.href));
      setSessionExpired(true);
      client.clear();
      router.replace('/login');
    };
    const unsubscribe = listenForIdentityChanges(() => {
      client.removeQueries({ queryKey: ['notifications'] });
      client.removeQueries({ queryKey: ['approvals'] });
      client.removeQueries({ queryKey: ['people'] });
      client.removeQueries({ queryKey: ['admin-profile'] });
      client.removeQueries({ queryKey: ['teams'] });
      client.removeQueries({ queryKey: ['team'] });
      client.removeQueries({ queryKey: ['participation'] });
      void client.resetQueries({ queryKey: ['me'] });
    });
    window.addEventListener('focus', refresh);
    window.addEventListener('gather-profile-updated', refresh);
    window.addEventListener('gather-expired', expired);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('gather-profile-updated', refresh);
      window.removeEventListener('gather-expired', expired);
      unsubscribe?.();
    };
  }, [client, router]);

  useEffect(() => {
    if (sessionExpired) return;
    if (user === null) {
      rememberSchedule(new URL(window.location.href));
      router.replace('/login');
    }
    else if (user && user.status !== 'active') {
      waiting.current = true;
      if (!settings) router.replace('/account');
    } else if (user && waiting.current && settings) router.replace('/');
  }, [router, user, settings, sessionExpired]);

  async function logout() {
    try {
      await api('auth/logout', {});
      client.clear();
      notifyIdentityChange();
      router.replace('/login');
    } catch (e) {
      setError(message(e));
    }
  }

  if (sessionExpired || user === null) return <main className="auth" aria-busy="true">Returning to sign in…</main>;
  if (session.isError) return <AuthLayout title="Unable to load your account">
    <button className="auth-action" onClick={() => session.refetch()}>Try again</button>
  </AuthLayout>;
  if (!user) return <main className="auth" aria-busy="true">Loading account…</main>;
  const exit = <button onClick={logout} className="auth-link">Sign out</button>;
  if (user.status !== 'active') {
    const [title, intro] = {
      unverified: ['Check your email', 'Follow the verification link in your email to request access.'],
      pending: ['Awaiting approval', 'Your email is verified. This page will update automatically when an admin reviews your request.'],
      declined: ['Request declined', 'An admin declined your request. Contact your team if you think this was a mistake.'],
    }[user.status];
    return <AuthLayout title={title} intro={intro}>
      {user.status === 'unverified' && <Resend />}
      {error && <p role="alert">{error}</p>}
      <p className="auth-foot">{exit}</p>
    </AuthLayout>;
  }

  if (legacyProfile) return <main className="auth" aria-busy="true">Opening People or My account…</main>;

  return <MemberWorkspace key={`${user.id}:${user.isAdmin}`} user={user} settings={settings && <Settings user={user} />}
    profile={personId && <ServerPersonProfile key={personId} viewer={user} personId={personId} />} error={error} logout={logout} />;
}

function Settings({ user }: { user: ActiveAccount }) {
  const client = useQueryClient();
  return <AccountSettings account={{ ...user, username: user.username ?? undefined, phone: user.phone ?? '' }}
    photo={<ProfilePhotoSettings user={user} />}
    notifications={<PushSettings userId={user.id} account />}
    serving={<div className="account-serving-grid">
      <div className="profile-participation-column"><ServerTeams viewer={user} selfService /></div>
      <MemberSegmentPreferences viewer={user} />
    </div>}
    access={user.isAdmin && <MyAccountAccess viewer={user} />}
    onSave={async (profile, expectedRevision) => {
      const saved = accountStatus.parse(await api('me', { ...profile, expectedRevision }, 'PATCH'));
      client.setQueryData(['me'], saved);
      notifyIdentityChange();
    }} />;
}

function Resend() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  async function resend() {
    setBusy(true);
    try {
      await api('auth/resend-verification', {});
      setResult('Check your inbox for the latest link.');
    } catch (error) {
      setResult(message(error));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button className="auth-action" disabled={busy} onClick={resend}>Resend email</button>
    {result && <p role="status">{result}</p>}
  </>;
}
