import type { Person } from './types';

export function Avatar({ person, size = 'normal' }: { person?: Person; size?: 'small' | 'normal' }) {
  return <span className={`avatar ${size}`} style={{ background: person?.color ?? '#e4e9e4' }}>{person?.initials ?? '?'}</span>;
}
