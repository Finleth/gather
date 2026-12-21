import Link from 'next/link';
import { useEffect, useRef } from 'react';
import type { ActiveAccount, DirectoryPerson } from '@gather/shared';
import { Avatar } from './Avatar';

export function MemberProfileDialog({ person, viewer, onClose }: {
  person: Pick<DirectoryPerson, 'id' | 'firstName' | 'lastName' | 'isAdmin'>; viewer: ActiveAccount; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ownProfile = person.id === viewer.id;

  useEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);

  return <dialog ref={dialog} className="modal-card account-access-dialog" aria-labelledby="member-profile-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="modal-icon mint"><Avatar person={{ initials: person.firstName[0] + person.lastName[0], color: '#e4e9e4' }} /></div>
    <h2 id="member-profile-title">Profile for {person.firstName} {person.lastName}</h2>
    <dl className="grid gap-3 text-xs text-soft mt-4">
      <div><dt>Role</dt><dd className="m-0 mt-1 font-semibold text-deep">{person.isAdmin ? 'Admin' : 'Member'}</dd></div>
      <div><dt>Status</dt><dd className="m-0 mt-1 people-status-active"><i /> Active</dd></div>
      {ownProfile && <>
        <div><dt>Email</dt><dd className="m-0 mt-1 wrap-anywhere text-deep">{viewer.email}</dd></div>
        <div><dt>Phone</dt><dd className="m-0 mt-1 wrap-anywhere text-deep">{viewer.phone || 'Not provided'}</dd></div>
      </>}
    </dl>
    <div className="flex justify-end gap-2 mt-5">
      <button type="button" className="button secondary" onClick={onClose}>Close</button>
      {ownProfile && <Link href="/account" className="button primary no-underline">Account settings</Link>}
    </div>
  </dialog>;
}
