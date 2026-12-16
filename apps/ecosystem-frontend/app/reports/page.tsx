'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';

export default function Reports() {
  const [reports, setReports] = useState<any[]>([]);
  const [cells, setCells] = useState<any[]>([]);
  const [preview, setPreview] = useState<any>(null);
  const [form, setForm] = useState({ cellId: '', from: '', to: '' });
  const [error, setError] = useState('');
  async function run(task: () => Promise<unknown>) {
    setError('');
    try { await task(); setReports(await call('/reports')); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => {
    run(async () => {
      const mine = await call('/my-cells').catch(() => []);
      setCells(mine);
      setForm((f) => ({ ...f, cellId: mine[0]?.id ?? '' }));
    });
  }, []);
  const set = (key: string, value: string) => { setForm({ ...form, [key]: value }); setPreview(null); };

  async function download(r: any) {
    const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100/api';
    const res = await fetch(`${base}/reports/${r.id}/pdf`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('token')}` } });
    if (!res.ok) throw new Error('Download failed');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = `${r.reportNo}.pdf`;
    link.click();
  }

  return (
    <>
      <h2>Prayer cell reports</h2>
      <p className="error">{error}</p>
      {cells.length > 0 && (
        <section>
          <select value={form.cellId} onChange={(e) => set('cellId', e.target.value)}>
            {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="date" value={form.from} onChange={(e) => set('from', e.target.value)} />
          <input type="date" value={form.to} onChange={(e) => set('to', e.target.value)} />
          <button onClick={() => run(async () => setPreview(await call(`/reports/${form.cellId}/preview`, form)))}>Preview</button>
          {preview && (
            <>
              <h3>Draft: {preview.cell}, {preview.from} to {preview.to}</h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', textAlign: 'left' }}>
                  <thead><tr><th>Date</th><th>Receipt</th><th>Purpose</th><th>KES</th></tr></thead>
                  <tbody>
                    {preview.entries.map((x: any) => (
                      <tr key={x.receipt}><td>{x.date}</td><td>{x.receipt}</td><td>{x.purpose}</td><td>{x.amount.toLocaleString()}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>{preview.entries.length} entries, total KES {preview.total.toLocaleString()}</p>
              <button onClick={() => run(async () => {
                const made = await call(`/reports/${form.cellId}/publish`, form);
                setPreview(null);
                await download(made);
              })}>Download and Publish</button>
            </>
          )}
        </section>
      )}
      {reports.map((r) => (
        <section key={r.id}>
          {r.reportNo} · {r.cell.name} · {r.periodStart.slice(0, 10)} to {r.periodEnd.slice(0, 10)}{' '}
          <button onClick={() => run(() => download(r))}>Download</button>
          {cells.some((c) => c.id === r.cellId) && (
            <button onClick={() => {
              const reason = prompt('Reason for withdrawing');
              if (reason) run(() => call(`/reports/withdraw/report/${r.id}`, { reason }));
            }}>Withdraw</button>
          )}
        </section>
      ))}
    </>
  );
}