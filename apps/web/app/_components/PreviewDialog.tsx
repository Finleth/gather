import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { useModal } from './useModal';

export function PreviewDialog({ headingId, children, onClose, busy = false }: {
  headingId: string; children: ReactNode; onClose: () => void; busy?: boolean;
}) {
  const dialog = useModal(onClose, !busy);
  return <dialog {...dialog} className="modal-card preview-dialog" aria-labelledby={headingId}>
    <button type="button" className="modal-close" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" /></button>
    {children}
  </dialog>;
}
