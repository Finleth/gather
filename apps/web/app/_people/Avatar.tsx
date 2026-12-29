import Image from 'next/image';
import { useState } from 'react';
import type { Person } from './types';

export type AvatarPerson = Pick<Person, 'color' | 'initials'> & { avatarUrl?: string };

export function Avatar({ person, size = 'normal' }: { person?: AvatarPerson; size?: 'small' | 'normal' }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const url = person?.avatarUrl;
  return <span className={`avatar ${size}`} style={{ background: person?.color ?? '#e4e9e4' }}>
    {url && url !== failedUrl
      ? <Image unoptimized src={url} className="avatar-photo" alt="" width={256} height={256} onError={() => setFailedUrl(url)} />
      : person?.initials ?? '?'}
  </span>;
}
