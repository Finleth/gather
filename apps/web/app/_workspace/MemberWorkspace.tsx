import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { occurrenceReference, unavailableDate, type ActiveAccount } from '@gather/shared';
import { AdminTools, Invitation, useApprovals } from '../_accounts/AdminTools';
import { Icon } from '../_components/Icon';
import { InstallCard } from '../_pwa/Install';
import { PushSettings } from '../_pwa/PushSettings';
import { NotificationButton } from '../_notifications/NotificationButton';
import { DirectoryIdentity, ServerPeopleDirectory, usePeopleDirectory } from '../_people/ServerPeopleDirectory';
import { MonthCalendar } from '../_scheduling/Calendar';
import { fullDate, monthDate } from '../_scheduling/schedule';
import { hasMyAssignment, OccurrenceRow, ServerSchedule, useSchedule } from '../_scheduling/ServerSchedule';
import { ServerCommitments } from '../_scheduling/TodayCommitments';
import { ServerServices } from '../_services/ServerServices';
import { useChurchDate } from '../_settings/useChurchDate';
import { ServerTeams } from '../_teams/ServerTeams';
import { sectionFromHash, WorkspaceShell, type Section } from './WorkspaceShell';

type Props = {
  user: ActiveAccount;
  logout: () => void;
  error: string;
  settings?: ReactNode;
  profile?: ReactNode;
};

function scheduleDay() {
  const date = new URLSearchParams(window.location.search).get('date');
  return window.location.hash === '#schedule' ? unavailableDate.safeParse(date).data ?? '' : '';
}

function scheduleOccurrence() {
  const id = new URLSearchParams(window.location.search).get('occurrence');
  return window.location.hash === '#schedule' ? occurrenceReference.safeParse(id).data : undefined;
}

