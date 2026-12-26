import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  generationMode, scheduleGenerationPreview, scheduleGenerationSaved, scheduleRange, scheduleRangeError, unavailableDate,
  type ScheduleGeneration, type ScheduleGenerationPreview, type ScheduleGenerationSaved,
} from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { PreviewDialog } from '../_components/PreviewDialog';
import { dateLabel, monthDate } from './schedule';

export function GenerateScheduleDialog({ today, onClose, onSaved }: {
  today: string; onClose: () => void; onSaved: (result: ScheduleGenerationSaved) => void;
}) {
  const heading = useId();
  const errorId = useId();
  const startInput = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(() => monthDate(today, 2, 0));
  const [mode, setMode] = useState<ScheduleGeneration['mode']>('fill');
  const [error, setError] = useState('');
  const [rangeError, setRangeError] = useState(false);
  const [review, setReview] = useState<ScheduleGenerationPreview>();
  const [busy, setBusy] = useState(false);
  const requestInFlight = useRef(false);

  useLayoutEffect(() => {
    if (review) reviewHeading.current?.focus();
    else startInput.current?.focus();
  }, [review]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current) return;
    const parsed = scheduleRange.safeParse({ from, to });
    if (!parsed.success) {
      setRangeError(true);
      setError(unavailableDate.safeParse(from).success && unavailableDate.safeParse(to).success
        ? scheduleRangeError({ from, to }) ?? 'Choose valid start and end dates.'
        : 'Choose valid start and end dates.');
      return;
    }
    requestInFlight.current = true;
    setBusy(true);
    setError('');
    setRangeError(false);
    const input = { ...parsed.data, mode };
    try {
      if (review) {
        if (!review.previewToken) return;
        const response = await api('schedules/generate',
          { ...input, previewOnly: false, previewToken: review.previewToken }, undefined, review.idempotencyKey);
        onSaved(scheduleGenerationSaved.parse(response));
      } else {
        const response = await api('schedules/generate', { ...input, previewOnly: true });
        setReview(scheduleGenerationPreview.parse(response));
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'STALE_PREVIEW') {
        setReview(undefined);
        setError('The schedule changed. Preview the range again before saving.');
      } else setError(message(failure));
    } finally {
      setBusy(false);
      requestInFlight.current = false;
    }
  }

  function editRange() {
    setReview(undefined);
    setError('');
  }

  const invalid = { 'aria-invalid': rangeError || undefined, 'aria-describedby': rangeError ? errorId : undefined };
  return <PreviewDialog busy={busy} headingId={heading} onClose={onClose}>
    <div className="modal-icon mint"><Icon name="calendar" /></div>
    <h2 id={heading}>Auto-assign</h2>
    <p className="modal-intro">Choose a date range to draft assignments across all teams.</p>
    <form className="grid gap-3.5" onSubmit={submit}>
      <fieldset disabled={busy || !!review} className="modal-form border-0 p-0 min-w-0">
        <label>Start date<input {...invalid} ref={startInput} type="date" required data-initial-focus value={from}
          onChange={event => { setFrom(event.target.value); setError(''); setRangeError(false); }} /></label>
        <label>End date<input {...invalid} type="date" required value={to}
          onChange={event => { setTo(event.target.value); setError(''); setRangeError(false); }} /></label>
        <label>Generation mode<select value={mode} onChange={event => setMode(generationMode.parse(event.target.value))}>
          <option value="fill">Fill vacancies</option>
          <option value="regenerate">Regenerate</option>
          <option value="reset">Start over</option>
        </select></label>
      </fieldset>
      {mode === 'reset' && <p className="form-note">Start over replaces all assignments on drafts in this range, including manual assignments.</p>}
      {review && <section aria-labelledby={heading + '-review'} className="form-note">
        <h3 id={heading + '-review'} ref={reviewHeading} tabIndex={-1}>Review draft changes</h3>
        <p>{review.wouldCreate} new draft rosters · {review.wouldUpdate} draft rosters to update</p>
        {review.skippedPublished > 0 && <p>{review.skippedPublished} published {review.skippedPublished === 1 ? 'service' : 'services'} skipped.</p>}
        {review.skippedExceptions > 0 && <p>{review.skippedExceptions} moved or canceled {review.skippedExceptions === 1 ? 'service' : 'services'} skipped.</p>}
        {!!review.conflicts.length && <>
          <p>Resolve these local times in Services before saving.</p>
          <ul className="list-disc pl-4">
            {review.conflicts.map((conflict, index) => <li key={index}>
              {conflict.occurrenceName}{conflict.segmentName && ' · ' + conflict.segmentName} · {dateLabel(conflict.date)} at {conflict.time} ({conflict.timezone}) · {conflict.reason === 'ambiguous' ? 'Repeated time' : 'Time does not exist'}
            </li>)}
          </ul>
        </>}
        {!!review.shortages.length && <ul className="list-disc pl-4" aria-label="Staffing shortages">
          {review.shortages.map((shortage, index) => <li key={index}>
            {dateLabel(shortage.date)} · {shortage.occurrenceName} · {shortage.segmentName} · {shortage.remaining} needed
          </li>)}
        </ul>}
      </section>}
      {error && <p role="alert" id={errorId}>{error}</p>}
      <p role="status" className="sr-only">{busy ? (review ? 'Saving drafts…' : 'Preparing preview…') : ''}</p>
      {review ? <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="button secondary" disabled={busy} onClick={editRange}>Edit range</button>
        <button type="submit" className="button primary" disabled={busy || !review.previewToken}>Save drafts</button>
      </div> : <button type="submit" className="button primary modal-submit" disabled={busy}>Preview assignments <Icon name="arrow" /></button>}
    </form>
  </PreviewDialog>;
}
