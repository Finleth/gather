import { useQueryClient } from '@tanstack/react-query';
import { profilePhoto, type AccountStatus, type ActiveAccount } from '@gather/shared';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message, notifyIdentityChange } from '../_accounts/api';
import { Icon } from '../_components/Icon';
import { Avatar } from '../_people/Avatar';
import { ProfilePhotoCrop } from './ProfilePhotoCrop';

const sourcePhotoMaxBytes = 20 * 1024 * 1024;

export function ProfilePhotoSettings({ user }: { user: ActiveAccount }) {
  const client = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState(false);
  const [selected, setSelected] = useState<File>();
  const [result, setResult] = useState<'updated' | 'removed' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (result === 'removed') picker.current?.focus({ preventScroll: true });
  }, [result]);

  function select(file: File) {
    setResult(null);
    setError('');
    if (file.size > sourcePhotoMaxBytes) {
      setError('Choose an image up to 20 MB.');
      return;
    }
    picker.current?.focus({ preventScroll: true });
    setSelected(file);
  }

  async function save(photo?: Blob) {
    setResult(null);
    setError('');
    if (!photo) setRemoving(true);
    try {
      const form = new FormData();
      if (photo) form.append('photo', photo, 'profile-photo.png');
      const response = photo ? await api('me/avatar', form) : await api('me/avatar', undefined, 'DELETE');
      const { avatarUrl } = profilePhoto.parse(response);
      client.setQueryData<AccountStatus>(['me'], account => account?.status === 'active' && account.id === user.id
        ? { ...account, avatarUrl: avatarUrl ?? undefined } : account);
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['people'] });
      notifyIdentityChange();
      setSelected(undefined);
      setResult(photo ? 'updated' : 'removed');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 400) setError('Choose a valid JPG, PNG or WebP image.');
      else if (failure instanceof ApiError && failure.status === 413) setError('The cropped photo is too large. Choose another image.');
      else if (failure instanceof ApiError && failure.status === 503) setError('Photo storage is temporarily unavailable. Try again later.');
      else setError(message(failure));
    } finally {
      if (!photo) setRemoving(false);
    }
  }

  return <section className="settings-card" aria-labelledby="profile-photo-heading">
    <h2 id="profile-photo-heading"><Icon name="profile" /> Profile photo</h2>
    <div className="profile-photo-settings">
      <Avatar person={{ initials: user.firstName[0] + user.lastName[0], avatarUrl: user.avatarUrl, color: '#e4e9e4' }} />
      <div>
        <div className="profile-photo-actions">
          <label className="button secondary profile-photo-picker">
            {user.avatarUrl ? 'Replace photo' : 'Upload photo'}
            <input type="file" ref={picker} accept="image/jpeg,image/png,image/webp" disabled={removing}
              aria-describedby="profile-photo-hint" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) select(file);
              }} />
          </label>
          {user.avatarUrl && <button type="button" className="button secondary" disabled={removing} onClick={() => void save()}>
            {removing ? 'Removing…' : 'Remove photo'}
          </button>}
        </div>
        <p id="profile-photo-hint" className="settings-hint">JPG, PNG or WebP up to 20 MB. Visible to signed-in members.</p>
        {result && <p role="status">{result === 'updated' ? 'Profile photo updated.' : 'Profile photo removed.'}</p>}
        {error && !selected && <p role="alert" className="profile-feedback error">{error}</p>}
      </div>
    </div>
    {selected && <ProfilePhotoCrop file={selected} uploadError={error} onUpload={save} onClose={() => {
      setSelected(undefined);
      setError('');
    }} />}
  </section>;
}
