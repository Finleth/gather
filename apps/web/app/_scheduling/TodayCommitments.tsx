import { useId, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { defaultSegmentDuration, servingCommitments, type ServingCommitment } from '@gather/shared';
import { api } from '../_accounts/api';
import type { Slot } from '../_services/types';
import { useMinuteClock } from '../_settings/useMinuteClock';
import type { Team } from '../_teams/types';
import { toTimeInputValue } from './schedule';
import type { ScheduledEvent } from './types';

function TodayCommitments({ items = [], now, timezone, status }: {
  items?: ServingCommitment[]; now: number; timezone?: string; status?: ReactNode;
}) {
  const heading = useId();
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone });
  const today = date.format(now);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeStyle: 'short' });
  const dateAndTime = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric',
  });
  const remaining = items.filter(item => Date.parse(item.serviceEndAt) > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  function timeLabel(instant: string) {
    const value = new Date(instant);
    return (date.format(value) === today ? time : dateAndTime).format(value);
  }

  return <section className="panel mb-[15px] compact:mb-2.5" aria-labelledby={heading}>
    <h2 id={heading}>Today’s commitments</h2>
    {status ?? (remaining.length ? <ul className="mt-2 mb-0 list-none divide-y divide-line border-t border-line p-0">
      {remaining.map(item => <li key={item.id} className="py-3 last:pb-0 grid gap-x-4 gap-y-1 grid-cols-[minmax(0,1fr)_auto] compact:grid-cols-1">
        <div className="wrap-anywhere">
          <strong className="block text-deep">{item.name}</strong>
          <span className="text-xs text-soft">{item.serviceName}{item.teamName && ` · ${item.teamName}`}</span>
        </div>
        <time className="font-semibold text-soft tabular-nums" dateTime={item.startAt}>{timeLabel(item.startAt)}</time>
      </li>)}
    </ul> : <p className="mt-2 mb-0 text-soft">No more commitments today.</p>)}
  </section>;
}

export function ServerCommitments({ userId, today, now, timezone, dateFailed, retryDate }: {
  userId: string; today?: string; now: number; timezone?: string; dateFailed: boolean; retryDate: () => void;
}) {
  const commitments = useQuery({
    queryKey: ['schedules', userId, 'commitments', today], enabled: !!today,
    queryFn: async () => servingCommitments.parse(await api(`me/commitments?date=${today}`)).items,
  });
  const status = dateFailed || commitments.isError
    ? <p className="mt-2 mb-0 text-soft" role="status">Commitments unavailable.{' '}
        <button className="text-button" onClick={dateFailed ? retryDate : () => commitments.refetch()}>Retry commitments</button>
      </p>
    : commitments.isPending ? <p className="mt-2 mb-0 text-soft" role="status">Loading commitments…</p> : undefined;
  return <TodayCommitments items={commitments.data} now={now} timezone={timezone} status={status} />;
}

export function PreviewCommitments({ userId, events, slots, teams }: {
  userId: string; events: ScheduledEvent[]; slots: Slot[]; teams: Team[];
}) {
  const now = useMinuteClock();
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const dayEnd = new Date(now).setHours(24, 0, 0, 0);
  const items = events.flatMap(event => {
    function startTime(time: string) {
      return Date.parse(`${event.date}T${toTimeInputValue(time)}:00`);
    }
    const segments = (event.segments ?? [event]).flatMap(segment => {
      const start = startTime(segment.time);
      if (!Number.isFinite(start)) return [];
      const slot = slots.find(slot => slot.id === segment.slotId);
      const end = start + (slot?.durationMinutes ?? defaultSegmentDuration) * 60_000;
      return [{ segment, start, end, teamId: segment.teamId ?? slot?.teamId }];
    });
    const serviceStart = startTime(event.time);
    const serviceEnd = Math.max(Number.isFinite(serviceStart) ? serviceStart : -Infinity, ...segments.map(item => item.end));
    return segments.filter(({ segment, start, end }) => segment.personIds.includes(userId) && start < dayEnd && end > dayStart)
      .map(({ segment, start, end, teamId }) => ({
        id: `${event.id}/${segment.id}`, name: segment.title,
        serviceName: event.title, teamName: teams.find(team => team.id === teamId)?.name ?? '',
        startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), serviceEndAt: new Date(serviceEnd).toISOString(),
      }));
  });
  return <TodayCommitments items={items} now={now} />;
}
