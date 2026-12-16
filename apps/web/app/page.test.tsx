import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from './page';

describe('Home page', () => {
  it('shows the workspace overview', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { name: /Good morning, Jordan/ })).toBeInTheDocument();
  });

  it('lists roles in time order within each service and reorders edited times', async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Services' })).toBeInTheDocument();
    const serviceRoles = (service: string) => within(screen.getByRole('list', { name: `${service} roles` })).getAllByRole('listitem');
    const roleNames = (service: string) => serviceRoles(service).map(row => within(row).getByRole('heading').textContent);

    expect(roleNames('Sunday morning service')).toEqual([
      'Pick up donuts', 'Greeter', 'Room setup', 'Prelude', 'Orchestra · Hymns 1–3',
      'Hymns 1–3', 'Closing hymn', 'Offertory', 'Communion',
    ]);
    expect(within(serviceRoles('Sunday morning service')[0]).getByText('8:00 AM')).toBeInTheDocument();
    expect(roleNames('Wednesday evening')).toEqual(['Room reset']);

    await user.click(screen.getByRole('button', { name: 'Edit Pick up donuts' }));
    const roleTime = screen.getByRole('textbox', { name: 'Role time' });
    await user.clear(roleTime);
    await user.type(roleTime, '12:00 PM');
    await user.click(screen.getByRole('button', { name: 'Save role' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter service roles by team' }), 'welcome');
    expect(roleNames('Sunday morning service')).toEqual(['Greeter', 'Pick up donuts']);
  });
});
