'use client';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { useApi } from '../../components/dx/useApi';
import { Bars } from '../../components/dx/charts';
import { Card, FormDrawer, Hero, Load, St, Table, toBars, todayNairobi, useDo, useRoles } from '../../components/rx/kit';
import MonthGrid, { dayKey } from '../../components/MonthGrid';

const time = (s: string) => new Date(s).toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });
const full = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });

export default function Bookings() {
  const { has } = useRoles();
  const [start, setStart] = useState('');
  const [month, setMonth] = useState(todayNairobi().slice(0, 7));
  const [picked, setPicked] = useState('');
  const s = useApi<any>('/bookings/week' + (start ? `?start=${start}` : ''));
  const range = useApi<any[]>(`/bookings/range?month=${month}`);
  const events = useApi<any>('/calendar');
  const req = useApi<any>('/bookings/requests');
  const res = useApi<any[]>('/bookings/resources');
  const act = useDo(() => { s.reload(); res.reload(); req.reload(); range.reload(); });
  const [book, setBook] = useState(false);
  const [mkRes, setMkRes] = useState(false);
  const shift = (d: number) => { const w = s.data?.weekStart; if (w) setStart(new Date(+new Date(`${w}T00:00:00Z`) + d * 7 * 864e5).toISOString().slice(0, 10)); };
  const church: any[] = (events.data?.events ?? []).filter((e: any) => !e.cancelledAt);
  const all = [...(range.data ?? []), ...church.map((e) => ({ id: e.id, title: e.title, resource: e.venue ?? 'Church event', startsAt: e.startsAt }))];
  const marks = all.reduce<Record<string, number>>((m, x) => ({ ...m, [dayKey(x.startsAt)]: (m[dayKey(x.startsAt)] ?? 0) + 1 }), {});
  const cancel = async (id: string) => { const why = await act.ask('Why is this booking cancelled?'); if (why) act.run(() => call(`/bookings/${id}/cancel`, { reason: why }), 'Cancelled'); };
  const direct = !!s.data?.canBook;
  return (
    <div className="dx">
      {act.node}
      <Hero icon={'\u{1F3DB}'} title="Venue and resource booking" sub="Halls and equipment. Clashes are blocked, and member requests are approved by the Clerk.">
        <button className="dx-btn" onClick={() => setBook(true)}>{direct ? 'Book' : 'Request a booking'}</button>
        <button className="dx-btn ghost" onClick={() => act.run(() => download(`/bookings/pdf?month=${month}`, `bookings-${month}.pdf`), 'Downloaded')}>PDF schedule</button>
        {has('CHURCH_CLERK', 'CHURCH_ADMIN') && <button className="dx-btn ghost" onClick={() => setMkRes(true)}>Add resource</button>}
      </Hero>
      {(req.data?.items?.length ?? 0) > 0 && (
        <Card title={req.data.canDecide ? 'Requests to approve' : 'My bookings'}>
          <Table rows={req.data.items as any[]} empty="" cols={[
            ['Purpose', (r) => r.title], ['Resource', (r) => r.resource], ['Starts', (r) => full(r.startsAt)], ['Status', (r) => <St s={r.status} />],
            ['Actions', (r) => <span className="dx-row">
              {req.data.canDecide ? <>
                <button className="dx-btn sm" onClick={() => act.run(() => call(`/bookings/${r.id}/decide`, { decision: 'APPROVE' }), 'Approved')}>Approve</button>
                <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this declined?'); if (why) act.run(() => call(`/bookings/${r.id}/decide`, { decision: 'DECLINE', reason: why }), 'Declined'); }}>Decline</button>
              </> : r.status !== 'DECLINED' ? <button className="dx-btn sm ghost" onClick={() => cancel(r.id)}>Cancel</button> : <small className="mute">{r.reason}</small>}
            </span>]]} />
        </Card>)}
      <MonthGrid month={month} onMonth={setMonth} marks={marks} picked={picked} onPick={setPicked} />
      {picked && <Card title="On this day">{all.filter((x) => dayKey(x.startsAt) === picked).map((x) => <p key={x.id}><b>{time(x.startsAt)}</b> {x.title} <span className="mute">{x.resource}</span></p>)}</Card>}
      <div className="dx-row"><button className="dx-btn sm ghost" onClick={() => shift(-1)}>Previous week</button><b>{s.data?.weekStart}</b><button className="dx-btn sm ghost" onClick={() => shift(1)}>Next week</button></div>
      <Load s={s}>{(d) => {
        const days = Array.from({ length: 7 }, (_, i) => new Date(+new Date(`${d.weekStart}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10));
        const items: any[] = d.items;
        const per = Object.entries(items.reduce<Record<string, number>>((m, b) => ({ ...m, [b.resource]: (m[b.resource] ?? 0) + 1 }), {})).map(([label, value]) => ({ label, value }));
        return (
          <>
            <div className="dx-week">{days.map((k) => (
              <div key={k}><h5>{new Date(`${k}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</h5>
                {church.filter((e) => dayKey(e.startsAt) === k).map((e) => <div key={e.id} className="dx-slot"><b>{time(e.startsAt)}</b><br />{e.title}<br /><span className="mute">Church event</span></div>)}
                {items.filter((b) => dayKey(b.startsAt) === k).map((b) => (
                  <div key={b.id} className={`dx-slot ${b.mine ? 'mine' : ''}`}><b>{time(b.startsAt)} - {time(b.endsAt)}</b><br />{b.title}<br /><span className="mute">{b.resource}{b.kind === 'EQUIPMENT' ? ` x${b.quantity}` : ''}</span>
                    {(b.mine || has('CHURCH_CLERK', 'CHURCH_ADMIN')) && <div><button className="dx-btn sm ghost" onClick={() => cancel(b.id)}>Cancel</button></div>}</div>))}
              </div>))}</div>
            {per.length > 0 && <Card title="Bookings this week by resource"><Bars rows={toBars(per)} /></Card>}
          </>
        );
      }}</Load>
      <FormDrawer open={book} title={direct ? 'Book a venue or equipment' : 'Request a booking'} onClose={() => setBook(false)} onDone={() => { s.reload(); req.reload(); range.reload(); }}
        fields={[
          { name: 'resourceId', label: 'Resource', type: 'select', options: (res.data ?? []).map((r): [string, string] => [r.id, r.name]), value: res.data?.[0]?.id ?? '' },
          { name: 'title', label: 'What is it for?', required: true, max: 160 }, { name: 'startsAt', label: 'Starts', type: 'datetime-local', required: true }, { name: 'endsAt', label: 'Ends', type: 'datetime-local', required: true },
          { name: 'quantity', label: 'Quantity (equipment only)', type: 'number', value: 1 },
          ...(direct ? [{ name: 'weeks', label: 'Repeat weekly, number of weeks', type: 'number' as const, value: 1 }] : []),
        ]}
        submit={(v) => call('/bookings', v)} />
      <FormDrawer open={mkRes} title="Add a resource" onClose={() => setMkRes(false)} onDone={res.reload}
        fields={[{ name: 'name', label: 'Name', required: true, max: 120 }, { name: 'kind', label: 'Kind', type: 'select', value: 'VENUE', options: [['VENUE', 'Venue'], ['EQUIPMENT', 'Equipment']] }, { name: 'quantity', label: 'Units (equipment)', type: 'number', value: 1 }, { name: 'capacity', label: 'Capacity', type: 'number' }, { name: 'location', label: 'Location', max: 160 }]}
        submit={(v) => call('/bookings/resources', v)} />
    </div>
  );
}