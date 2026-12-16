'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';

const OFFICES = ['CHURCH_CLERK', 'TREASURER', 'CHURCH_ADMIN', 'SYSTEM_ADMIN'];
const label = (r: string) => r.toLowerCase().replace(/_/g, ' ');

export default function Admin() {
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [error, setError] = useState('');

  async function run(task: () => Promise<any>) {
    setError('');
    try {
      const data = await task();
      if (data?.temporaryPassword) alert(`Temporary password, shown once: ${data.temporaryPassword}`);
    } catch (e) { setError((e as Error).message); }
    try {
      setUsers(await call('/users'));
      setLogs(await call('/users/audit'));
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { run(async () => {}); }, []);

  return (
    <>
      <h2>Administration</h2>
      <p className="error">{error}</p>
      <section>
        <form onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          run(async () => { const d = await call('/users', Object.fromEntries(new FormData(form))); form.reset(); return d; });
        }}>
          <input name="fullName" placeholder="Full name" required />
          <input name="email" type="email" placeholder="Email" required />
          <input name="phone" placeholder="Phone" required />
          <select name="role">{OFFICES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>
          <button>Assign office</button>
        </form>
      </section>
      {users.map((u) => (
        <section key={u.id}>
          <b>{u.fullName}</b> {u.email} ({label(u.status)})
          <p>
            {u.roles.map((r: any) => (
              <span key={r.id} style={{ marginRight: 8 }}>
                {label(r.role)}
                {!u.isPrimary && OFFICES.includes(r.role) && (
                  <button onClick={() => {
                    const reason = prompt('Reason for removing this office');
                    if (reason) run(() => call(`/users/roles/${r.id}/revoke`, { reason }));
                  }}>Remove</button>
                )}
              </span>
            ))}
          </p>
          {!u.isPrimary && (
            <>
              <button onClick={() => run(() => call(`/users/${u.id}/status`, { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }))}>
                {u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
              </button>
              <button onClick={() => { if (confirm(`Reset the password for ${u.fullName}?`)) run(() => call(`/users/${u.id}/reset`, {})); }}>
                Reset password
              </button>
            </>
          )}
        </section>
      ))}
      <section>
        <h3>Recent activity</h3>
        {logs.map((l) => <p key={l.id}>{new Date(l.at).toLocaleString()}: {l.by}, {label(l.action)} ({l.entity})</p>)}
      </section>
    </>
  );
}