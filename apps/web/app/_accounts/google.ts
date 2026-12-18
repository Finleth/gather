import type { GoogleStart } from '@gather/shared';
import { api } from './api';

export const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_ENABLED === 'true';

export async function beginGoogle(input: GoogleStart) {
  const path = input.intent === 'link' || input.intent === 'password' ? 'me/google/start' : 'auth/google/start';
  const response = await api(path, input);
  const url = new URL(response.url);
  if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth') {
    throw new Error('Invalid Google authorization address');
  }
  window.location.assign(url.href);
}
