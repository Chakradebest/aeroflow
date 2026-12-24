import { useEffect, useState } from 'react';

/** The time, renewed at every full second. Only for showing it: nothing is counted here. */
export function useNow(running = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    let timer = 0;
    const tick = () => {
      setNow(Date.now());
      timer = window.setTimeout(tick, 250 - (Date.now() % 250));
    };
    tick();
    return () => clearTimeout(timer);
  }, [running]);
  return now;
}
