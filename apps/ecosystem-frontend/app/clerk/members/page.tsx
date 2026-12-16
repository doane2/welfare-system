'use client';
import { useEffect, useState } from 'react';
import { call } from '../../../lib/api';
import WelfareLink from '../../../components/WelfareLink';

type Member = { id: string; membershipNo: string; fullName: string; phone: string; cells: { cellId: string }[]; welfareUserId: string | null };
type Cell = { id: string; name: string; status: string };

export default function Members() {
  const [members, setMembers] = useState<Member[]>([]);
  const [cells, setCells] = useState<Cell[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  async function run(task: () => Promise<unknown>) {
    setError('');
    try {
      await task();
      const [m, c] = await Promise.all([call('/members'), call('/prayer-cells')]);
      setMembers(m);
      setCells(c);
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { run(async () => {}); }, []);

  function register(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    run(async () => {
      await call('/members', Object.fromEntries(new FormData(form)));
      form.reset();
    });
  }

  function move(m: Member, cellId: string) {
    const reason = m.cells.length ? prompt('Reason for transfer') : '';
    if (cellId && reason !== null) run(() => call(`/members/${m.id}/cell`, { cellId, reason }));
  }

  const shown = members.filter((m) => `${m.fullName} ${m.phone} ${m.membershipNo}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <h2>Members ({members.length})</h2>
      <p className="error">{error}</p>
      <section>
        <form onSubmit={register}>
          <input name="fullName" placeholder="Full name" required />
          <input name="phone" placeholder="Phone" required />
          <label><input type="checkbox" name="consent" required /> Member consents to this record</label>
          <button>Register</button>
        </form>
      </section>
      <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {shown.map((m) => (
        <section key={m.id}>
          <b>{m.fullName}</b> · {m.membershipNo} · {m.phone}{' '}
          <select value={m.cells[0]?.cellId ?? ''} onChange={(e) => move(m, e.target.value)}>
            <option value="">No cell</option>
            {cells.filter((c) => c.status === 'ACTIVE').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={() => {
            const email = prompt('Member email');
            if (email) run(async () => {
              const d = await call(`/member-accounts/${m.id}`, { email });
              alert(d.temporaryPassword ? `Temporary password, shown once: ${d.temporaryPassword}` : 'Linked to their existing account');
            });
          }}>Give portal access</button>
          <WelfareLink id={m.id} linked={!!m.welfareUserId} />
        </section>
      ))}
    </>
  );
}
