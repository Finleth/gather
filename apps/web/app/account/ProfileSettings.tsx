import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readProfile } from '../_accounts/Fields';
import { storageError, updateAccount, type PreviewAccount, type Profile } from '../_accounts/preview';
import { Icon } from '../_components/Icon';

const profileFields = [
  { name: 'firstName', label: 'First name', autoComplete: 'given-name' },
  { name: 'lastName', label: 'Last name', autoComplete: 'family-name' },
  { name: 'phone', label: 'Phone', autoComplete: 'tel' },
] satisfies { name: keyof Profile; label: string; autoComplete: string }[];

export function ProfileSettings({ account }: { account: PreviewAccount }) {
  const [draft, setDraft] = useState<Profile | null>(null);
  const editing = draft !== null;
  const [error, setError] = useState('');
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

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      updateAccount(account.id, readProfile(new FormData(event.currentTarget)));
      finish();
    } catch {
      setError(storageError);
    }
  }

  return <section aria-labelledby="profile-heading">
    <form method="post" onSubmit={save} onKeyDown={event => {
      if (editing && event.key === 'Escape') finish();
    }}>
      <div className="profile-heading">
        <h2 id="profile-heading"><Icon name="people" /> My profile</h2>
        <div className="profile-actions">
          {editing ? <>
            <button type="button" aria-label="Cancel" title="Cancel" onClick={finish}>
              <Icon name="close" />
            </button>
            <button type="submit" aria-label="Save changes" title="Save changes">
              <Icon name="check" />
            </button>
          </> : <button ref={editButton} type="button" aria-label="Edit profile" title="Edit profile"
            onClick={() => setDraft({ firstName: account.firstName, lastName: account.lastName, phone: account.phone })}>
            <Icon name="edit" />
          </button>}
        </div>
      </div>
      {profileFields.map(({ name, label, autoComplete }) => (
        <div className="settings-row" key={name}>
          <label className="settings-label" htmlFor={name}>{label}</label>
          <input id={name} name={name} type={name === 'phone' ? 'tel' : 'text'}
            ref={name === 'firstName' ? firstName : undefined}
            readOnly={!editing} tabIndex={editing ? 0 : -1}
            value={(draft ?? account)[name]} autoComplete={autoComplete}
            onChange={event => { if (draft) setDraft({ ...draft, [name]: event.target.value }); }}
            placeholder={name === 'phone' ? 'Not provided' : undefined}
            required={editing && name !== 'phone'} pattern={name === 'phone' ? undefined : '.*\\S.*'} />
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </form>
  </section>;
}
