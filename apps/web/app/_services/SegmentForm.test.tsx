import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialTeams } from '../_teams/fixtures';
import { initialServices, initialSlots } from './fixtures';
import { SegmentForm } from './SegmentForm';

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
