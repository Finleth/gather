import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ActiveAccount } from '@gather/shared';
import { AdminTools, Invitation, useApprovals } from '../_accounts/AdminTools';
import { Icon } from '../_components/Icon';
import { NotificationButton } from '../_notifications/NotificationButton';
import { DirectoryIdentity, ServerPeopleDirectory, usePeopleDirectory } from '../_people/ServerPeopleDirectory';
import { EventRow, MonthCalendar } from '../_scheduling/Calendar';
import { SampleDay } from '../_scheduling/SampleDay';
import { sampleEvents } from '../_scheduling/sampleEvents';
import { filterSchedule, fullDate } from '../_scheduling/schedule';
import { initialSlots } from '../_services/fixtures';
import { ServerServices } from '../_services/ServerServices';
import { useChurchDate } from '../_settings/useChurchDate';
import { initialTeams } from '../_teams/fixtures';
import { TeamFilter } from '../_teams/TeamFilter';
import { ServerTeams } from '../_teams/ServerTeams';
import { sectionFromHash, WorkspaceShell, type Section } from './WorkspaceShell';

function Summary({ title, icon, color, value, action, onClick }: {
  title: string; icon: string; color: string; value?: number; action: string; onClick: () => void;
}) {
  return <div className="stat-card">
    <div className="stat-top"><span>{title}</span><span className={'stat-icon ' + color}><Icon name={icon} /></span></div>
    <div className="stat-value">{value ?? '—'}</div>
    <div className="stat-foot"><button className="inline-link" onClick={onClick}>{action} <Icon name="arrow" /></button></div>
  </div>;
}

type Props = {
  user: ActiveAccount;
  logout: () => void;
  error: string;
  settings?: ReactNode;
  profile?: ReactNode;
};

