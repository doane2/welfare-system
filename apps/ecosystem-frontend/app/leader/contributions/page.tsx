'use client';
import { useEffect, useState } from 'react';
import { call, download } from '../../../lib/api';

export default function Contributions() {
  const [cells, setCells] = useState<any[]>([]);
  const [cellId, setCellId] = useState('');
  const [data, setData] = useState<any>({ harambees: [], contributions: [] });
  const [error, setError] = useState('');

  async function load(id: string) { if (id) setData(await call(`/finance/${id}`)); }
  async function run(task: () => Promise<unknown>) {
    setError('');
    try { await task(); await load(cellId); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => {
    call('/my-cells').then((c) => { setCells(c); setCellId(c[0]?.id ?? ''); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(cellId).catch((e) => setError(e.message)); }, [cellId]);

  const submit = (path: string) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(async () => {
      await call(`/finance/${cellId}/${path}`, Object.fromEntries(new FormData(form)));
      form.reset();
    });
  };
  const members = cells.find((c) => c.id === cellId)?.memberships.map((m: any) => m.member) ?? [];
  const memberOptions = members.map((m: any) => <option key={m.id} value={m.id}>{m.fullName}</option>);
  const harambeeOptions = data.harambees.filter((h: any) => h.status === 'OPEN')
    .map((h: any) => <option key={h.id} value={h.id}>{h.title}</option>);

  return (
    <>
      <p><a href="/leader">Back to members</a></p>
      <select value={cellId} onChange={(e) => setCellId(e.target.value)}>
        {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <p className="error">{error}</p>
      <section>
        <h3>Harambees</h3>
        {data.harambees.map((h: any) => (
          <p key={h.id}>
            <b>{h.title}</b>: KES {h.raised.toLocaleString()} of {h.target.toLocaleString()} · pledged {h.pledged.toLocaleString()}<br />
            <progress value={h.raised} max={h.target} />
          </p>
        ))}
        <form onSubmit={submit('harambees')}>
          <input name="title" placeholder="New harambee title" required />
          <input name="targetAmount" placeholder="Target (KES)" required />
          <button>Create</button>
        </form>
      </section>
      <section>
        <h3>Pledge</h3>
        <form onSubmit={submit('pledges')}>
          <select name="harambeeId" required><option value="">Harambee</option>{harambeeOptions}</select>
          <select name="memberId" required><option value="">Member</option>{memberOptions}</select>
          <input name="amount" placeholder="Amount" required />
          <button>Record pledge</button>
        </form>
      </section>
      <section>
        <h3>Cash received</h3>
        <form onSubmit={submit('cash')}>
          <select name="memberId"><option value="">Not a member</option>{memberOptions}</select>
          <input name="contributorName" placeholder="Name, if not a member" />
          <select name="harambeeId"><option value="">General</option>{harambeeOptions}</select>
          <input name="amount" placeholder="Amount" required />
          <button>Record cash</button>
        </form>
      </section>
      <section>
        <h3>Entries</h3>
        {data.contributions.map((c: any) => (
          <p key={c.id}>
            {c.receiptNo} · {c.contributorName} · KES {Number(c.amount).toLocaleString()} · {c.status.replace('_', ' ')}{' '}
            {c.status !== 'VOIDED' && !c.memberId && (
              <select aria-label="Member" value=""
                onChange={(e) => e.target.value && run(() => call(`/finance/${cellId}/contributions/${c.id}/member`, { memberId: e.target.value }))}>
                <option value="">Link to member</option>{memberOptions}
              </select>
            )}
            {c.status === 'PENDING_CONFIRMATION' && (
              <button onClick={() => run(() => call(`/finance/${cellId}/contributions/${c.id}/confirm`, {}))}>Confirm</button>
            )}
            {c.status === 'POSTED' && <button onClick={() => run(() => download(`/receipts/${c.id}`, `${c.receiptNo}.pdf`))}>Receipt</button>}
            {c.status !== 'VOIDED' && (
              <select aria-label="Harambee" value={c.harambeeId ?? ''}
                onChange={(e) => run(() => call(`/finance/${cellId}/contributions/${c.id}/assign`, { harambeeId: e.target.value }))}>
                <option value="">General</option>
                {data.harambees.filter((h: any) => h.status === 'OPEN' || h.id === c.harambeeId)
                  .map((h: any) => <option key={h.id} value={h.id}>{h.title}</option>)}
              </select>
            )}
            {c.status !== 'VOIDED' && (
              <button onClick={() => {
                const reason = prompt('Reason for voiding');
                if (reason) run(() => call(`/finance/${cellId}/contributions/${c.id}/void`, { reason }));
              }}>Void</button>
            )}
          </p>
        ))}
      </section>
    </>
  );
}