'use client';
import { useEffect, useState } from 'react';
import { call } from '../../../lib/api';
import { day } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Card, FormDrawer, Hero, Kpis, Load, St, Table, todayNairobi, useDo } from '../../../components/rx/kit';

export default function Dedications() {
  const s = useApi<any>('/child-dedications');
  const act = useDo(s.reload);
  const [rec, setRec] = useState(false);
  const [dec, setDec] = useState<any>(null);
  // New member requests appear without a page refresh.
  useEffect(() => {
    const h = setInterval(() => { if (!document.hidden) s.reload(); }, 20_000);
    return () => clearInterval(h);
  }, [s.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const items: any[] = s.data?.items ?? [];
  const n = (st: string) => items.filter((i) => i.status === st).length;
  const year = String(new Date().getFullYear());
  return (
    <div className="dx">
      {act.node}
      <Hero icon="👶" title="Child dedications" sub="Requests from members, and dedications you record for members or visitors. Families are told by SMS and email.">
        <button className="dx-btn" onClick={() => setRec(true)}>Record a dedication</button>
      </Hero>
      <Load s={s}>{() => (
        <>
          <Kpis items={[['Awaiting a reply', n('REQUESTED')], ['Scheduled', n('APPROVED')], ['Dedicated this year', items.filter((i) => i.status === 'COMPLETED' && String(i.scheduledOn ?? i.createdAt).startsWith(year)).length], ['Rejected or cancelled', n('REJECTED') + n('CANCELLED')]]} />
          <Card title="Requests and records">
            <Table rows={items} empty="No dedication requests yet" cols={[
              ['Ref', (r) => r.requestNo],
              ['Child', (r) => <>{r.childName}<br /><small>Born {day(r.childDob)}</small></>],
              ['Parent or guardian', (r) => r.parent ? <>{r.parent.fullName} ({r.parent.membershipNo})</> : <>{r.guardianName ?? ''} (visitor)</>],
              ['Preferred', (r) => day(r.preferredOn)],
              ['Status', (r) => <St s={r.status} />],
              ['Dedication', (r) => <>{day(r.scheduledOn)}{r.place ? `, ${r.place}` : ''}</>],
              ['Actions', (r) => <span className="dx-row">
                {r.status === 'REQUESTED' && <button className="dx-btn sm" onClick={() => setDec(r)}>Decide</button>}
                {r.status === 'APPROVED' && <button className="dx-btn sm" onClick={() => act.run(() => call(`/child-dedications/${r.id}/complete`, {}), 'Marked as dedicated')}>Mark dedicated</button>}
                {['REQUESTED', 'APPROVED'].includes(r.status) && <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this dedication cancelled?'); if (why) act.run(() => call(`/child-dedications/${r.id}/cancel`, { reason: why }), 'Cancelled'); }}>Cancel</button>}
              </span>]]} />
          </Card>
        </>
      )}</Load>

      <FormDrawer open={!!dec} title={dec ? `Reply to ${dec.requestNo}` : ''} onClose={() => setDec(null)} onDone={s.reload}
        fields={[
          { name: 'decision', label: 'Decision', type: 'select', value: 'APPROVED', options: [['APPROVED', 'Approve and set the date'], ['REJECTED', 'Reject']] },
          { name: 'scheduledOn', label: 'Dedication date (needed to approve)', type: 'date' },
          { name: 'place', label: 'Place', max: 160 }, { name: 'officiant', label: 'Officiated by', max: 160 },
          { name: 'note', label: 'Note to the family (needed to reject)', type: 'textarea', max: 500 },
        ]}
        submit={(v) => call(`/child-dedications/${dec.id}/decide`, v)} />

      <FormDrawer open={rec} title="Record a child dedication" onClose={() => setRec(false)} onDone={s.reload} label="Record"
        fields={[
          { name: 'memberId', label: 'Parent who is a member (leave empty for a visitor)', type: 'member' },
          { name: 'guardianName', label: 'Visitor parent or guardian name', max: 120 },
          { name: 'guardianPhone', label: 'Visitor phone (for the SMS)', max: 20 },
          { name: 'guardianEmail', label: 'Visitor email', max: 200 },
          { name: 'childName', label: 'Child full name', required: true, max: 120 },
          { name: 'childDob', label: 'Child date of birth', type: 'date', required: true },
          { name: 'childGender', label: 'Gender', type: 'select', value: '', options: [['', 'Not stated'], ['Male', 'Male'], ['Female', 'Female']] },
          { name: 'fatherName', label: 'Father name', max: 120 }, { name: 'motherName', label: 'Mother name', max: 120 },
          { name: 'dedicatedOn', label: 'Dedication date', type: 'date', value: todayNairobi(), required: true },
          { name: 'place', label: 'Place', max: 160 }, { name: 'officiant', label: 'Officiated by', max: 160 },
          { name: 'notes', label: 'Notes', type: 'textarea', max: 500 },
        ]}
        submit={(v) => call('/child-dedications/record', v)} />
    </div>
  );
}