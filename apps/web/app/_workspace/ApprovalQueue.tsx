import { useState } from 'react';
import { Icon } from '../_components/Icon';
import { storageError, updateAccount, type PreviewAccount } from '../_accounts/preview';

export function ApprovalQueue({ accounts, onInvite, notify }: {
  accounts: PreviewAccount[]; onInvite: () => void; notify: (message: string) => void;
}) {
  const [filter, setFilter] = useState<'pending' | 'declined'>('pending');
  const [error, setError] = useState('');
  const rows = accounts.filter(account => account.status === filter);

  function decide(id: string, status: 'declined' | 'active') {
    try {
      updateAccount(id, { status });
      setError('');
      notify(status === 'active' ? 'Account approved.' : 'Request moved to Declined.');
    } catch {
      setError(storageError);
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow">ADMIN</div>
        <h1>Account approvals</h1>
        <p>Review requests from people who have verified their email.</p>
      </div>
      <button className="button primary" onClick={onInvite}><Icon name="plus" /> Invite someone</button>
    </div>
    <section className="panel approvals-panel">
      <div className="directory-toolbar">
        <div className="flex gap-2">
          {(['pending', 'declined'] as const).map(tab => (
            <button key={tab} aria-pressed={filter === tab} onClick={() => setFilter(tab)}
              className={`button ${filter === tab ? 'primary' : 'secondary'}`}>
              {tab === 'pending' ? 'Pending' : 'Declined'}
            </button>
          ))}
        </div>
        <strong>{rows.length} {rows.length === 1 ? 'request' : 'requests'}</strong>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map(account => {
        const name = `${account.firstName} ${account.lastName}`.trim();
        return <div className="approval-row" key={account.id}>
          <span className="avatar approval-avatar">{account.firstName[0]}{account.lastName[0]}</span>
          <span className="member-copy flex min-w-0 flex-1 flex-col gap-1">
            <strong>{name}</strong>
            <small>{account.email} · Requested {account.requested.toLowerCase()}</small>
          </span>
          {filter === 'pending' && <button className="button secondary small-button" aria-label={`Decline ${name}`}
            onClick={() => decide(account.id, 'declined')}>Decline</button>}
          <button className="button primary small-button" aria-label={`Approve ${name}`}
            onClick={() => decide(account.id, 'active')}><Icon name="check" /> Approve</button>
        </div>;
      })}
      {!rows.length && <p className="empty-state">{filter === 'pending' ? 'You’re all caught up. New requests will appear here.' : 'No declined requests.'}</p>}
    </section>
    <div className="approval-info"><span>i</span><p>Approved members start with no teams. You can reconsider declined requests at any time.</p></div>
  </>;
}