export function MemberWorkspace({ user, settings, profile, logout, error }: Props) {
  const router = useRouter();
  const [section, setSection] = useState(() => sectionFromHash(window.location.hash, user.isAdmin));
  const [team, setTeam] = useState('all');
  const [day, setDay] = useState('');
  const [inviting, setInviting] = useState(false);
  const pending = useApprovals(user.id, 'pending', user.isAdmin);
  const count = pending.data?.length;
  const showSamples = !settings && !profile && (section === 'Overview' || section === 'Schedule');
  const { today, failed, retry } = useChurchDate(user.id, showSamples);
  const directory = usePeopleDirectory(user, !settings && !profile && (section === 'Overview' || section === 'People'));
  const activePeople = directory.isError ? undefined : directory.data?.items.filter(person => person.status === 'active');
  const events = useMemo(() => today ? sampleEvents(today) : [], [today]);
  const visible = filterSchedule(events, initialSlots, team);
  const selected = day || visible[0]?.date || today;

  useEffect(() => {
    function followHash() {
      setSection(sectionFromHash(window.location.hash, user.isAdmin));
      setDay('');
      setTeam('all');
      setInviting(false);
    }
    window.addEventListener('popstate', followHash);
    window.addEventListener('hashchange', followHash);
    return () => {
      window.removeEventListener('popstate', followHash);
      window.removeEventListener('hashchange', followHash);
    };
  }, [user.isAdmin]);

  function navigate(next: Section, date = '', teamId = 'all') {
    const url = next === 'Overview' ? '/' : '/#' + next.toLowerCase();
    if (settings || profile) return router.push(url);
    if (section !== next) window.history.pushState(null, '', url);
    setTeam(teamId);
    setDay(date);
    setSection(next);
    document.scrollingElement?.scrollTo(0, 0);
  }

  const invite = user.isAdmin && <button className="button primary" onClick={() => setInviting(true)}>
    <Icon name="plus" /> Invite someone
  </button>;
  const calendar = today
    ? <MonthCalendar today={today} events={visible} selectedDate={section === 'Schedule' ? selected : undefined}
        onSelect={date => navigate('Schedule', date, team)} />
    : <div className="panel empty-state" role="status">
        {failed ? <>Calendar unavailable. <button className="text-button" onClick={() => retry()}>Retry calendar</button></>
          : 'Loading calendar…'}
      </div>;

  function content() {
    if (profile) return profile;
    if (settings) return <div className="member-home workspace-settings">{settings}</div>;
    if (section === 'Approvals' && user.isAdmin) {
      return <AdminTools userId={user.id} pending={pending} onInvite={() => setInviting(true)} />;
    }
    if (section === 'Schedule') return <>
      <div className="page-heading">
        <div><h1>Schedule</h1><p>Select a day to see its services and segments.</p></div>
        <TeamFilter value={team} teams={initialTeams} label="Filter schedule by team" onChange={setTeam} />
      </div>
      <div className="schedule-layout">
        {calendar}
        {selected && <SampleDay date={selected} events={visible} />}
      </div>
    </>;
    if (section === 'Teams') return <ServerTeams viewer={user} onPeople={id => navigate('People', '', id)} />;
    if (section === 'Services' && user.isAdmin) return <ServerServices viewer={user} />;
    if (section === 'People') return <ServerPeopleDirectory user={user} accounts={directory} filterTeamId={team} onFilterTeam={setTeam} onInvite={() => setInviting(true)} />;
    return <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{today && fullDate.format(new Date(today)).toUpperCase()}</div>
          <h1>Welcome, {user.firstName} <span aria-hidden="true">✦</span></h1>
          <p>Here’s what’s coming up.</p>
        </div>
        {invite}
      </div>
      <div className="summary-grid">
        <Summary title="Active people" value={activePeople?.length} icon="people" color="green" action="View directory" onClick={() => navigate('People')} />
        <Summary title="Upcoming events" value={today ? events.length : undefined} icon="calendar" color="peach" action="Open schedule" onClick={() => navigate('Schedule')} />
        {user.isAdmin
          ? <Summary title="Pending approvals" icon="check" color="lavender" value={count} action="Review requests" onClick={() => navigate('Approvals')} />
          : <Summary title="Teams" value={directory.isError ? undefined : directory.data?.teams.length} icon="teams" color="lavender" action="View teams" onClick={() => navigate('Teams')} />}
      </div>
      <div className="overview-schedule">
        <section className="panel schedule-panel">
          <div className="flex items-center justify-between gap-4">
            <div><div className="panel-kicker">UP NEXT</div><h2>Upcoming schedule</h2></div>
            <button className="text-button" onClick={() => navigate('Schedule')}>View schedule <Icon name="arrow" /></button>
          </div>
          {events.slice(0, 5).map(event => <EventRow key={event.id} event={event} people={[]}
            onClick={() => navigate('Schedule', event.date)} />)}
          {!today && <div className="empty-state">{failed ? 'Schedule unavailable.' : 'Loading services…'}</div>}
        </section>
        {calendar}
      </div>
      <div className="overview-people">
        <section className="panel team-panel">
          <div className="flex items-center justify-between gap-4">
            <h2>People</h2>
            <button className="text-button" onClick={() => navigate('People')}>View people <Icon name="arrow" /></button>
          </div>
          {activePeople?.length ? <div className="mt-2 divide-y divide-line">
            {activePeople.slice(0, 4).map(person => <div className="team-member" key={person.id}>
              <DirectoryIdentity person={person} viewerId={user.id} />
              <span className="text-xs text-soft">{person.isAdmin ? 'Admin' : 'Member'}</span>
            </div>)}
          </div> : <p className="empty-state" role="status">{directory.isError ? <>
            Directory unavailable. <button className="text-button" onClick={() => directory.refetch()}>Try again</button>
          </> : directory.isPending ? 'Loading people…' : 'No active people.'}</p>}
        </section>
        <section className="tip-card">
          <span className="tip-orbit" aria-hidden="true">✳</span><div className="panel-kicker">A LITTLE NUDGE</div>
          <h2>{user.isAdmin ? 'Bring your team together.' : 'Keep your profile up to date.'}</h2>
          <p>{user.isAdmin ? 'Send an invitation link, then review each request after email verification.'
            : 'Update your personal details and serving preferences in My account.'}</p>
          <button onClick={() => user.isAdmin ? navigate('Approvals') : router.push('/account')}>
            {user.isAdmin ? 'Review account requests' : 'Edit my profile'} <Icon name="arrow" />
          </button>
          <div className="tip-decoration" aria-hidden="true">✳</div>
        </section>
      </div>
    </>;
  }

  return <WorkspaceShell viewer={user} admin={user.isAdmin} section={settings ? 'Account' : profile ? 'People' : section} title={profile ? 'Person profile' : undefined}
    navigate={navigate} onSignOut={logout} pending={count} upcoming={today ? events.length : undefined}
    help={<div className="help-card">
      <span className="help-icon" aria-hidden="true">✳</span><strong>Need a hand?</strong>
      <p>{user.isAdmin ? 'New requests appear after volunteers verify their email.' : 'Open My account to update your profile or password.'}</p>
    </div>}
    toolbar={<>
      {user.isAdmin && <button className="text-button mobile-approvals" aria-current={!settings && !profile && section === 'Approvals' ? 'page' : undefined} onClick={() => navigate('Approvals')}>
        Approvals {!!count && <span className="approval-count">{count}</span>}
      </button>}
      <NotificationButton />
    </>}>
    {error && <p role="alert">{error}</p>}
    {showSamples && <div className="preview-banner py-2">
      <span className="preview-spark" aria-hidden="true">✦</span>
      <span><strong>Sample data</strong> · Schedules are read-only. No volunteers are assigned.</span>
    </div>}
    {content()}
    {user.isAdmin && inviting && <Invitation onClose={() => setInviting(false)} />}
  </WorkspaceShell>;
}
