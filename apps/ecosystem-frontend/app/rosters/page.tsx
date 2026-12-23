'use client';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { Empty, Tabs, day } from '../../components/dx/ui';
import { useApi } from '../../components/dx/useApi';
import { Bars, Donut } from '../../components/dx/charts';
import { Card, FormDrawer, Hero, St, Table, toBars, toParts, todayNairobi, useDo } from '../../components/rx/kit';
import MonthGrid from '../../components/MonthGrid';

export default function Rosters() {
  const [tab, setTab] = useState('mine');
  const mine = useApi<any[]>('/rosters/mine');
  const sv = useApi<any>('/rosters/services');
  const types = useApi<any[]>('/rosters/duty-types');
  const stats = useApi<any>('/rosters/stats');
  const away = useApi<any[]>('/rosters/unavailable');
  const act = useDo(() => { mine.reload(); sv.reload(); stats.reload(); away.reload(); });
  const mgr = !!sv.data?.canManage;
  const [mk, setMk] = useState(false);
  const [off, setOff] = useState(false);
  const [as, setAs] = useState<any>(null);
  const [month, setMonth] = useState(todayNairobi().slice(0, 7));
  const [picked, setPicked] = useState('');
  const services: any[] = sv.data?.services ?? [];
  const marks = Object.fromEntries(services.map((s) => [day(s.serviceDate), s.assignments.length || 1]));
  const shown = services.filter((s) => (picked ? day(s.serviceDate) === picked : true));
  const post = (path: string, body: object, ok: string) => act.run(() => call(`/rosters/${path}`, body, 'POST'), ok);
  const why = async (q: string, path: string, make: (r: string) => object) => { const r = await act.ask(q); if (r) post(path, make(r), 'Recorded'); };
  return (
    <div className="dx">
      {act.node}
      <Hero icon={'\u{1F4CB}'} title="Duty rosters" sub="Programme and platform duties. Members confirm, decline or ask to swap, and get a reminder two days before.">
        {mgr && <button className="dx-btn" onClick={() => setMk(true)}>New programme</button>}
        <button className="dx-btn ghost" onClick={() => act.run(() => download('/rosters/pdf', 'duty-roster.pdf'), 'Downloaded')}>PDF roster</button>
      </Hero>
      <Tabs value={tab} onChange={setTab} tabs={[['mine', 'My duties'], ['programme', 'Programme'], ['away', 'Unavailable dates'], ...(mgr ? ([['insights', 'Insights']] as [string, string][]) : [])]} />
      {tab === 'mine' && <Card>
        <Table rows={mine.data ?? []} empty="You have no upcoming duties" cols={[
          ['Date', (r) => day(r.date)], ['Duty', (r) => r.duty], ['Status', (r) => <St s={r.status} />],
          ['Actions', (r) => <span className="dx-row">
            {r.status !== 'CONFIRMED' && <button className="dx-btn sm" onClick={() => post(`assignments/${r.id}/respond`, { response: 'CONFIRM' }, 'Confirmed')}>Confirm</button>}
            <button className="dx-btn sm ghost" onClick={() => why('Why do you need a swap?', `assignments/${r.id}/swap`, (reason) => ({ reason }))}>Ask to swap</button>
            <button className="dx-btn sm ghost" onClick={() => why('Why can you not serve?', `assignments/${r.id}/respond`, (reason) => ({ response: 'DECLINE', reason }))}>Decline</button></span>]]} />
      </Card>}
      {tab === 'programme' && <>
        <MonthGrid month={month} onMonth={setMonth} marks={marks} picked={picked} onPick={setPicked} />
        {shown.length === 0 ? <Empty title="No programmes for this selection" /> : <div className="dx-grid wide">{shown.map((s) => (
          <Card key={s.id}>
            <div className="dx-row" style={{ justifyContent: 'space-between' }}><h4 style={{ margin: 0 }}>{day(s.serviceDate)} {s.title ?? ''}</h4><St s={s.status} /></div>
            <div className="dx-chips">{s.assignments.map((a: any) => (
              <span key={a.id} className={`dx-badge ${a.swapNote || a.status === 'DECLINED' ? 'bad' : 'info'}`} title={a.swapNote ?? a.declineReason ?? ''}>{a.duty}: {a.member} &middot; {a.swapNote ? 'swap requested' : a.status.toLowerCase()}
                {mgr && <button className="dx-btn sm ghost" style={{ marginLeft: 6 }} aria-label="Remove" onClick={() => post(`assignments/${a.id}/remove`, {}, 'Removed')}>&times;</button>}</span>))}
              {s.assignments.length === 0 && <span className="mute">No duties yet</span>}</div>
            {mgr && <div className="dx-row" style={{ marginTop: 10 }}>
              <button className="dx-btn sm" onClick={() => setAs(s)}>Assign</button>
              {s.status === 'DRAFT' && <button className="dx-btn sm" onClick={() => post(`services/${s.id}/publish`, {}, 'Published and members notified')}>Publish</button>}
              {s.status !== 'CANCELLED' && <button className="dx-btn sm ghost" onClick={() => window.confirm('Cancel this programme?') && post(`services/${s.id}/cancel`, {}, 'Cancelled')}>Cancel</button>}</div>}
          </Card>))}</div>}
      </>}
      {tab === 'away' && <Card title="Dates I cannot serve">
        <button className="dx-btn sm" onClick={() => setOff(true)}>Add dates</button>
        <Table rows={away.data ?? []} empty="No dates recorded" cols={[['Member', (r) => r.member], ['From', (r) => r.from], ['To', (r) => r.to], ['Reason', (r) => r.reason ?? ''], ['Actions', (r) => <button className="dx-btn sm ghost" onClick={() => post(`unavailable/${r.id}/delete`, {}, 'Removed')}>Remove</button>]]} />
      </Card>}
      {tab === 'insights' && stats.data && (
        <div className="dx-grid">
          <Card title="Required duties covered"><Bars rows={stats.data.coverage.map((c: any) => ({ label: c.label, value: c.value, note: c.missing.length ? `missing: ${c.missing.join(', ')}` : '100%' }))} /></Card>
          <Card title="Who is serving most (90 days)"><Bars rows={toBars(stats.data.fairness)} /></Card>
          <Card title="Responses"><Donut parts={toParts(stats.data.responses)} /></Card>
        </div>)}
      <FormDrawer open={mk} title="New programme" onClose={() => setMk(false)} onDone={sv.reload}
        fields={[{ name: 'serviceDate', label: 'Sabbath date', type: 'date', value: todayNairobi(), required: true }, { name: 'title', label: 'Title', max: 120 }, { name: 'notes', label: 'Notes', type: 'textarea', max: 500 }]}
        submit={(v) => call('/rosters/services', v)} />
      <FormDrawer open={off} title="Dates I cannot serve" onClose={() => setOff(false)} onDone={away.reload}
        fields={[{ name: 'from', label: 'From', type: 'date', required: true }, { name: 'to', label: 'To', type: 'date', required: true }, { name: 'reason', label: 'Reason (seen by the Clerk)', max: 300 }]}
        submit={(v) => call('/rosters/unavailable', v)} />
      <FormDrawer open={!!as} title={as ? `Assign duty, ${day(as.serviceDate)}` : ''} onClose={() => setAs(null)} onDone={sv.reload}
        fields={[{ name: 'dutyTypeId', label: 'Duty', type: 'select', options: (types.data ?? []).map((d): [string, string] => [d.id, d.name]), value: types.data?.[0]?.id ?? '' }, { name: 'memberId', label: 'Member', type: 'member', required: true }]}
        submit={async (v) => {
          const r = await call(`/rosters/services/${as.id}/assign`, v);
          if (!r.warning) return r;
          if (!window.confirm(`${r.warning} Assign anyway?`)) throw new Error('Not assigned');
          return call(`/rosters/services/${as.id}/assign`, { ...v, force: true });
        }} />
    </div>
  );
}