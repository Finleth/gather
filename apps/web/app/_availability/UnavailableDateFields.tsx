import { useId, useState } from 'react';
import { Icon } from '../_components/Icon';
import { dateLabel } from '../_scheduling/schedule';
import { UnavailableDatePicker } from './UnavailableDatePicker';

const dateFormat = { month: 'short', day: 'numeric', year: 'numeric' } as const;

export function UnavailableDateFields({ dates, onChange, hasUnsavedChanges, saveLabel = 'Save preferences', disabled }: {
  dates: string[]; onChange: (dates: string[]) => void; hasUnsavedChanges: boolean; saveLabel?: string; disabled?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectionMessage, setSelectionMessage] = useState('');
  const id = useId();

  function addRange(start: string, through: string) {
    setPickerOpen(false);
    if (disabled) return;
    const cursor = new Date(`${start}T12:00:00Z`);
    const last = new Date(`${through}T12:00:00Z`);
    const days = new Set(dates);
    while (cursor <= last) {
      days.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (days.size === dates.length) {
      setSelectionMessage('These dates are already unavailable.');
      return;
    }
    onChange([...days].sort());
    const first = dateLabel(start, dateFormat);
    setSelectionMessage(start === through ? `${first} added.` : `${first} through ${dateLabel(through, dateFormat)} added.`);
  }

  return <>
    <fieldset className="person-profile-fields" disabled={disabled} aria-describedby={`${id}-save`}>
      <legend className="field-label mb-2">Unavailable dates</legend>
      <button type="button" className="button secondary add-blackout" aria-haspopup="dialog" aria-expanded={pickerOpen}
        onClick={event => { event.currentTarget.focus(); setPickerOpen(true); }}>
        <Icon name="calendar" /> Add unavailable dates
      </button>
      <div className="blackout-selection" aria-live="polite">{selectionMessage}</div>
      <p id={`${id}-save`} className="field-hint m-0" aria-live="polite" aria-atomic="true">
        {hasUnsavedChanges && <strong>Unsaved date changes. </strong>}
        Choose <strong>{saveLabel}</strong> after adding or removing dates.
      </p>
      {dates.length > 0 && <div className="blackout-list -mt-1.5 flex flex-wrap gap-[5px]">
        {dates.map(date => <button type="button" key={date} aria-label={`Remove unavailable date ${date}`}
          onClick={() => { setSelectionMessage(''); onChange(dates.filter(value => value !== date)); }}>
          {dateLabel(date, dateFormat)} <span aria-hidden="true">×</span>
        </button>)}
      </div>}
    </fieldset>
    {pickerOpen && <UnavailableDatePicker dates={dates} onClose={() => setPickerOpen(false)} onSelect={addRange} />}
  </>;
}
