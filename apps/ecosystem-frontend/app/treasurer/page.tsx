'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';
import ImportBox from '../../components/ImportBox';

export default function Treasurer() {
  const [data, setData] = useState<any>({ payments: [], cells: [] });
  const [error, setError] = useState('');
  const load = () => call('/imports/unmatched').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function resolve(id: string, cellId: string) {
    const reason = prompt(cellId ? 'Reason for this allocation' : 'Reason for ignoring');
    if (!reason) return;
    setError('');
    try { await call(`/imports/unmatched/${id}`, { cellId, reason }); await load(); } catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <ImportBox path="/imports/statement/mpesa" title="M-Pesa paybill statement" onDone={load} />
      <ImportBox path="/imports/statement/bank" title="Bank statement" onDone={load} />
      <h3>Unmatched payments ({data.payments.length})</h3>
      <p className="error">{error}</p>
      {data.payments.map((p: any) => (
        <section key={p.id}>
          {p.transactionCode} · KES {Number(p.amount).toLocaleString()} · {p.paidAt.slice(0, 10)} · {p.accountRef} · {p.payerName}<br />
          <select value="" onChange={(e) => resolve(p.id, e.target.value)}>
            <option value="">Allocate to cell</option>
            {data.cells.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={() => resolve(p.id, '')}>Not for a cell</button>
        </section>
      ))}
    </>
  );
}