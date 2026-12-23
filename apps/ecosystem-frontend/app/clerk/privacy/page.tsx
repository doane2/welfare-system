'use client';
import { useState } from 'react';
import { download } from '../../../lib/api';
import { call } from '../../../lib/api';
import { Badge, day, nice } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Bars, Columns, Donut } from '../../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, Load, PALETTE, St, Table, toBars, toParts, useDo } from '../../../components/rx/kit';

export default function PrivacyAdmin() {
  const s = useApi<any>('/privacy/admin/overview');
  const act = useDo(s.reload);
  const [target, setTarget] = useState<any>(null);
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🔐" title="Privacy requests" sub="Access, correction, erasure and withdrawal requests, with due dates." />
      <Load s={s}>{(d) => (
        <>
          <Kpis items={[['Open', d.kpis.open], ['Overdue', d.kpis.overdue], ['Completed this year', d.kpis.completedThisYear], ['Consent coverage %', d.kpis.consentCoverage], ['Opted out of notices', d.kpis.optedOut]]} />
          <div className="dx-grid">
            <Card title="By status"><Donut parts={toParts(d.byStatus.map((x: any) => ({ label: nice(x.label), value: x.value })))} /></Card>
            <Card title="By type"><Bars rows={toBars(d.byType.map((x: any) => ({ label: nice(x.label), value: x.value })))} /></Card>
            <Card title="Last six months"><Columns rows={d.months.map((m: any) => ({ label: m.label, values: [m.value] }))} names={['Requests']} colors={[PALETTE[0]]} fmt={String} /></Card>
          </div>
          <Card title="Requests">
            <Table rows={d.requests as any[]} empty="No requests yet" cols={[
              ['Ref', (r) => r.requestNo], ['Member', (r) => r.member?.fullName ?? ''], ['Type', (r) => nice(r.type)],
              ['Status', (r) => <><St s={r.status} /> {r.overdue && <Badge tone="bad">Overdue</Badge>}</>], ['Due', (r) => day(r.dueAt)],
              ['Actions', (r) => <span className="dx-row">
                {['OPEN', 'IN_PROGRESS'].includes(r.status) && <button className="dx-btn sm" onClick={() => setTarget(r)}>Respond</button>}
                <button className="dx-btn sm ghost" onClick={() => act.run(() => download(`/privacy/admin/members/${r.memberId}/export`, 'member-data.json'), 'Downloaded')}>Export data</button></span>]]} />
          </Card>
        </>
      )}</Load>
      <FormDrawer open={!!target} title={target ? `Reply to ${target.requestNo}` : ''} onClose={() => setTarget(null)} onDone={s.reload}
        fields={[{ name: 'status', label: 'Status', type: 'select', value: 'COMPLETED', options: [['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['REJECTED', 'Rejected']] }, { name: 'response', label: 'Reply to the member', type: 'textarea', max: 2000 }]}
        submit={(v) => call(`/privacy/admin/requests/${target.id}`, v)} />
    </div>
  );
}