export function MemberWorkspace({ user, settings, profile, logout, error }: Props) {
  const router = useRouter();
  const [section, setSection] = useState(() => sectionFromHash(window.location.hash, user.isAdmin));
  const [team, setTeam] = useState('all');
  const [day, setDay] = useState(scheduleDay);
  const [linkedOccurrence, setLinkedOccurrence] = useState(scheduleOccurrence);
  const [inviting, setInviting] = useState(false);
  const [overviewMonth, setOverviewMonth] = useState('');
  const pending = useApprovals(user.id, 'pending', user.isAdmin);
  const count = pending.data?.length;
  const showCalendar = !settings && !profile && (section === 'Overview' || section === 'Schedule');
  const { today, timezone, now, failed, retry } = useChurchDate(user.id, showCalendar);
  const directory = usePeopleDirectory(user, !settings && !profile && (section === 'Overview' || section === 'People'));
  const activePeople = directory.isError ? undefined : directory.data?.items.filter(person => person.status === 'active');
  const upcomingFrom = today ? monthDate(today, 0) : '';
  const upcomingTo = today ? monthDate(today, 2, 0) : '';
  const upcoming = useSchedule(user, upcomingFrom, upcomingTo, showCalendar, false);
  const alternateMonth = !!overviewMonth && (overviewMonth < upcomingFrom || overviewMonth > upcomingTo);
  const otherMonth = useSchedule(user, overviewMonth, overviewMonth ? monthDate(overviewMonth, 1, 0) : '',
    showCalendar && section === 'Overview' && alternateMonth, false);
  const upcomingAssignments = upcoming.data?.filter(item => today && item.date >= today && hasMyAssignment(item));

  useEffect(() => {
    function followHash() {
      setSection(sectionFromHash(window.location.hash, user.isAdmin));
      setDay(scheduleDay());
      setLinkedOccurrence(scheduleOccurrence());
      setTeam('all');
      setInviting(false);
      setOverviewMonth('');
    }
    window.addEventListener('popstate', followHash);
    window.addEventListener('hashchange', followHash);
    return () => {
      window.removeEventListener('popstate', followHash);
      window.removeEventListener('hashchange', followHash);
    };
  }, [user.isAdmin]);

  function navigate(next: Section, date = '', teamId = 'all', occurrenceId?: string) {
    const base = next === 'Overview' ? '/' : '/#' + next.toLowerCase();
    const dateUrl = date ? '/?date=' + date + (occurrenceId ? '&occurrence=' + encodeURIComponent(occurrenceId) : '') + '#schedule' : base;
    if (settings || profile) return router.push(dateUrl);
    if (section !== next || occurrenceId || linkedOccurrence) window.history.pushState(null, '', occurrenceId ? dateUrl : base);
    if (section !== next) setOverviewMonth('');
    setTeam(teamId);
    setDay(date);
    setLinkedOccurrence(occurrenceId);
    setSection(next);
    document.scrollingElement?.scrollTo(0, 0);
  }

  function closeLinkedOccurrence() {
    setLinkedOccurrence(undefined);
    window.history.replaceState(null, '', '/?date=' + (day || today) + '#schedule');
  }

  const invite = user.isAdmin && <button className="button primary" onClick={() => setInviting(true)}>
    <Icon name="plus" /> Invite someone
  </button>;
  const calendarQuery = alternateMonth ? otherMonth : upcoming;
  const servingDates = calendarQuery.data?.filter(hasMyAssignment).map(item => ({ date: item.date, serving: true }));
  const calendar = today
    ? <div className="min-w-0">
        <MonthCalendar today={today} events={servingDates ?? []} personal
          onSelect={date => navigate('Schedule', date, team)} onMonthChange={setOverviewMonth} />
        {alternateMonth && calendarQuery.isError && <p role="alert">Unable to load assignments for this month.{' '}
          <button className="text-button" onClick={() => calendarQuery.refetch()}>Retry calendar</button>
        </p>}
      </div>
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
    if (section === 'Schedule' && today) return <ServerSchedule viewer={user} today={today} date={day || today}
      team={team} onFilter={setTeam} onSelect={setDay} linkedOccurrence={linkedOccurrence} onCloseLinked={closeLinkedOccurrence} />;
    if (section === 'Schedule') return <>
      <div className="page-heading">
        <div><h1>Schedule</h1><p>Select a day to see its services and segments.</p></div>
      </div>
      <div className="schedule-layout">
        {calendar}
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
      <InstallCard />
      <PushSettings userId={user.id} />
      <ServerCommitments userId={user.id} today={today} now={now} timezone={timezone} dateFailed={failed} retryDate={retry} />
      <div className="overview-schedule">
        <section className="panel schedule-panel">
          <div className="flex items-center justify-between gap-4">
            <div><div className="panel-kicker">UP NEXT</div><h2>My upcoming assignments</h2></div>
            <button className="text-button" onClick={() => navigate('Schedule')}>View schedule <Icon name="arrow" /></button>
          </div>
          {upcomingAssignments?.slice(0, 5).map(item => <OccurrenceRow key={item.id} item={item} showRosterStatus={false}
            onOpen={() => navigate('Schedule', item.date)} />)}
          {today && (upcoming.isError ? <p className="empty-state" role="alert">Schedule unavailable. <button className="text-button" onClick={() => upcoming.refetch()}>Try again</button></p>
            : upcoming.isPending ? <p className="empty-state" role="status">Loading assignments…</p>
              : !upcomingAssignments?.length && <p className="empty-state">No upcoming assignments.</p>)}
          {!today && <div className="empty-state">{failed ? 'Schedule unavailable.' : 'Loading assignments…'}</div>}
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
    navigate={navigate} onSignOut={logout} pending={count}
    help={<div className="help-card">
      <span className="help-icon" aria-hidden="true">✳</span><strong>Need a hand?</strong>
      <p>{user.isAdmin ? 'New requests appear after volunteers verify their email.' : 'Open My account to update your profile or password.'}</p>
    </div>}
    toolbar={<>
      {user.isAdmin && <button className="text-button mobile-approvals" aria-current={!settings && !profile && section === 'Approvals' ? 'page' : undefined} onClick={() => navigate('Approvals')}>
        Approvals {!!count && <span className="approval-count">{count}</span>}
      </button>}
      <NotificationButton userId={user.id} admin={user.isAdmin} onOpen={(target, date, occurrenceId) =>
        navigate(target === 'schedule' ? 'Schedule' : target === 'approvals' ? 'Approvals' : 'Overview', date, 'all', occurrenceId)} />
    </>}>
    {error && <p role="alert">{error}</p>}
    {content()}
    {user.isAdmin && inviting && <Invitation onClose={() => setInviting(false)} />}
  </WorkspaceShell>;
}
