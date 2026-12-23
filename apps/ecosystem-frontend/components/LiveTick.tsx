'use client';
import { useEffect, useRef } from 'react';

/** Calls `load` on a timer (and when the tab becomes visible) so figures stay current without a manual refresh. */
export default function LiveTick({ load, ms = 15000 }: { load: () => unknown; ms?: number }) {
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    const run = () => { if (document.visibilityState === 'visible') Promise.resolve(ref.current()).catch(() => {}); };
    const t = setInterval(run, ms);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', run); };
  }, [ms]);
  return null;
}