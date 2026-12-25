import { useState, type FormEvent } from 'react';
import type { Person } from '../_people/types';
import type { Staffing, Slot } from './types';
import type { Team } from '../_teams/types';
import type { EventSegment, ScheduledEvent } from '../_scheduling/types';
import { Icon } from '../_components/Icon';
import {
  dateLabel,
  toTimeInputValue,
  formatTimeInputValue,
  eventPersonIds,
  segmentTeamId,
  availableTeamMembers,
} from '../_scheduling/schedule';

function chooseOneOffAssignees(available: Person[], service: ScheduledEvent, events: ScheduledEvent[], count: number, editingId?: string) {
  // Prefer the least recently scheduled, including assignments in this service.
  const lastAssigned = new Map<string, string>();
  for (const item of events) {
    if (item.date > service.date) continue;
    const ids = item.id === service.id
      ? service.segments?.filter(other => other.id !== editingId).flatMap(other => other.personIds) ?? []
      : eventPersonIds(item);
    for (const id of ids) {
      if ((lastAssigned.get(id) ?? '') < item.date) lastAssigned.set(id, item.date);
    }
  }
  return available.map(person => person.id)
    .sort((a, b) => (lastAssigned.get(a) ?? '').localeCompare(lastAssigned.get(b) ?? ''))
    .slice(0, count);
}

