import { useMemo, useSyncExternalStore } from 'react';
import { approvalsKey, initialApprovals } from '../approvals';

export type Profile = { firstName: string; lastName: string; phone: string };
export type PreviewAccount = Profile & {
  id: string;
  username?: string;
  email: string;
  requested: string;
  sessionVersion?: number;
  googleId?: string;
  status: 'unverified' | 'pending' | 'active' | 'declined';
};

export const googleProfiles = [
  { id: 'sample-jordan', firstName: 'Jordan', lastName: 'Rivera', email: 'jordan@example.com' },
  { id: 'sample-taylor', firstName: 'Taylor', lastName: 'Chen', email: 'taylor@example.com' },
  { id: 'sample-alex', firstName: 'Alex', lastName: 'Morgan', email: 'alex@example.com' },
  { id: 'sample-sam', firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com' },
];
export type GoogleProfile = typeof googleProfiles[number];

const sessionKey = 'gather-preview-user';
const changeEvent = 'gather-accounts-changed';
const example: PreviewAccount = {
  id: 'example', firstName: 'Alex', lastName: 'Morgan', username: 'alex',
  phone: '', email: 'alex@example.com', requested: 'Yesterday', status: 'active',
};

const previewAdmin: PreviewAccount = {
  id: 'admin', firstName: 'Jordan', lastName: 'Rivera', username: 'jordan',
  googleId: 'sample-jordan',
  phone: '', email: 'jordan@example.com', requested: 'Yesterday', status: 'active',
};

// Older preview requests had a single name and went straight to review.
function decode(raw: string | null): PreviewAccount[] {
  const rows: ((PreviewAccount & { googleOnly?: boolean }) | typeof initialApprovals[number])[] = raw ? JSON.parse(raw) : initialApprovals;
  const accounts = rows.map(row => {
    if ('status' in row) {
      // Early Google signups collected a username without setting up password sign-in.
      if (row.googleOnly) {
        delete row.username;
        delete row.googleOnly;
      }
      return row.id === previewAdmin.id ? { ...previewAdmin, ...row } : row;
    }
    const [firstName, ...rest] = row.name.split(' ');
    return {
      ...row, firstName, lastName: rest.join(' '), phone: '',
      username: row.id === 'a1' ? 'sophie' : row.id === 'a2' ? 'ethan' : '',
      status: 'pending' as const,
    };
  });
  for (const sample of [example, previewAdmin]) {
    if (!accounts.some(account => account.id === sample.id)) accounts.push(sample);
  }
  return accounts;
}

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(changeEvent, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(changeEvent, refresh);
  };
}

function snapshot() {
  try {
    return localStorage.getItem(approvalsKey);
  } catch {
    return null;
  }
}

export function useAccounts() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => {
    try {
      return decode(raw);
    } catch {
      return [];
    }
  }, [raw]);
}

// Tabs select a member independently. Changing or resetting a password invalidates older selections for that member.
function selection(account: PreviewAccount) {
  return account.sessionVersion ? `${account.id}:${account.sessionVersion}` : account.id;
}

export function usePreviewSession() {
  const accounts = useAccounts();
  const selected = useSyncExternalStore(subscribe, () => {
    try {
      return sessionStorage.getItem(sessionKey);
    } catch {
      return null;
    }
  }, () => undefined);
  const account = selected === undefined ? undefined : accounts.find(row => selection(row) === selected) ?? null;
  return { accounts, account };
}

function save(accounts: PreviewAccount[]) {
  localStorage.setItem(approvalsKey, JSON.stringify(accounts));
  window.dispatchEvent(new Event(changeEvent));
}

export function signOut() {
  sessionStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event(changeEvent));
}

export function finishPasswordUpdate(mode: 'change' | 'recovery') {
  const selected = sessionStorage.getItem(sessionKey);
  if (!selected) return false;
  const accounts = decode(localStorage.getItem(approvalsKey));
  const current = accounts.find(account => selection(account) === selected);
  if (!current) {
    signOut();
    return false;
  }

  const updated = { ...current, sessionVersion: (current.sessionVersion ?? 0) + 1 };
  const next = accounts.map(account => account === current ? updated : account);
  // Notify this tab only after the shared version and its own selection agree.
  localStorage.setItem(approvalsKey, JSON.stringify(next));
  if (mode === 'change') select(updated);
  else signOut();
  return true;
}

function select(account: PreviewAccount) {
  sessionStorage.setItem(sessionKey, selection(account));
  window.dispatchEvent(new Event(changeEvent));
}

function startSession(account?: PreviewAccount) {
  if (!account) return null;
  select(account);
  return account.status === 'active' ? '/' : '/account';
}

export function signIn(username: string) {
  const key = username.toLowerCase();
  if (!key) return null;
  return startSession(decode(snapshot()).find(row => row.username?.toLowerCase() === key));
}

export function signInWithGoogle(googleId: string) {
  return startSession(decode(snapshot()).find(row => row.googleId === googleId));
}

export const googleTaken = 'That Google account is already linked. Choose another account.';

export function linkGoogle(id: string, googleId: string) {
  const accounts = decode(localStorage.getItem(approvalsKey));
  const account = accounts.find(row => row.id === id);
  if (!account || account.googleId || accounts.some(row => row.googleId === googleId)) return false;
  save(accounts.map(row => row === account ? { ...row, googleId } : row));
  return true;
}

function usernameError(accounts: PreviewAccount[], username: string) {
  if (!username) return 'Choose a username.';
  const key = username.toLowerCase();
  if (accounts.some(row => row.username?.toLowerCase() === key)) return 'That username is taken. Choose a different one.';
  return null;
}

export function addPasswordSignIn(username: string) {
  const accounts = decode(localStorage.getItem(approvalsKey));
  const selected = sessionStorage.getItem(sessionKey);
  const current = accounts.find(row => selection(row) === selected);
  if (!current?.googleId || current.status !== 'active' || current.username) return 'Password setup is unavailable.';
  const problem = usernameError(accounts, username);
  if (problem) return problem;
  save(accounts.map(row => row === current ? { ...row, username } : row));
  return null;
}

type Registration = (Profile & { username: string; email: string }) | { google: GoogleProfile };

export function register(input: Registration) {
  const accounts = decode(localStorage.getItem(approvalsKey));
  const id = 'request-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
  let account: PreviewAccount;
  if ('google' in input) {
    const { id: googleId, firstName, lastName, email } = input.google;
    if (accounts.some(row => row.googleId === googleId)) return googleTaken;
    account = { id, googleId, firstName, lastName, email, phone: '', requested: 'Today', status: 'pending' };
  } else {
    const problem = usernameError(accounts, input.username);
    if (problem) return problem;
    account = { ...input, id, requested: 'Today', status: 'unverified' };
  }
  save([account, ...accounts]);
  select(account);
  return null;
}

export function updateAccount(id: string, changes: Profile | Pick<PreviewAccount, 'status'>) {
  const accounts = decode(localStorage.getItem(approvalsKey));
  save(accounts.map(account => account.id === id ? { ...account, ...changes } : account));
}

export const storageError = 'Couldn’t save the preview. Check browser storage and try again.';
