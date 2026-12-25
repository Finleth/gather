import Link from 'next/link';
import type { ReactNode } from 'react';
import { SkipLink } from '../_components/SkipLink';
import { PageTitle } from '../_components/PageTitle';
import { Icon } from '../_components/Icon';
import { AccountMenu, WorkspaceAccountLink } from './WorkspaceAccountLink';

const workspaceNavigation = [
  { section: 'Overview', icon: 'overview' },
  { section: 'Schedule', icon: 'calendar' },
  { section: 'Teams', icon: 'teams' },
  { section: 'People', icon: 'people' },
  { section: 'Services', icon: 'services' },
] as const;

export type Section = typeof workspaceNavigation[number]['section'] | 'Approvals';

export function sectionFromHash(hash: string, admin: boolean): Section {
  if (admin && hash === '#approvals') return 'Approvals';
  const section = workspaceNavigation.find(item => '#' + item.section.toLowerCase() === hash)?.section;
  if (!section || (!admin && section === 'Services')) return 'Overview';
  return section;
}

type ShellProps = {
  viewer: { firstName: string; lastName: string };
  section: Section | 'Account';
  title?: string;
  navigate: (section: Section) => void;
  onSignOut: () => void;
  admin: boolean;
  pending?: number;
  upcoming?: number;
  toolbar: ReactNode;
  help?: ReactNode;
  children: ReactNode;
};

export function WorkspaceShell({ viewer, section, title, navigate, onSignOut, admin, pending, upcoming, toolbar, help, children }: ShellProps) {
  const atAccount = section === 'Account';
  const items = workspaceNavigation.filter(item => admin || item.section !== 'Services');
  function select(next: Section) {
    navigate(next);
    document.scrollingElement?.scrollTo(0, 0);
  }

  return <div className="workspace flex min-h-screen">
    <PageTitle title={title ?? (atAccount ? 'My account' : section === 'Approvals' ? 'Account approvals' : section)} />
    <SkipLink />
    <aside className="sidebar">
      <Link className="brand" aria-label="Gather home" href="/" onClick={event => { event.preventDefault(); select('Overview'); }}>
        <span className="brand-mark"><Icon name="people" /></span>
        <span>gather<span className="brand-dot" aria-hidden="true">.</span><small>team scheduling</small></span>
      </Link>
      <div className="nav-label">WORKSPACE</div>
      <nav className="primary-nav workspace-nav" aria-label="Main navigation">
        {items.map(({ section: item, icon }) => (
          <button key={item} className="nav-item" aria-label={item} title={item}
            aria-current={section === item ? 'page' : undefined} onClick={() => select(item)}>
            <Icon name={icon} />
            <span className="nav-text">{item}</span>
            {item === 'Schedule' && upcoming !== undefined && <span className="nav-count">{upcoming}</span>}
          </button>
        ))}
      </nav>
      {admin && <>
        <div className="nav-label admin-label">ADMIN</div>
        <nav className="primary-nav" aria-label="Admin navigation">
          <button className="nav-item" aria-label="Account approvals" title="Account approvals"
            aria-current={section === 'Approvals' ? 'page' : undefined} onClick={() => select('Approvals')}>
            <Icon name="check" /><span className="nav-text">Account approvals</span>
            {!!pending && <span className="approval-count">{pending}</span>}
          </button>
        </nav>
      </>}
      <div className="mt-auto">
        {help}
        <WorkspaceAccountLink account={viewer} current={atAccount} />
      </div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="topbar">
        <div className="mobile-brand"><span className="brand-mark"><Icon name="people" /></span> gather<span className="brand-dot" aria-hidden="true">.</span></div>
        <div className="ml-auto flex items-center gap-5 compact:gap-2">
          {toolbar}
          <AccountMenu account={viewer} current={atAccount} onSignOut={onSignOut} />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} onFocus={event => {
        if (!window.matchMedia?.('(max-width: 590px)').matches || !event.target.matches(':focus-visible')) return;
        const nav = document.querySelector('.sidebar')?.getBoundingClientRect();
        const target = event.target.getBoundingClientRect();
        if (nav && target.bottom > nav.top && target.height < window.innerHeight - nav.height) {
          event.target.scrollIntoView({ block: 'center' });
        }
      }} className="mx-auto w-[min(1160px,calc(100%-88px))] flex-1 pt-[22px] pb-11 reduced:w-[calc(100%-60px)] narrow:w-[calc(100%-44px)] compact:w-[calc(100%-32px)] compact:pt-[15px]">
        {children}
      </main>
      <footer className="app-footer"><span>gather<span className="brand-dot" aria-hidden="true">.</span></span><span>Made for teams that serve together.</span></footer>
    </div>
  </div>;
}
