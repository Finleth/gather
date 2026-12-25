import { useLayoutEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';

function isOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  // The native dialog receives backdrop events along with clicks on its own padding.
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function useModal(onClose: () => void, canDismiss = true) {
  const dialog = useRef<HTMLDialogElement>(null);
  const startedOnBackdrop = useRef(false);
  const [trigger] = useState(() => typeof document === 'undefined' ? null : document.activeElement);

  useLayoutEffect(() => {
    const element = dialog.current!;
    if (element.showModal) element.showModal();
    else {
      // jsdom does not implement the native dialog methods.
      element.open = true;
      if (!element.contains(document.activeElement)) element.querySelector<HTMLElement>('button, input, select')?.focus();
    }
    element.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => {
      element.close?.();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
      else document.getElementById('main-content')?.focus({ preventScroll: true });
    };
  }, [trigger]);

  return {
    ref: dialog,
    onCancel(event: SyntheticEvent<HTMLDialogElement>) {
      event.preventDefault();
      if (canDismiss) onClose();
    },
    onPointerDown(event: MouseEvent<HTMLDialogElement>) {
      startedOnBackdrop.current = isOnBackdrop(event);
      if (startedOnBackdrop.current) event.preventDefault();
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      const clickedBackdrop = startedOnBackdrop.current && isOnBackdrop(event);
      startedOnBackdrop.current = false;
      if (canDismiss && clickedBackdrop) onClose();
    },
  };
}
