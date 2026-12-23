'use client';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';

/** For the Church Clerk: a chip in the top bar that appears as soon as a member sends a dedication request. */
export default function DedicationAlert() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    const run = () => { if (!document.hidden) call('/child-dedications/alerts').then((r) => on && setN(Number(r.pending) || 0)).catch(() => {}); };
    run();
    const h = setInterval(run, 15_000);
    return () => { on = false; clearInterval(h); };
  }, []);
  if (!n) return null;
  return <a className="ded-chip" href="/clerk/dedications" role="status" aria-live="polite">&#128276; {n} child dedication request{n === 1 ? '' : 's'}</a>;
}