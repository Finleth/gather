import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { defaultReminderMinutes, maxReminderMinutes, minReminderMinutes, servingReminderPreferences,
  type ServingReminderPreferences as Preferences } from '@gather/shared';
import { api } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { NotificationSwitch } from './NotificationSwitch';

const units = [
  { name: 'days', singular: 'day', minutes: 1440, step: 1 },
  { name: 'hours', singular: 'hour', minutes: 60, step: 1 },
  { name: 'minutes', singular: 'minute', minutes: 1, step: 5 },
] as const;
type Unit = typeof units[number];
type Editor = { previous?: number; amount: string; unit: Unit };
type Update = Pick<Preferences, 'enabled'> | Pick<Preferences, 'reminderMinutes'>;

function formatTime(minutesBefore: number) {
  const unit = units.find(option => minutesBefore % option.minutes === 0) ?? units[2];
  const amount = minutesBefore / unit.minutes;
  const label = amount === 1 ? unit.singular : unit.name;
  return { unit, amount: String(amount), label: `${amount} ${label} before` };
}

function bounds(unit: Unit) {
  return { min: Math.ceil(minReminderMinutes / unit.minutes), max: Math.floor(maxReminderMinutes / unit.minutes) };
}

const path = 'me/serving-reminder-preferences';

export function ServingReminderPreferences({ userId }: { userId: string }) {
  const timesHeading = useId();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [validation, setValidation] = useState('');
  const isEditing = editor !== null;
  const client = useQueryClient();
  const queryKey = ['serving-reminder-preferences', userId];
  const preferences = useQuery({ queryKey, queryFn: async () => servingReminderPreferences.parse(await api(path)) });
  const change = useMutation({
    mutationFn: async (update: Update) => servingReminderPreferences.parse(await api(path, { userId, ...update }, 'PATCH')),
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: data => {
      client.setQueryData(queryKey, data);
      setEditor(null);
      setValidation('');
    },
  });
  const { enabled, reminderMinutes } = preferences.data ?? { enabled: false, reminderMinutes: [] };

  useEffect(() => {
    if (isEditing) input.current?.focus();
    else if (wasEditing.current && enabled) addButton.current?.focus();
    wasEditing.current = isEditing;
  }, [enabled, isEditing]);

  function edit(previous?: number) {
    change.reset();
    setValidation('');
    setEditor({ ...formatTime(previous ?? defaultReminderMinutes), previous });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || change.isPending) return;
    const amount = Number(editor.amount);
    const { min, max } = bounds(editor.unit);
    let amountError = '';
    if (!Number.isInteger(amount) || amount < min || amount > max) {
      amountError = `Enter a whole number from ${min} to ${max}.`;
    } else if (amount % editor.unit.step !== 0) {
      amountError = `Enter a multiple of ${editor.unit.step} minutes.`;
    }
    if (amountError) {
      setValidation(amountError);
      input.current?.focus();
      return;
    }
    const minutes = amount * editor.unit.minutes;
    const otherTimes = reminderMinutes.filter(time => time !== editor.previous);
    if (otherTimes.includes(minutes)) {
      setValidation('A reminder is already set for this time.');
      input.current?.focus();
      return;
    }
    setValidation('');
    change.mutate({ reminderMinutes: [...otherTimes, minutes] });
  }

  return <div>
    {preferences.isPending && <p role="status">Loading reminder preferences…</p>}
    {preferences.isError && !preferences.data && <p role="alert">Unable to load reminder preferences.{' '}
      <button type="button" className="text-button" onClick={() => void preferences.refetch()}>Try again</button>
    </p>}
    {preferences.data && <NotificationSwitch label="Assignment reminders" checked={enabled} disabled={change.isPending}
      onChange={enabled => change.mutate({ enabled })} />}
    {enabled && <section aria-labelledby={timesHeading} className="border-t border-line bg-canvas px-3.5 pt-3">
      <h3 id={timesHeading} className="mt-0 mb-2 text-sm font-bold">Reminder times</h3>
      <p className="mt-0 mb-2 text-sm text-soft">Reminders arrive before your first assignment in each published service.</p>
      {reminderMinutes.length ? <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
        {reminderMinutes.map(minutes => {
          const { label } = formatTime(minutes);
          return <li key={minutes} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 py-1">
            <span className="font-semibold">{label}</span>
            <div className="flex gap-3">
              <button type="button" aria-label={`Edit ${label}`} className="text-button min-h-11"
                disabled={isEditing || change.isPending} onClick={() => edit(minutes)}>Edit</button>
              <button type="button" aria-label={`Remove ${label}`} className="text-button min-h-11"
                disabled={isEditing || change.isPending}
                onClick={() => change.mutate({ reminderMinutes: reminderMinutes.filter(time => time !== minutes) })}>Remove</button>
            </div>
          </li>;
        })}
      </ul> : <p className="mb-0 text-soft">No reminders scheduled.</p>}
      <button ref={addButton} type="button" className="button secondary my-2"
        disabled={isEditing || change.isPending} onClick={() => edit()}>
        <Icon name="plus" /> Add reminder
      </button>
      {editor && <form className="modal-form mt-0 border-t border-line py-3" onSubmit={save} noValidate>
        <div role="group" aria-label="Time before assignment" className="flex items-center gap-2 text-base text-soft">
          <div className="grid w-48 min-w-0 grid-cols-[5rem_minmax(0,1fr)]">
            <input ref={input} type="number" aria-label="Amount" inputMode="numeric" step={editor.unit.step} required {...bounds(editor.unit)}
              value={editor.amount} className="relative rounded-e-none focus-visible:z-10"
              disabled={change.isPending} aria-invalid={Boolean(validation)} aria-describedby={validation ? errorId : undefined}
              onChange={event => {
                setValidation('');
                setEditor({ ...editor, amount: event.currentTarget.value });
              }} />
            <div className="relative min-w-0 focus-within:z-10">
              <select aria-label="Unit" className="rounded-s-none border-s-0" value={editor.unit.name}
                disabled={change.isPending} onChange={event => {
                  const unit = units.find(option => option.name === event.currentTarget.value) ?? editor.unit;
                  const { min, max } = bounds(unit);
                  const entered = Number(editor.amount);
                  const roundsToStep = unit.step > 1;
                  const rounded = roundsToStep ? Math.round(entered / unit.step) * unit.step : entered;
                  const amount = roundsToStep || (editor.amount !== '' && (entered < min || entered > max))
                    ? String(Math.min(max, Math.max(min, rounded)))
                    : editor.amount;
                  setValidation('');
                  setEditor({ ...editor, unit, amount });
                }}>
                {units.map(unit => <option key={unit.name} value={unit.name}>
                  {Number(editor.amount) === 1 ? unit.singular : unit.name}
                </option>)}
              </select>
              <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 forced-colors:hidden">
                <Icon name="chevron" />
              </span>
            </div>
          </div>
          <span>before</span>
        </div>
        {validation && <p id={errorId} className="m-0 text-sm" role="alert">{validation}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="button primary" disabled={change.isPending}>Save reminder</button>
          <button type="button" className="button secondary" disabled={change.isPending}
            onClick={() => { setValidation(''); change.reset(); setEditor(null); }}>Cancel</button>
        </div>
      </form>}
    </section>}
    {change.isError && <p role="alert">Unable to save reminder preferences. Try again.</p>}
    {change.isSuccess && <p role="status">Reminder preferences saved.</p>}
  </div>;
}
