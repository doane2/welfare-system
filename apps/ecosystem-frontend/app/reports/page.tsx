'use client';
import { useEffect, useState } from 'react';
import { call, download } from '../../lib/api';
import { Bars } from '../../components/Charts';

const iso = (d: Date) => d.toLocaleDateString('en-CA');
export default function Reports() {
  const [reports, setReports] = useState<any[]>([]);
  const [cells, setCells] = useState<any[]>([]);
  const [harambees, setHarambees] = useState<any[]>([]);
  const [preview, setPreview] = useState<any>(null);
  const [form, setForm] = useState({ cellId: '', type: 'CUSTOM', harambeeId: '', from: '', to: '' });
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
  useEffect(() => { if (form.cellId) call(`/finance/${form.cellId}`).then((d) => setHarambees(d.harambees)).catch(() => {}); }, [form.cellId]);
  const set = (change: object) => { setForm({ ...form, ...change }); setPreview(null); };
  const pick = (type: string) => {
    const now = new Date();
    const start = type === 'WEEKLY' ? new Date(Date.now() - 6 * 86_400_000) : new Date(now.getFullYear(), now.getMonth(), 1);
    set(type === 'WEEKLY' || type === 'MONTHLY' ? { type, from: iso(start), to: iso(now) } : { type });
  };
  const save = (r: any) => download(`/reports/${r.id}/pdf`, `${r.reportNo}.pdf`);

  return (
    <>
      <h2>Prayer cell reports</h2>
      <p className="error">{error}</p>
      {cells.length > 0 && (
        <section>
          <select value={form.cellId} onChange={(e) => set({ cellId: e.target.value, harambeeId: '' })}>
            {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={form.type} onChange={(e) => pick(e.target.value)}>
            <option value="CUSTOM">Custom period</option><option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option><option value="HARAMBEE">Harambee</option>
          </select>
          {form.type === 'HARAMBEE' && (
            <select value={form.harambeeId} onChange={(e) => set({ harambeeId: e.target.value })}>
              <option value="">Choose harambee</option>
              {harambees.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </select>
          )}
          <input type="date" value={form.from} onChange={(e) => set({ from: e.target.value })} />
          <input type="date" value={form.to} onChange={(e) => set({ to: e.target.value })} />
          <button onClick={() => run(async () => setPreview(await call(`/reports/${form.cellId}/preview`, form)))}>Preview</button>
          {preview && (
            <>
              <h3>Draft: KES {preview.total.toLocaleString()} from {preview.count} contributions</h3>
              <Bars rows={preview.byPurpose} />
              <button className="quiet" onClick={() => run(async () => { await call(`/reports/${form.cellId}/save`, form); setPreview(null); })}>Save draft</button>
              <button onClick={() => run(async () => {
                const made = await call(`/reports/${form.cellId}/publish`, form);
                setPreview(null);
                await save(made);
              })}>Download and Publish</button>
            </>
          )}
        </section>
      )}
      {reports.map((r) => (
        <section key={r.id}>
          {r.reportNo} | {r.cell.name} | {r.periodStart.slice(0, 10)} to {r.periodEnd.slice(0, 10)}{' '}
          {r.status === 'DRAFT'
            ? <button onClick={() => run(async () => save(await call(`/reports/${r.cellId}/publish`, { draftId: r.id, type: r.type, harambeeId: r.harambeeId, from: r.periodStart.slice(0, 10), to: r.periodEnd.slice(0, 10) })))}>Publish draft</button>
            : <button onClick={() => run(() => save(r))}>Download PDF</button>}
          {cells.some((c) => c.id === r.cellId) && (
            <button className="quiet" onClick={() => {
              const reason = prompt('Reason for withdrawing');
              if (reason) run(() => call(`/reports/withdraw/report/${r.id}`, { reason }));
            }}>Withdraw</button>
          )}
        </section>
      ))}
      {!reports.length && <p>No published reports yet.</p>}
    </>
  );
}