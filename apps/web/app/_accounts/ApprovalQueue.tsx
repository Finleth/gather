import { EmailText } from '../_people/EmailText';
import { useState } from 'react';
import { Icon } from '../_components/Icon';
import { storageError, updateAccount, type PreviewAccount } from './preview';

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

  return <ApprovalList rows={rows} filter={filter} setFilter={setFilter} decide={decide} onInvite={onInvite}
    feedback={error && <p role="alert">{error}</p>} />;
}

type Applicant = { id: string; firstName: string; lastName: string; email: string; requested?: string };
export function ApprovalList({ rows, filter, setFilter, decide, onInvite, feedback, busy, loading }: {
  rows?: Applicant[];
  filter: 'pending' | 'declined';
  setFilter: (filter: 'pending' | 'declined') => void;
  decide: (id: string, status: 'declined' | 'active') => void;
  onInvite: () => void;
  feedback?: React.ReactNode;
  busy?: boolean;
  loading?: boolean;
}) {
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
        <strong>{!loading && rows && <>{rows.length} {rows.length === 1 ? 'request' : 'requests'}</>}</strong>
      </div>
      {feedback}
      {loading && <p className="empty-state">Loading requests…</p>}
      {rows?.map(account => {
        const name = `${account.firstName} ${account.lastName}`.trim();
        return <div className="approval-row" key={account.id}>
          <span className="avatar approval-avatar">{account.firstName[0]}{account.lastName[0]}</span>
          <span className="member-copy flex min-w-0 flex-1 compact:flex-[1_1_calc(100%-44px)] flex-col gap-1">
            <strong>{name}</strong>
            <small><EmailText email={account.email} />{account.requested && ' · Requested ' + account.requested.toLowerCase()}</small>
          </span>
          {filter === 'pending' && <button className="button secondary small-button" disabled={busy} aria-label={`Decline ${name}`}
            onClick={() => decide(account.id, 'declined')}>Decline</button>}
          <button className="button primary small-button" disabled={busy} aria-label={`Approve ${name}`}
            onClick={() => decide(account.id, 'active')}><Icon name="check" /> Approve</button>
        </div>;
      })}
      {rows?.length === 0 && <p className="empty-state">{filter === 'pending' ? 'You’re all caught up. New requests will appear here.' : 'No declined requests.'}</p>}
    </section>
    <div className="approval-info"><span>i</span><p>Approved members start with no teams. You can reconsider declined requests at any time.</p></div>
  </>;
}
