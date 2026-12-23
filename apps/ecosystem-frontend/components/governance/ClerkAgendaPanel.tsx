'use client';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtWhen } from '../ui';

export default function ClerkAgendaPanel() {
  const { data, error, run } = useLoad('/agenda-flow/status');
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  const act = (id: string, action: string) => {
    const comment = action === 'approve' ? '' : window.prompt('Reason');
    if (comment === null) return;
    run(async () => {
      if (action === 'reject') { const item = data.pending.find((p: any) => p.id === id); if (item.status === 'SUBMITTED') await call(`/governance/items/${id}/review`, {}); }
      await call(`/governance/items/${id}/${action}`, { comment });
    });
  };
  return (
    <>
      <p className="error">{error}</p>
      <Card title="Next Board meeting">
        {data.next ? <p><b>{data.next.title}</b>, {fmtWhen(data.next.startsAt)}<br />Submissions close {fmtWhen(data.next.deadline)}</p> : <p className="gx-muted">No meeting scheduled. {data.waiting} approved item(s) are waiting for one.</p>}
        <a className="gx-btn ghost sm" href="/clerk/meetings">Open meetings</a>
      </Card>
      <Card title={`Waiting for your approval (${data.pending.length})`}>
        {!data.pending.length && <Empty>Nothing to approve.</Empty>}
        {data.pending.map((p: any) => (
          <div key={p.id}>
            <p><b>{p.title}</b> <Pill value={p.status} /><br /><span className="gx-muted">{p.department}</span><br />{p.background}</p>
            <div className="gx-row">
              <button className="gx-btn sm" onClick={() => act(p.id, 'approve')}>Approve</button>
              <button className="gx-btn ghost sm" onClick={() => act(p.id, 'amend')}>Return for changes</button>
              <button className="gx-btn ghost danger sm" onClick={() => act(p.id, 'reject')}>Reject</button>
            </div>
          </div>
        ))}
      </Card>
      <Card title={`Departments yet to submit (${data.missing.length})`}>
        <p className="gx-muted">{data.missing.join(', ') || 'All departments have submitted.'}</p>
        {data.next && data.missing.length > 0 && <button className="gx-btn ghost sm" onClick={() => run(async () => { const r = await call('/agenda-flow/remind', {}); window.alert(r.told + ' department(s) reminded'); })}>Remind them now</button>}
      </Card>
    </>
  );
}
