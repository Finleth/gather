import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../_accounts/api';

export function useChurchDate(userId: string, enabled: boolean) {
  const settings = useQuery({
    queryKey: ['settings', userId], enabled,
    queryFn: async () => new Intl.DateTimeFormat('sv-SE', { timeZone: (await api('settings')).timezone }),
    staleTime: 60000,
  });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return { today: settings.data?.format(now), failed: settings.isError, retry: settings.refetch };
}
