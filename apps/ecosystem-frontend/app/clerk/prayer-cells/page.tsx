'use client';
import { useEffect, useState } from 'react';
import { call } from '../../../lib/api';

type Cell = { id: string; name: string; status: string; aliases: { alias: string }[] };
type Leader = { id: string; role: string; cellId: string; user: { fullName: string } };
const title = (role: string) => (role === 'CELL_LEADER' ? 'Chairperson' : 'Secretary');

export default function PrayerCells() {
  const [cells, setCells] = useState<Cell[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [error, setError] = useState('');

  async function load() {
    const [c, l] = await Promise.all([call('/prayer-cells'), call('/cell-leaders')]);
    setCells(c);
    setLeaders(l);
  }
  async function run(task: () => Promise<unknown>) {
    setError('');
    try { await task(); await load(); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { run(async () => {}); }, []);

  function submit(path: string, extra: object = {}) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      run(async () => {
        const data = await call(path, { ...Object.fromEntries(new FormData(form)), ...extra });
        if (data.temporaryPassword) alert(`Temporary password, shown once: ${data.temporaryPassword}`);
        form.reset();
      });
    };
  }

  function setStatus(id: string, status: string) {
    const reason = status === 'ACTIVE' ? '' : prompt('Reason');
    if (reason !== null) run(() => call(`/prayer-cells/${id}/status`, { status, reason }));
  }

  return (
    <>
      <h2>Prayer cells</h2>
      <p className="error">{error}</p>
      <section>
        <form onSubmit={submit('/prayer-cells')}>
          <input name="name" placeholder="New cell name" required />
          <input name="accountCode" placeholder="Account code" required />
          <button>Add cell</button>
        </form>
      </section>
      {cells.map((cell) => (
        <section key={cell.id}>
          <h3>{cell.name}</h3>
          <p>{cell.status} · Account: {cell.aliases.map((a) => a.alias).join(', ')}</p>
          {leaders.filter((l) => l.cellId === cell.id).map((l) => (
            <p key={l.id}>
              {title(l.role)}: {l.user.fullName}{' '}
              <button onClick={() => {
                const reason = prompt('Reason for revoking');
                if (reason) run(() => call(`/cell-leaders/${l.id}/revoke`, { reason }));
              }}>Revoke</button>
            </p>
          ))}
          <button onClick={() => {
            const name = prompt('New name', cell.name);
            if (name) run(() => call(`/prayer-cells/${cell.id}`, { name }, 'PATCH'));
          }}>Rename</button>
          {cell.status === 'ACTIVE' ? (
            <>
              <button onClick={() => setStatus(cell.id, 'INACTIVE')}>Deactivate</button>
              <button onClick={() => setStatus(cell.id, 'REVOKED')}>Revoke cell</button>
              <details>
                <summary>Appoint a leader</summary>
                <form onSubmit={submit('/cell-leaders', { cellId: cell.id })}>
                  <select name="role">
                    <option value="CELL_LEADER">Chairperson</option>
                    <option value="CELL_SECRETARY">Secretary</option>
                  </select>
                  <input name="fullName" placeholder="Full name" required />
                  <input name="email" type="email" placeholder="Email" required />
                  <input name="phone" placeholder="Phone" required />
                  <button>Appoint</button>
                </form>
              </details>
            </>
          ) : (
            <button onClick={() => setStatus(cell.id, 'ACTIVE')}>Restore</button>
          )}
        </section>
      ))}
    </>
  );
}
