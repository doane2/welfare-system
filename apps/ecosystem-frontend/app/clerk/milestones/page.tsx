'use client';
import { useState } from 'react';
import { call, download } from '../../../lib/api';
import { Badge, day, nice } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Columns, Donut } from '../../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, Load, PALETTE, Table, toParts, todayNairobi, useDo, useRoles } from '../../../components/rx/kit';

const TYPES: [string, string][] = [['BAPTISM', 'Baptism'], ['PROFESSION_OF_FAITH', 'Profession of faith'], ['REBAPTISM', 'Rebaptism'], ['CHILD_DEDICATION', 'Child dedication'], ['MEMBERSHIP_RESTORED', 'Membership restored']];

export default function Milestones() {
  const s = useApi<any>('/milestones');
  const act = useDo(s.reload);
  const { has } = useRoles();
  const [add, setAdd] = useState(false);
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🕊️" title="Baptism and membership milestones" sub="A restricted register. Every time it is opened, the read is recorded.">
        {has('CHURCH_CLERK') && <button className="dx-btn" onClick={() => setAdd(true)}>Record milestone</button>}
      </Hero>
      <Load s={s}>{(d) => (
        <>
          <Kpis items={[['Records', d.kpis.total], ['This year', d.kpis.thisYear], ['Voided', d.kpis.voided]]} />
          <div className="dx-grid">
            <Card title="By year"><Columns rows={d.byYear.map((y: any) => ({ label: y.label, values: [y.value] }))} names={['Records']} colors={[PALETTE[0]]} fmt={String} /></Card>
            <Card title="By kind"><Donut parts={toParts(d.byType)} /></Card>
          </div>
          <Card title="Register">
            <Table rows={d.items as any[]} empty="No records yet" cols={[
              ['Certificate', (r) => r.certificateNo], ['Member', (r) => r.member?.fullName ?? ''], ['Record', (r) => nice(r.type)], ['Date', (r) => day(r.occurredOn)],
              ['Place', (r) => r.place ?? ''], ['State', (r) => r.voidedAt ? <Badge tone="bad">Voided</Badge> : <Badge tone="ok">Issued</Badge>],
              ['Actions', (r) => !r.voidedAt ? <span className="dx-row">
                <button className="dx-btn sm ghost" onClick={() => act.run(() => download(`/milestones/${r.id}/certificate`, `${r.certificateNo}.pdf`), 'Downloaded')}>Certificate</button>
                {has('CHURCH_CLERK') && <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this record voided?'); if (why) act.run(() => call(`/milestones/${r.id}/void`, { reason: why }), 'Voided'); }}>Void</button>}
              </span> : null]]} />
          </Card>
        </>
      )}</Load>
      <FormDrawer open={add} title="Record milestone" onClose={() => setAdd(false)} onDone={s.reload}
        fields={[
          { name: 'memberId', label: 'Member', type: 'member', required: true }, { name: 'type', label: 'Record', type: 'select', value: 'BAPTISM', options: TYPES },
          { name: 'occurredOn', label: 'Date', type: 'date', value: todayNairobi(), required: true }, { name: 'place', label: 'Place', max: 160 }, { name: 'officiant', label: 'Officiated by', max: 160 }, { name: 'notes', label: 'Notes', type: 'textarea', max: 500 },
        ]}
        submit={(v) => call('/milestones', v)} />
    </div>
  );
}
