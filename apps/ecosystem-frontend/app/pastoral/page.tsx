'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { Badge, Empty, Tabs, day, nice } from '../../components/dx/ui';
import { useApi } from '../../components/dx/useApi';
import { Donut } from '../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, St, Table, toParts, todayNairobi, useDo, useRoles } from '../../components/rx/kit';
import { useT } from '../../lib/i18n';
import PastoralCouncil from '../../components/governance/PastoralCouncil';
import PastoralNotes from '../../components/governance/PastoralNotes';
import PastoralShared from '../../components/governance/PastoralShared';
import PastoralRegister from '../../components/governance/PastoralRegister';
import PastoralRequest from '../../components/governance/PastoralRequest';


function CaseView({ id, onChange }: { id: string; onChange: () => void }) {
  const s = useApi<any>(`/pastoral/${id}`);
  const act = useDo(() => { s.reload(); onChange(); });
  const [visit, setVisit] = useState(false);
  if (s.loading || !s.data) return <Empty title="Opening case…" />;
  const c = s.data;
  return (
    <Card title={`${c.member?.fullName ?? ''} · ${nice(c.type)}`}>
      {act.node}
      <div className="dx-row"><St s={c.status} /><Badge tone="gold">Reading this case is recorded</Badge>
        {c.status !== 'CLOSED' && <><button className="dx-btn sm" onClick={() => setVisit(true)}>Add visit</button>
          <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is this case closed?'); if (why) act.run(() => call(`/pastoral/${id}/close`, { reason: why }), 'Closed'); }}>Close case</button></>}</div>
      <p><b>Concern:</b> {c.concern}</p>
      {c.visitReply && <p><Badge tone="info">{c.visitReply === 'CONFIRMED' ? 'Member confirmed' : `Member asks for ${day(c.proposedOn)}`}</Badge> {c.replyNote}</p>}
      {c.rating && <p>Member rating: {c.rating} of 5. {c.feedback}</p>}
      {c.status !== 'CLOSED' && <label>Next visit <input type="date" key={c.nextVisitOn} defaultValue={c.nextVisitOn ?? ''} onChange={(e) => e.target.value && act.run(() => call(`/pastoral/${id}/schedule`, { nextVisitOn: e.target.value }), 'Visit date set')} /></label>}
      <ul className="dx-line">{c.visits.map((v: any) => <li key={v.id} style={{ ['--c' as any]: '#1d5f8a' }}><b>{day(v.visitedOn)}</b><small>{v.notes}</small></li>)}</ul>
      <PastoralNotes caseId={id} />
      <FormDrawer open={visit} title="Add visit" onClose={() => setVisit(false)} onDone={s.reload}
        fields={[{ name: 'visitedOn', label: 'Date', type: 'date', value: todayNairobi() }, { name: 'notes', label: 'Visit notes', type: 'textarea', required: true, max: 4000 }, { name: 'nextVisitOn', label: 'Next visit', type: 'date' }]}
        submit={(v) => call(`/pastoral/${id}/visits`, v)} />
    </Card>
  );
}

export default function Pastoral() {
  const { t } = useT();
  const { has } = useRoles();
  const me = useApi<any>('/pastoral/me');
  const cases = useApi<any>(me.data?.access ? '/pastoral' : '/pastoral/me');
  const access = useApi<any[]>(has('CHURCH_CLERK') ? '/pastoral/access' : '/pastoral/me');
  const act = useDo(() => { cases.reload(); access.reload(); });
  const [picked, setTab] = useState('');
  const tab = picked || (has('CHURCH_CLERK') ? 'register' : 'council');
  const [sel, setSel] = useState('');

  const [gr, setGr] = useState(false);
  const hasAccess = !!me.data?.access;
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🤝" title="Pastoral care" sub="Visitation and follow-up. Notes are encrypted, and only the person who opened a case or is assigned to it can read it.">
      </Hero>
      <Tabs value={tab} onChange={setTab} tabs={[...(has('CHURCH_CLERK') ? ([['register', t('Register')]] as [string, string][]) : []), ['council', t('Pastoral council')], ['cases', t('Cases')], ['request', t('My requests')], ...(me.data?.onList ? ([['shared', t('Shared with council')]] as [string, string][]) : []), ...(has('CHURCH_CLERK') ? ([['access', t('Access list')]] as [string, string][]) : [])]} />
      {tab === 'council' && <PastoralCouncil />}
      {tab === 'shared' && me.data?.onList && <PastoralShared />}
      {tab === 'register' && has('CHURCH_CLERK') && <PastoralRegister onChange={cases.reload} />}
      {tab === 'request' && <PastoralRequest />}
      {tab === 'cases' && (!hasAccess ? <Empty title={t('You do not have pastoral care access')} hint={t('Ask the Church Clerk to add you to the access list.')} /> : cases.data?.items ? (
        <>
          <Kpis items={[['Open cases', cases.data.kpis.open], ['Visits overdue', cases.data.kpis.overdue]]} />
          <div className="dx-grid"><Card title="By kind"><Donut parts={toParts(cases.data.byType.map((x: any) => ({ label: nice(x.label), value: x.value })))} /></Card></div>
          <Card title="My cases">
            <Table rows={cases.data.items as any[]} empty="No cases yet" cols={[
              ['Member', (r) => r.member], ['Type', (r) => nice(r.type)], ['Status', (r) => <St s={r.status} />], ['Next visit', (r) => <>{day(r.nextVisitOn)} {r.overdue && <Badge tone="bad">Overdue</Badge>}</>],
              ['Actions', (r) => <button className="dx-btn sm ghost" onClick={() => setSel(r.id)}>Open</button>]]} />
          </Card>
          {sel && <CaseView key={sel} id={sel} onChange={cases.reload} />}
        </>) : null)}
      {tab === 'access' && has('CHURCH_CLERK') && (
        <Card title="Who has pastoral care access">
          <button className="dx-btn sm" onClick={() => setGr(true)}>Grant access</button>
          <Table rows={(access.data ?? []) as any[]} empty="Nobody yet" cols={[
            ['Person', (r) => r.person], ['Granted', (r) => day(r.grantedAt)], ['State', (r) => r.revokedAt ? <Badge tone="mute">Revoked</Badge> : <Badge tone="ok">Active</Badge>],
            ['Actions', (r) => !r.revokedAt ? <button className="dx-btn sm ghost" onClick={async () => { const why = await act.ask('Why is access removed?'); if (why) act.run(() => call(`/pastoral/access/${r.id}/revoke`, { reason: why }), 'Revoked'); }}>Revoke</button> : null]]} />
        </Card>)}
      <FormDrawer open={gr} title="Grant pastoral care access" onClose={() => setGr(false)} onDone={access.reload}
        fields={[{ name: 'memberId', label: 'Member (must have a portal account)', type: 'member', required: true }]} submit={(v) => call('/pastoral/access/grant', v)} />
    </div>
  );
}
