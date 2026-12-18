import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../_components/Icon';

type AccountProps = {
  account: { firstName: string; lastName: string };
  current: boolean;
};

function initials({ firstName, lastName }: AccountProps['account']) {
  return (firstName[0] + (lastName[0] ?? '')).toUpperCase();
}

export function WorkspaceAccountLink({ account, current }: AccountProps) {
  return <Link
    href="/account"
    aria-current={current ? 'page' : undefined}
    className="account-button no-underline text-ink"
    aria-label={`${account.firstName} ${account.lastName} account settings`}
    title="Account settings"
  >
    <span className="user-avatar">{initials(account)}</span>
    <span><strong>{account.firstName} {account.lastName}</strong><small>Account settings</small></span>
  </Link>;
}

export function AccountMenu({ account, current, onSignOut }: AccountProps & { onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="relative" ref={root} onKeyDown={event => {
    if (open && event.key === 'Escape') close();
  }}>
    <button ref={trigger} type="button" className="account-toggle" aria-label="Account menu"
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
      <span className="top-avatar">{initials(account)}</span>
      <Icon name="chevron" />
    </button>
    {open && <div id={id} className="account-dropdown">
      <Link href="/account" aria-current={current ? 'page' : undefined} onClick={close}>
        <Icon name="profile" /> Account settings
      </Link>
      <button type="button" onClick={() => { close(); onSignOut(); }}>
        <Icon name="signout" /> Sign out
      </button>
    </div>}
  </div>;
}
