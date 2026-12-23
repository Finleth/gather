import { useEffect, useState } from 'react';

export function SuccessToast({ text }: { text: string }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 2800);
    return () => window.clearTimeout(timer);
  }, []);

  return visible ? <div className="toast" role="status"><span aria-hidden="true">✓</span>{text}</div> : null;
}
