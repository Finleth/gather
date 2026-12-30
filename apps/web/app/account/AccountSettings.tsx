import { ServerGoogleSettings, GoogleSettings } from './GoogleSettings';
import { PasswordSettings } from './PasswordSettings';
import type { PreviewAccount } from '../_accounts/preview';
import { Icon } from '../_components/Icon';
import { InstallCard } from '../_pwa/Install';
import { ProfileSettings, type ProfileProps } from './ProfileSettings';
import { useEffect, useState, type ReactNode } from 'react';

const sections = [
  { id: 'details', label: 'Personal details' },
  { id: 'serving', label: 'Serving preferences' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'security', label: 'Sign-in & security' },
] as const;
type AccountSection = typeof sections[number]['id'];

function sectionFromHash(notifications: boolean): AccountSection {
  const hash = window.location.hash;
  if (notifications && hash === '#notifications') return 'notifications';
  return hash === '#serving' || hash === '#segments' ? 'serving' : hash === '#security' || hash === '#password-setup' ? 'security' : 'details';
}

export function AccountSettings({ account, onSave, photo, serving, access, notifications }: ProfileProps & {
  photo?: ReactNode;
  serving?: ReactNode;
  access?: ReactNode;
  notifications?: ReactNode;
  account: PreviewAccount | (ProfileProps['account'] & { email: string; username?: string; googleLinked: boolean });
}) {
  const [section, setSection] = useState<AccountSection>('details');
  const [visited, setVisited] = useState<AccountSection[]>(['details']);
  const hasNotifications = Boolean(notifications);
  function show(next: AccountSection) {
    setSection(next);
    setVisited(current => current.includes(next) ? current : [...current, next]);
  }
  useEffect(() => {
    function followHash() { show(sectionFromHash(hasNotifications)); }
    followHash();
    window.addEventListener('hashchange', followHash);
    window.addEventListener('popstate', followHash);
    return () => {
      window.removeEventListener('hashchange', followHash);
      window.removeEventListener('popstate', followHash);
    };
  }, [hasNotifications]);
  return <>
    <h1>My account</h1>
    <nav className="account-sections" aria-label="Account sections">
      {sections.filter(item => item.id !== 'notifications' || notifications).map(item => <button type="button" key={item.id} aria-current={section === item.id ? 'page' : undefined}
        onClick={() => {
          if (section !== item.id) window.history.pushState(window.history.state, '', item.id === 'details' ? '/account' : '#' + item.id);
          show(item.id);
        }}>{item.label}</button>)}
    </nav>
    <div className="settings-sections">
      <div hidden={section !== 'details'} className="account-section-panel">
        {photo}
        <ProfileSettings account={account} onSave={onSave} email={account.email} />
        {access}
        <InstallCard account />
      </div>
      {visited.includes('serving') && <div hidden={section !== 'serving'}>{serving}</div>}
      {section === 'notifications' && notifications}
      {visited.includes('security') && <div hidden={section !== 'security'}><section className="settings-card" aria-labelledby="signin-heading">
        <h2 id="signin-heading"><Icon name="lock" /> Sign-in details</h2>
        {account.username && <div className="settings-row">
          <span className="settings-label">Username</span>
          <span className="settings-value">{account.username}</span>
        </div>}
        <div className="settings-row">
          <span className="settings-label">Email</span>
          <span className="settings-value">{account.email}</span>
        </div>
        <PasswordSettings hasPassword={Boolean(account.username)} />
        {'requested' in account ? <GoogleSettings account={account} /> : <ServerGoogleSettings linked={account.googleLinked} />}
      </section></div>}
    </div>
  </>;
}
