'use client';
import { useApi } from './dx/useApi';
import { useToast } from './dx/ui';
import { call } from '../lib/api';

export default function JoinRequests({ id, onChange }: { id: string; onChange: () => void }) {
  const s = useApi<any[]>(`/department-joins/department/${id}`);
  const { push, node } = useToast();
  const decide = async (rid: string, accept: boolean) => {
    try { await call(`/department-joins/${rid}/decide`, { accept }); push(accept ? 'Accepted' : 'Declined'); s.reload(); onChange(); }
    catch (e) { push((e as Error).message, true); }
  };
  if (!s.data?.length) return <>{node}</>;
  return (
    <div className="dx-card"><h4>Requests to join ({s.data.length})</h4>
      {s.data.map((r) => (
        <div className="dx-item" key={r.id}>
          <span><b>{r.name}</b> {r.note}</span>
          <span className="dx-row"><button className="dx-btn sm" onClick={() => decide(r.id, true)}>Accept</button><button className="dx-btn ghost sm" onClick={() => decide(r.id, false)}>Decline</button></span>
        </div>
      ))}
      {node}
    </div>
  );
}