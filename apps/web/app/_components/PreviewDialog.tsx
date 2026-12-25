import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { useModal } from './useModal';

export function PreviewDialog({ headingId, children, onClose }: { headingId: string; children: ReactNode; onClose: () => void }) {
  const dialog = useModal(onClose);
  return <dialog {...dialog} className="modal-card preview-dialog" aria-labelledby={headingId}>
    <button type="button" className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
    {children}
  </dialog>;
}
