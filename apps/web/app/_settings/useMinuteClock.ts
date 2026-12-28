import { useEffect, useState } from 'react';

export function useMinuteClock(enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    let timer: number;
    function tick() {
      const current = Date.now();
      setNow(current);
      timer = window.setTimeout(tick, 60_000 - current % 60_000);
    }
    function refresh() {
      window.clearTimeout(timer);
      tick();
    }
    tick();
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [enabled]);
  return now;
}
