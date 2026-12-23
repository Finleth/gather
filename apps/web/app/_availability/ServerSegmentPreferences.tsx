import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { participationUpdate, participationView, type ActiveAccount, type ParticipationView, type SegmentPreference } from '@gather/shared';
import { SuccessToast } from '../_components/SuccessToast';
import { api, ApiError, message } from '../_accounts/api';
import { ProfileCard } from '../_people/PersonProfileLayout';
import { SegmentPreferenceFields } from './SegmentPreferenceFields';

export function MemberSegmentPreferences({ viewer }: { viewer: ActiveAccount }) {
  const client = useQueryClient();
  const key = ['participation', viewer.id];
  const query = useQuery({ queryKey: key, queryFn: async () => participationView.parse(await api('me/participation')) });
  const [draft, setDraft] = useState<ParticipationView>();
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const current = draft ?? query.data;
  const changedElsewhere = stale || (draft && query.data && (draft.revision !== query.data.revision || draft.preferences.some(preference => {
    const selected = draft.segments.find(segment => segment.id === preference.segmentId);
    return !query.data?.segments.some(segment => segment.id === preference.segmentId && segment.teamId === preference.teamId
      && segment.staffingMode === selected?.staffingMode);
  })));

  function change(preferences: SegmentPreference[]) {
    if (!current) return;
    setDraft({ ...current, preferences });
    setFeedback(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || changedElsewhere || busy) return;
    const parsed = participationUpdate.safeParse({ expectedRevision: draft.revision, preferences: draft.preferences });
    if (!parsed.success) { setFeedback({ text: 'Choose a valid frequency for each selected segment.', error: true }); return; }
    setBusy(true);
    setFeedback(undefined);
    try {
      const saved = participationView.parse(await api('me/participation', parsed.data, 'PATCH'));
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, saved);
      setDraft(undefined);
      setFeedback({ text: 'Preferences saved.' });
      await Promise.all([client.invalidateQueries({ queryKey: ['me'] }), client.invalidateQueries({ queryKey: ['people', viewer.id] })]);
    } catch (error) {
      const conflict = error instanceof ApiError && error.status === 409;
      setStale(conflict);
      setFeedback({ text: conflict ? 'Your preferences or available segments changed. Reload the latest details to continue.' : message(error), error: true });
    } finally { setBusy(false); }
  }

  async function reload() {
    setBusy(true);
    const result = await query.refetch();
    if (result.isError) setFeedback({ text: 'Unable to reload your preferences. Try again.', error: true });
    else { setDraft(undefined); setStale(false); setFeedback(undefined); }
    setBusy(false);
  }

  return <ProfileCard title="Serving preferences" icon="calendar" id="segments" className="profile-segments">
    {current ? <form className="person-profile-fields" onSubmit={save}>
      <SegmentPreferenceFields segments={current.segments} preferences={current.preferences} onChange={change} disabled={busy || Boolean(changedElsewhere)}
        emptyMessage="No available segments. Join a team to see its recurring segments." />
      {changedElsewhere && <p role="alert" className="text-xs">Your preferences or available segments changed. <button type="button" className="text-button" disabled={busy} onClick={reload}>Reload latest</button></p>}
      {query.isError && <p role="alert" className="text-xs">Unable to refresh preferences. <button type="button" className="text-button" disabled={busy} onClick={reload}>Try again</button></p>}
      {feedback && !changedElsewhere && (feedback.error ? <p role="alert" className="text-xs">{feedback.text}</p>
        : <SuccessToast key={feedback.text} text={feedback.text} />)}
      <div className="flex justify-end gap-2">
        <button type="submit" className="button primary" disabled={!draft || busy || Boolean(changedElsewhere)}>{busy ? 'Saving…' : 'Save preferences'}</button>
      </div>
    </form> : query.isError ? <p role="alert" className="text-xs">Unable to load segment preferences. <button type="button" className="text-button" onClick={() => query.refetch()}>Try again</button></p>
      : <p className="empty-state" role="status">Loading segment preferences…</p>}
  </ProfileCard>;
}
