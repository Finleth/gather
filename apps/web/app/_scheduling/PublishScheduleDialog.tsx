import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { scheduleRange, schedulesList, type OccurrenceView } from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';
import { PreviewDialog } from '../_components/PreviewDialog';
import { dateLabel, monthDate } from './schedule';

export function rosterError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'STALE_ROSTER') return 'The roster changed. Reopen the service or review the range again.';
    if (error.code === 'INELIGIBLE_ASSIGNEE') return 'An assignee is inactive or no longer belongs to this team.';
    if (error.code === 'PUBLISHED_ASSIGNMENT_OVERLAP') return 'An assignee has overlapping commitments. Review the assignments before publishing.';
    if (error.code === 'INVALID_SERVICE_TIME') return 'A service or segment has an invalid or ambiguous local time.';
  }
  return message(error);
}

export function PublishScheduleDialog({ date, close, published }: {
  date: string; close: () => void; published: (count: number) => void;
}) {
  const heading = useId();
  const errorId = useId();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(() => monthDate(date, 1, 0));
  const [drafts, setDrafts] = useState<OccurrenceView[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    if (drafts) reviewHeading.current?.focus();
    else start.current?.focus();
  }, [drafts]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const range = scheduleRange.safeParse({ from, to });
    if (!range.success) { setError('Choose an inclusive date range of up to twelve months.'); return; }
    setError('');
    setBusy(true);
    try {
      if (!drafts) {
        const response = await api(`schedules?from=${from}&to=${to}&includeDrafts=true`);
        setDrafts(schedulesList.parse(response).items.filter(item => item.status === 'draft'));
      } else {
        const result = await api('schedules/publish', { ...range.data, occurrences: drafts.map(({ id, revision }) => ({ id, revision })) });
        published(result.published);
      }
    } catch (failure) {
      setError(rosterError(failure));
      if (failure instanceof ApiError && failure.code === 'STALE_ROSTER') setDrafts(undefined);
    } finally {
      setBusy(false);
    }
  }

  return <PreviewDialog headingId={heading} busy={busy} onClose={close}>
    <h2 id={heading}>Publish schedule</h2>
    <p className="modal-intro">Publish draft assignments for all teams within a date range.</p>
    <form className="grid gap-3.5" onSubmit={submit} aria-describedby={error ? errorId : undefined}>
      <fieldset className="modal-form border-0 p-0" disabled={busy || !!drafts}>
        <label>Start date<input ref={start} data-initial-focus type="date" required value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>End date<input type="date" required value={to} onChange={event => setTo(event.target.value)} /></label>
      </fieldset>
      {drafts && <section className="form-note" aria-labelledby={heading + '-review'}>
        <h3 tabIndex={-1} ref={reviewHeading} id={heading + '-review'}>Review rosters to publish</h3>
        {drafts.length ? <ul className="list-disc pl-4">{drafts.map(item => <li key={item.id}>{dateLabel(item.date)} · {item.name}</li>)}</ul>
          : <p>There are no draft rosters in this range.</p>}
      </section>}
      {error && <p id={errorId} role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {drafts && <button className="button secondary" type="button" disabled={busy} onClick={() => { setError(''); setDrafts(undefined); }}>Edit range</button>}
        <button className="button primary" type="submit" disabled={busy || drafts?.length === 0}>{drafts ? 'Publish rosters' : 'Review drafts'}</button>
      </div>
    </form>
  </PreviewDialog>;
}
