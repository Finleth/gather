import { useRef, useState } from 'react';
import { Icon } from '../_components/Icon';

export function InviteLink({ headingId }: { headingId?: string } = {}) {
  const link = new URL('/join', window.location.origin).href;
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Link copied.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus('Copy the link manually.');
    }
  }

  return (
    <>
      <div className="modal-icon mint"><Icon name="people" /></div>
      <h2 id={headingId}>Invite someone</h2>
      <p className="modal-intro">Open this link in a new tab of this browser. After email verification, the request will appear in Account approvals.</p>
      <div className="modal-form">
        <label>Invite link<input ref={input} readOnly value={link} onFocus={event => event.target.select()} /></label>
        <button className="button primary modal-submit" autoFocus data-initial-focus onClick={copyLink}>Copy link</button>
        <span role="status" className="text-center text-xs empty:hidden">{status}</span>
      </div>
    </>
  );
}
