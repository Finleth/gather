import { useId, useState, type FormEvent } from 'react';
import { defaultSegmentDuration, segmentDuration, type AssignmentLink } from '@gather/shared';
import { Icon } from '../_components/Icon';
import { formatTimeInputValue, toTimeInputValue } from '../_scheduling/schedule';
import type { Team } from '../_teams/types';
import type { RecurringService, Slot, Staffing } from './types';

type Props = {
  services: RecurringService[];
  teams: Team[];
  peopleCount?: number;
  busy?: boolean;
  slot?: Slot;
  serviceId: string;
  onSave: (slot: Slot) => void;
  headingId?: string;
  editDuration?: boolean;
  linkSources?: Pick<Slot, 'id' | 'name'>[];
};

const allWeeks = [1, 2, 3, 4, 5];

function serviceWeeks(service?: RecurringService) {
  return service?.repeatMode === 'weekday' ? service.weeksOfMonth : allWeeks;
}

export function SegmentForm({ services, teams, peopleCount, slot, serviceId, onSave, headingId, busy = false, editDuration = false, linkSources }: Props) {
  const [parentId, setParentId] = useState(serviceId);
  const parent = services.find(service => service.id === parentId);
  const [name, setName] = useState(slot?.name ?? '');
  const [printName, setPrintName] = useState(slot?.printName ?? '');
  const [teamId, setTeamId] = useState(slot?.teamId ?? teams[0]?.id ?? '');
  const [time, setTime] = useState(slot ? toTimeInputValue(slot.time) : toTimeInputValue(parent?.time ?? '09:00'));
  const [duration, setDuration] = useState(slot?.durationMinutes ?? defaultSegmentDuration);
  const [weeks, setWeeks] = useState(slot?.weeksOfMonth ?? (slot?.firstOnly ? [1] : serviceWeeks(parent)));
  const [mode, setMode] = useState<Staffing['mode']>(slot?.staffing.mode ?? 'count');
  const [count, setCount] = useState(slot?.staffing.count ?? 1);
  const [linkMode, setLinkMode] = useState<AssignmentLink['mode'] | 'none'>(slot?.assignmentLink?.mode ?? 'none');
  const [sourceIds, setSourceIds] = useState(slot?.assignmentLink?.sourceSegmentIds ?? ['']);
  const linkEnabled = linkSources !== undefined && mode === 'count' && count === 1 && linkMode !== 'none';

  const errorId = useId();
  const printNameHintId = useId();
  const linkHintId = useId();
  const [error, setError] = useState<{ field: string; message: string }>();
  function invalid(field: string) {
    return { 'aria-invalid': error?.field === field || undefined, 'aria-describedby': error?.field === field ? errorId : undefined };
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const formatted = formatTimeInputValue(time);
    if (formatted === null) return setError({ field: 'time', message: 'Choose a valid segment time.' });
    if (!parent) return setError({ field: 'service', message: 'Create or choose a recurring service first.' });
    if (!name.trim()) return setError({ field: 'name', message: 'Enter a segment name.' });
    if (!teams.some(team => team.id === teamId)) return setError({ field: 'team', message: 'Choose a team.' });
    if (editDuration && !segmentDuration.safeParse(duration).success) {
      return setError({ field: 'duration', message: 'Enter a duration from 1 to 1,440 minutes.' });
    }
    if (mode === 'count' && (!Number.isInteger(count) || count < 1)) return setError({ field: 'count', message: 'Enter a positive number of people.' });
    const included = parent.repeatMode === 'weekday'
      ? weeks.filter(week => parent.weeksOfMonth.includes(week)) : allWeeks;
    if (!included.length) return setError({ field: 'weeks', message: 'Choose at least one week when this service occurs.' });
    onSave({
      id: slot?.id ?? 'slot-' + Date.now(),
      name: name.trim(), serviceId: parent.id, day: parent.day, time: formatted,
      printName: printName.trim() || null,
      firstOnly: weeks.length === 1 && weeks[0] === 1,
      repeatMode: 'weekday', weeksOfMonth: included, dayOfMonth: 1,
      color: slot?.color ?? teams.find(team => team.id === teamId)?.color ?? '#688573',
      teamId, staffing: { mode, count: Math.max(1, count || 1) },
      ...(editDuration && { durationMinutes: duration }),
      ...(linkEnabled ? { assignmentLink: { mode: linkMode, sourceSegmentIds: sourceIds } }
        : slot?.assignmentLink ? { assignmentLink: null } : {}),
    });
  }

  return <>
    <div className="modal-icon lavender"><Icon name="people" /></div>
    <div className="panel-kicker">RECURRING SCHEDULES</div>
    <h2 id={headingId}>{slot ? 'Edit recurring segment' : 'New recurring segment'}</h2>
    <p className="modal-intro">Choose when this segment recurs, then set the usual number of people or assign everyone who opted in.</p>
    <form onSubmit={submit} className="modal-form">
      <label>Service<select {...invalid('service')} required value={parentId} onChange={event => {
        setParentId(event.target.value);
        setWeeks(serviceWeeks(services.find(service => service.id === event.target.value)));
      }}>
        {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
      </select></label>
      <label>Segment name<input {...invalid('name')} required pattern=".*\S.*" maxLength={100} autoFocus data-initial-focus placeholder="e.g. Congregational singing" value={name}
        onChange={event => setName(event.target.value)} /></label>
      <label>Print name (optional)<input maxLength={100} value={printName} aria-describedby={printNameHintId}
        onChange={event => setPrintName(event.target.value)} /></label>
      <small className="field-hint" id={printNameHintId}>Use a shorter column heading on printed schedules.</small>
      <label>Team tag<select {...invalid('team')} required value={teamId} onChange={event => setTeamId(event.target.value)}>
        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
      <label>Segment time<input {...invalid('time')} type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
      {editDuration && <label>Duration (minutes)<input {...invalid('duration')} type="number" required min="1" max="1440"
        value={duration || ''} onChange={event => setDuration(Number(event.target.value))} /></label>}
      {parent?.repeatMode === 'weekday' ? <fieldset className="slot-fieldset" {...invalid('weeks')}>
        <legend>Include this segment on service weeks</legend>
        <div className="slot-chips flex max-w-[230px] flex-wrap gap-1">
          {parent.weeksOfMonth.map(week => <label className="check-label" key={week}>
            <input type="checkbox" checked={weeks.includes(week)} onChange={event =>
              setWeeks(event.target.checked ? [...weeks, week].sort() : weeks.filter(value => value !== week))} />
            {['1st', '2nd', '3rd', '4th', '5th'][week - 1]}
          </label>)}
        </div>
        <small className="field-hint">Uncheck weeks when this segment shouldn’t be included, such as Orchestra weeks.</small>
      </fieldset> : <div className="form-note">This segment follows the service’s monthly date.</div>}
      <label>Staffing<select value={mode} onChange={event => setMode(event.target.value === 'all' ? 'all' : 'count')}>
        <option value="count">Set a number</option><option value="all">All available people</option>
      </select></label>
      {mode === 'count' ? <label>Number of people per event<input {...invalid('count')} min="1" max={peopleCount === undefined ? undefined : Math.max(peopleCount, 1)} type="number" required
        value={count} onChange={event => setCount(Number(event.target.value))} /></label>
        : <div className="form-note">Everyone who opts into this segment and has no blackout will be assigned. Percentages won’t be used.</div>}
      {linkSources && (linkSources.length > 0 || slot?.assignmentLink) && mode === 'count' && count === 1 &&
        <fieldset className="slot-fieldset">
          <legend>Auto-assign</legend>
          <label>Linked assignment<select value={linkMode} aria-describedby={linkEnabled ? linkHintId : undefined}
            onChange={event => setLinkMode(event.target.value as typeof linkMode)}>
            <option value="none">Use normal rotation</option>
            <option value="preferred">Prefer the same person</option>
            <option value="required">Require the same person</option>
          </select></label>
          {linkEnabled && <>
            <small className="field-hint" id={linkHintId}>Gather tries sources in order and checks signup and availability for this segment. {linkMode === 'preferred'
              ? 'If no one matches, Gather uses normal rotation.' : 'If no one matches, Gather leaves a vacancy.'}</small>
            {sourceIds.map((id, index) => (
              <div className="flex flex-wrap items-end gap-2" key={index}>
                <label className="flex-1">Priority {index + 1} source<select required value={id}
                  onChange={event => setSourceIds(sourceIds.map((value, position) => position === index ? event.target.value : value))}>
                  <option value="">Choose a segment</option>
                  {linkSources.filter(item => item.id === id || !sourceIds.includes(item.id))
                    .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select></label>
                {sourceIds.length > 1 && <button type="button" className="button secondary small-button" aria-label={`Remove priority ${index + 1} source`}
                  onClick={() => setSourceIds(sourceIds.filter((_, position) => position !== index))}>Remove</button>}
              </div>
            ))}
            {sourceIds.length < linkSources.length && <button type="button" className="button secondary small-button"
              onClick={() => setSourceIds([...sourceIds, ''])}>Add fallback source</button>}
          </>}
        </fieldset>}
      {error && <p role="alert" id={errorId}>{error.message}</p>}
      <button className="button primary modal-submit" type="submit" disabled={busy || !teams.length}>{slot ? 'Save segment' : 'Create segment'} <Icon name="arrow" /></button>
    </form>
  </>;
}
