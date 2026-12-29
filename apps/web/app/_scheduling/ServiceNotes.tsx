import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { serviceNotesHistory, serviceNotesMaxLength, serviceNotesView, type ServiceNoteRevision } from '@gather/shared';
import { api, ApiError, message } from '../_accounts/api';

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function NoteText({ text }: { text: string }) {
  return <div className="service-note-area service-note-text">{text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
    if (index % 2 === 0) return part;
    const href = part.replace(/[.,;!?)\]]+$/, '');
    try {
      const url = new URL(href);
      if (!['https:', 'http:'].includes(url.protocol)) return part;
      return <span key={index}><a href={url.href} target="_blank" rel="noopener noreferrer">{href}</a>{part.slice(href.length)}</span>;
    } catch {
      return part;
    }
  })}</div>;
}

function Attribution({ entry }: { entry: ServiceNoteRevision }) {
  return <small className="service-note-attribution">Updated by {entry.author.firstName} {entry.author.lastName} · <time dateTime={entry.updatedAt}>
    {timestamp.format(new Date(entry.updatedAt))}
  </time></small>;
}

export function ServiceNotes({ occurrenceId, viewerId }: { occurrenceId: string; viewerId: string }) {
  const path = 'occurrences/' + occurrenceId + '/notes';
  const client = useQueryClient();
  const heading = useId();
  const field = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocus = useRef(false);
  const key = ['service-notes', viewerId, occurrenceId];
  const historyKey = ['service-note-history', viewerId, occurrenceId];
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState('');
  const [expectedRevision, setExpectedRevision] = useState(0);
  const [notify, setNotify] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const notes = useQuery({ queryKey: key, queryFn: async () => serviceNotesView.parse(await api(path)) });
  const current = notes.data?.current;
  const hasHistory = (current?.revision ?? 0) > 1;
  const history = useQuery({ queryKey: historyKey, enabled: hasHistory && showHistory,
    queryFn: async () => serviceNotesHistory.parse(await api(path + '/history')) });
  const save = useMutation({
    mutationFn: async () => serviceNotesView.parse(await api(path, { expectedRevision, text: draft, notify }, 'PATCH')),
    onSuccess: async saved => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, saved);
      void client.invalidateQueries({ queryKey: historyKey });
      void client.invalidateQueries({ queryKey: ['schedules', viewerId] });
      stopEditing();
      setNotice(saved.current?.text ? 'Service notes saved.' : 'Service notes cleared.');
    },
    onError: cause => {
      if (cause instanceof ApiError && cause.code === 'STALE_SERVICE_NOTES') {
        setStale(true);
        setError('Someone updated the notes while you were editing. Review the latest version before saving.');
      } else setError(message(cause));
    },
  });

  useEffect(() => {
    if (editing) input.current?.focus();
    else if (shouldRestoreFocus.current) {
      editButton.current?.focus();
      shouldRestoreFocus.current = false;
    }
  }, [editing]);

  function startEditing() {
    setDraft(current?.text ?? '');
    setExpectedRevision(current?.revision ?? 0);
    setNotify(true);
    setNotice('');
    setEditing(true);
  }

  function stopEditing() {
    shouldRestoreFocus.current = true;
    setError('');
    setStale(false);
    setEditing(false);
  }

  async function reviewLatest() {
    const result = await notes.refetch();
    if (result.isError) {
      setError('Unable to load the latest notes. Try again.');
      return;
    }
    setExpectedRevision(result.data?.current?.revision ?? 0);
    setStale(false);
    setError('');
    setNotice('Latest saved notes are shown above. Review them and update your draft before saving.');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!stale && !save.isPending) save.mutate();
  }

  return <section className="service-notes mb-4" aria-labelledby={heading}>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
      <h3 id={heading} className="m-0">Service notes</h3>
      <div className="flex flex-wrap gap-2">
        {notes.data && !editing && <button type="button" ref={editButton} className="text-button" onClick={startEditing}>
          {current?.text ? 'Edit notes' : 'Add notes'}
        </button>}
        {hasHistory && <button type="button" className="text-button" aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)}>
          {showHistory ? 'Hide history' : 'View history'}
        </button>}
      </div>
    </div>
    {notes.isPending ? <p role="status">Loading notes…</p>
      : notes.isError && !notes.data ? <p role="alert">Unable to load notes. <button type="button" className="text-button"
        onClick={() => notes.refetch()}>Try again</button></p>
        : current ? <div className="grid min-w-0 gap-1.5">
          {current.text ? <NoteText text={current.text} /> : <p className="mb-0 text-soft">Notes cleared.</p>}
          <Attribution entry={current} />
        </div> : !editing && <p className="mb-0 text-soft">No notes yet.</p>}
    {notice && <p className="mt-2 mb-0" role="status">{notice}</p>}
    {editing && <form className="mt-3 grid gap-3" onSubmit={submit}>
      <label htmlFor={field} className="sr-only">Service notes</label>
      <textarea id={field} ref={input} className="service-note-area" value={draft} rows={5} maxLength={serviceNotesMaxLength} disabled={save.isPending}
        onChange={event => setDraft(event.target.value)} />
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={notify} disabled={save.isPending} onChange={event => setNotify(event.target.checked)} />
        Notify assigned people
      </label>
      {error && <p role="alert" className="mb-0">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="button primary small-button" disabled={save.isPending || stale} type="submit">
          {save.isPending ? 'Saving…' : 'Save notes'}
        </button>
        {stale && <button type="button" className="button secondary small-button" disabled={notes.isFetching}
          onClick={() => void reviewLatest()}>Review latest</button>}
        <button type="button" className="button secondary small-button" disabled={save.isPending} onClick={stopEditing}>Cancel</button>
      </div>
    </form>}
    {hasHistory && showHistory && <div className="mt-3 border-t border-line pt-3">
      <h4>Note history</h4>
      {history.isPending ? <p role="status">Loading history…</p>
        : history.isError ? <p role="alert">Unable to load history. <button type="button" className="text-button"
          onClick={() => history.refetch()}>Try again</button></p>
          : <ol className="m-0 grid list-none gap-2 p-0" aria-label="Note history" role="list">
            {history.data.items.map(entry => <li key={entry.revision} className="grid min-w-0 gap-1.5 border-b border-line pb-2">
              <Attribution entry={entry} />
              {entry.text ? <NoteText text={entry.text} /> : <div>Notes cleared.</div>}
            </li>)}
          </ol>}
    </div>}
  </section>;
}
