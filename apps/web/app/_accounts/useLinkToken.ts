import { useEffect, useState } from 'react';
import { token } from '@gather/shared';

export function useLinkToken(key: 'token' | 'invite', enabled = true) {
  const [value, setValue] = useState<string>();
  useEffect(() => {
    if (!enabled) return;
    const result = token.safeParse(new URLSearchParams(window.location.hash.slice(1)).get(key));
    window.history.replaceState(window.history.state, '', window.location.pathname);
    setValue(previous => previous ?? (result.success ? result.data : ''));
  }, [key, enabled]);
  return value;
}
