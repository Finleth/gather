import { useId, useRef, useState, type FormEvent } from 'react';
import { GoogleChoices, GoogleMark } from '../_accounts/GoogleOption';
import { beginGoogle, googleEnabled } from '../_accounts/google';
import { ApiError, message } from '../_accounts/api';
import { PasswordField } from '../_accounts/Fields';
import { googleProfiles, googleTaken, linkGoogle, storageError, type GoogleProfile, type PreviewAccount } from '../_accounts/preview';

export function GoogleLinkRow({ onLink }: { onLink?: () => void }) {
  const hint = useId();
  return <div className="settings-row">
    <span className="settings-label">Google</span>
    <span className="settings-hint" id={hint}>{onLink ? 'Sign in with your Google account.' : 'Unavailable'}</span>
    <button type="button" className="settings-button" aria-describedby={hint} disabled={!onLink} onClick={onLink}>
      <GoogleMark /> Link Google
    </button>
  </div>;
}

export function GoogleSettings({ account }: { account: PreviewAccount }) {
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<GoogleProfile>();
  const [error, setError] = useState('');
  const linked = googleProfiles.find(profile => profile.id === account.googleId);

  function cancel() {
    setChoosing(false);
    setSelected(undefined);
    setError('');
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    try {
      if (!linkGoogle(account.id, selected.id)) setError(googleTaken);
    } catch {
      setError(storageError);
    }
  }

  if (linked) return <div className="settings-row">
    <span className="settings-label">Google</span>
    <span className="google-linked"><GoogleMark /> {linked.email === account.email ? 'Linked' : linked.email}</span>
  </div>;

  if (!choosing) return <GoogleLinkRow onLink={() => setChoosing(true)} />;

  return <div className="settings-detail">
    {selected ? <form method="post" className="auth-form" onSubmit={confirm}
      onKeyDown={event => { if (event.key === 'Escape') cancel(); }}>
      <p className="password-note">Link <strong>{selected.email}</strong> to <strong>{account.username}</strong> using a sample password.</p>
      <PasswordField label="Current password" login />
      {error && <p role="alert">{error}</p>}
      <div className="settings-actions">
        <button type="button" className="settings-button" onClick={cancel}>Cancel</button>
        <button className="settings-button settings-save">Confirm link</button>
      </div>
    </form> : <GoogleChoices onChoose={setSelected} onCancel={cancel} />}
  </div>;
}

export function ServerGoogleSettings({ linked }: { linked: boolean }) {
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const password = useRef<HTMLInputElement>(null);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await beginGoogle({ intent: 'link', currentPassword: password.current?.value ?? '' });
    } catch (error) {
      setBusy(false);
      setError(error instanceof ApiError && error.status === 400 ? 'Check your current password and try again.' : message(error));
    }
  }

  if (linked) return <div className="settings-row">
    <span className="settings-label">Google</span>
    <span className="google-linked"><GoogleMark /> Linked</span>
  </div>;
  if (!opening) return <GoogleLinkRow onLink={googleEnabled ? () => setOpening(true) : undefined} />;
  return <form method="post" className="auth-form settings-detail" onSubmit={confirm} onKeyDown={event => {
    if (event.key === 'Escape' && !busy) { setOpening(false); setError(''); }
  }}>
    <p className="password-note">Confirm your current password, then choose the Google account to link.</p>
    <PasswordField label="Current password" inputRef={password} login />
    {error && <p role="alert">{error}</p>}
    <div className="settings-actions">
      <button type="button" className="settings-button" disabled={busy} onClick={() => { setOpening(false); setError(''); }}>Cancel</button>
      <button className="settings-button settings-save" disabled={busy}><GoogleMark /> Continue with Google</button>
    </div>
  </form>;
}
