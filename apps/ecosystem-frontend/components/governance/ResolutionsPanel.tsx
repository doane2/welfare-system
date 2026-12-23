'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { Card, Drawer, Empty, Pill, fmtDay, fmtWhen } from '../ui';

const FILTERS: [string, string][] = [['ALL', 'All'], ['OPEN', 'Open'], ['IN_PROGRESS', 'In progress'], ['OVERDUE', 'Overdue'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']];

export default function ResolutionsPanel({ res, run }: { res: any; run: (t: () => Promise<any>) => void }) {
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  if (!res) return <Empty>Loading resolutions...</Empty>;
  const rows = res.items.filter((r: any) => (filter === 'ALL' || (filter === 'OVERDUE' ? r.overdue : r.status === filter))
    && `${r.reference} ${r.text} ${r.assignee ?? ''} ${r.committee.name}`.toLowerCase().includes(q.toLowerCase()));
  const row = res.items.find((r: any) => r.id === sel);
  const form = (e: React.FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget));

  return (
    <>
      <Card title="Resolution register">
        <div className="gx-row" style={{ marginBottom: 10 }}>
          {FILTERS.map(([k, t]) => <button key={k} className={`gx-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{t}</button>)}
          <input aria-label="Search resolutions" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginLeft: 'auto' }} />
        </div>
        {rows.length ? (
          <div className="scroll">
            <table>
              <thead><tr><th>Reference</th><th>Resolution</th><th>Committee</th><th>Assigned to</th><th>Due</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.id} className="gx-click" onClick={() => setSel(r.id)}>
                    <td><b>{r.reference}</b></td>
                    <td style={{ whiteSpace: 'normal', minWidth: 240 }}>{r.text.length > 110 ? `${r.text.slice(0, 110)}...` : r.text}</td>
                    <td>{r.committee.name}</td>
                    <td>{r.assignee ?? '-'}</td>
                    <td style={r.overdue ? { color: '#d64545', fontWeight: 700 } : undefined}>{fmtDay(r.dueOn)}{r.overdue && ' (overdue)'}</td>
                    <td><Pill value={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No resolutions match.</Empty>}
      </Card>

      <Drawer open={!!row} title={row?.reference ?? ''} onClose={() => setSel(null)}>
        {row && (
          <>
            <p>{row.text}</p>
            <p className="gx-muted">{row.committee.name} | {row.meeting.title}, {fmtWhen(row.meeting.startsAt)}</p>
            <div className="gx-row"><Pill value={row.status} />{row.overdue && <Pill value="REJECTED" text="Overdue" />}</div>
            {res.canManage && (
              <>
                <h4>Record progress</h4>
                <form className="gx-form" onSubmit={(e) => { e.preventDefault(); const body = form(e); run(() => call(`/meetings/resolutions/${row.id}`, body)); e.currentTarget.reset(); }}>
                  <label>Status
                    <select name="status" defaultValue={row.status}><option value="OPEN">Open</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select>
                  </label>
                  <label className="wide">Progress note<input name="note" required /></label>
                  <div className="wide"><button className="gx-btn">Save update</button></div>
                </form>
                <h4>Responsibility and deadline</h4>
                <form className="gx-form" onSubmit={(e) => { e.preventDefault(); const body = form(e); run(() => call(`/committees/resolutions/${row.id}/assign`, body)); }}>
                  <label>Assigned to<input name="assignee" defaultValue={row.assignee ?? ''} /></label>
                  <label>Deadline<input name="dueOn" type="date" defaultValue={row.dueOn ? String(row.dueOn).slice(0, 10) : ''} /></label>
                  <div className="wide"><button className="gx-btn ghost">Save</button></div>
                </form>
              </>
            )}
            <h4>Progress history</h4>
            {row.updates.length
              ? <ul className="gx-trail">{row.updates.map((u: any) => <li key={u.id}>{u.note}<small>{u.by}, {fmtWhen(u.at)}</small></li>)}</ul>
              : <Empty>No updates yet.</Empty>}
          </>
        )}
      </Drawer>
    </>
  );
}
