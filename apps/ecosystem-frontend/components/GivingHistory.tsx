'use client';
import './giving.css';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../lib/api';
import { Card, Empty, fmtDay } from './ui';
import LiveTick from './LiveTick';

const kes = (n: any) => `KES ${Number(n || 0).toLocaleString()}`;

export default function GivingHistory() {
  const [kind, setKind] = useState<'cell' | 'church'>('cell');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [s, setS] = useState<any>(null);
  const [error, setError] = useState('');
  const qs = new URLSearchParams({ kind, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const load = useCallback(() => call(`/giving/statement?${qs}`).then((r) => { setS(r); setError(''); }).catch((e) => setError(e.message)), [qs]);
  useEffect(() => { setS(null); load(); }, [load]);
  useEffect(() => { window.addEventListener('eco:given', load); return () => window.removeEventListener('eco:given', load); }, [load]);
  const get = (path: string, name: string) => download(path, name).catch((e) => setError(e.message));

  return (
    <Card title="My giving history">
      <LiveTick load={load} ms={10000} />
      <div className="gv-switch">
        <button type="button" className={kind === 'cell' ? 'on' : ''} onClick={() => setKind('cell')}>Prayer cell receipts</button>
        <button type="button" className={kind === 'church' ? 'on' : ''} onClick={() => setKind('church')}>Church receipts</button>
      </div>
      <div className="gv-form">
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className="gv-go" onClick={() => get(`/giving/statement.pdf?${qs}`, `${kind}-giving-statement.pdf`)}>Download statement (PDF)</button>
      </div>
      {error && <p className="gv-msg bad">{error}</p>}
      {s && <p className="gv-note"><b>Confirmed total: {kes(s.total)}</b>{s.pending > 0 ? ` · ${kes(s.pending)} pending` : ''} · {s.count} entries</p>}
      {!s?.rows.length ? <Empty>{s ? 'No contributions found.' : 'Loading...'}</Empty> : (
        <ul className="rd-list">
          {s.rows.map((r: any) => (
            <li key={r.id} className="gv-row">
              <span><b>{kes(r.amount)}</b> <small>{fmtDay(r.date)} · {r.purpose}</small><br /><small className="gv-mute">{r.receiptNo}{r.code ? ` · ${r.code}` : ''}{r.status !== 'POSTED' ? ' · pending' : ''}</small></span>
              {r.status === 'POSTED' && <button type="button" className="gx-btn ghost sm" onClick={() => get(kind === 'cell' ? `/receipts/${r.id}` : `/giving/receipts/${r.id}`, `${r.receiptNo}.pdf`)}>Receipt</button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
