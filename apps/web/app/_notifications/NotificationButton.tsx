import { Icon } from '../_components/Icon';

export function NotificationButton() {
  return <>
    <button className="notification-button" aria-label="Notifications" popoverTarget="notifications"><Icon name="bell" /></button>
    <div className="panel notification-panel" id="notifications" popover="auto">
      <strong>Sample notification</strong>
      <p className="mb-0">The Sunday and Wednesday schedules are ready to view.</p>
    </div>
  </>;
}
