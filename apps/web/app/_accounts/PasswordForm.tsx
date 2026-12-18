import { api, ApiError, message, notifyIdentityChange } from './api';
import { serverAccounts } from './mode';
import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { PasswordField, UsernameField } from './Fields';
import { addPasswordSignIn, finishPasswordUpdate, storageError } from './preview';

type PasswordFormProps =
  | { mode: 'change' | 'setup'; firstField: RefObject<HTMLInputElement | null>; onCancel: () => void; onComplete: () => void }
  | { mode: 'recovery'; token?: string; onComplete: (signedOut: boolean) => void };

export function PasswordForm(props: PasswordFormProps) {
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (props.mode === 'change' && props.firstField.current?.value === password.current?.value) {
      setError('Choose a new password different from your current password.');
      password.current?.focus();
      return;
    }
    if (password.current?.value !== confirmation.current?.value) {
      setError('Passwords don’t match. Please try again.');
      confirmation.current?.focus();
      return;
    }
    if (serverAccounts) {
      setBusy(true);
      const newPassword = password.current?.value;
      try {
        if (props.mode === 'recovery') {
          await api('auth/reset-password', { token: props.token, newPassword });
          props.onComplete(true);
        } else {
          if (props.mode === 'setup') {
            await api('me/link-password', { username: props.firstField.current?.value.trim(), newPassword });
          } else {
            await api('me/password', { currentPassword: props.firstField.current?.value, newPassword });
          }
          props.onComplete();
          window.dispatchEvent(new Event('gather-profile-updated'));
        }
        notifyIdentityChange();
      } catch (error) {
        setBusy(false);
        if (props.mode === 'setup' && error instanceof ApiError) {
          if (error.status === 409) setError('That username is taken. Choose another one.');
          else if (error.status === 403) setError('Google verification expired. Cancel and set up your password again.');
          else setError(message(error));
        } else {
          setError(error instanceof ApiError && error.status === 400
            ? props.mode === 'recovery' ? 'This link is invalid or expired. Request a new reset link.'
              : 'Check your current password and try again.'
            : message(error));
        }
      }
      return;
    }
    try {
      if (props.mode === 'setup') {
        const problem = addPasswordSignIn(props.firstField.current?.value.trim() ?? '');
        if (problem) {
          setError(problem);
          props.firstField.current?.focus();
        } else props.onComplete();
        return;
      }
      const hadSession = finishPasswordUpdate(props.mode);
      if (props.mode === 'recovery') props.onComplete(hadSession);
      else if (hadSession) props.onComplete();
    } catch {
      setError(storageError);
    }
  }

  return <form method="post" className={props.mode === 'recovery' ? 'auth-form' : 'auth-form settings-detail'}
    onSubmit={submit} onKeyDown={event => {
      if (props.mode !== 'recovery' && !busy && event.key === 'Escape') props.onCancel();
    }}>
    {props.mode !== 'recovery' && <>
      {!serverAccounts && <p className="password-note">Use sample passwords only. This preview doesn’t verify or store them.</p>}
      {props.mode === 'setup'
        ? <UsernameField ref={props.firstField} />
        : <PasswordField label="Current password" inputRef={props.firstField} login />}
    </>}
    <PasswordField label="New password" inputRef={password} />
    {props.mode !== 'recovery' && <small>Use at least 8 characters.</small>}
    <PasswordField label={props.mode === 'recovery' ? 'Confirm password' : 'Confirm new password'} inputRef={confirmation} />
    {error && <p role="alert">{error}</p>}
    {props.mode !== 'recovery' ? <>
      <p className="password-note">{props.mode === 'setup'
        ? 'You can still sign in with Google.'
        : serverAccounts ? 'You’ll stay signed in here. Other devices will be signed out.'
        : 'You’ll stay signed in here. Other tabs will need to sign in again.'}</p>
      <div className="settings-actions">
        <button disabled={busy} type="button" className="settings-button" onClick={props.onCancel}>Cancel</button>
        <button disabled={busy} className="settings-button settings-save">Save password</button>
      </div>
    </> : <button disabled={busy} className="auth-action">Reset password</button>}
  </form>;
}
