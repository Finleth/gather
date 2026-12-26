import { useEffect, useRef, useState, type FormEvent } from 'react';
import { datedSegmentCreate, datedServiceChange, defaultSegmentDuration, type OccurrenceView } from '@gather/shared';
import { rosterError } from './PublishScheduleDialog';
import { timeInMinutes } from './schedule';

export type DatedServiceMode = 'details' | 'segment' | 'cancel' | 'restore';

export function DatedServiceForm({ item, mode, teams, close, save, busy }: {
  item: OccurrenceView;
  mode: DatedServiceMode;
  teams: { id: string; name: string }[];
  close: () => void;
  save: (data: unknown, segment: boolean) => Promise<void>;
  busy: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const segment = mode === 'segment';
  const [error, setError] = useState('');
  const [allAvailable, setAllAvailable] = useState(false);
  useEffect(() => { heading.current?.focus(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const form = new FormData(event.currentTarget);
    const expectedRevision = item.revision;
    const time = String(form.get('time') ?? '');
    const name = String(form.get('name') ?? '');
    const parsed = segment ? datedSegmentCreate.safeParse({
      expectedRevision, name, teamId: form.get('team'), durationMinutes: Number(form.get('duration')),
      startOffsetMinutes: (timeInMinutes(time) ?? NaN) - timeInMinutes(item.time)! + Number(form.get('dayOffset')) * 1440,
      staffing: allAvailable ? { mode: 'all', count: null } : { mode: 'count', count: Number(form.get('count')) },
    }) : datedServiceChange.safeParse(mode === 'details'
      ? { kind: mode, expectedRevision, name, date: form.get('date'), time }
      : { kind: mode, expectedRevision });
    if (!parsed.success) {
      setError(segment ? 'Enter a valid segment, with its start within 24 hours of the service start.' : 'Enter a service name, date and time.');
      return;
    }
    try {
      await save(parsed.data, segment);
    } catch (failure) {
      setError(rosterError(failure));
    }
  }

  const label = mode === 'details' ? 'Edit this service' : segment ? 'Add dated segment' : mode === 'cancel' ? 'Cancel this service' : 'Restore this service';
  return <form onSubmit={submit} className="modal-form">
    <h3 ref={heading} tabIndex={-1}>{label}</h3>
    {(mode === 'details' || segment) && <>
      <label>{segment ? 'Segment name' : 'Service name'}<input name="name" defaultValue={segment ? '' : item.name} maxLength={100} required /></label>
      {mode === 'details' && <label>Date<input name="date" type="date" defaultValue={item.date} required /></label>}
      <label>Start time<input name="time" type="time" defaultValue={item.time} required /></label>
    </>}
    {segment && <>
      <label>Start day<select name="dayOffset" defaultValue="0">
        <option value="-1">Previous day</option><option value="0">Service day</option><option value="1">Next day</option>
      </select></label>
      <label>Duration (minutes)<input name="duration" type="number" min="1" max="1440" defaultValue={defaultSegmentDuration} required /></label>
      <label>Team<select name="team" required>
        <option value="">Choose a team</option>
        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
      <label>Staffing<select value={allAvailable ? 'all' : 'count'} onChange={event => setAllAvailable(event.target.value === 'all')}>
        <option value="count">Set a headcount</option><option value="all">All available</option>
      </select></label>
      {!allAvailable && <label>Headcount<input name="count" type="number" min="1" defaultValue="1" required /></label>}
    </>}
    {mode === 'cancel' && <p className="form-note">The calendar will show this service as canceled and release its commitments.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="button secondary" disabled={busy} onClick={close}>Back</button>
      <button type="submit" className={mode === 'cancel' ? 'button danger' : 'button primary'} disabled={busy}>
        {mode === 'details' ? 'Save service' : mode === 'segment' ? 'Save segment' : mode === 'cancel' ? 'Confirm cancellation' : 'Restore service'}
      </button>
    </div>
  </form>;
}
