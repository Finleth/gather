import { ApiError, message } from '../_accounts/api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readProfile } from '../_accounts/Fields';
import { storageError, updateAccount, type Profile } from '../_accounts/preview';
import { Icon } from '../_components/Icon';
import { SuccessToast } from '../_components/SuccessToast';

const profileFields = [
  { name: 'firstName', label: 'First name', autoComplete: 'given-name' },
  { name: 'lastName', label: 'Last name', autoComplete: 'family-name' },
  { name: 'phone', label: 'Phone', autoComplete: 'tel' },
] satisfies { name: keyof Profile; label: string; autoComplete: string }[];

export type ProfileProps = {
  account: Profile & { id: string; revision?: number };
  onSave?: (profile: Profile, expectedRevision: number) => Promise<void>;
};

export function ProfileSettings({ account, onSave, email }: ProfileProps & { email?: string }) {
  const revision = useRef(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Profile | null>(null);
  const editing = draft !== null;
  const [error, setError] = useState('');
  const [saveCount, setSaveCount] = useState(0);
  const editButton = useRef<HTMLButtonElement>(null);
  const firstName = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (editing) firstName.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      editButton.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [editing]);

  function finish() {
    restoreFocus.current = true;
    setDraft(null);
    setError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      const fields = readProfile(new FormData(event.currentTarget));
      if (onSave) {
        setBusy(true);
        await onSave(fields, revision.current);
      } else updateAccount(account.id, fields);
      finish();
      setSaveCount(count => count + 1);
    } catch (error) {
      setError(!onSave ? storageError : error instanceof ApiError && error.status === 409
        ? 'Your profile changed in another session. Reload to see the latest details.' : message(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="settings-card" aria-labelledby="profile-heading">
    {saveCount > 0 && <SuccessToast key={saveCount} text="Profile updated." />}
    <form method="post" onSubmit={save} onKeyDown={event => {
      if (editing && !busy && event.key === 'Escape') finish();
    }}>
      <div className="profile-heading">
        <h2 id="profile-heading"><Icon name="people" /> My profile</h2>
        <div className="profile-actions">
          {editing ? <>
            <button type="button" disabled={busy} className="settings-button" aria-label="Cancel" title="Cancel" onClick={finish}>
              <Icon name="close" /><span>Cancel</span>
            </button>
            <button disabled={busy} type="submit" className="settings-button settings-save" aria-label="Save changes" title="Save changes">
              <Icon name="check" /><span>Save</span>
            </button>
          </> : <button ref={editButton} type="button" className="settings-button" aria-label="Edit profile" title="Edit profile"
            onClick={() => {
              revision.current = account.revision ?? 0;
              setDraft({ firstName: account.firstName, lastName: account.lastName, phone: account.phone });
            }}>
            <Icon name="edit" /><span>Edit profile</span>
          </button>}
        </div>
      </div>
      {profileFields.map(({ name, label, autoComplete }) => (
        <div className="settings-row" key={name}>
          <label className="settings-label" htmlFor={name}>{label}</label>
          <input id={name} name={name} type={name === 'phone' ? 'tel' : 'text'}
            ref={name === 'firstName' ? firstName : undefined}
            readOnly={!editing || busy} tabIndex={editing ? 0 : -1}
            value={(draft ?? account)[name]} autoComplete={autoComplete}
            onChange={event => { if (draft) setDraft({ ...draft, [name]: event.target.value }); }}
            placeholder={name === 'phone' ? 'Not provided' : undefined}
            required={editing && name !== 'phone'} pattern={name === 'phone' ? undefined : '.*\\S.*'} />
        </div>
      ))}
      {email && <div className="settings-row"><span className="settings-label">Verified email</span><span className="settings-value wrap-anywhere">{email}</span></div>}
      {error && <p role="alert">{error} {onSave && <button type="button" className="auth-link" onClick={() => window.location.reload()}>Reload</button>}</p>}
    </form>
  </section>;
}