function SegmentForm({ headingId, service, segment, people, teams, events, onSave, onCancel }: {
  headingId?: string;
  service: ScheduledEvent;
  segment?: EventSegment;
  people: Person[];
  teams: Team[];
  events: ScheduledEvent[];
  onSave: (segment: EventSegment) => void;
  onCancel: () => void;
}) {
  const [teamId, setTeamId] = useState(segment?.teamId ?? teams[0]?.id ?? '');
  const [mode, setMode] = useState<Staffing['mode']>(segment?.staffing.mode ?? 'count');
  const available = availableTeamMembers(people, teamId, service.date);
  const teamSize = people.filter(person => person.teams.includes(teamId)).length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title')).trim();
    const time = formatTimeInputValue(String(data.get('time')));
    if (!title || !time || !teamId) return;
    const count = Number(data.get('count')) || 1;
    let personIds = available.map(person => person.id);
    if (mode === 'count') {
      if (segment?.teamId === teamId && segment.staffing.mode === mode && segment.staffing.count === count) {
        personIds = segment.personIds;
      } else {
        personIds = chooseOneOffAssignees(available, service, events, count, segment?.id);
      }
    }
    onSave({ id: segment?.id ?? `seg-one-${Date.now()}`, title, time, teamId, staffing: { mode, count }, personIds });
  }

  return <>
    <div className="modal-icon peach"><Icon name={segment ? 'edit' : 'plus'} /></div>
    <div className="panel-kicker">{dateLabel(service.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</div>
    <h2 id={headingId}>{segment ? 'Edit segment' : 'Add segment'}</h2>
    <p className="modal-intro wrap-anywhere">{service.title} · {service.time}</p>
    <form className="modal-form" onSubmit={submit}>
      <label>Segment name<input required autoFocus data-initial-focus pattern={'.*\\S.*'} name="title" defaultValue={segment?.title} placeholder="e.g. Holiday meal setup" /></label>
      <div className="form-row">
        <label>Team<select required value={teamId} onChange={change => setTeamId(change.target.value)}>
          {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select></label>
        <label>Segment time<input required name="time" type="time" defaultValue={toTimeInputValue(segment?.time ?? service.time)} /></label>
      </div>
      <label>Staffing<select value={mode} onChange={change => setMode(change.target.value === 'all' ? 'all' : 'count')}>
        <option value="count">Set a number</option>
        <option value="all">All available people</option>
      </select></label>
      {mode === 'count' && <label>Number of people<input required name="count" type="number" min="1" max={Math.max(1, teamSize)} defaultValue={segment?.staffing.count ?? 1} /></label>}
      <div className="form-note">{available.length} available in this team on {dateLabel(service.date)}. Only available team members can be assigned.</div>
      <div className="form-row">
        <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>
        <button className="button primary" type="submit">{segment ? 'Save segment' : 'Add segment'} <Icon name="check" /></button>
      </div>
    </form>
  </>;
}

export function ServiceEditor({ headingId, event, title, segments, people, slots, teams, events, onTitleChange, onSegmentsChange, onSaveSegment, onSubmit }: {
  headingId?: string;
  event: ScheduledEvent;
  title: string;
  segments: EventSegment[];
  people: Person[];
  slots: Slot[];
  teams: Team[];
  events: ScheduledEvent[];
  onTitleChange: (value: string) => void;
  onSegmentsChange: (next: EventSegment[]) => void;
  onSaveSegment: (segment: EventSegment) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [editing, setEditing] = useState<EventSegment | 'new' | null>(null);
  if (editing) return <SegmentForm headingId={headingId}
    service={{ ...event, title, segments }} segment={editing === 'new' ? undefined : editing}
    people={people} teams={teams} events={events}
    onCancel={() => setEditing(null)}
    onSave={segment => { onSaveSegment(segment); setEditing(null); }}
  />;

  return <>
    <div className="modal-icon mint"><Icon name="calendar" /></div>
    <div className="panel-kicker">{dateLabel(event.date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}{event.oneOff && ` · ${event.time}`}</div>
    <h2 id={headingId}>{event.oneOff ? 'Edit one-off service' : 'Edit service'}</h2>
    <p className="modal-intro">{event.oneOff
      ? 'Add segments and review who’s assigned to each one.'
      : 'Add segments or update assignments for this date only.'}</p>
    <form onSubmit={onSubmit} className="modal-form">
      <label>Service name<input required pattern={'.*\\S.*'} value={title} onChange={change => onTitleChange(change.target.value)} /></label>
      <div className="flex items-center justify-between gap-2">
        <span className="panel-kicker">SEGMENTS ({segments.length})</span>
        <button type="button" className="button secondary small-button" onClick={() => setEditing('new')}><Icon name="plus" /> Add segment</button>
      </div>
      <div className="service-segments-editor grid gap-[9px]">
        {!segments.length && <div className="form-note">No segments yet. Add one now or reopen this service from Schedule later.</div>}
        {segments.map(segment => {
          const teamId = segmentTeamId(segment, slots);
          const team = teams.find(item => item.id === teamId);
          const eligible = availableTeamMembers(people, teamId ?? '', event.date)
            .filter(person => !segment.slotId || person.slots.includes(segment.slotId));
          const { mode, count } = segment.staffing;
          return <section className="service-segment-editor" key={segment.id} aria-label={segment.title}>
            <div className="service-segment-heading flex items-center gap-[11px]">
              <span className="segment-time">{segment.time}</span>
              <div className="min-w-0 flex-1 wrap-anywhere">
                <strong>{segment.title}</strong>
                <small>{team?.name ?? 'Team'} · {mode === 'all' ? 'Everyone available' : `${count} ${count === 1 ? 'person' : 'people'}`}</small>
              </div>
              {!segment.slotId && <button type="button" className="text-button" aria-label={`Edit ${segment.title}`} onClick={() => setEditing(segment)}><Icon name="edit" /> Edit</button>}
            </div>
            {mode === 'all' || !eligible.length
              ? <div className="mt-[9px] ml-[69px] text-xs leading-normal text-soft">{segment.personIds.map(id => people.find(person => person.id === id)?.name).filter(Boolean).join(' · ') || 'No eligible people'}</div>
              : <div className="mt-2.5 ml-[69px] grid grid-cols-2 gap-x-2.5 gap-y-1 compact:grid-cols-1">
                {eligible.map(person => <label className="check-label" key={person.id}>
                  <input type="checkbox" checked={segment.personIds.includes(person.id)} onChange={change => {
                    const personIds = change.target.checked ? [...segment.personIds, person.id] : segment.personIds.filter(id => id !== person.id);
                    onSegmentsChange(segments.map(item => item.id === segment.id ? { ...item, personIds } : item));
                  }} /> {person.name}
                </label>)}
              </div>}
          </section>;
        })}
      </div>
      <button className="button primary modal-submit" type="submit">Save service <Icon name="check" /></button>
    </form>
  </>;
}
