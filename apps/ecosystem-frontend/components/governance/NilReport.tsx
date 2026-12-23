'use client';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';
import { Card, fmtDay } from '../ui';

export default function NilReport() {
  const { data, error, run } = useLoad('/agenda-flow/mine');
  if (!data?.next || !data.departments.length) return null;
  return (
    <Card title={`Next Board meeting: ${data.next.title}`}>
      <p className="gx-muted">Submissions close {fmtDay(data.next.deadline)}.</p>
      {error && <p className="error">{error}</p>}
      {data.departments.map((d: any) => (
        <div className="gx-row" key={d.id}><b>{d.name}</b>
          {d.outstanding ? <button className="gx-btn ghost sm" onClick={() => run(() => call('/agenda-flow/nil', { departmentId: d.id }))}>Nothing to report</button> : <span className="gx-muted">Done</span>}
        </div>
      ))}
    </Card>
  );
}
