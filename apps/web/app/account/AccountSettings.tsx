import { ServerGoogleSettings, GoogleSettings } from './GoogleSettings';
import { PasswordSettings } from './PasswordSettings';
import type { PreviewAccount } from '../_accounts/preview';
import { Icon } from '../_components/Icon';
import { ProfileSettings, type ProfileProps } from './ProfileSettings';

export function AccountSettings({ account, onSave }: ProfileProps & {
  account: PreviewAccount | (ProfileProps['account'] & { email: string; username?: string; googleLinked: boolean });
}) {
  return <>
    <h1>Account settings</h1>
    <div className="settings-sections">
      <ProfileSettings account={account} onSave={onSave} />
      <section className="settings-card" aria-labelledby="signin-heading">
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
      </section>
    </div>
  </>;
}
