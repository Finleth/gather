import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationList, type InboxItem } from '@gather/shared';
import { api } from '../_accounts/api';

type Change = { action: 'read' | 'dismiss'; id: string } | { action: 'read-all'; id?: never };

async function fetchInbox() {
  const { now, items } = notificationList.parse(await api('notifications'));
  return { items, offset: Date.parse(now) - Date.now() };
}

function groupActive(items: InboxItem[], now: number, change?: Change) {
  const groups = new Map<string, InboxItem[]>();
  let deadline = Infinity;
  for (const item of items) {
    const end = item.expiresAt ? Date.parse(item.expiresAt) : Infinity;
    if (end <= now) continue;
    const updating = change && (!change.id || change.id === item.id);
    if (updating && change.action === 'dismiss') continue;
    deadline = Math.min(deadline, end);
    const group = groups.get(item.id) ?? [];
    group.push(updating ? { ...item, read: true } : item);
    groups.set(item.id, group);
  }
  return { groups: [...groups.values()], deadline };
}

export function useInbox(userId: string, admin: boolean) {
  const client = useQueryClient();
  const queryKey = ['notifications', userId, admin];
  const inbox = useQuery({ queryKey, queryFn: fetchInbox, staleTime: 0 });
  const update = useMutation({
    mutationFn: (change: Change) => api(change.id ? `notifications/${change.id}/${change.action}` : 'notifications/read-all', {}),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  const [, tick] = useState(0);
  const offset = inbox.data?.offset ?? 0;
  const { groups, deadline } = groupActive(inbox.data?.items ?? [], Date.now() + offset,
    update.isPending ? update.variables : undefined);
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    let timer: number;
    function expire() {
      const remaining = deadline - offset - Date.now();
      if (remaining <= 0) tick(n => n + 1);
      else timer = window.setTimeout(expire, Math.min(2147483647, remaining));
    }
    expire();
    return () => window.clearTimeout(timer);
  }, [deadline, offset]);

  const { refetch } = inbox;
  useEffect(() => {
    let lastActivity = Date.now();
    function active() {
      if (Date.now() - lastActivity >= 300000) void refetch();
      lastActivity = Date.now();
    }
    const timer = window.setInterval(() => {
      if (document.hasFocus() && !document.hidden && Date.now() - lastActivity < 300000) void refetch();
    }, 60000);
    window.addEventListener('pointerdown', active);
    window.addEventListener('keydown', active);
    window.addEventListener('scroll', active, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      window.removeEventListener('scroll', active, true);
    };
  }, [refetch]);

  return { groups, inbox, update };
}
