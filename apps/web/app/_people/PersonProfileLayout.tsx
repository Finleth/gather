import { useRouter } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import { Icon } from '../_components/Icon';
import { Avatar } from './Avatar';

export function profilePath(id: string) {
  return `/people/${encodeURIComponent(id)}`;
}

export function ProfilePageHeader({ person, actions, avatar, backDisabled = false }: {
  person: { firstName: string; lastName: string; avatarUrl?: string }; actions?: ReactNode; avatar?: { initials: string; color: string }; backDisabled?: boolean;
}) {
  const router = useRouter();
  return <div className="page-heading person-profile-heading">
    <div className="flex items-center gap-3">
      <Avatar person={avatar ?? { initials: person.firstName[0] + person.lastName[0], color: '#e4e9e4', avatarUrl: person.avatarUrl }} />
      <div><h1>{person.firstName} {person.lastName}</h1></div>
    </div>
    <div className="heading-actions flex gap-2 compact:w-full">
      <button type="button" className="button secondary" disabled={backDisabled} onClick={() => router.push('/#people')}>Back</button>
      {actions}
    </div>
  </div>;
}

export function ProfileCard({ title, icon, id, className = '', children }: {
  title: string; icon: string; id?: string; className?: string; children: ReactNode;
}) {
  const heading = useId();
  return <section id={id} className={`panel person-profile-card ${className}`} aria-labelledby={heading}>
    <h2 id={heading}><Icon name={icon} /> {title}</h2>
    {children}
  </section>;
}
