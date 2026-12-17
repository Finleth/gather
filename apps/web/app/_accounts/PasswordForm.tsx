import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { PasswordField, UsernameField } from './Fields';
import { addPasswordSignIn, finishPasswordUpdate, storageError } from './preview';

type PasswordFormProps =
  | { mode: 'change' | 'setup'; firstField: RefObject<HTMLInputElement | null>; onCancel: () => void; onComplete: () => void }
  | { mode: 'recovery'; onComplete: (signedOut: boolean) => void };

export function PasswordForm(props: PasswordFormProps) {
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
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
      if (props.mode !== 'recovery' && event.key === 'Escape') props.onCancel();
    }}>
    {props.mode !== 'recovery' && <>
      <p className="password-note">Use sample passwords only. This preview doesn’t verify or store them.</p>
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
        : 'You’ll stay signed in here. Other tabs will need to sign in again.'}</p>
      <div className="settings-actions">
        <button type="button" className="settings-button" onClick={props.onCancel}>Cancel</button>
        <button className="settings-button settings-save">Save password</button>
      </div>
    </> : <button className="auth-action">Reset password</button>}
  </form>;
}
