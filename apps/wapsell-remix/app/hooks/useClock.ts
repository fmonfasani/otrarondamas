import { useEffect, useState } from 'react';

/**
 * The time now for countdowns. The page is first drawn with the server's time (`serverNow`, from
 * the loader) on both sides, so the browser's first render matches the server's; then the
 * browser's own clock takes over and ticks every `everyMs`. A reload brings a new `serverNow`.
 */
export function useClock(serverNow: number, everyMs: number): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [serverNow, everyMs]);
  return now;
}
