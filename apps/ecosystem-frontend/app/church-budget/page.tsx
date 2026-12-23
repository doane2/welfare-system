'use client';
import '../../components/giving.css';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../../lib/api';
import { Card, Empty, Kpi, fmtDay } from '../../components/ui';

const kes = (n: number) => `KES ${Number(n || 0).toLocaleString()}`;

export default function ChurchBudget() {
  const [year, setYear] = useState(new Date().getFullYear() + 1);
  const [d, setD] = useState<any>(null);
  const [church, setChurch] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const load = useCallback(() => call(`/church-budget/${year}`).then((r) => { setD(r); setChurch({}); }).catch((e) => setNote(e.message)), [year]);
  useEffect(() => { setD(null); setNote(''); load(); }, [load]);

  const rows: any[] = d?.draft ?? d?.published?.rows ?? [];
  const amount = (r: any) => Number(church[r.key] ?? r.amount);
  const total = rows.reduce((t, r) => t + amount(r), 0), spent = rows.reduce((t, r) => t + r.spent, 0);
  async function save(publish: boolean) {
    if (publish && !window.confirm(`Publish the ${year} budget to the Church Board?`)) return;
    const body = Object.fromEntries(rows.filter((r) => r.kind === 'church').map((r) => [r.key, amount(r)]));
    try { await call(`/church-budget/${year}`, { church: body, publish }); await load(); setNote(publish ? 'Published' : 'Draft saved'); }
    catch (e) { setNote((e as Error).message); }
  }

  return (
    <div className="rd">
      <div className="gx-hero"><h2>Church budget</h2><p>Department budgets and church expenses for the year.</p></div>
      <div className="gv-form">
        <label>Year<input type="number" value={year} min={2020} max={2100} onChange={(e) => { const y = Number(e.target.value); if (y >= 2020 && y <= 2100) setYear(y); }} /></label>
        {d?.published && <button type="button" className="gv-go" onClick={() => download(`/church-budget/${year}/pdf`, `church-budget-${year}.pdf`).catch((e) => setNote(e.message))}>Download published (PDF)</button>}
      </div>
      {note && <p className="gv-msg" role="status">{note}</p>}
      {d && !rows.length ? <Card><Empty>The {year} budget has not been published yet.</Empty></Card> : d && (
        <>
          <div className="gx-kpis"><Kpi title="Budget" value={kes(total)} /><Kpi title="Spent" value={kes(spent)} /><Kpi title="Balance" value={kes(total - spent)} /></div>
          <Card title={d.published ? `Last published ${fmtDay(d.published.at)}` : 'Draft, not yet published'}>
            <div className="gv-scroll"><table className="gv-table">
              <thead><tr><th>Line</th><th>Type</th><th>Budget</th><th>Spent</th><th /></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}</td><td>{r.kind === 'church' ? 'Church expense' : 'Department'}</td>
                  <td>{d.canEdit && r.kind === 'church' ? <input type="number" min="0" step="0.01" aria-label={r.name} value={church[r.key] ?? r.amount} onChange={(e) => setChurch({ ...church, [r.key]: e.target.value })} /> : kes(r.amount)}</td>
                  <td>{kes(r.spent)}</td>
                  <td style={{ color: '#B23A48' }}>{r.spent > amount(r) ? 'Over budget' : ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {d.canEdit && <div className="gv-form"><button type="button" className="gx-btn ghost" onClick={() => save(false)}>Save draft</button><button type="button" className="gv-go" onClick={() => save(true)}>Publish to Church Board</button></div>}
          </Card>
        </>
      )}
    </div>
  );
}