import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { approvalList, invitation } from '@gather/shared';
import { ApprovalList } from '../_workspace/ApprovalQueue';
import { Icon } from '../_components/Icon';
import { api, ApiError, message } from './api';

export function Invitation({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else element.open = true;
    return () => element.close?.();
  }, []);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function create() {
    setBusy(true);
    setFeedback('');
    try {
      const { inviteToken } = invitation.parse(await api('admin/registration-link/rotate', {}));
      setLink(window.location.origin + '/join#invite=' + inviteToken);
    } catch (error) {
      setFeedback(message(error));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setFeedback('Link copied.');
    } catch {
      setFeedback('Select the invitation link and copy it manually.');
    }
  }

  return <dialog ref={dialog} className="modal-card invitation" aria-labelledby="invite-heading"
    onCancel={onClose}>
    <button className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
    <div className="modal-icon mint"><Icon name="people" /></div>
    <h2 id="invite-heading">Invite someone</h2>
    {link ? <>
      <p className="modal-intro">Copy this link before closing. You can share it with multiple people.</p>
      <div className="modal-form">
        <label>Invitation link<input readOnly value={link} onFocus={event => event.target.select()} /></label>
        <button className="button primary modal-submit" onClick={copy}>Copy link</button>
        <button className="button secondary" onClick={() => { setLink(''); setFeedback(''); }}>Replace link</button>
      </div>
    </> : <>
      <p className="modal-intro">Anyone with this link can request access. Creating a new link disables the previous one.</p>
      <button className="button primary modal-submit" disabled={busy} onClick={create}>Create invitation link</button>
    </>}
    {feedback && <p role="status">{feedback}</p>}
  </dialog>;
}

export function useApprovals(userId: string, tab: 'pending' | 'declined', enabled: boolean) {
  return useQuery({
    queryKey: ['approvals', userId, tab], enabled,
    queryFn: async () => approvalList.parse(await api('admin/approvals?status=' + tab)).items,
    refetchInterval: 10000,
  });
}

export function AdminTools({ userId, onInvite, pending }: {
  userId: string; onInvite: () => void; pending: ReturnType<typeof useApprovals>;
}) {
  const [tab, setTab] = useState<'pending' | 'declined'>('pending');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const client = useQueryClient();
  const declined = useApprovals(userId, 'declined', tab === 'declined');
  const queue = tab === 'pending' ? pending : declined;
  async function decide(id: string, action: 'approve' | 'decline') {
    setBusy(true);
    setFeedback('');
    try {
      await api('admin/approvals/' + id + '/' + action, {});
      setFeedback(action === 'approve' ? 'Account approved.' : 'Request declined.');
    } catch (error) {
      setFeedback(error instanceof ApiError && error.status === 409
        ? 'This request was already reviewed.' : message(error));
    } finally {
      await client.invalidateQueries({ queryKey: ['approvals', userId] });
      setBusy(false);
    }
  }

  return <ApprovalList rows={queue.isError ? undefined : queue.data} loading={queue.isPending} busy={busy}
    filter={tab} setFilter={value => { setTab(value); setFeedback(''); }}
    decide={(id, status) => decide(id, status === 'active' ? 'approve' : 'decline')}
    onInvite={onInvite}
    feedback={queue.isError
      ? <p role="alert">Unable to load requests. <button className="text-button" onClick={() => queue.refetch()}>Try again</button></p>
      : feedback && <p role="status">{feedback}</p>} />;
}
