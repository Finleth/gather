import { useRef } from 'react';
import type { InboxItem } from '@gather/shared';
import { Icon } from '../_components/Icon';
import { dateLabel, formatTimeInputValue } from '../_scheduling/schedule';
import { useInbox } from './useInbox';

type Props = {
  userId: string;
  admin: boolean;
  onOpen: (target: InboxItem['target'], date?: string) => void;
};

function summary(group: InboxItem[]) {
  const [first] = group;
  if (!first.date || !first.time) return first.body;
  if (group.length === 1) return `${first.body} · ${dateLabel(first.date)} at ${formatTimeInputValue(first.time)}`;
  const last = group[group.length - 1];
  const range = last.date === first.date ? dateLabel(first.date) : dateLabel(first.date) + ' – ' + dateLabel(last.date!);
  return `${group.length} services · ${range}`;
}

export function NotificationButton({ userId, admin, onOpen }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const { groups, inbox, update } = useInbox(userId, admin);
  const unread = groups.filter(group => group.some(item => !item.read)).length;

  function open(item: InboxItem, read: boolean) {
    const navigate = () => {
      panel.current?.hidePopover?.();
      onOpen(item.target, item.date ?? undefined);
    };
    if (read) navigate();
    else update.mutate({ action: 'read', id: item.id }, { onSuccess: navigate });
  }

  return <>
    <button className="notification-button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      popoverTarget="notifications" onClick={() => { if (!inbox.isFetching) void inbox.refetch(); }}>
      <Icon name="bell" />
      {unread > 0 && <span className="notification-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    <div ref={panel} className="panel notification-panel" id="notifications" popover="auto" aria-labelledby="notifications-title">
      <header className="flex items-center justify-between flex-wrap gap-2">
        <h2 id="notifications-title">Notifications</h2>
        {unread > 0 && <button className="text-button" disabled={update.isPending}
          onClick={() => update.mutate({ action: 'read-all' })}>Mark all as read</button>}
      </header>
      {inbox.isPending ? <p role="status">Loading notifications…</p>
        : inbox.isError ? <p role="alert">Unable to load notifications. <button className="text-button" onClick={() => inbox.refetch()}>Retry</button></p>
          : !groups.length && <p className="mb-0">No notifications.</p>}
      {update.isError && <p role="alert">Unable to update notifications. Please try again.</p>}
      {!!groups.length && <ul className="list-none m-0 mt-2 p-0">
        {groups.map(group => {
          const [item] = group;
          const read = group.every(row => row.read);
          const title = group.length > 1 ? 'Schedule updated' : item.title;
          return <li key={item.id} className="notification-row" data-unread={!read}>
            <button className="notification-open" disabled={update.isPending} onClick={() => open(item, read)}>
              <strong>{!read && <span className="sr-only">Unread. </span>}{title}</strong>
              <span>{summary(group)}</span>
            </button>
            <button className="icon-button" disabled={update.isPending} aria-label={`Dismiss ${title}, ${summary(group)}`}
              onClick={() => update.mutate({ action: 'dismiss', id: item.id })}><Icon name="close" /></button>
          </li>;
        })}
      </ul>}
    </div>
  </>;
}
