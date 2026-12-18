import { serverAccounts } from '../_accounts/mode';
import { beginGoogle, googleEnabled } from '../_accounts/google';
import { message } from '../_accounts/api';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PasswordForm } from '../_accounts/PasswordForm';

export function PasswordSettings({ hasPassword }: { hasPassword: boolean }) {
  const [state, setState] = useState<'closed' | 'open' | 'cancelled' | 'saved' | 'added'>('closed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const rowHeight = useRef(0);

  async function open() {
    if (serverAccounts && !hasPassword) {
      setBusy(true);
      setError('');
      try {
        await beginGoogle({ intent: 'password' });
      } catch (error) {
        setBusy(false);
        setError(message(error));
      }
      return;
    }
    rowHeight.current = panel.current!.getBoundingClientRect().height;
    setState('open');
  }

  useEffect(() => {
    if (serverAccounts && !hasPassword && window.location.hash === '#password-setup') {
      window.history.replaceState(window.history.state, '', window.location.pathname);
      rowHeight.current = panel.current?.getBoundingClientRect().height ?? 0;
      setState('open');
    }
  }, [hasPassword]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (state !== 'open' || !element) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    firstField.current?.focus({ preventScroll: true });
    firstField.current?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
    if (reduced) return;

    const animation = element.animate?.([
      { height: `${rowHeight.current}px`, opacity: 0, overflow: 'clip' },
      { height: `${element.getBoundingClientRect().height}px`, opacity: 1, overflow: 'clip' },
    ], { duration: 280, easing: 'ease-out' });
    return () => animation?.cancel();
  }, [state]);

  if (state === 'open') {
    return <div ref={panel}>
      <PasswordForm mode={hasPassword ? 'change' : 'setup'} firstField={firstField}
        onCancel={() => setState('cancelled')} onComplete={() => setState(hasPassword ? 'saved' : 'added')} />
    </div>;
  }

  let hint = hasPassword
    ? 'Changing your password signs you out of other tabs only.'
    : 'Add a username and password to sign in without Google.';
  if (state === 'saved') hint = 'Password change simulated. You’re still signed in here.';
  if (serverAccounts && hasPassword) hint = state === 'saved' ? 'Password updated. You’re still signed in here.'
    : 'Changing your password signs you out of other sessions.';
  if (state === 'added') hint = 'You can now sign in with Google or your username and password.';

  return <div ref={panel} className="settings-row">
    <span className="settings-label">Password</span>
    <span className="settings-hint" role="status">{hint}</span>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="settings-button" autoFocus={state !== 'closed'}
      disabled={busy || (serverAccounts && !hasPassword && !googleEnabled)} onClick={open}>{hasPassword ? 'Change password' : 'Set up password'}</button>
  </div>;
}
