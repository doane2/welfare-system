'use client';
import '../../../components/giving.css';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../../../lib/api';
import { Card, Empty, Kpi, fmtWhen } from '../../../components/ui';
import { useRoles } from '../../../components/rx/kit';
import LiveTick from '../../../components/LiveTick';

const kes = (n: any) => `KES ${Math.round(Number(n || 0)).toLocaleString()}`;

export default function HarambeeGiving() {
  const { has } = useRoles();
  const [d, setD] = useState<any>(null);
  const [pending, setPending] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState('');

  const load = useCallback(async () => {
    try {
      const [o, p] = await Promise.all([call('/harambees/overview'), call('/harambees/pending')]);
      setD(o); setPending(p); setError('');
      setUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const pdf = (id?: string) => download(`/harambees/report.pdf${id ? `?harambeeId=${id}` : ''}`, 'harambee-contributions-report.pdf').catch((e) => setError(e.message));

  return (
    <div className="rd">
      <LiveTick load={load} ms={8000} />
      <div className="gx-hero"><h2>Harambee giving</h2><p>Live contributions from every prayer cell against their targets.</p></div>
      <div className="gv-row" style={{ borderBottom: 0 }}>
        <span className="gv-mute">{updated ? `Live · updated ${updated}` : 'Loading...'}</span>
        <button type="button" className="gv-go" onClick={() => pdf()}>Download full report (PDF)</button>
      </div>
      {error && <p className="gv-msg bad" role="alert">{error}</p>}

      {d && (
        <>
          <div className="gx-kpis">
            <Kpi title="Total target" value={kes(d.totals.target)} color="#14324A" />
            <Kpi title="Raised so far" value={kes(d.totals.raised)} hint={`${d.totals.pct}% of target`} color="#2f9e6f" />
            <Kpi title="Remaining balance" value={kes(d.totals.balance)} color="#c99a2e" />
            <Kpi title="Awaiting cell leader" value={d.totals.pending} color="#e08a1e" />
          </div>

          {!d.cells.length && <Card><Empty>No open or closed harambees yet.</Empty></Card>}
          {d.cells.map((c: any) => (
            <Card key={c.id} title={`${c.name}: ${kes(c.raised)} of ${kes(c.target)}`}>
              <ul className="db-prog">
                {c.harambees.map((h: any) => (
                  <li key={h.id}>
                    <div className="db-prog-top"><b>{h.title}{h.status === 'CLOSED' ? ' (closed)' : ''}</b><span>{h.pct}%</span></div>
                    <div className="gv-bar"><i style={{ width: `${Math.min(100, h.pct)}%` }} /></div>
                    <div className="gv-row" style={{ borderBottom: 0 }}>
                      <small>{kes(h.raised)} of {kes(h.target)} · balance {kes(h.balance)} · {h.contributors} members · {h.gifts} gifts</small>
                      <button type="button" className="gx-btn ghost sm" onClick={() => pdf(h.id)}>Report PDF</button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}

          <Card title="Latest contributions">
            {d.feed.length ? (
              <ul className="rd-list">
                {d.feed.map((f: any) => (
                  <li key={f.id}>
                    <span><b>{f.name}</b> <small>{f.cell} · {f.harambee}</small><br /><small className="gv-mute">{f.code} · {fmtWhen(f.paidAt)}</small></span>
                    <b>{kes(f.amount)}</b>
                  </li>
                ))}
              </ul>
            ) : <Empty>No harambee contributions yet.</Empty>}
          </Card>
        </>
      )}

    </div>
  );
}