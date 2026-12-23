'use client';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { Badge, Empty, day, nice } from '../../components/dx/ui';
import { useApi } from '../../components/dx/useApi';
import { Bars } from '../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, St, Table, toBars, useDo, useRoles } from '../../components/rx/kit';

const OFFICES: [string, string][] = [['DEPARTMENT_LEADER', 'Department leader'], ['DEPARTMENT_ASSISTANT', 'Assistant department leader'], ['COMMITTEE_SEAT', 'Committee seat'], ['CELL_LEADER', 'Cell chairperson'], ['CELL_SECRETARY', 'Cell secretary']];
const STAGES = ['NOMINATED', 'ACCEPTED', 'RATIFIED', 'ACTIVATED', 'DECLINED', 'REJECTED'];

function CycleView({ id, onChange }: { id: string; onChange: () => void }) {
  const s = useApi<any>(`/nominations/cycles/${id}`);
  const tg = useApi<any>('/lookup/targets');
  const act = useDo(() => { s.reload(); onChange(); });
  const [add, setAdd] = useState(false);
  const [res, setRes] = useState<any[]>([]);
  if (s.loading || !s.data) return <Empty title="Loading…" />;
  const d = s.data, list: any[] = d.nominations, t = tg.data;
  const opt = (xs: any[] = []): [string, string][] => [['', '—'], ...xs.map((x): [string, string] => [x.id, x.name])];
  const nameOf = (nid: string) => list.find((n) => n.id === nid)?.nominee?.fullName ?? nid;
  return (
    <Card title={`${d.title} · ${day(d.termStartsOn)} to ${day(d.termEndsOn)}`}>
      {act.node}
      <div className="dx-row"><St s={d.status} /><button className="dx-btn sm ghost" onClick={() => act.run(() => download(`/nominations/cycles/${id}/pdf`, 'nominations.pdf'), 'Downloaded')}>PDF report</button>
        {d.canManage && d.status === 'OPEN' && <>
          <button className="dx-btn sm" onClick={() => setAdd(true)}>Add nomination</button>
          <button className="dx-btn sm" onClick={() => act.run(async () => { const r = await call(`/nominations/cycles/${id}/activate`, {}); setRes(r.results); }, 'Activation finished')}>Activate ratified</button>
          <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this cycle closed?'); if (why) act.run(() => call(`/nominations/cycles/${id}/close`, { reason: why }), 'Closed'); }}>Close cycle</button></>}
      </div>
      <h4 style={{ marginTop: 14 }}>Progress</h4>
      <Bars rows={toBars(STAGES.map((k) => ({ label: nice(k), value: list.filter((n) => n.status === k).length })))} />
      {res.length > 0 && <Card title="Activation result"><Table rows={res} empty="" cols={[['Nominee', (r) => nameOf(r.id)], ['Result', (r) => <Badge tone={r.ok ? 'ok' : 'bad'}>{r.ok ? 'Done' : 'Failed'}</Badge>], ['Note', (r) => r.note]]} /></Card>}
      <Table rows={list} empty="No nominations yet" cols={[
        ['Nominee', (n) => n.nominee?.fullName ?? ''], ['Office', (n) => `${n.office}${n.target ? ' · ' + n.target : ''}`], ['Stage', (n) => {
          const steps = ['NOMINATED', 'ACCEPTED', 'RATIFIED', 'ACTIVATED'], at = steps.indexOf(n.status);
          return at < 0 ? <St s={n.status} /> : <span className="dx-row">{steps.map((k, i) => <Badge key={k} tone={i <= at ? 'ok' : 'mute'}>{nice(k)}</Badge>)}</span>;
        }],
        ['Warnings', (n) => <>{n.others > 0 && <Badge tone="bad">{n.others} other nomination(s)</Badge>}{n.held > 0 && <Badge tone="info">holds {n.held} role(s)</Badge>}</>],
        ['Actions', (n) => d.canManage ? <span className="dx-row">
          {n.status === 'NOMINATED' && <><button className="dx-btn sm" onClick={() => act.run(() => call(`/nominations/nominations/${n.id}/respond`, { response: 'ACCEPT' }), 'Recorded')}>Accepted</button>
            <button className="dx-btn sm ghost" onClick={() => act.run(() => call(`/nominations/nominations/${n.id}/respond`, { response: 'DECLINE' }), 'Recorded')}>Declined</button></>}
          {n.status === 'ACCEPTED' && <><button className="dx-btn sm" onClick={async () => { const w = await act.ask('Board note for this ratification'); if (w) act.run(() => call(`/nominations/nominations/${n.id}/ratify`, { decision: 'RATIFY', note: w }), 'Ratified'); }}>Ratify</button>
            <button className="dx-btn sm ghost" onClick={async () => { const w = await act.ask('Why does the Board reject this nomination?'); if (w) act.run(() => call(`/nominations/nominations/${n.id}/ratify`, { decision: 'REJECT', note: w }), 'Rejected'); }}>Reject</button></>}
          {n.activationNote && <small className="mute">{n.activationNote}</small>}</span> : null]]} />
      <FormDrawer open={add} title="Add nomination" onClose={() => setAdd(false)} onDone={s.reload}
        fields={[
          { name: 'officeType', label: 'Office', type: 'select', value: 'DEPARTMENT_LEADER', options: OFFICES },
          { name: 'departmentId', label: 'Department (department offices)', type: 'select', options: opt(t?.departments) },
          { name: 'committeeId', label: 'Committee (committee seat)', type: 'select', options: opt(t?.committees) },
          { name: 'cellId', label: 'Prayer cell (cell offices)', type: 'select', options: opt(t?.cells) },
          { name: 'position', label: 'Position, e.g. Chairperson (committee seat)', max: 120 }, { name: 'nomineeMemberId', label: 'Nominee', type: 'member', required: true }, { name: 'note', label: 'Note', max: 500 },
        ]}
        submit={(v) => call(`/nominations/cycles/${id}/nominations`, v)} />
    </Card>
  );
}

function History() {
  const h = useApi<any[]>('/nominations/history');
  return (
    <Card title="Approved officers by year">
      <Table rows={h.data ?? []} empty="No approved officers yet" cols={[['Year', (r) => r.year], ['Name', (r) => r.name], ['Office', (r) => r.office], ['Area', (r) => r.target]]} />
    </Card>
  );
}

export default function Nominations() {
  const { has } = useRoles();
  const cycles = useApi<any[]>('/nominations/cycles');
  const mine = useApi<any[]>('/nominations/mine');
  const act = useDo(() => { cycles.reload(); mine.reload(); });
  const [sel, setSel] = useState('');
  const [mk, setMk] = useState(false);
  const list = cycles.data ?? [];
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🗳️" title="Nominations and terms" sub="Nominate, accept, ratify and activate annual officers. Access switches off on the term end date.">
        {has('CHURCH_CLERK') && <button className="dx-btn" onClick={() => setMk(true)}>New cycle</button>}
      </Hero>
      {(mine.data?.length ?? 0) > 0 && (
        <Card title="Waiting for your answer">
          {mine.data!.map((n) => (
            <div className="dx-item" key={n.id}>
              <div><b>{n.office}{n.target ? ` · ${n.target}` : ''}</b><div className="mute">{n.cycle}, {day(n.termStartsOn)} to {day(n.termEndsOn)}</div></div>
              <span className="dx-row"><button className="dx-btn sm" onClick={() => act.run(() => call(`/nominations/nominations/${n.id}/respond`, { response: 'ACCEPT' }), 'Thank you')}>Accept</button>
                <button className="dx-btn sm ghost" onClick={() => act.run(() => call(`/nominations/nominations/${n.id}/respond`, { response: 'DECLINE' }), 'Recorded')}>Decline</button></span>
            </div>))}
        </Card>)}
      {list.length > 0 && <Kpis items={[['Cycles', list.length], ['Open', list.filter((c) => c.status === 'OPEN').length], ['Nominations', list.reduce((t, c) => t + c.counts.total, 0)], ['Activated', list.reduce((t, c) => t + c.counts.activated, 0)]]} />}
      {list.length > 0 && <div className="dx-grid">{list.map((c) => (
        <button key={c.id} className="dx-card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setSel(c.id)}>
          <h4>{c.title}</h4><St s={c.status} /> <span className="mute">{day(c.termStartsOn)} to {day(c.termEndsOn)}</span>
          <div className="mute">{c.counts.total} nominated · {c.counts.accepted} accepted · {c.counts.ratified} ratified · {c.counts.activated} active</div>
        </button>))}</div>}
      {sel && <CycleView key={sel} id={sel} onChange={cycles.reload} />}
      <History />
      <FormDrawer open={mk} title="New nomination cycle" onClose={() => setMk(false)} onDone={cycles.reload}
        fields={[{ name: 'title', label: 'Title, e.g. 2027 officers', required: true, max: 160 }, { name: 'termStartsOn', label: 'Term starts', type: 'date', required: true }, { name: 'termEndsOn', label: 'Term ends', type: 'date', required: true }]}
        submit={(v) => call('/nominations/cycles', v)} />
    </div>
  );
}
