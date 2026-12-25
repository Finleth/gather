import { EmailText } from './EmailText';
import { useId, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from '../_components/Icon';
import { Avatar } from './Avatar';
import type { Person } from './types';

const cardLayoutQuery = '(max-width: 1050px)';

export function unavailableDateCountLabel(count: number) {
  return count ? `${count} ${count === 1 ? 'date' : 'dates'}` : 'None';
}

function subscribeToLayout(onChange: () => void) {
  const media = window.matchMedia?.(cardLayoutQuery);
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

export function usePeopleCardLayout() {
  return useSyncExternalStore(subscribeToLayout, () => window.matchMedia?.(cardLayoutQuery).matches ?? false, () => false);
}

export function PeopleCard({ name, person, email, isViewer, role, status, events, teams, unavailable, onOpen, actionLabel, expanded, expandedContent }: {
  name: string;
  person: Pick<Person, 'initials' | 'color'>;
  email?: string;
  isViewer?: boolean;
  role?: 'Admin' | 'Member';
  status: 'active' | 'inactive' | 'suspended';
  events?: ReactNode;
  teams?: ReactNode;
  unavailable?: string;
  onOpen: () => void;
  actionLabel?: string;
  expanded?: boolean;
  expandedContent?: ReactNode;
}) {
  const id = useId();
  const statusLabel = { active: 'Active', inactive: 'Inactive', suspended: 'Suspended' }[status];
  const showDetails = Boolean(expanded && expandedContent);
  return <article className="person-card">
    <button type="button" className="person-card-summary" aria-label={actionLabel ?? `View profile for ${name}`} aria-expanded={expanded}
      aria-controls={showDetails ? `${id}-serving` : undefined} aria-describedby={email ? `${id}-email ${id}` : id} onClick={onOpen}>
      <span className="person-card-header">
        <Avatar person={person} />
        <span className="person-card-identity">
          <strong>{name}{isViewer && <small> (You)</small>}</strong>
          {email && <span id={`${id}-email`}><EmailText email={email} /></span>}
        </span>
        <span className={`person-card-arrow ${expanded ? 'rotate-180' : ''}`}><Icon name={isViewer ? 'settings' : expanded === undefined ? 'arrow' : 'chevron'} /></span>
      </span>
      <span id={id} className="person-card-details">
        <span className="person-card-meta">
          {role && <span className="soft-pill compact-pill">{role}</span>}
          <span className={`person-card-status ${status}`}><i />{statusLabel}</span>
        </span>
        <span className="person-card-fields">
          <span className="person-card-field"><span>Teams</span><span className="min-w-0 wrap-anywhere">{teams ?? '—'}</span></span>
          {unavailable !== undefined && <span className="person-card-field"><span>Unavailable</span><span>{unavailable}</span></span>}
          {!showDetails && <span className="person-card-field"><span>Serving</span><span className="min-w-0 wrap-anywhere">{events ?? '—'}</span></span>}
        </span>
      </span>
    </button>
    {showDetails && <div className="person-card-expanded" id={`${id}-serving`}>{expandedContent}</div>}
  </article>;
}
