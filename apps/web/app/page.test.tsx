import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from './page';

describe('Home page', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows the workspace overview', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { name: /Good morning, Jordan/ })).toBeInTheDocument();
  });

  it('shows people’s roles as event badges with a per-person overflow toggle', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('community-scheduler-v9-events', '[]');
    render(<Home />);

    expect(screen.getByRole('button', { name: /more events for Emily Chen/, expanded: false })).toBeInTheDocument();
    expect(screen.queryByText(/avg\. frequency/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'People' }));
    expect(screen.getByRole('columnheader', { name: 'Events' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /frequency/i })).not.toBeInTheDocument();
    const emily = within(screen.getByRole('row', { name: /Emily Chen/ }));
    expect(emily.getByText('Greeter')).toBeInTheDocument();
    expect(emily.getByText('Pick up donuts')).toBeInTheDocument();
    expect(emily.getByText('Prelude')).toBeInTheDocument();
    expect(emily.queryByText('Closing hymn')).not.toBeInTheDocument();
    await user.click(emily.getByRole('button', { name: /\+3 more events/, expanded: false }));
    expect(emily.getByText('Closing hymn')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Noah Williams/ })).queryByText('Closing hymn')).not.toBeInTheDocument();
    await user.click(emily.getByRole('button', { name: /Show less/, expanded: true }));
    expect(emily.queryByText('Closing hymn')).not.toBeInTheDocument();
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

    await user.click(screen.getAllByRole('button', { name: 'Edit service' })[0]);
    const editTime = screen.getByLabelText('Time');
    expect(editTime).toHaveValue('00:00');
    fireEvent.change(editTime, { target: { value: '12:00' } });
    await saveService();
    expect(serviceNames()).toEqual(['Sunday morning service', 'Additional service', 'Wednesday evening']);
    expect(screen.getByText(/Sunday · 12:00 PM/)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Edit service' })[1]);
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

    await user.click(screen.getAllByRole('button', { name: 'Edit service' })[2]);
    expect(screen.getByLabelText('Day of month')).toHaveValue(1);
    expect(screen.getByLabelText('Time')).toHaveValue('13:00');
  });

  it('lists roles in time order within each service and reorders edited times', async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Services' })).toBeInTheDocument();
    const serviceRoles = (service: string) => within(screen.getByRole('list', { name: `${service} roles` })).getAllByRole('listitem');
    const roleNames = (service: string) => serviceRoles(service).map(row => within(row).getByRole('heading').textContent);
    const sundayToggle = screen.getByRole('button', { name: 'Show roles for Sunday morning service', expanded: false });
    const wednesdayToggle = screen.getByRole('button', { name: 'Show roles for Wednesday evening', expanded: false });
    expect(screen.queryAllByRole('list', { name: / roles$/ })).toHaveLength(0);

    await user.click(sundayToggle);
    expect(sundayToggle).toHaveAccessibleName('Hide roles for Sunday morning service');
    expect(sundayToggle).toHaveAttribute('aria-expanded', 'true');
    expect(wednesdayToggle).toHaveAttribute('aria-expanded', 'false');
    expect(roleNames('Sunday morning service')).toEqual([
      'Pick up donuts', 'Greeter', 'Room setup', 'Prelude', 'Orchestra · Hymns 1–3',
      'Hymns 1–3', 'Closing hymn', 'Offertory', 'Communion',
    ]);
    expect(within(serviceRoles('Sunday morning service')[0]).getByText('8:00 AM')).toBeInTheDocument();

    await user.click(wednesdayToggle);
    expect(roleNames('Wednesday evening')).toEqual(['Room reset']);
    await user.keyboard('{Enter}');
    expect(wednesdayToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Wednesday evening roles' })).not.toBeInTheDocument();
    expect(sundayToggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(screen.getByRole('button', { name: 'Edit Pick up donuts' }));
    const roleTime = screen.getByLabelText('Role time');
    expect(roleTime).toHaveValue('08:00');
    fireEvent.change(roleTime, { target: { value: '12:00' } });
    await user.click(screen.getByRole('button', { name: 'Save role' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter service roles by team' }), 'welcome');
    expect(roleNames('Sunday morning service')).toEqual(['Greeter', 'Pick up donuts']);
  });
});
