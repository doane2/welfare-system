'use client';
import { useState } from 'react';
import { call, download } from '../../../lib/api';
import { day, nice } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Columns, Donut } from '../../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, Load, PALETTE, St, Table, toParts, useDo } from '../../../components/rx/kit';

export default function Transfers() {
  const s = useApi<any>('/transfers');
  const act = useDo(s.reload);
  const [add, setAdd] = useState(false);
  const [dec, setDec] = useState<any>(null);
  const items: any[] = s.data?.items ?? [];
  const n = (st: string) => items.filter((i) => i.status === st).length;
  const meetings: any[] = s.data?.meetings ?? [];
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🔁" title="Membership transfers" sub="Transfer-in and transfer-out requests, the Board’s decision, and numbered letters with a QR code.">
        {s.data?.canManage && <button className="dx-btn" onClick={() => setAdd(true)}>New transfer</button>}
      </Hero>
      <Load s={s}>{(d) => (
        <>
          <Kpis items={[['Requested', n('REQUESTED')], ['Approved', n('APPROVED')], ['Completed', n('COMPLETED')], ['Rejected or cancelled', n('REJECTED') + n('CANCELLED')]]} />
          <div className="dx-grid">
            <Card title="In and out, last 12 months"><Columns rows={d.series.map((m: any) => ({ label: m.label, values: [m.in, m.out] }))} names={['Transfer in', 'Transfer out']} colors={[PALETTE[3], PALETTE[2]]} fmt={String} /></Card>
            <Card title="By status"><Donut parts={toParts(['REQUESTED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'].map((k) => ({ label: nice(k), value: n(k) })))} /></Card>
          </div>
          <Card title="Requests">
            <Table rows={items} empty="No transfers yet" cols={[
              ['Ref', (r) => r.requestNo], ['Person', (r) => <>{r.personName}{r.membershipNo ? ` (${r.membershipNo})` : ''}</>], ['Direction', (r) => r.direction === 'OUT' ? 'Out' : 'In'],
              ['Church', (r) => r.otherChurch], ['Status', (r) => <St s={r.status} />], ['Created', (r) => day(r.createdAt)],
              ['Actions', (r) => d.canManage ? <span className="dx-row">
                {r.status === 'REQUESTED' && <button className="dx-btn sm" onClick={() => setDec(r)}>Decide</button>}
                {r.status === 'APPROVED' && <button className="dx-btn sm" onClick={() => act.run(() => call(`/transfers/${r.id}/complete`, {}), 'Completed')}>Complete</button>}
                {['REQUESTED', 'APPROVED'].includes(r.status) && <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this transfer cancelled?'); if (why) act.run(() => call(`/transfers/${r.id}/cancel`, { reason: why }), 'Cancelled'); }}>Cancel</button>}
                {r.status === 'COMPLETED' && <button className="dx-btn sm ghost" onClick={() => act.run(() => download(`/transfers/${r.id}/letter`, `${r.letterNo}.pdf`), 'Downloaded')}>Letter</button>}
              </span> : null]]} />
          </Card>
        </>
      )}</Load>
      <FormDrawer open={add} title="New transfer" onClose={() => setAdd(false)} onDone={s.reload}
        fields={[
          { name: 'direction', label: 'Direction', type: 'select', value: 'OUT', options: [['OUT', 'Transfer out (a member leaving)'], ['IN', 'Transfer in (a person joining)']] },
          { name: 'memberId', label: 'Member (transfer out)', type: 'member' },
          { name: 'personName', label: 'Name (transfer in)', max: 120 }, { name: 'phone', label: 'Phone (transfer in)', max: 20 },
          { name: 'otherChurch', label: 'Other church', required: true, max: 160 }, { name: 'otherChurchContact', label: 'Their contact', max: 200 },
          { name: 'reason', label: 'Reason', type: 'textarea', max: 500 }, { name: 'consent', label: 'The person agreed to the transfer and to being recorded (transfer in)', type: 'checkbox' },
        ]}
        submit={(v) => call('/transfers', v)} />
      <FormDrawer open={!!dec} title={dec ? `Board decision for ${dec.requestNo}` : ''} onClose={() => setDec(null)} onDone={s.reload}
        fields={[
          { name: 'decision', label: 'Decision', type: 'select', value: 'APPROVED', options: [['APPROVED', 'Approved'], ['REJECTED', 'Rejected']] },
          { name: 'meetingId', label: 'Church Board meeting (checks quorum)', type: 'select', options: [['', 'Not linked'], ...meetings.map((m): [string, string] => [m.id, `${m.title} · ${day(m.startsAt)}`])] },
          { name: 'votesFor', label: 'Votes for', type: 'number' }, { name: 'votesAgainst', label: 'Votes against', type: 'number' }, { name: 'votesAbstain', label: 'Abstentions', type: 'number' },
          { name: 'note', label: 'Decision note', type: 'textarea', required: true, max: 1000 },
        ]}
        submit={(v) => call(`/transfers/${dec.id}/decide`, v)} />
    </div>
  );
}
