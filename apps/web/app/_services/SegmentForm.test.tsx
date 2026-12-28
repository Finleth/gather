import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialTeams } from '../_teams/fixtures';
import { initialServices, initialSlots } from './fixtures';
import { SegmentForm } from './SegmentForm';

it('edits and clears the optional printed column heading', async () => {
  const user = userEvent.setup();
  const onSave = jest.fn();
  const slot = { ...initialSlots[0], printName: 'Welcome' };
  render(<SegmentForm services={initialServices} teams={initialTeams} slot={slot} serviceId={slot.serviceId} onSave={onSave} />);
  const field = screen.getByRole('textbox', { name: 'Print name (optional)' });
  expect(field).toHaveValue('Welcome');
  await user.clear(field);
  await user.type(field, '  Door  ');
  await user.click(screen.getByRole('button', { name: 'Save segment' }));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: slot.name, printName: 'Door' }));
  await user.clear(field);
  await user.click(screen.getByRole('button', { name: 'Save segment' }));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: slot.name, printName: null }));
});

it('keeps the segment identity and team when adjusting its service weeks', async () => {
  const user = userEvent.setup();
  const onSave = jest.fn();
  const slot = initialSlots.find(item => item.id === 'orchestra')!;
  render(<SegmentForm services={initialServices} teams={initialTeams} peopleCount={3}
    slot={slot} serviceId={slot.serviceId} onSave={onSave} />);
  await user.click(screen.getByLabelText('1st'));
  await user.click(screen.getByLabelText('3rd'));
  await user.click(screen.getByRole('button', { name: 'Save segment' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one week when this service occurs.');
  expect(screen.getByRole('group', { name: 'Include this segment on service weeks' })).toHaveAccessibleDescription('Choose at least one week when this service occurs.');
  expect(onSave).not.toHaveBeenCalled();
  await user.click(screen.getByLabelText('1st'));
  await user.click(screen.getByRole('button', { name: 'Save segment' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    id: slot.id, teamId: slot.teamId, weeksOfMonth: [1], firstOnly: true, staffing: slot.staffing,
  }));
  expect(slot.weeksOfMonth).toEqual([1, 3]);
});

it('edits assignment link mode and saves sources in priority order', async () => {
  const user = userEvent.setup();
  const onSave = jest.fn();
  const slot = initialSlots.find(item => item.id === 'hymn4')!;
  const sources = initialSlots.filter(item => ['hymns', 'prelude'].includes(item.id));
  render(<SegmentForm services={initialServices} teams={initialTeams}
    slot={slot} serviceId={slot.serviceId} onSave={onSave} linkSources={sources} />);
  await user.selectOptions(screen.getByLabelText('Linked assignment'), 'required');
  await user.selectOptions(screen.getByLabelText('Priority 1 source'), 'prelude');
  await user.click(screen.getByRole('button', { name: 'Add fallback source' }));
  await user.selectOptions(screen.getByLabelText('Priority 2 source'), 'hymns');
  await user.click(screen.getByRole('button', { name: 'Save segment' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    assignmentLink: { mode: 'required', sourceSegmentIds: ['prelude', 'hymns'] },
  }));
});
