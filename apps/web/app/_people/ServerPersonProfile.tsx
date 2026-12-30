import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminProfileUpdate, managedAccount, managedProfile, type AccountAccessUpdate, type ActiveAccount, type ManagedProfile } from '@gather/shared';
import { SuccessToast } from '../_components/SuccessToast';
import { api, ApiError, message, notifyIdentityChange } from '../_accounts/api';
import { TeamCheckboxes } from '../_teams/TeamCheckboxes';
import { SegmentPreferenceFields } from '../_availability/SegmentPreferenceFields';
import { UnavailableDateFields } from '../_availability/UnavailableDateFields';
import { usePeopleDirectory } from './ServerPeopleDirectory';
import { ProfileCard, ProfilePageHeader } from './PersonProfileLayout';

type Action = 'promote' | 'demote' | 'suspend' | 'reactivate';
const actionDetails = {
  promote: { title: 'Make an admin', description: 'This account will be able to manage the workspace and other accounts.', success: 'Admin access granted.' },
  demote: { title: 'Make a member', description: 'This account will lose administrative permissions.', success: 'Admin access removed.' },
  suspend: { title: 'Suspend account', description: 'This account will be signed out of all devices and cannot sign in until reactivated.', success: 'Account suspended.' },
  reactivate: { title: 'Reactivate account', description: 'This account will be able to sign in again with its current role.', success: 'Account reactivated.' },
};

type Feedback = { text: string; error?: boolean; stale?: boolean };

export function ServerPersonProfile({ viewer, personId }: { viewer: ActiveAccount; personId: string }) {
  const directory = usePeopleDirectory(viewer, true);
  const admin = viewer.isAdmin && directory.data?.canManageAccess === true;
  const person = directory.data?.items.find(account => account.id === personId && (admin || account.status === 'active'));
  const activeAdmins = directory.data?.items.filter(account => account.status === 'active' && account.isAdmin).length ?? 0;

  if (directory.isPending) return <p role="status" className="empty-state">Loading profile…</p>;
  if (directory.isError || !person) return <>
    <Link href="/#people" className="text-button profile-back">Back to People</Link>
    <div className="page-heading"><h1>Profile</h1></div>
    <p role="alert" className="empty-state">{directory.isError ? <>Unable to load profile. <button className="text-button" onClick={() => directory.refetch()}>Try again</button></> : 'This profile is not available.'}</p>
  </>;
  return admin ? <AdminPersonProfile key={person.id} viewer={viewer} personId={person.id} avatarUrl={person.avatarUrl} activeAdmins={activeAdmins} /> : null;
}

export function MyAccountAccess({ viewer }: { viewer: ActiveAccount }) {
  const directory = usePeopleDirectory(viewer, true);
  if (directory.isError) return <ProfileCard title="Account access" icon="lock">
    <p role="alert">Unable to load account access. <button className="text-button" onClick={() => directory.refetch()}>Try again</button></p>
  </ProfileCard>;
  if (directory.data?.canManageAccess !== true) return null;
  const activeAdmins = directory.data.items.filter(account => account.status === 'active' && account.isAdmin).length;
  return <AdminPersonProfile viewer={viewer} personId={viewer.id} activeAdmins={activeAdmins} accessOnly />;
}

