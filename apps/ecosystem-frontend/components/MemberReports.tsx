'use client';
import './giving.css';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../lib/api';
import { Card, Empty, fmtDay } from './ui';
import LiveTick from './LiveTick';

const kes = (n: any) => `KES ${Number(n || 0).toLocaleString()}`;

export default function MemberReports() {
  const [list, setList] = useState<any[]>([]);
  const [open, setOpen] = useState('');
  const [views, setViews] = useState<Record<string, any>>({});
  const [error, setError] = useState('');

  const load = useCallback(() => call('/reports')
    .then((r) => setList(r.filter((x: any) => x.status === 'PUBLISHED').slice(0, 5)))
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function toggle(id: string) {
    if (open === id) { setOpen(''); return; }
    setOpen(id);
    if (!views[id]) {
      try { const v = await call(`/reports/${id}/view`); setViews((x) => ({ ...x, [id]: v })); } catch (e) { setError((e as Error).message); }
    }
  }

  return (
    <Card title="Prayer cell reports">
      <LiveTick load={load} ms={30000} />
      {error && <p className="gv-msg bad">{error}</p>}
      {!list.length ? <Empty>No report has been published for your cell yet.</Empty> : (
        <ul className="rd-list">
          {list.map((r) => {
            const v = views[r.id];
            return (
              <li key={r.id} style={{ display: 'block' }}>
                <div className="gv-row" style={{ borderBottom: 0 }}>
                  <span><b>{r.reportNo}</b> <small>{r.cell?.name}{r.harambee ? ` · ${r.harambee.title}` : ''} · {fmtDay(r.periodStart)} to {fmtDay(r.periodEnd)}</small></span>
                  <button type="button" className="gx-btn ghost sm" onClick={() => toggle(r.id)}>{open === r.id ? 'Hide' : 'View'}</button>
                </div>
                {open === r.id && !v && <p className="gv-mute">Loading...</p>}
                {open === r.id && v && (
                  <div style={{ padding: '4px 0 12px' }}>
                    <p><b>Total received: {kes(v.total)}</b></p>
                    {v.harambees.map((h: any) => (
                      <div key={h.id}>
                        <div className="db-prog-top"><b>{h.title}</b><span>{h.pct}%</span></div>
                        <div className="gv-bar"><i style={{ width: `${Math.min(100, h.pct)}%` }} /></div>
                        <small>{kes(h.raised)} of {kes(h.target)} · remaining balance {kes(h.balance)}</small>
                      </div>
                    ))}
                    <h4 style={{ margin: '12px 0 4px' }}>{v.full ? 'Contributors' : 'Members who contributed'}</h4>
                    {!v.full && <p className="gv-note">For privacy, phone numbers are masked and other members&apos; amounts are hidden.</p>}
                    {v.contributors.length ? (
                      <ul className="rd-list">
                        {v.contributors.map((c: any, i: number) => (
                          <li key={i}>
                            <span>{c.name} <small className="gv-mute">#{c.tag} {c.phone}</small></span>
                            <b>{c.amount === null ? 'KES ***' : kes(c.amount)}</b>
                          </li>
                        ))}
                      </ul>
                    ) : <Empty>No contributions in this period.</Empty>}
                    {v.mine.length > 0 && (
                      <>
                        <h4 style={{ margin: '12px 0 4px' }}>Your contributions</h4>
                        <ul className="rd-list">{v.mine.map((m: any, i: number) => <li key={i}><span>{m.date} · {m.purpose} <small className="gv-mute">{m.code}</small></span><b>{kes(m.amount)}</b></li>)}</ul>
                      </>
                    )}
                    <button type="button" className="gx-btn ghost sm" style={{ marginTop: 8 }} onClick={() => download(`/reports/${r.id}/pdf`, `${r.reportNo}.pdf`).catch((e) => setError(e.message))}>Download PDF</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}