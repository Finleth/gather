import { useId } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pushAlertKinds, pushPreferences, type PushAlertKind, type PushPreferenceChange, type PushPreferences } from '@gather/shared';
import { api } from '../_accounts/api';
import { NotificationSwitch } from './NotificationSwitch';
import { ServingReminderPreferences } from './ServingReminderPreferences';

const labels: Record<PushAlertKind, string> = {
  'schedule.published': 'New schedules',
  'schedule.changed': 'Assignment changes',
  'schedule.canceled': 'Service cancellations',
  'schedule.moved': 'Service rescheduling',
  'schedule.restored': 'Service restorations',
  'service.notes': 'Service note updates',
};

const path = 'me/push-preferences';

export function PushAlertPreferences({ userId }: { userId: string }) {
  const heading = useId();
  const client = useQueryClient();
  const queryKey = ['push-preferences', userId];
  const preferences = useQuery({ queryKey, queryFn: async () => pushPreferences.parse(await api(path)) });
  const change = useMutation({
    mutationFn: (preference: Omit<PushPreferenceChange, 'userId'>) => api(path, { userId, ...preference }, 'PATCH'),
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (_, { kind, enabled }) => {
      client.setQueryData<PushPreferences>(queryKey, current => {
        if (!current) return current;
        const disabledKinds = new Set(current.disabledKinds);
        if (enabled) disabledKinds.delete(kind);
        else disabledKinds.add(kind);
        return { disabledKinds: [...disabledKinds] };
      });
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  return <section className="settings-card" aria-labelledby={heading}>
    <h2 id={heading}>Push alert preferences</h2>
    <p className="mt-0 text-soft">Choose the alerts you receive on all your enabled devices.</p>
    {preferences.isPending && <p role="status">Loading push preferences…</p>}
    {preferences.isError && !preferences.data && <p role="alert">Unable to load push preferences.{' '}
      <button type="button" className="text-button" onClick={() => void preferences.refetch()}>Try again</button>
    </p>}
    <div className="divide-y divide-line border-y border-line">
      {preferences.data && pushAlertKinds.map(kind => {
        const checked = change.isPending && change.variables.kind === kind
          ? change.variables.enabled
          : !preferences.data.disabledKinds.includes(kind);
        return <NotificationSwitch key={kind} label={labels[kind]} checked={checked} disabled={change.isPending}
          onChange={enabled => change.mutate({ kind, enabled })} />;
      })}
      <ServingReminderPreferences userId={userId} />
    </div>
    {change.isError && <p role="alert">Unable to save push preferences. Try again.</p>}
    {change.isSuccess && <p role="status">Push preferences saved.</p>}
  </section>;
}
