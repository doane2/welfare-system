'use client';
import { useState } from 'react';
import { call } from '../../lib/api';

export default function CheckIn() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const p = new URLSearchParams(window.location.search);
    setBusy(true);
    try {
      const r = await call(`/calendar/${p.get('event')}/checkin`, { code: p.get('code') });
      setMessage(`You are checked in to ${r.title}${r.children ? ` with ${r.children} children` : ''}.`);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <div className="gx-hero"><h2>Event check-in</h2><p>Confirm that you have arrived.</p></div>
      <button className="gx-btn" disabled={busy} onClick={go}>Check me in</button>
      <p role="status">{message}</p>
    </>
  );
}