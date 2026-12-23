'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { useApi } from '../dx/useApi';
import { Empty, Skel, day, useToast } from '../dx/ui';

export default function ElderInCharge({ id }: { id: string }) {
  const s = useApi<any>(`/board/departments/${id}/elders`);
  const { push, node } = useToast();
  const [pick, setPick] = useState('');
  if (s.error && !s.data) return <p className="error">{s.error}</p>;
  if (!s.data) return <Skel h={120} />;
  const { charges, available, canManage } = s.data;
  const act = async (fn: () => Promise<any>, ok: string) => { try { await fn(); push(ok); setPick(''); s.reload(); } catch (e) { push((e as Error).message, true); } };
  return (
    <div className="dx-card"><h4>Elders in charge of this department</h4>
      <p className="mute">An elder can look after several departments. The Church Clerk or the department leader can appoint or release an elder here. Elders are added to the church by the Church Clerk.</p>
      {!charges.length ? <Empty title="No elder in charge yet" hint={canManage ? 'Choose a serving elder below.' : undefined} /> : (
        <div className="dx-scroll"><table className="dx-table"><thead><tr><th>Elder</th><th>Since</th><th /></tr></thead><tbody>
          {charges.map((c: any) => (
            <tr key={c.id}><td>{c.elder}</td><td>{day(c.since)}</td>
              <td>{canManage && <button className="dx-btn ghost sm" onClick={() => act(() => call(`/board/elder-charges/${c.id}/revoke`, {}), 'Released')}>Release</button>}</td></tr>
          ))}
        </tbody></table></div>
      )}
      {canManage && (
        <div className="dx-row" style={{ marginTop: 12 }}>
          <select className="inline" aria-label="Elder" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{available.length ? 'Choose an elder' : 'No other serving elders'}</option>
            {available.map((a: any) => <option key={a.memberId} value={a.memberId}>{a.name}</option>)}
          </select>
          <button className="dx-btn" disabled={!pick} onClick={() => act(() => call(`/board/departments/${id}/elders`, { elderMemberId: pick }), 'Elder appointed')}>Appoint elder in charge</button>
        </div>
      )}
      {node}
    </div>
  );
}