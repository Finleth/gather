import { useEffect, useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { schedulesList } from '@gather/shared';
import { api } from '../_accounts/api';
import { useModal } from '../_components/useModal';
import { monthDate } from './schedule';
import { printableServices, printRangeError, type PrintService } from './printSchedule';

function SchedulePdf({ services, from, to, today, onClose }: {
  services: PrintService[]; from: string; to: string; today: string; onClose: () => void;
}) {
  const [result, setResult] = useState<{ services: PrintService[]; today: string; url: string; pageCount: number }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = result?.services === services && result.today === today ? result : undefined;

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    async function prepare() {
      try {
        const { generateSchedulePdf } = await import('./generateSchedulePdf');
        if (!active) return;
        const { bytes, pageCount } = await generateSchedulePdf(services, from, to, today);
        if (!active) return;
        url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
        setResult({ services, today, url, pageCount });
      } catch {
        if (active) setFailed(true);
      }
    }
    void prepare();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [services, from, to, today, attempt]);

  return <>
    {current ? <>
      <p role="status" className="print-schedule-status">
        {current.pageCount} {current.pageCount === 1 ? 'page' : 'pages'} · Letter landscape
      </p>
      <iframe className="print-schedule-preview" title="Schedule PDF preview" src={current.url} />
    </> : failed ? <p role="alert">Unable to generate the PDF. <button className="text-button" type="button" onClick={() => {
      setFailed(false);
      setAttempt(attempt + 1);
    }}>Try again</button></p> : <p role="status">Preparing schedule PDF…</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="button secondary" onClick={onClose}>Close</button>
      {current && <>
        <a className="button secondary" href={current.url} target="_blank" rel="noopener">Open PDF to print</a>
        <a className="button primary" href={current.url} download={`Serving-schedule-${from}-to-${to}.pdf`}>Download PDF</a>
      </>}
    </div>
  </>;
}

export function PrintScheduleDialog({ viewerId, month, today, onClose }: {
  viewerId: string; month: string; today: string; onClose: () => void;
}) {
  const heading = useId();
  const dialog = useModal(onClose);
  const [from, setFrom] = useState(month);
  const [to, setTo] = useState(() => monthDate(month, 3, 0));
  const [highlightMine, setHighlightMine] = useState(true);
  const error = printRangeError(from, to);
  const schedule = useQuery({
    queryKey: ['schedules', viewerId, 'print', from, to],
    enabled: !error,
    queryFn: async () => schedulesList.parse(await api(`schedules?from=${from}&to=${to}&includeDrafts=false`)).items,
  });
  const services = useMemo(() => printableServices(schedule.data ?? [], highlightMine ? viewerId : undefined),
    [schedule.data, highlightMine, viewerId]);
  const ready = !error && schedule.isSuccess && services.length > 0;

  function selectMonths(count: number) {
    setFrom(month);
    setTo(monthDate(month, count, 0));
  }

  return <dialog {...dialog} className="modal-card print-schedule-dialog" aria-labelledby={heading}>
    <h2 id={heading}>Print schedule</h2>
    <div className="modal-form">
      <div className="print-schedule-controls">
        <label>Start date<input data-initial-focus type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>End date<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="button secondary small-button" type="button" onClick={() => selectMonths(1)}>One month</button>
        <button className="button secondary small-button" type="button" onClick={() => selectMonths(3)}>Three months</button>
        <label className="check-label">
          <input type="checkbox" checked={highlightMine} onChange={event => setHighlightMine(event.target.checked)} />
          Highlight my assignments
        </label>
      </div>
      {ready ? <SchedulePdf key={from + '/' + to} services={services} from={from} to={to} today={today} onClose={onClose} /> : <>
        {error ? <p role="alert">{error}</p>
          : schedule.isError ? <p role="alert">Unable to load the published schedule. <button className="text-button" type="button" onClick={() => void schedule.refetch()}>Try again</button></p>
            : schedule.isPending ? <p role="status">Loading published schedule…</p>
              : <p role="status">No published assignments or vacancies in this date range.</p>}
        <div className="flex justify-end">
          <button type="button" className="button secondary" onClick={onClose}>Close</button>
        </div>
      </>}
    </div>
  </dialog>;
}
