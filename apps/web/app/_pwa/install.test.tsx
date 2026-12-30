import { act, fireEvent, render, screen } from '@testing-library/react';
import { InstallCard, InstallProvider } from './Install';

function mount(agent: string, installed = false) {
  jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
  window.matchMedia = jest.fn().mockReturnValue({ matches: installed });
  return render(<InstallProvider><InstallCard /></InstallProvider>);
}

afterEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
  Reflect.deleteProperty(window, 'matchMedia');
});

it('shows Safari instructions on iOS and keeps them available in My account after dismissal', () => {
  const page = mount('iPhone');
  fireEvent.click(screen.getByRole('button', { name: 'How to install' }));
  expect(screen.getByText('Add to Home Screen')).toBeVisible();
  expect(screen.getByText('Open as Web App')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }));
  page.unmount();
  const next = mount('iPhone');
  expect(screen.queryByText('Install Gather')).toBeNull();
  next.rerender(<InstallProvider><InstallCard account /></InstallProvider>);
  expect(screen.getByText('Install Gather')).toBeVisible();
});

it('retains the Android prompt across navigation, prompts once on tap and hides after installation', async () => {
  const page = mount('Android');
  const prompt = jest.fn().mockResolvedValue({ outcome: 'accepted' });
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
  act(() => { window.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
  expect(prompt).not.toHaveBeenCalled();
  page.rerender(<InstallProvider><InstallCard account /></InstallProvider>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Install app' })); });
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull();
  act(() => { window.dispatchEvent(new Event('appinstalled')); });
  expect(screen.queryByText('Install Gather')).toBeNull();
});

it('offers Chrome menu instructions on Android without a prompt', () => {
  mount('Android');
  fireEvent.click(screen.getByRole('button', { name: 'How to install' }));
  expect(screen.getByText(/Chrome/)).toBeVisible();
});

it.each([['iPhone', true], ['Android', true], ['Desktop', false]] as const)(
  'does not advertise installation for %s with standalone=%s', (agent, installed) => {
    mount(agent, installed);
    expect(screen.queryByText('Install Gather')).toBeNull();
  });
