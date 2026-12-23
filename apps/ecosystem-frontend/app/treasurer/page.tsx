'use client';
import { Card, Empty, Kpi } from '../../components/ui';
import { HBars } from '../../components/Charts';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';
import ImportBox from '../../components/ImportBox';
import Reconcile from './reconcile/page';

export default function Treasurer() {
  const [check, setCheck] = useState(false);
  return (
    <>
      <div className="dx-row">
        <button type="button" className={`dx-btn ${check ? 'ghost' : ''}`} onClick={() => setCheck(false)}>Import and allocate</button>
        <button type="button" className={`dx-btn ${check ? '' : 'ghost'}`} onClick={() => setCheck(true)}>Check a statement</button>
      </div>
      {check ? <Reconcile /> : <Payments />}
    </>
  );
}

function Payments() {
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
      <div className="gx-hero"><h2>Payments</h2><p>Import statements and place every unmatched payment.</p></div>
      <div className="gx-kpis">
        <Kpi title="Unmatched payments" value={data.payments.length} color="#e08a1e" />
        <Kpi title="Unmatched amount" value={`KES ${data.payments.reduce((t: number, x: any) => t + Number(x.amount), 0).toLocaleString()}`} color="#c99a2e" />
      </div>
      <Card title="Largest unmatched payments (KES)">
        {data.payments.length ? <HBars rows={[...data.payments].sort((a: any, b: any) => b.amount - a.amount).slice(0, 6).map((x: any) => ({ label: `${x.transactionCode} ${x.accountRef ?? ''}`, value: Number(x.amount), color: '#c99a2e' }))} /> : <Empty>Everything is allocated.</Empty>}
      </Card>
      <section>
        <h3>Church paybill</h3>
        <form onSubmit={(e) => {
          e.preventDefault();
          call('/pay/paybill', Object.fromEntries(new FormData(e.currentTarget))).then(() => alert('Paybill saved')).catch((x) => setError(x.message));
        }}>
          <input name="paybill" inputMode="numeric" placeholder="Paybill number members see" required />
          <button>Save</button>
        </form>
      </section>
      <ImportBox path="/imports/statement/mpesa" title="M-Pesa paybill statement" onDone={load} />
      <ImportBox path="/imports/statement/bank" title="Bank statement" onDone={load} />
      <h3>Unmatched payments ({data.payments.length})</h3>
      <p className="error">{error}</p>
      {data.payments.map((p: any) => (
        <section key={p.id}>
          {p.transactionCode} · KES {Number(p.amount).toLocaleString()} · {p.paidAt.slice(0, 10)} · {p.accountRef} · {p.payerName}<br />
          <select value="" onChange={(e) => resolve(p.id, e.target.value)}>
            <option value="">Allocate to...</option>
            {(data.funds ?? []).map((x: any) => <option key={x.account} value={`fund:${x.account}`}>Church: {x.label}</option>)}
            {data.cells.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={() => resolve(p.id, '')}>Not for a cell</button>
        </section>
      ))}
    </>
  );
}