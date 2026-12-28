import { useQuery } from '@tanstack/react-query';
import { api } from '../_accounts/api';
import { useMinuteClock } from './useMinuteClock';

export function useChurchDate(userId: string, enabled: boolean) {
  const settings = useQuery({
    queryKey: ['settings', userId], enabled,
    queryFn: async () => new Intl.DateTimeFormat('sv-SE', { timeZone: (await api('settings')).timezone }),
    staleTime: 60000,
  });
  const now = useMinuteClock(enabled);
  return { today: settings.data?.format(now), timezone: settings.data?.resolvedOptions().timeZone,
    now, failed: settings.isError, retry: settings.refetch };
}
