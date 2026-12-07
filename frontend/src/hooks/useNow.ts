import { useEffect, useState } from 'react';

/**
 * The time now, in milliseconds, read again every `everyMs`: for wording that goes stale while a screen stays open,
 * such as "Just now" or a speed.
 */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
