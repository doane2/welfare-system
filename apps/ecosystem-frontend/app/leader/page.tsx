'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';

type Cell = { id: string; name: string; memberships: { member: { id: string; membershipNo: string; fullName: string; phone: string } }[] };

export default function Leader() {
  const [cells, setCells] = useState<Cell[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { call('/my-cells').then(setCells).catch((e) => setError(e.message)); }, []);

  return (
    <>
      <p><a href="/leader/contributions">Contributions and harambees</a></p>
      <p><a href="/reports">Reports</a></p>
      <p className="error">{error}</p>
      {cells.map((c) => (
        <section key={c.id}>
          <h2>{c.name}</h2>
          <p>{c.memberships.length} members</p>
          {c.memberships.map(({ member: m }) => <p key={m.id}>{m.fullName} · {m.membershipNo} · {m.phone}</p>)}
        </section>
      ))}
    </>
  );
}
