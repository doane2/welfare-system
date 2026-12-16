'use client';
import { useEffect, useState } from 'react';
import { call, download } from '../../lib/api';

export default function Dashboard() {
  const [data, setData] = useState<any>({ cells: [], mine: [] });
  const [error, setError] = useState('');
  useEffect(() => { call('/dashboard').then(setData).catch((e) => setError(e.message)); }, []);
  const kes = (n: any) => `KES ${Number(n).toLocaleString()}`;

  return (
    <>
      <h2>Dashboard</h2>
      <p className="error">{error}</p>
      {data.cells.map((c: any) => (
        <section key={c.id}>
          <h3>{c.name}</h3>
          {c.officer && (
            <p>
              {c.officer.members} members. {kes(c.officer.thisMonth)} received this month.<br />
              {c.officer.awaitingConfirmation} cash entries to confirm, {c.officer.followUps} visitors to follow up.<br />
              Last meeting: {c.officer.lastMeeting ?? 'none recorded'}
            </p>
          )}
          {c.harambees.map((h: any) => (
            <p key={h.id}>{h.title}: {kes(h.raised)} of {kes(h.target)}<br /><progress value={h.raised} max={h.target} /></p>
          ))}
        </section>
      ))}
      <section>
        <h3>My contributions</h3>
        {data.mine.length === 0 && <p>No contributions are linked to you yet.</p>}
        {data.mine.map((m: any) => (
          <p key={m.id}>
            {m.paidAt.slice(0, 10)}: {kes(m.amount)}{' '}
            <button onClick={() => download(`/receipts/${m.id}`, `${m.receiptNo}.pdf`).catch((e) => setError(e.message))}>Receipt</button>
          </p>
        ))}
      </section>
    </>
  );
}