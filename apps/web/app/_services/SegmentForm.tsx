import { useState, type FormEvent } from 'react';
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
  onError: (message: string) => void;
};

const allWeeks = [1, 2, 3, 4, 5];

function serviceWeeks(service?: RecurringService) {
  return service?.repeatMode === 'weekday' ? service.weeksOfMonth : allWeeks;
}

export function SegmentForm({ services, teams, peopleCount, slot, serviceId, onSave, onError, busy = false }: Props) {
  const [parentId, setParentId] = useState(serviceId);
  const parent = services.find(service => service.id === parentId);
  const [name, setName] = useState(slot?.name ?? '');
  const [teamId, setTeamId] = useState(slot?.teamId ?? teams[0]?.id ?? '');
  const [time, setTime] = useState(slot ? toTimeInputValue(slot.time) : toTimeInputValue(parent?.time ?? '09:00'));
  const [weeks, setWeeks] = useState(slot?.weeksOfMonth ?? (slot?.firstOnly ? [1] : serviceWeeks(parent)));
  const [mode, setMode] = useState<Staffing['mode']>(slot?.staffing.mode ?? 'count');
  const [count, setCount] = useState(slot?.staffing.count ?? 1);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formatted = formatTimeInputValue(time);
    if (formatted === null) return onError('Choose a valid segment time.');
    if (!parent) return onError('Create or choose a recurring service first.');
    if (!name.trim() || !teams.some(team => team.id === teamId)) return onError('Enter a segment name and choose a team.');
    if (mode === 'count' && (!Number.isInteger(count) || count < 1)) return onError('Enter a positive number of people.');
    const included = parent.repeatMode === 'weekday'
      ? weeks.filter(week => parent.weeksOfMonth.includes(week)) : allWeeks;
    if (!included.length) return onError('Choose at least one week when this service occurs.');
    onSave({
      id: slot?.id ?? 'slot-' + Date.now(),
      name: name.trim(), serviceId: parent.id, day: parent.day, time: formatted,
      firstOnly: weeks.length === 1 && weeks[0] === 1,
      repeatMode: 'weekday', weeksOfMonth: included, dayOfMonth: 1,
      color: slot?.color ?? teams.find(team => team.id === teamId)?.color ?? '#688573',
      teamId, staffing: { mode, count: Math.max(1, count || 1) },
    });
  }

  return <>
    <div className="modal-icon lavender"><Icon name="people" /></div>
    <div className="panel-kicker">RECURRING SCHEDULES</div>
    <h2>{slot ? 'Edit recurring segment' : 'New recurring segment'}</h2>
    <p className="modal-intro">Choose when this segment recurs, then set the usual number of people or assign everyone who opted in.</p>
    <form onSubmit={submit} className="modal-form">
      <label>Service<select required value={parentId} onChange={event => {
        setParentId(event.target.value);
        setWeeks(serviceWeeks(services.find(service => service.id === event.target.value)));
      }}>
        {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
      </select></label>
      <label>Segment name<input required maxLength={100} autoFocus placeholder="e.g. Congregational singing" value={name}
        onChange={event => setName(event.target.value)} /></label>
      <label>Team tag<select required value={teamId} onChange={event => setTeamId(event.target.value)}>
        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
      <label>Segment time<input type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
      {parent?.repeatMode === 'weekday' ? <fieldset className="slot-fieldset">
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
      {mode === 'count' ? <label>Number of people per event<input min="1" max={peopleCount === undefined ? undefined : Math.max(peopleCount, 1)} type="number" required
        value={count} onChange={event => setCount(Number(event.target.value))} /></label>
        : <div className="form-note">Everyone who opts into this segment and has no blackout will be assigned. Percentages won’t be used.</div>}
      <button className="button primary modal-submit" type="submit" disabled={busy || !teams.length}>{slot ? 'Save segment' : 'Create segment'} <Icon name="arrow" /></button>
    </form>
  </>;
}
