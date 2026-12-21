import { renderEmailLayout } from './layout';

export type AccountEmail =
  | { kind: 'verify' | 'reset' | 'pending' | 'active' | 'team_joined' | 'team_left' | 'team_removed'; actionUrl: string }
  | { kind: 'declined' };

type LinkedTemplate = {
  subject: string;
  title: string;
  body: string;
  actionLabel: string;
  note?: string;
};

const linkedTemplates: Record<Extract<AccountEmail, { actionUrl: string }>['kind'], LinkedTemplate> = {
  verify: {
    subject: 'Verify your Gather email',
    title: 'Verify your email',
    body: 'Confirm your email address within 24 hours to submit your Gather account for review.',
    actionLabel: 'Verify email',
    note: 'If you didn’t create a Gather account, you can ignore this email.',
  },
  reset: {
    subject: 'Reset your Gather password',
    title: 'Reset your password',
    body: 'Use the link below to reset your Gather password. This link expires in 30 minutes.',
    actionLabel: 'Reset password',
    note: 'If you didn’t request a password reset, you can ignore this email.',
  },
  pending: {
    subject: 'Gather account awaiting review',
    title: 'New account request',
    body: 'A verified Gather account is waiting for your review.',
    actionLabel: 'Review account requests',
    note: 'After signing in, open Account approvals to review the request.',
  },
  active: {
    subject: 'Your Gather account is approved',
    title: 'Your account is approved',
    body: 'Your Gather account has been approved. You can now sign in and access your workspace.',
    actionLabel: 'Open Gather',
  },
  team_joined: {
    subject: 'Gather team membership updated', title: 'A member joined a team',
    body: 'A volunteer joined a team in Gather. Visit People to review the current team memberships.', actionLabel: 'View people',
  },
  team_left: {
    subject: 'Gather team membership updated', title: 'A member left a team',
    body: 'A volunteer left a team in Gather. Visit People to review the current team memberships.', actionLabel: 'View people',
  },
  team_removed: {
    subject: 'Gather team membership updated', title: 'A team membership was removed',
    body: 'An admin removed a volunteer from a team in Gather. Visit People to review the current team memberships.', actionLabel: 'View people',
  },
};

export function renderAccountEmail(message: AccountEmail) {
  if (message.kind === 'declined') {
    return {
      subject: 'Gather account request declined',
      ...renderEmailLayout({
        title: 'Account request declined',
        body: 'Your Gather account request was declined.',
        note: 'Contact your team if you think this was a mistake.',
      }),
    };
  }

  const { subject, actionLabel, ...content } = linkedTemplates[message.kind];
  return { subject, ...renderEmailLayout({ ...content, action: { label: actionLabel, url: message.actionUrl } }) };
}
