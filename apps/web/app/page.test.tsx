import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from './page';
import PersonPage from './people/[id]/page';
import { signIn } from './_accounts/preview';
import { fullDate, localDate, monthDate } from './_scheduling/schedule';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push: mockPush }) }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  signIn('jordan');
  mockPush.mockReset();
});

function userOn(date: string) {
  jest.useFakeTimers({ now: new Date(`${date}T23:30:00`) });
  // Service and segment IDs use Date.now(), so advance the clock between interactions.
  return userEvent.setup({ delay: 1, advanceTimers: jest.advanceTimersByTime });
}

describe('Home page', () => {
  afterEach(() => { jest.useRealTimers(); });

  it('shows the workspace overview', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { name: /Good morning, Jordan/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My upcoming assignments' })).toBeInTheDocument();
    expect(screen.queryAllByText(/^(Active people|My upcoming services|Pending approvals)$/)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Schedule' })).toHaveTextContent(/^Schedule$/);
    expect(screen.queryByText(/all teams|across (your )?teams/i)).not.toBeInTheDocument();
  });

  it('shows the demo viewer’s remaining segments for today', () => {
    const date = '2027-02-01';
    jest.useFakeTimers({ now: new Date(`${date}T10:02:30`) });
    const teamId = 'music';
    localStorage.setItem('community-scheduler-v8-people', JSON.stringify([
      { id: 'admin', name: 'Jordan Rivera', teams: [teamId], active: true, blackouts: [], slots: [] },
      { id: 'example', name: 'Alex Morgan', teams: [teamId], active: true, blackouts: [], slots: [] },
    ]));
    const segment = (id: string, title: string, time: string, personId = 'admin') => ({
      id, title, time, teamId, personIds: [personId], staffing: { mode: 'count', count: 1 },
    });
    localStorage.setItem('community-scheduler-v9-events', JSON.stringify([
      { id: 'today-service', title: 'Today’s service', date, time: '9:00 AM', oneOff: true, personIds: [], segments: [
        segment('one', 'Sound check', '10:00 AM'), segment('two', 'Opening music', '10:15 AM'),
        segment('four', 'Someone else’s part', '10:30 AM', 'example'),
      ] },
      { id: 'early-service', title: 'Earlier service', date, time: '9:45 AM', oneOff: true, personIds: [],
        segments: [segment('three', 'Early setup', '9:45 AM')] },
      { id: 'later-service', title: 'Tomorrow’s service', date: '2027-02-02', time: '10:00 AM', oneOff: true, personIds: [],
        segments: [segment('five', 'Tomorrow’s opening', '10:00 AM')] },
    ]));
    render(<Home />);
    const agenda = within(screen.getByRole('region', { name: /today’s commitments/i }));
    expect(agenda.getAllByRole('listitem')).toHaveLength(2);
    expect(agenda.getAllByRole('listitem')[0]).toHaveTextContent('Sound check');
    expect(agenda.getAllByRole('listitem')[1]).toHaveTextContent('Opening music');
    act(() => { jest.advanceTimersByTime(150_000); });
    expect(agenda.getByText('Sound check')).toBeVisible();
    act(() => { jest.advanceTimersByTime(15 * 60_000); });
    expect(agenda.getByText('Opening music')).toBeVisible();
    act(() => { jest.advanceTimersByTime(15 * 60_000); });
    expect(agenda.getByText('No more commitments today.')).toBeVisible();
  });

  it('uses a distinct three-person Teams icon in navigation and team cards', async () => {
    const user = userEvent.setup();
    render(<Home />);
    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    const teamButton = nav.getByRole('button', { name: 'Teams' });
    const teamIcon = teamButton.querySelector('svg');
    expect(teamIcon).toHaveAttribute('aria-hidden', 'true');
    expect(teamIcon?.querySelectorAll('circle')).toHaveLength(3);
    for (const section of ['People', 'Overview', 'Schedule']) {
      expect(teamIcon?.innerHTML).not.toBe(nav.getByRole('button', { name: section }).querySelector('svg')?.innerHTML);
    }

    await user.click(teamButton);
    for (const card of screen.getAllByRole('article')) {
      expect(card.querySelector('.slot-glyph svg')?.innerHTML).toBe(teamIcon?.innerHTML);
    }
    await user.click(screen.getByRole('button', { name: 'Add a team tag' }));
    expect(screen.getByRole('dialog').querySelector('.modal-icon svg')?.innerHTML).toBe(teamIcon?.innerHTML);
  });

  it('shows account approvals without a Settings placeholder in admin navigation', () => {
    render(<Home />);
    const admin = within(screen.getByRole('navigation', { name: 'Admin navigation' }));
    expect(admin.getByRole('button', { name: 'Account approvals' })).toBeInTheDocument();
    expect(admin.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('keeps section names out of the top bar when navigating', async () => {
    const user = userEvent.setup();
    const { container } = render(<Home />);
    expect(container.querySelector('header')).not.toHaveTextContent('Overview');

    await user.click(screen.getByRole('button', { name: 'Schedule' }));
    expect(container.querySelector('header')).not.toHaveTextContent('Schedule');
    expect(screen.getByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument();
    expect(screen.queryByText(/across your teams|from every team/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filter schedule by team')).toHaveDisplayValue('All teams');
  });

  it('opens Schedule on the local day, lists only its services in time order and browses past days', async () => {
    const user = userOn('2028-01-01');
    const service = { personIds: [], oneOff: true, segments: [] };
    window.localStorage.setItem('community-scheduler-v9-events', JSON.stringify([
      { ...service, id: 'late', title: 'Evening gathering', date: '2028-01-01', time: '5:00 PM' },
      { ...service, id: 'past', title: 'Year end', date: '2027-12-31', time: '8:00 PM' },
      { ...service, id: 'early', title: 'Brunch', date: '2028-01-01', time: '10:00 AM' },
    ]));
    render(<Home />);
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    await user.click(button('Schedule'));
    expect(screen.getByRole('heading', { name: 'January 2028' })).toBeInTheDocument();
    expect(button(/January 1, 2028/)).toHaveAttribute('aria-current', 'date');
    expect(button(/January 1, 2028/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: /One-off service ·/ }).map(row => row.textContent))
      .toEqual([expect.stringContaining('Brunch'), expect.stringContaining('Evening gathering')]);

    await user.click(button(/January 2, 2028/));
    expect(screen.getByRole('heading', { name: 'Sunday, January 2, 2028' })).toBeInTheDocument();
    expect(screen.getByText(/No services scheduled/)).toBeInTheDocument();
    expect(screen.queryByText('Brunch')).not.toBeInTheDocument();
    await user.click(button('Previous month'));
    await user.click(button(/December 31, 2027/));
    expect(button(/Year end/)).toBeInTheDocument();
    await user.click(button('Today'));
    expect(button(/Brunch/)).toBeInTheDocument();
    expect(screen.queryByText('Year end')).not.toBeInTheDocument();
  });

  it('defaults to the new local day when the workspace stays open past midnight', async () => {
    const user = userOn('2028-02-29');
    render(<Home />);
    act(() => { jest.advanceTimersByTime(30 * 60 * 1000); });
    await user.click(screen.getByRole('button', { name: 'View schedule' }));
    expect(screen.getByRole('heading', { name: 'Wednesday, March 1, 2028' })).toBeInTheDocument();
    expect(screen.getByRole('button', { current: 'date', pressed: true })).toHaveTextContent('1');
  });

  it('opens the day picked on Overview and filters both calendar markers and services by team', async () => {
    const user = userOn('2026-12-30');
    render(<Home />);
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    await user.click(button('Next month'));
    await user.click(button(/January 6, 2027/));
    expect(screen.getByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument();
    expect(button(/January 6, 2027/)).toHaveAttribute('aria-pressed', 'true');
    expect(button(/January 6, 2027/)).toHaveAccessibleName(/scheduled/);
    expect(button(/Wednesday evening/)).toHaveTextContent('7:00 PM');
    expect(screen.queryByText('Sunday morning service')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter schedule by team'), 'music');
    expect(screen.queryByText('Wednesday evening')).not.toBeInTheDocument();
    expect(button(/January 6, 2027/)).not.toHaveAccessibleName(/scheduled/);
    await user.click(button(/January 3, 2027/));
    expect(button(/Sunday morning service/)).toBeInTheDocument();
    await user.click(button('Add one-off service'));
    expect(screen.getByLabelText('Date')).toHaveValue('2027-01-03');
  });

  it('keeps the team tag note focused on how people can use tags', async () => {
    const user = userEvent.setup();
    render(<Home />);
    await user.click(screen.getByRole('button', { name: 'Teams' }));
    await user.click(screen.getByRole('button', { name: 'Add a team tag' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('People can have multiple tags.');
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/all teams/i);
  });

  it('shows and copies the self-registration link from People', async () => {
    const user = userEvent.setup();
    render(<Home />);
    await user.click(screen.getByRole('button', { name: 'People' }));
    await user.click(screen.getByRole('button', { name: 'Invite someone' }));

    const dialog = within(screen.getByRole('dialog'));
    const link = dialog.getByRole('textbox', { name: 'Invite link' });
    expect(link).toHaveValue(`${window.location.origin}/join`);
    expect(link).toHaveAttribute('readonly');
    await user.click(dialog.getByRole('button', { name: 'Copy link' }));
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/join`);
    expect(dialog.getByRole('status')).toHaveTextContent('Link copied');
  });

  it('offers manual copying when the clipboard is blocked', async () => {
    const user = userEvent.setup();
    render(<Home />);
    await user.click(screen.getByRole('button', { name: 'People' }));
    await user.click(screen.getByRole('button', { name: 'Invite someone' }));
    const dialog = within(screen.getByRole('dialog'));
    jest.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Blocked'));
    await user.click(dialog.getByRole('button', { name: 'Copy link' }));
    expect(dialog.getByRole('status')).toHaveTextContent(/copy the link manually/i);
    expect(dialog.getByRole('textbox', { name: 'Invite link' })).toHaveFocus();
  });

  it('shows people’s segments as event badges with a per-person overflow toggle', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('community-scheduler-v9-events', '[]');
    render(<Home />);

    expect(screen.getByRole('button', { name: /more serving segments for Emily Chen/, expanded: false })).toBeInTheDocument();
    expect(screen.queryByText(/avg\. frequency/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'People' }));
    // The edit-profile header is absolutely positioned for screen readers.
    expect(screen.getByRole('table').parentElement).toHaveClass('relative', 'overflow-x-auto');
    expect(screen.getByRole('columnheader', { name: 'Person' })).toHaveClass('w-[24%]');
    expect(screen.getByRole('columnheader', { name: 'Serving' })).toHaveClass('w-[28%]');
    expect(screen.getByRole('columnheader', { name: 'Teams' })).toHaveClass('w-[16%]');
    expect(screen.getByRole('columnheader', { name: 'Edit profile' })).toHaveClass('w-px');
    const ownAction = screen.getByRole('button', { name: 'My account for Jordan Rivera' });
    expect(ownAction.closest('td')).toBe(ownAction.closest('tr')?.lastElementChild);
    expect(ownAction).toHaveClass('directory-action');
    expect(ownAction.querySelectorAll('svg circle')).toHaveLength(2);
    expect(screen.queryByRole('columnheader', { name: /frequency/i })).not.toBeInTheDocument();
    const emily = within(screen.getByRole('row', { name: /Emily Chen/ }));
    expect(emily.getByText('Greeter')).toBeInTheDocument();
    expect(emily.getByText('Pick up donuts')).toBeInTheDocument();
    expect(emily.getByText('Prelude')).toBeInTheDocument();
    expect(emily.queryByText('Closing hymn')).not.toBeInTheDocument();
    await user.click(emily.getByRole('button', { name: /\+3 more serving segments/, expanded: false }));
    expect(emily.getByText('Closing hymn')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Noah Williams/ })).queryByText('Closing hymn')).not.toBeInTheDocument();
    await user.click(emily.getByRole('button', { name: /Show less/, expanded: true }));
    expect(emily.queryByText('Closing hymn')).not.toBeInTheDocument();
  });

  it('uses tappable person cards on smaller screens with teams, events and availability', async () => {
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
    try {
      const user = userEvent.setup();
      const view = render(<Home />);
      await user.click(screen.getByRole('button', { name: 'People' }));
      expect(screen.queryByRole('table')).toBeNull();
      const card = screen.getByRole('button', { name: 'View profile for Emily Chen' });
      expect(card).toHaveTextContent('Emily Chen');
      expect(card).toHaveTextContent('Greeter');
      expect(card).toHaveTextContent('Welcome');
      expect(card).toHaveTextContent('Serving');
      expect(card).toHaveTextContent('Teams');
      expect(card).toHaveTextContent('+3 more');
      expect(card).toHaveTextContent('Unavailable');
      expect(card).toHaveTextContent('Active');
      expect(within(card).queryByRole('button')).toBeNull();
      await user.click(card);
      expect(mockPush).toHaveBeenCalledWith('/people/emily');
      view.rerender(await PersonPage({ params: Promise.resolve({ id: 'emily' }) }));
      expect(await screen.findByRole('heading', { name: 'Emily Chen' })).toBeVisible();
      const accountCard = screen.getByRole('region', { name: 'Account details' });
      const teamsCard = screen.getByRole('region', { name: 'Teams' });
      const segmentsCard = screen.getByRole('region', { name: 'Segments' });
      expect(accountCard).toBeVisible();
      expect(teamsCard).toBeVisible();
      expect(segmentsCard).toBeVisible();
      expect(teamsCard.parentElement).toBe(segmentsCard.parentElement);
      expect(accountCard.parentElement).not.toBe(segmentsCard.parentElement);
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally { window.matchMedia = original; }
  });

  it('creates a one-off service before adding segments and keeps all teams when editing a filtered row', async () => {
    const user = userOn('2026-12-16');
    window.localStorage.setItem('community-scheduler-v9-events', '[]');
    const view = render(<Home />);
    const click = (name: string | RegExp) => {
      const dialog = screen.queryByRole('dialog');
      return user.click((dialog ? within(dialog) : screen).getByRole('button', { name }));
    };
    const savedEvents = () => JSON.parse(window.localStorage.getItem('community-scheduler-v9-events')!);

    await click('Schedule');
    await click('Add one-off service');
    expect(within(screen.getByRole('dialog')).queryByLabelText('Team')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Service name'), 'Holiday gathering');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-19' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '17:00' } });
    await click('Create service');
    expect(savedEvents()).toEqual([expect.objectContaining({
      title: 'Holiday gathering', date: '2026-12-19', time: '5:00 PM', oneOff: true, segments: [],
    })]);

    expect(screen.getByText('SEGMENTS (0)')).toBeInTheDocument();
    expect(screen.getByText(/No segments yet/)).toBeInTheDocument();
    await click('Add segment');
    expect(screen.getByRole('heading', { name: 'Add segment' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Date')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Segment time')).toHaveValue('17:00');
    await user.type(screen.getByLabelText('Segment name'), 'Welcome guests');
    await click('Add segment');
    const welcome = within(screen.getByRole('region', { name: 'Welcome guests' }));
    expect(welcome.getByLabelText('Emily Chen')).toBeChecked();
    expect(welcome.queryByLabelText('Olivia Garcia')).not.toBeInTheDocument();
    await user.click(welcome.getByLabelText('Emily Chen'));
    await user.click(welcome.getByLabelText('Noah Williams'));

    await click('Add segment');
    await user.type(screen.getByLabelText('Segment name'), 'Set tables');
    await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('Team'), 'operations');
    await user.selectOptions(screen.getByLabelText('Staffing'), 'all');
    fireEvent.change(screen.getByLabelText('Segment time'), { target: { value: '16:30' } });
    await click('Add segment');
    await click('Save service');
    expect(savedEvents()).toHaveLength(1);
    expect(savedEvents()[0].segments).toEqual([
      expect.objectContaining({ title: 'Set tables', teamId: 'operations', time: '4:30 PM', personIds: ['ava', 'liam', 'grace'] }),
      expect.objectContaining({ title: 'Welcome guests', teamId: 'welcome', personIds: ['noah'] }),
    ]);

    expect(screen.getByRole('button', { name: /December 19, 2026/, pressed: true })).toBeInTheDocument();
    view.unmount();
    render(<Home />);
    await click('Schedule');
    await click(/December 19, 2026/);
    expect(screen.getByRole('button', { name: /Holiday gathering.*2 segments/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter schedule by team'), 'welcome');
    await click(/Holiday gathering.*1 segment/);
    await click('Edit Welcome guests');
    expect(screen.getByRole('heading', { name: 'Edit segment' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Segment name'), ' outside');
    await click('Save segment');
    await click('Save service');
    expect(savedEvents()[0].segments).toEqual([
      expect.objectContaining({ title: 'Set tables', personIds: ['ava', 'liam', 'grace'] }),
      expect.objectContaining({ title: 'Welcome guests outside', personIds: ['noah'] }),
    ]);
    await user.selectOptions(screen.getByLabelText('Filter schedule by team'), 'music');
    expect(screen.queryByText('Holiday gathering')).not.toBeInTheDocument();
  });

  it('keeps an added segment on just one generated service through editing and regeneration', async () => {
    const user = userOn('2026-12-16');
    window.localStorage.setItem('community-scheduler-v9-events', '[]');
    const view = render(<Home />);
    const click = (name: string | RegExp) => {
      const dialog = screen.queryByRole('dialog');
      return user.click((dialog ? within(dialog) : screen).getByRole('button', { name }));
    };
    const generate = async () => {
      await click('Generate schedule');
      await click('Generate schedule');
    };

    await generate();
    await click(/Wednesday evening/);
    expect(screen.queryByRole('button', { name: 'Edit Room reset' })).not.toBeInTheDocument();
    await click('Add segment');
    expect(screen.getByLabelText('Segment time')).toHaveValue('19:00');
    await user.type(screen.getByLabelText('Segment name'), 'Welcome guests');
    fireEvent.change(screen.getByLabelText('Segment time'), { target: { value: '18:30' } });
    await click('Add segment');
    await click('Edit Welcome guests');
    await user.type(screen.getByLabelText('Segment name'), ' outside');
    await click('Save segment');
    const welcome = within(screen.getByRole('region', { name: 'Welcome guests outside' }));
    await user.click(welcome.getByLabelText('Emily Chen'));
    await user.click(welcome.getByLabelText('Noah Williams'));
    await click('Save service');

    view.unmount();
    render(<Home />);
    await generate();
    await click(/Wednesday evening.*2 segments/);
    expect(screen.getByRole('region', { name: 'Room reset' })).toBeInTheDocument();
    const saved = screen.getByRole('region', { name: 'Welcome guests outside' });
    expect(saved).toHaveTextContent('6:30 PM');
    expect(within(saved).getByLabelText('Noah Williams')).toBeChecked();
    expect(within(saved).getByLabelText('Emily Chen')).not.toBeChecked();
    await click('Save service');
    await click(/December 23, 2026/);
    await click(/Wednesday evening/);
    expect(screen.queryByText('Welcome guests outside')).not.toBeInTheDocument();
  });

  it('applies team availability to one-off segments on generated services when loading', () => {
    userOn('2026-12-20');
    const key = 'community-scheduler-v9-events';
    window.localStorage.setItem(key, JSON.stringify([{
      id: 'sunday', serviceId: 'sunday-morning', date: '2026-12-20', time: '8:30 AM', personIds: [],
      segments: [
        { id: 'welcome', title: 'Welcome', teamId: 'welcome', time: '8:00 AM', personIds: ['olivia'], staffing: { mode: 'count', count: 1 } },
        { id: 'choir', title: 'Choir', teamId: 'music', time: '8:15 AM', personIds: [], staffing: { mode: 'all', count: 1 } },
      ],
    }]));
    render(<Home />);
    const [service] = JSON.parse(window.localStorage.getItem(key)!);
    expect(service.segments[0].personIds).toEqual([]);
    expect(service.segments[1].personIds).toEqual(['emily', 'noah', 'maya', 'james']);
  });

  it('preserves saved standalone assignments inside one-off services through schedule generation', async () => {
    const user = userOn('2026-12-16');
    window.localStorage.setItem('community-scheduler-v9-events', JSON.stringify([{
      id: 'one-1', title: 'Choir rehearsal', date: '2026-12-20', time: '11:00 AM', teamId: 'music',
      personIds: ['maya'], staffing: { mode: 'count', count: 1 }, oneOff: true,
    }]));
    render(<Home />, { reactStrictMode: true });
    await user.click(screen.getByRole('button', { name: 'Generate schedule' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Generate schedule' }));
    await user.click(screen.getByRole('button', { name: /December 20, 2026/ }));
    await user.click(screen.getByRole('button', { name: /Choir rehearsal.*1 segment/ }));
    expect(screen.getByLabelText('Maya Patel')).toBeChecked();
    expect(screen.getByText(/Music team · 1 person/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add segment' })).toBeInTheDocument();
  });

  it('orders services from Sunday by time and reorders after edits', async () => {
    const user = userEvent.setup();
    render(<Home />);

    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(navigation.getByRole('button', { name: 'Overview', current: 'page' })).toBeInTheDocument();
    await user.click(navigation.getByRole('button', { name: 'Services' }));
    expect(navigation.getByRole('button', { name: 'Services', current: 'page' })).toBeInTheDocument();
    const serviceNames = () => screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent);
    const saveService = () => user.click(screen.getByRole('button', { name: 'Save service' }));

    await user.click(screen.getByRole('button', { name: 'Add service' }));
    await user.type(screen.getByLabelText('Service name'), 'Additional service');
    const time = screen.getByLabelText('Time');
    expect(time).toHaveAttribute('type', 'time');

    fireEvent.change(time, { target: { value: '24:00' } });
    expect(time).toBeInvalid();
    await saveService();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(serviceNames()).not.toContain('Additional service');

    fireEvent.change(time, { target: { value: '00:00' } });
    await saveService();
    expect(serviceNames()).toEqual(['Additional service', 'Sunday morning service', 'Wednesday evening']);
    expect(screen.getByText(/Sunday · 12:00 AM/)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /^Edit service:/ })[0]);
    const editTime = screen.getByLabelText('Time');
    expect(editTime).toHaveValue('00:00');
    fireEvent.change(editTime, { target: { value: '12:00' } });
    await saveService();
    expect(serviceNames()).toEqual(['Sunday morning service', 'Additional service', 'Wednesday evening']);
    expect(screen.getByText(/Sunday · 12:00 PM/)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /^Edit service:/ })[1]);
    await user.selectOptions(screen.getByLabelText('Weekday'), '6');
    await saveService();
    expect(serviceNames()).toEqual(['Sunday morning service', 'Wednesday evening', 'Additional service']);
  });

  it('orders saved monthly services by date and time after weekday services', async () => {
    const user = userEvent.setup();
    const monthly = { repeatMode: 'monthly-date', day: 0, weeksOfMonth: [] };
    window.localStorage.setItem('community-scheduler-v1-services', JSON.stringify([
      { ...monthly, id: 'monthly-late', name: 'Late on the first', dayOfMonth: 1, time: '1 PM' },
      { ...monthly, id: 'monthly-second', name: 'Second of the month', dayOfMonth: 2, time: '7:00 AM' },
      { id: 'saturday', name: 'Saturday service', day: 6, time: '9:00 AM', repeatMode: 'weekday', weeksOfMonth: [1, 2, 3, 4, 5], dayOfMonth: 1 },
      { ...monthly, id: 'monthly-early', name: 'Early on the first', dayOfMonth: 1, time: '08:15' },
    ]));
    render(<Home />);

    await user.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      'Saturday service', 'Early on the first', 'Late on the first', 'Second of the month',
    ]);

    await user.click(screen.getAllByRole('button', { name: /^Edit service:/ })[2]);
    expect(screen.getByLabelText('Day of month')).toHaveValue(1);
    expect(screen.getByLabelText('Time')).toHaveValue('13:00');
  });

  it('adds a recurring segment to a service', async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getByText(/Wednesday · 7:00 PM · 1 segment$/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /^Add segment:/ })[1]);
    expect(screen.getByRole('heading', { name: 'New recurring segment' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Segment name'), 'Welcome guests');
    await user.click(screen.getByRole('button', { name: 'Create segment' }));

    expect(screen.getByText('Recurring segment created.')).toBeInTheDocument();
    expect(screen.getByText(/Wednesday · 7:00 PM · 2 segments$/)).toBeInTheDocument();
  });

  it('lists segments in time order within each service and reorders edited times', async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Services' })).toBeInTheDocument();
    const serviceSegments = (service: string) => within(screen.getByRole('list', { name: `${service} segments` })).getAllByRole('listitem');
    const segmentNames = (service: string) => serviceSegments(service).map(row => within(row).getByRole('heading').textContent);
    const sundayToggle = screen.getByRole('button', { name: 'Show segments for Sunday morning service', expanded: false });
    const wednesdayToggle = screen.getByRole('button', { name: 'Show segments for Wednesday evening', expanded: false });
    expect(screen.queryAllByRole('list', { name: / segments$/ })).toHaveLength(0);

    await user.click(sundayToggle);
    expect(sundayToggle).toHaveAccessibleName('Hide segments for Sunday morning service');
    expect(sundayToggle).toHaveAttribute('aria-expanded', 'true');
    expect(wednesdayToggle).toHaveAttribute('aria-expanded', 'false');
    expect(segmentNames('Sunday morning service')).toEqual([
      'Pick up donuts', 'Greeter', 'Room setup', 'Prelude', 'Orchestra · Hymns 1–3',
      'Hymns 1–3', 'Closing hymn', 'Offertory', 'Communion',
    ]);
    expect(within(serviceSegments('Sunday morning service')[0]).getByText('8:00 AM')).toBeInTheDocument();

    await user.click(wednesdayToggle);
    expect(segmentNames('Wednesday evening')).toEqual(['Room reset']);
    await user.keyboard('{Enter}');
    expect(wednesdayToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Wednesday evening segments' })).not.toBeInTheDocument();
    expect(sundayToggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(screen.getByRole('button', { name: 'Edit Pick up donuts' }));
    expect(screen.getByRole('heading', { name: 'Edit recurring segment' })).toBeInTheDocument();
    const segmentTime = screen.getByLabelText('Segment time');
    expect(segmentTime).toHaveValue('08:00');
    fireEvent.change(segmentTime, { target: { value: '12:00' } });
    await user.click(screen.getByRole('button', { name: 'Save segment' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter service segments by team' }), 'welcome');
    expect(segmentNames('Sunday morning service')).toEqual(['Greeter', 'Pick up donuts']);
  });
});

it('keeps team preferences and unavailable days on a newly approved profile', async () => {
  localStorage.clear();
  const user = userEvent.setup();
  const click = (name: string) => user.click(screen.getByRole('button', { name }));
  const view = render(<Home />);
  await click('Account approvals');
  await click('Approve Sophie Turner');
  await click('People');
  await click('Edit Sophie Turner');
  const path = mockPush.mock.calls.at(-1)![0] as string;
  expect(path).toMatch(/^\/people\//);
  const id = decodeURIComponent(path.split('/').at(-1)!);
  view.rerender(await PersonPage({ params: Promise.resolve({ id }) }));
  await screen.findByRole('heading', { name: 'Sophie Turner' });
  await user.click(screen.getByLabelText('Welcome team'));
  const greeter = screen.getByRole('checkbox', { name: /Greeter/ });
  expect(greeter).not.toBeChecked();
  await user.click(greeter);
  const today = localDate();
  const start = monthDate(today, 0, 3);
  const end = monthDate(today, 0, 4);
  await click('Add unavailable dates');
  await click(fullDate.format(new Date(start)));
  await click(fullDate.format(new Date(end)));
  await click('Add');
  await click('Save preferences');
  expect(screen.getByRole('status')).toHaveTextContent('Preferences saved.');
  expect(screen.getByRole('status')).toHaveClass('toast');
  await click('Back');
  expect(mockPush).toHaveBeenLastCalledWith('/#people');
  view.unmount();
  render(await PersonPage({ params: Promise.resolve({ id }) }));
  await screen.findByRole('heading', { name: 'Sophie Turner' });
  expect(screen.getByRole('checkbox', { name: /Greeter/ })).toBeChecked();
  expect(screen.getByRole('button', { name: `Remove unavailable date ${end}` })).toBeVisible();
});
