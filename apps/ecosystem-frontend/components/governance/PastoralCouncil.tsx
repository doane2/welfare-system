'use client';
import { useApi } from '../dx/useApi';
import { Badge, Empty, Skel, day } from '../dx/ui';

export default function PastoralCouncil() {
  const s = useApi<any>('/board/pastoral-council');
  if (s.error && !s.data) return <p className="error">{s.error}</p>;
  if (!s.data) return <Skel h={160} />;
  const { pastors, elders } = s.data;
  return (
    <>
      <div className="dx-card"><h4>Pastors</h4>
        {pastors.length ? pastors.map((p: any) => (
          <div className="dx-item" key={p.id}><span><b>{p.name}</b> {p.isChair && <Badge tone="gold">Chairman</Badge>}</span><span className="mute">Serving since {day(p.since)}</span></div>
        )) : <Empty title="No pastor has been added yet" hint="The Church Clerk adds the pastor to the Church Board." />}
      </div>
      <div className="dx-card"><h4>Serving elders</h4>
        {elders.length ? elders.map((e: any) => (
          <div className="dx-item" key={e.id}>
            <span><b>{e.name}</b></span>
            <span className="dx-row">{e.departments.length ? e.departments.map((d: string) => <Badge key={d} tone="info">{d}</Badge>) : <span className="mute">No department assigned</span>}</span>
          </div>
        )) : <Empty title="No elders have been added yet" hint="The Church Clerk adds the serving elders." />}
      </div>
      <p className="mute">The pastoral council is the pastor together with the serving elders. Elders shown with a department tag are its elder in charge.</p>
    </>
  );
}