import type { PreferenceSegment, SegmentPreference } from '@gather/shared';

type SegmentOption = Pick<PreferenceSegment, 'id' | 'name' | 'serviceName' | 'staffingMode'>;

export function SegmentOptions({ segments, selectedIds, frequencies, onToggle, onFrequency, disabled, minFrequency = 0, emptyMessage = 'Select a team to see available segments.' }: {
  segments: SegmentOption[];
  selectedIds: string[];
  frequencies: Record<string, number>;
  onToggle: (id: string, selected: boolean) => void;
  onFrequency: (id: string, frequency: number) => void;
  disabled?: boolean;
  minFrequency?: number;
  emptyMessage?: string;
}) {
  return <>
    <fieldset className="slot-fieldset" disabled={disabled}>
      <legend>Open to these segments</legend>
      {!segments.length && <small className="field-hint">{emptyMessage}</small>}
      {segments.map(segment => {
        const selected = selectedIds.includes(segment.id);
        const frequency = frequencies[segment.id] ?? 100;
        return <div className="segment-preference-row" key={segment.id}>
          <label className="check-label">
            <input type="checkbox" checked={selected} onChange={event => onToggle(segment.id, event.target.checked)} />
            <span className="segment-preference-copy"><span>{segment.name}</span><small>{segment.serviceName}</small></span>
          </label>
          {segment.staffingMode === 'all'
            ? <span className="segment-preference-all">All eligible people are assigned</span>
            : selected && <label className="preference-frequency">
              <span>{frequency}%</span>
              <input aria-label={`${segment.name} frequency`} type="range" min={minFrequency} max="150" step="5" value={frequency}
                onChange={event => onFrequency(segment.id, Number(event.target.value))} />
            </label>}
        </div>;
      })}
    </fieldset>
    <small className="field-hint">100% is the standard rotation. Lower values mean fewer assignments.</small>
  </>;
}

export function SegmentPreferenceFields({ segments, preferences, onChange, disabled, emptyMessage }: {
  segments: PreferenceSegment[];
  preferences: SegmentPreference[];
  onChange: (preferences: SegmentPreference[]) => void;
  disabled?: boolean;
  emptyMessage?: string;
}) {
  const selected = preferences.filter(preference => segments.some(segment => segment.id === preference.segmentId && segment.teamId === preference.teamId));
  return <SegmentOptions segments={segments} selectedIds={selected.map(preference => preference.segmentId)}
    frequencies={Object.fromEntries(selected.map(preference => [preference.segmentId, preference.frequencyPercent]))}
    disabled={disabled} minFrequency={5} emptyMessage={emptyMessage}
    onToggle={(id, checked) => {
      const segment = segments.find(segment => segment.id === id)!;
      const remaining = preferences.filter(item => item.segmentId !== id);
      onChange(checked ? [...remaining, { segmentId: id, teamId: segment.teamId, frequencyPercent: 100 }] : remaining);
    }}
    onFrequency={(id, frequencyPercent) => onChange(preferences.map(preference => preference.segmentId === id
      ? { ...preference, frequencyPercent } : preference))} />;
}
