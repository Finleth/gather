import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import Home from './page';
import Login from './login/page';
import { MonthCalendar } from './_scheduling/Calendar';
import { PasswordField } from './_accounts/Fields';
import { SegmentOptions } from './_availability/SegmentPreferenceFields';
import { signIn } from './_accounts/preview';

jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }) }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  signIn('jordan');
});

it('keeps the People icon in the desktop, mobile and sign-in branding', () => {
  const view = render(<Home />);
  const people = within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('button', { name: 'People' }).querySelector('svg')!.innerHTML;
  for (const brand of ['.brand', '.mobile-brand']) {
    expect(view.container.querySelector(brand + ' .brand-mark svg')?.innerHTML).toBe(people);
  }
  view.rerender(<Login />);
  expect(view.container.querySelector('.auth-brand .brand-mark svg')?.innerHTML).toBe(people);
});

it('provides a named home link, distinct Services icon, main-content skip link and page title', async () => {
  const user = userEvent.setup();
  render(<Home />);
  const skip = screen.getByRole('link', { name: 'Skip to content' });
  expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  expect(screen.getByRole('link', { name: 'Gather home' })).toBeInTheDocument();
  const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
  const services = nav.getByRole('button', { name: 'Services' });
  expect(services.querySelector('svg')?.innerHTML).not.toBe(nav.getByRole('button', { name: 'Schedule' }).querySelector('svg')?.innerHTML);
  expect(document.title).toBe('Overview | Gather');
  await user.click(skip);
  expect(screen.getByRole('main')).toHaveFocus();
  await user.click(services);
  expect(document.title).toBe('Services | Gather');
  // Client routing can reapply the route's metadata after the section changes.
  await act(async () => { document.title = 'Overview | Gather'; });
  expect(document.title).toBe('Services | Gather');
});

