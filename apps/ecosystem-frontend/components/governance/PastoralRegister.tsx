'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { useApi } from '../dx/useApi';
import { Badge, Empty, day, nice } from '../dx/ui';
import { Card, FormDrawer, Kpis, Load, St, Table, useDo } from '../rx/kit';
import { Bars } from '../dx/charts';

const TYPES: [string, string][] = [['VISIT', 'Visit'], ['ILLNESS', 'Illness'], ['BEREAVEMENT', 'Bereavement'], ['COUNSELLING', 'Counselling'], ['SPIRITUAL', 'Spiritual'], ['OTHER', 'Other']];
const BASES: [string, string][] = [['REQUESTED_BY_MEMBER', 'The member asked'], ['MEMBER_CONSENTED', 'The member agreed'], ['URGENT_WELFARE', 'Urgent welfare']];

export default function PastoralRegister({ onChange }: { onChange: () => void }) {
  const s = useApi<any>('/pastoral/register');
  const reload = () => { s.reload(); onChange(); };
  const act = useDo(reload);
  const [mk, setMk] = useState(false);
  const [pick, setPick] = useState<Record<string, string>>({});
  const team: any[] = s.data?.team ?? [];
  const assign = (id: string) => act.run(() => call(`/pastoral/${id}/assign`, { assignedToId: pick[id] }), 'Assigned');
  const chooser = (r: any) => (
    <div className="dx-row">
      <select className="inline" aria-label={`Assign ${r.member}`} value={pick[r.id] ?? ''} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })}>
        <option value="">Choose carer</option>
        {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="dx-btn sm" disabled={!pick[r.id]} onClick={() => assign(r.id)}>Assign</button>
    </div>
  );
  return (
    <>
      {act.node}
      <div className="dx-row"><button className="dx-btn" onClick={() => setMk(true)}>New case</button></div>
      <Load s={s}>{(d) => {
        const waiting = d.items.filter((i: any) => i.status === 'REQUESTED');
        const rest = d.items.filter((i: any) => i.status !== 'REQUESTED');
        return (
          <>
            <Kpis items={[['Requests waiting', waiting.length], ['Open cases', rest.filter((i: any) => i.status !== 'CLOSED').length], ['Visits overdue', rest.filter((i: any) => i.overdue).length]]} />
            <Card title="Cases opened, last 6 months">
              <Bars rows={d.trend.map((x: any) => ({ label: x.label, value: (100 * x.value) / Math.max(1, ...d.trend.map((y: any) => y.value)), note: String(x.value) }))} />
              <p className="mute">Average member rating: {d.rating}</p>
            </Card>
            <Card title="Member requests">
              {!waiting.length ? <Empty title="No requests waiting" /> : waiting.map((r: any) => (
                <div className="dx-item" key={r.id}>
                  <span><b>{r.member}</b> <Badge tone="info">{nice(r.type)}</Badge><br />{r.message}<br /><span className="mute">Sent {day(r.openedOn)}</span></span>
                  {chooser(r)}
                </div>
              ))}
            </Card>
            <Card title="Case register">
              <Table rows={rest as any[]} empty="No cases yet" cols={[
                ['Member', (r) => r.member], ['Type', (r) => nice(r.type)], ['Status', (r) => <St s={r.status} />],
                ['Carer', (r) => r.carer ?? 'Nobody'],
                ['Next visit', (r) => <>{day(r.nextVisitOn)} {r.overdue && <Badge tone="bad">Overdue</Badge>}</>],
                ['Reassign', (r) => r.status === 'CLOSED' ? null : chooser(r)]]} />
            </Card>
          </>
        );
      }}</Load>
      <FormDrawer open={mk} title="New pastoral case" onClose={() => setMk(false)} onDone={reload}
        fields={[
          { name: 'memberId', label: 'Member', type: 'member', required: true },
          { name: 'type', label: 'Kind', type: 'select', value: 'VISIT', options: TYPES },
          { name: 'basis', label: 'Why are we following up?', type: 'select', value: 'MEMBER_CONSENTED', options: BASES },
          { name: 'assignedToId', label: 'Carer', type: 'select', value: '', options: [['', 'Myself'], ...team.filter((p) => p.id !== s.data?.me).map((p) => [p.id, p.name] as [string, string])] },
          { name: 'concern', label: 'Concern (encrypted)', type: 'textarea', required: true, max: 2000 },
          { name: 'nextVisitOn', label: 'Next visit', type: 'date' },
        ]}
        submit={(v) => call('/pastoral', v)} />
    </>
  );
}