import { useState } from 'react';
import type { EventBadge } from '@gather/shared';

export function EventBadges({ name, events, expandable = true }: { name: string; events: EventBadge[]; expandable?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const maxVisible = 3;
  const overflow = events.length - maxVisible;
  const visibleEvents = expanded ? events : events.slice(0, maxVisible);

  if (events.length === 0) return <span className="text-xs text-soft">No segments</span>;

  return (
    <span className="person-event-badges">
      {visibleEvents.map(event => <span className="soft-pill green-pill compact-pill" key={event.id}>{event.name}</span>)}
      {overflow > 0 && (expandable ? (
        <button type="button" className="soft-pill green-pill compact-pill person-event-more" aria-expanded={expanded} onClick={() => setExpanded(current => !current)}>
          {expanded ? 'Show less' : `+${overflow}`}
          <span className="sr-only">{expanded ? ` for ${name}` : ` more serving segments for ${name}`}</span>
        </button>
      ) : <span className="soft-pill compact-pill">+{overflow} more</span>)}
    </span>
  );
}
