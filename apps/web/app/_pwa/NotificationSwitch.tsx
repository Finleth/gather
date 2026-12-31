export function NotificationSwitch({ label, checked, disabled, onChange }: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <button type="button" role="switch" aria-checked={checked} disabled={disabled}
    className="notification-switch flex min-h-11 w-full items-center justify-between gap-3 border-0 bg-transparent px-0 py-2 text-left font-semibold enabled:cursor-pointer disabled:opacity-60"
    onClick={() => onChange(!checked)}>
    {label}
    <span className="notification-switch-track" aria-hidden="true" />
  </button>;
}