function AdminPersonProfile({ viewer, personId, avatarUrl, activeAdmins, accessOnly = false }: {
  viewer: ActiveAccount; personId: string; avatarUrl?: string; activeAdmins: number; accessOnly?: boolean;
}) {
  const client = useQueryClient();
  const key = ['admin-profile', viewer.id, viewer.isAdmin, personId];
  const path = `admin/users/${personId}/profile`;
  const query = useQuery({ queryKey: key, queryFn: async () => managedProfile.parse(await api(path)) });
  const [draft, setDraft] = useState<ManagedProfile>();
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Action>();
  const [feedback, setFeedback] = useState<Feedback>();
  const profile = query.data;
  const current = draft ?? profile;
  const datesChanged = !!draft && draft.unavailableDates.join() !== profile?.unavailableDates.join();
  const forbidden = query.error instanceof ApiError && query.error.status === 403;
  const unavailable = forbidden || (query.error instanceof ApiError && query.error.status === 404);
  const loaded = !!current && !unavailable;
  useEffect(() => {
    if (forbidden) void client.invalidateQueries({ queryKey: ['me'] });
  }, [client, forbidden]);
  useEffect(() => {
    if (loaded && window.location.hash === '#segments') document.getElementById('segments')?.scrollIntoView?.({ block: 'start' });
  }, [loaded]);

  async function refreshAccount() {
    if (viewer.id === personId) {
      notifyIdentityChange();
      await client.invalidateQueries({ queryKey: ['me'] });
    }
    await Promise.all([client.invalidateQueries({ queryKey: ['people', viewer.id] }), client.invalidateQueries({ queryKey: ['teams', viewer.id] }),
      client.invalidateQueries({ queryKey: ['team', viewer.id] }), client.invalidateQueries({ queryKey: ['participation', viewer.id] })]);
  }

  function change(update: Partial<ManagedProfile>) {
    if (!current) return;
    setDraft({ ...current, ...update });
    if (!feedback?.stale) setFeedback(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !profile || busy || feedback?.stale || action) return;
    const preferences = draft.preferences.filter(preference => draft.teamIds.includes(preference.teamId));
    const preferencesChanged = preferences.length !== profile.preferences.length || preferences.some(preference => !profile.preferences.some(item =>
      item.segmentId === preference.segmentId && item.teamId === preference.teamId && item.frequencyPercent === preference.frequencyPercent));
    const input = adminProfileUpdate.safeParse({ firstName: draft.firstName, lastName: draft.lastName, phone: draft.phone ?? '',
      expectedRevision: draft.revision, teamIds: draft.teamIds, ...(preferencesChanged && { preferences }),
      ...(datesChanged && { unavailableDates: draft.unavailableDates }) });
    if (!input.success) { setFeedback({ error: true, text: 'Check account details, segment preferences and unavailable dates.' }); return; }
    setBusy(true);
    setFeedback(undefined);
    try {
      const saved = managedProfile.parse(await api(path, input.data, 'PATCH'));
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, saved);
      setDraft(undefined);
      setFeedback({ text: 'Profile updated.' });
      await refreshAccount();
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setFeedback({ error: true, stale, text: stale ? 'This profile changed. Reload the latest details to discard your draft and try again.' : message(error) });
      if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ['me'] });
    } finally { setBusy(false); }
  }

  async function reloadLatest() {
    setBusy(true);
    const result = await query.refetch();
    if (result.isError) setFeedback({ error: true, stale: true, text: message(result.error) });
    else { setDraft(undefined); setFeedback(undefined); }
    setBusy(false);
  }

  async function confirmAccess() {
    if (!action || !current || !profile) return;
    const input: AccountAccessUpdate = {
      status: action === 'suspend' ? 'suspended' : action === 'reactivate' ? 'active' : current.status,
      isAdmin: action === 'promote' || (action !== 'demote' && current.isAdmin), expectedRevision: current.revision,
    };
    setBusy(true);
    setFeedback(undefined);
    try {
      const saved = managedAccount.parse(await api(`admin/users/${personId}/access`, input, 'PATCH'));
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<ManagedProfile>(key, previous => previous && ({ ...previous, ...saved }));
      setDraft(previous => previous && ({ ...previous, status: saved.status, isAdmin: saved.isAdmin, revision: saved.revision }));
      setFeedback({ text: actionDetails[action].success });
      await refreshAccount();
    } catch (error) {
      const conflict = error instanceof ApiError && error.status === 409;
      const minimum = conflict && error.code === 'ACTIVE_ADMIN_MINIMUM';
      setFeedback({ error: true, stale: conflict && !minimum, text: minimum ? 'At least two active admins must remain. Promote another member first.'
        : conflict ? 'This account changed. Reload the latest details to discard your draft and try again.' : message(error) });
      if (error instanceof ApiError && error.status === 403) void client.invalidateQueries({ queryKey: ['me'] });
      await client.invalidateQueries({ queryKey: ['people', viewer.id] });
    } finally { setAction(undefined); setBusy(false); }
  }

  if (!current || unavailable) {
    const result = query.isPending ? <p role="status" className="empty-state">Loading profile…</p> : <p role="alert" className="empty-state">
      {unavailable ? 'This profile is no longer available.' : <>Unable to load profile. <button className="text-button" onClick={() => query.refetch()}>Try again</button></>}
    </p>;
    return accessOnly ? <ProfileCard title="Account access" icon="lock">{result}</ProfileCard> : <>
      <Link href="/#people" className="text-button profile-back">Back to People</Link>{result}
    </>;
  }

  const name = `${profile?.firstName ?? current.firstName} ${profile?.lastName ?? current.lastName}`;
  const suspended = current.status === 'suspended';
  const protectedAdmin = current.isAdmin && !suspended && activeAdmins <= 2;
  const disabled = busy || Boolean(feedback?.stale) || !!action;
  const feedbackNode = feedback && (feedback.error ? <p role="alert" className="profile-feedback">{feedback.text} {feedback.stale && <button type="button" className="text-button" disabled={busy} onClick={reloadLatest}>Reload latest</button>}</p>
      : <SuccessToast key={feedback.text} text={feedback.text} />);
  const accessControls = <section className={accessOnly ? 'grid gap-2' : 'grid gap-2 border-t border-line pt-4 mt-4'} aria-labelledby="account-access-title">
    <h3 id="account-access-title" className="text-sm font-bold text-deep">Account access</h3>
    <div className="flex items-center justify-between gap-3">
      <div className="text-xs text-soft">Role <strong className="block text-deep mt-1">{current.isAdmin ? 'Admin' : 'Member'}</strong></div>
      <button type="button" className="button secondary small-button" disabled={disabled || protectedAdmin} aria-label={current.isAdmin ? `Make ${name} a member` : `Make ${name} an admin`}
        onClick={() => setAction(current.isAdmin ? 'demote' : 'promote')}>{current.isAdmin ? 'Make member' : 'Make admin'}</button>
    </div>
    <div className="flex items-center justify-between gap-3">
      <div className="text-xs text-soft">Status <strong className="block text-deep mt-1">{suspended ? 'Suspended' : 'Active'}</strong></div>
      <button type="button" className={`button ${suspended ? 'secondary' : 'danger'} small-button`} disabled={disabled || protectedAdmin} aria-label={`${suspended ? 'Reactivate' : 'Suspend'} ${name}`}
        onClick={() => setAction(suspended ? 'reactivate' : 'suspend')}>{suspended ? 'Reactivate' : 'Suspend'}</button>
    </div>
    {protectedAdmin && <p className="text-xs text-soft">At least two active admins must remain.</p>}
    {action && <div className="profile-confirmation">
      <h3 className="text-sm font-bold text-deep">{actionDetails[action].title}</h3>
      <p className="text-xs text-soft my-2">{actionDetails[action].description}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="button secondary" disabled={busy} onClick={() => setAction(undefined)}>Cancel action</button>
        <button type="button" className={`button ${action === 'suspend' ? 'danger' : 'primary'}`} disabled={busy} onClick={confirmAccess}>Confirm</button>
      </div>
    </div>}
  </section>;
  if (accessOnly) return <section className="settings-card">{feedbackNode}{accessControls}</section>;
  return <form onSubmit={save} className="person-profile-form" autoComplete="off" method="post">
    <ProfilePageHeader person={{ ...(profile ?? current), avatarUrl }} backDisabled={busy} actions={
      <button type="submit" className="button primary" disabled={disabled || !draft}>{busy ? 'Saving…' : 'Save changes'}</button>
    } />
    {feedbackNode}
    <div className="person-profile-grid">
      <ProfileCard title="Account details" icon="profile">
        <fieldset disabled={disabled} className="person-profile-fields">
          <div className="form-row">
            <label>First name<input required maxLength={100} value={current.firstName} onChange={event => change({ firstName: event.target.value })} /></label>
            <label>Last name<input required maxLength={100} value={current.lastName} onChange={event => change({ lastName: event.target.value })} /></label>
          </div>
          <label>Email<input type="email" value={current.email} readOnly /></label>
          <label>Phone<input type="tel" value={current.phone ?? ''} placeholder="Not provided" maxLength={40} onChange={event => change({ phone: event.target.value })} /></label>
        </fieldset>
        {accessControls}
      </ProfileCard>
      <div className="profile-participation-column">
        <ProfileCard title="Teams" icon="teams" className="profile-teams">
          <TeamCheckboxes teams={current.teams} selected={current.teamIds} disabled={disabled} onChange={teamIds => change({ teamIds })} emptyMessage="No teams available." />
        </ProfileCard>
        <ProfileCard title="Segments" icon="calendar" id="segments" className="profile-segments">
          <SegmentPreferenceFields segments={current.segments.filter(segment => current.teamIds.includes(segment.teamId))} preferences={current.preferences}
            onChange={preferences => change({ preferences })} disabled={disabled} />
          <div className="border-t border-line pt-4">
            <UnavailableDateFields dates={current.unavailableDates} onChange={unavailableDates => change({ unavailableDates })}
              hasUnsavedChanges={datesChanged} saveLabel="Save changes" disabled={disabled} />
          </div>
        </ProfileCard>
      </div>
    </div>
  </form>;
}

