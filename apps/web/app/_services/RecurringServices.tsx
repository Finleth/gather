import { useState, useId, type FormEvent } from 'react';
import type { RecurringService, Slot, ServiceDraft } from './types';
import type { Team } from '../_teams/types';
import type { ScheduledEvent } from '../_scheduling/types';
import { Icon } from '../_components/Icon';
import { dayNames, slotRecurrenceLabel, serviceRecurrenceLabel } from '../_scheduling/schedule';

export function ServiceSetupForm({ headingId, draft, onChange, onSubmit, busy = false }: { headingId?: string; draft: ServiceDraft; onChange: (draft: ServiceDraft) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; busy?: boolean }) {
  const repeatsByWeekday = draft.repeatMode === 'weekday';
  const errorId = useId();
  const [invalidWeeks, setInvalidWeeks] = useState(false);
  const weekError = invalidWeeks && repeatsByWeekday && draft.weeksOfMonth.length === 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (repeatsByWeekday && !draft.weeksOfMonth.length) {
      setInvalidWeeks(true);
      return;
    }
    setInvalidWeeks(false);
    onSubmit(event);
  }

  return (
    <>
      <div className="modal-icon mint"><Icon name="calendar" /></div>
      <div className="panel-kicker">RECURRING SERVICES</div>
      <h2 id={headingId}>Set up a service</h2>
      <p className="modal-intro">Set when the service repeats. Each segment can have its own time, team and staffing.</p>
      <form onSubmit={submit} className="modal-form">
        <label>Service name<input required pattern=".*\S.*" maxLength={100} autoFocus data-initial-focus placeholder="e.g. Sunday evening service" value={draft.name} onChange={event => onChange({ ...draft, name: event.target.value })} /></label>
        <label>
          Repeats
          <select value={draft.repeatMode} onChange={event => onChange({ ...draft, repeatMode: event.target.value as ServiceDraft['repeatMode'] })}>
            <option value="weekday">On selected weeks of a weekday</option>
            <option value="monthly-date">On a specific day each month</option>
          </select>
        </label>
        <div className="form-row">
          {repeatsByWeekday ? (
            <label>
              Weekday
              <select value={draft.day} onChange={event => onChange({ ...draft, day: Number(event.target.value) })}>
                {dayNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            </label>
          ) : (
            <label>Day of month<input required type="number" min="1" max="31" value={draft.dayOfMonth} onChange={event => onChange({ ...draft, dayOfMonth: Number(event.target.value) })} /></label>
          )}
          <label>Time<input type="time" required value={draft.time} onChange={event => onChange({ ...draft, time: event.target.value })} /></label>
        </div>
        {repeatsByWeekday ? (
          <fieldset className="slot-fieldset" aria-invalid={weekError || undefined} aria-describedby={weekError ? errorId : undefined}>
            <legend>Weeks of the month</legend>
            <div className="slot-chips flex max-w-[230px] flex-wrap gap-1">
              {['1st', '2nd', '3rd', '4th', '5th'].map((ordinal, index) => {
                const week = index + 1;
                return (
                  <label className="check-label" key={week}>
                    <input type="checkbox" checked={draft.weeksOfMonth.includes(week)} onChange={event => onChange({ ...draft, weeksOfMonth: event.target.checked ? [...draft.weeksOfMonth, week].sort() : draft.weeksOfMonth.filter(value => value !== week) })} /> {ordinal}
                  </label>
                );
              })}
            </div>
            {weekError && <p id={errorId} role="alert">Choose at least one week for this service.</p>}
          </fieldset>
        ) : (
          <div className="form-note">A day that doesn’t occur in a month, such as the 31st, is skipped that month.</div>
        )}
        <button className="button primary modal-submit" type="submit" disabled={busy}>Save service <Icon name="check" /></button>
      </form>
    </>
  );
}

export function RecurringServiceGroup({ service, roles, teams, events, onEditService, onAddRole, onEditRole }: { service: RecurringService; roles: Slot[]; teams: Team[]; events?: ScheduledEvent[]; onEditService?: () => void; onAddRole?: () => void; onEditRole?: (slot: Slot) => void }) {
  const [expanded, setExpanded] = useState(false);
  const rolesId = useId();
  const toggleLabel = expanded ? 'Hide segments' : 'Show segments';

  return (
    <section className="panel recurring-service-group">
      <div className="recurring-service-heading flex items-start justify-between gap-[18px] compact:flex-col">
        <div className="min-w-0">
          <div className="panel-kicker">SERVICE · {serviceRecurrenceLabel(service).toUpperCase()}</div>
          <div className="flex items-center gap-0.5">
            <h2 className="wrap-anywhere">{service.name}</h2>
            <button
              type="button"
              className="service-roles-toggle"
              aria-expanded={expanded}
              aria-controls={rolesId}
              aria-label={`${toggleLabel} for ${service.name}`}
              onClick={() => setExpanded(current => !current)}
            >
              <Icon name="chevron" />
            </button>
          </div>
          <p>{service.repeatMode === 'monthly-date' ? `Day ${service.dayOfMonth} of each month` : dayNames[service.day]} · {service.time} · {roles.length} {roles.length === 1 ? 'segment' : 'segments'}</p>
        </div>
        {onEditService && onAddRole && <div className="heading-actions flex gap-2 compact:w-full">
          <button className="button secondary small-button" aria-label={`Edit service: ${service.name}`} onClick={onEditService}><Icon name="edit" /> Edit service</button>
          <button className="button primary small-button" aria-label={`Add segment: ${service.name}`} onClick={onAddRole}><Icon name="plus" /> Add segment</button>
        </div>}
      </div>
      <div id={rolesId} className="mt-4" hidden={!expanded}>
        {expanded && (roles.length ? (
          <ol className="m-0 list-none border-t border-line p-0" role="list" aria-label={`${service.name} segments`}>
            {roles.map(slot => {
              const teamName = teams.find(team => team.id === slot.teamId)?.name.replace(/ team$/i, '') ?? 'Team';
              const staffingLabel = slot.staffing.mode === 'all'
                ? 'All available people'
                : `${slot.staffing.count} ${slot.staffing.count === 1 ? 'person' : 'people'} per event`;
              const upcomingCount = events?.filter(event => event.segments?.some(segment => segment.slotId === slot.id)).length;
              return (
                <li className="service-role-row" key={slot.id}>
                  <span className="service-role-time">{slot.time}</span>
                  <div className="service-role-details">
                    <h3>{slot.name}</h3>
                    <p>{teamName} · {slotRecurrenceLabel(slot, service)}</p>
                  </div>
                  <p className="service-role-staffing">
                    <span>{staffingLabel}</span>
                    {upcomingCount !== undefined && <span>{upcomingCount} upcoming</span>}
                  </p>
                  {onEditRole && <button className="row-action" aria-label={`Edit ${slot.name}`} onClick={() => onEditRole(slot)}><Icon name="edit" /></button>}
                </li>
              );
            })}
          </ol>
        ) : <div className="empty-state service-empty-state">No recurring segments in this service yet.</div>)}
      </div>
    </section>
  );
}
