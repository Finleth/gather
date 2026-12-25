'use client';

import { useEffect } from 'react';

export function PageTitle({ title }: { title: string }) {
  useEffect(() => {
    const label = `${title} | Gather`;
    function updateTitle() {
      if (document.title !== label) document.title = label;
    }
    updateTitle();
    // App Router metadata can be reapplied after a hash-only navigation.
    const observer = new MutationObserver(updateTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
  return null;
}