it('names the preview dialog and restores focus after Escape', async () => {
  const user = userEvent.setup();
  render(<Home />);
  const trigger = screen.getByRole('button', { name: 'Generate schedule' });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Generate schedule' });
  expect(dialog.tagName).toBe('DIALOG');
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it.each(['[MouseLeft]', '[TouchA]'])('dismisses the preview dialog only when %s starts and ends on the backdrop', async keys => {
  const user = userEvent.setup();
  render(<Home />);
  const trigger = screen.getByRole('button', { name: 'Generate schedule' });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Generate schedule' });
  jest.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
    x: 50, y: 50, left: 50, top: 50, right: 450, bottom: 350, width: 400, height: 300, toJSON: () => ({}),
  });
  const inside = { clientX: 60, clientY: 60 };
  const outside = { clientX: 20, clientY: 20 };

  await user.click(within(dialog).getByLabelText('Start date'));
  await user.pointer({ keys: '[MouseLeft]', target: dialog, coords: inside });
  await user.pointer([
    { keys: '[MouseLeft>]', target: dialog, coords: inside },
    { keys: '[/MouseLeft]', target: dialog, coords: outside },
  ]);
  expect(dialog).toBeInTheDocument();

  await user.pointer({ keys, target: dialog, coords: outside });
  expect(dialog).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('gives each service action its own accessible name', async () => {
  const user = userEvent.setup();
  render(<Home />);
  await user.click(screen.getByRole('button', { name: 'Services' }));
  expect(screen.getByRole('button', { name: 'Edit service: Sunday morning service' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add segment: Wednesday evening' })).toBeInTheDocument();
});

it('provides a single tab stop for dates and supports keyboard movement within the month', async () => {
  const user = userEvent.setup();
  const select = jest.fn();
  render(<MonthCalendar today="2026-12-23" events={[]} selectedDate="2026-12-23" onSelect={select} />);
  const day = screen.getByRole('button', { name: 'Wednesday, December 23, 2026' });
  expect(day).toHaveAttribute('tabindex', '0');
  expect(screen.getByRole('button', { name: 'Thursday, December 24, 2026' })).toHaveAttribute('tabindex', '-1');
  act(() => day.focus());
  await user.keyboard('{ArrowRight}');
  const next = screen.getByRole('button', { name: 'Thursday, December 24, 2026' });
  expect(next).toHaveFocus();
  expect(next).toHaveAttribute('tabindex', '0');
  expect(select).not.toHaveBeenCalled();
  await user.keyboard('{Enter}');
  expect(select).toHaveBeenCalledWith('2026-12-24');
  await user.keyboard('{End}{ArrowRight}{PageDown}');
  expect(screen.getByRole('button', { name: 'Wednesday, January 27, 2027' })).toHaveAttribute('tabindex', '0');
});

it('associates password instructions and errors with the field', () => {
  render(<PasswordField label="New password" hint="Use at least 8 characters." error="Choose a different password." />);
  const input = screen.getByLabelText('New password', { exact: true });
  expect(input).toHaveAccessibleDescription('Use at least 8 characters. Choose a different password.');
  expect(input).toHaveAttribute('aria-invalid', 'true');
});

it('announces frequency as a percentage and includes the parent service', () => {
  render(<SegmentOptions segments={[{ id: 'g', name: 'Greeter', serviceId: 's', serviceName: 'Sunday service', staffingMode: 'count' }]}
    selectedIds={['g']} frequencies={{ g: 75 }} onToggle={jest.fn()} onFrequency={jest.fn()} />);
  expect(screen.getByRole('slider', { name: 'Greeter frequency — Sunday service' })).toHaveAttribute('aria-valuetext', '75 percent');
});

it('keeps accessible styling tokens and reserves room for focused mobile controls', () => {
  const css = postcss.parse(readFileSync(join(__dirname, 'globals.css'), 'utf8'));
  const declarations = new Map<string, string>();
  css.walkDecls(decl => { declarations.set(decl.prop, decl.value); });
  function luminance(color: string) {
    const channels = color.match(/[a-f0-9]{2}/gi)!.map(hex => parseInt(hex, 16) / 255);
    return channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  }
  function contrast(a: string, b: string) {
    const values = [luminance(a), luminance(b)].sort((left, right) => right - left);
    return (values[0] + 0.05) / (values[1] + 0.05);
  }
  const token = (name: string) => declarations.get('--color-' + name)!;
  for (const background of ['#ffffff', token('canvas'), token('mint')]) {
    expect(contrast(token('soft'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('focus'), background)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(token('primary'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
  for (const field of [token('field-surface'), token('field-active')]) {
    expect(contrast(token('soft'), field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('field-focus'), field)).toBeGreaterThanOrEqual(3);
  }
  for (const surface of ['#ffffff', token('canvas'), token('field-surface'), token('field-active')]) {
    expect(contrast(token('control-border'), surface)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(token('field-surface'), '#ffffff')).toBeLessThanOrEqual(1.05);
  expect(contrast(token('control-border'), '#ffffff')).toBeLessThanOrEqual(3.2);
  expect(contrast(token('field-focus'), '#ffffff')).toBeGreaterThanOrEqual(3);
  expect(declarations.get('scroll-padding-bottom')).toContain('mobile-nav-height');
  const filterRules: string[] = [];
  css.walkRules('.page-filter select', rule => { filterRules.push(rule.toString()); });
  expect(filterRules.join('')).not.toMatch(/outline:\s*0/);
});

it('uses subtle button boundaries while keeping editable field boundaries and focus visible', () => {
  const styles = postcss.parse(readFileSync(join(__dirname, 'globals.css'), 'utf8'));
  const accounts = postcss.parse(readFileSync(join(__dirname, '_accounts', 'accounts.css'), 'utf8'));
  const rulesFor = (css: postcss.Root, selector: string) => {
    const rules: string[] = [];
    css.walkRules(selector, rule => { rules.push(rule.toString()); });
    return rules.join('\n');
  };

  for (const selector of ['.button.secondary', '.month-controls button', '.row-action', '.compact-pill.person-event-more', '.page-filter']) {
    expect(rulesFor(styles, selector)).toContain('var(--color-button-border)');
    expect(rulesFor(styles, selector)).not.toContain('var(--color-control-border)');
  }
  expect(rulesFor(styles, '.compact-pill.person-event-more')).not.toMatch(/text-decoration:\s*underline/);
  expect(rulesFor(styles, '.compact-pill.person-event-more')).not.toMatch(/min-[hw]-/);
  const overflowBadgeTarget = rulesFor(styles, '.compact-pill.person-event-more::after');
  expect(overflowBadgeTarget).toContain('width: max(100%, 24px)');
  expect(overflowBadgeTarget).toContain('height: max(100%, 24px)');
  expect(rulesFor(accounts, '.settings-button')).toContain('var(--color-button-border)');
  const filledFields = styles.toString();
  expect(filledFields).toContain('background-color: var(--color-field-surface)');
  expect(filledFields).toContain('background-color: var(--color-field-active)');
  const sharedFieldRules: string[] = [];
  styles.walkRules(rule => {
    if (rule.selector.includes('.auth-form input') && rule.selector.includes('.modal-form select') && !rule.selector.includes(':focus')) {
      sharedFieldRules.push(rule.toString());
    }
  });
  expect(sharedFieldRules.join(' ')).toContain('border: 1px solid var(--color-control-border)');
  expect(rulesFor(styles, '.modal-form select')).not.toContain('border: 1px solid transparent');
  expect(rulesFor(styles, '.modal-form label:has(> select)::after')).toContain('color: var(--color-soft)');
  expect(filledFields).toContain('@media (forced-colors: active)');
  expect(filledFields).toContain('outline: 1px solid var(--color-field-focus)');
  expect(filledFields).not.toContain('border-bottom-color: var(--color-control-border)');
  expect(rulesFor(accounts, '.auth-form input:focus')).not.toContain('outline:');
});

it('keeps field styling out of the sign-in and account menu controls', async () => {
  const user = userEvent.setup();
  const page = render(<Login />);
  expect(screen.queryByRole('button', { name: /contrast fields/i })).not.toBeInTheDocument();
  page.unmount();

  render(<Home />);
  await user.click(screen.getByRole('button', { name: 'Account menu' }));
  expect(screen.queryByRole('button', { name: /contrast fields/i })).not.toBeInTheDocument();
});
