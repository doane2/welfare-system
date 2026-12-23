'use client';
import { useCallback, useEffect, useState } from 'react';
import { call } from '../lib/api';
import { Card, Empty, fmtWhen, tone } from './ui';
import { AreaChart, Columns, Donut, HBars, Ring, StackedBar } from './Charts';
import { Funnel, Gauge, Stat } from './Viz';
import { Icon } from './Icon';
import { useRoles } from './rx/kit';
import LiveTick from './LiveTick';

type Section = 'system' | 'membership' | 'cells' | 'governance' | 'finance';
export type Action = { href: string; label: string; icon: string };
type Alert = { key: string; one: string; many: string; count: number; href: string; roles: string[]; icon: string; color: string };

const kes = (n: number) => `KES ${Math.round(n || 0).toLocaleString()}`;
const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const MEMBER_COLORS: Record<string, string> = { ACTIVE: '#2f9e6f', PENDING: '#e08a1e', INACTIVE: '#9fb3c8', TRANSFERRED: '#1d5f8a', DECEASED: '#627d98' };
const OFFICE_COLORS: Record<string, string> = { SYSTEM_ADMIN: '#7c5cd6', CHURCH_ADMIN: '#1d5f8a', CHURCH_CLERK: '#c99a2e', TREASURER: '#0e9aa7' };
const AGENDA_FLOW = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'AMENDMENT_REQUESTED', 'SCHEDULED', 'DECIDED'];
const slices = (rows: { label: string; value: number }[], color: (l: string) => string) => rows.map((r) => ({ label: nice(r.label), value: r.value, color: color(r.label) }));

const CLERK = ['CHURCH_CLERK'];
const TREASURER = ['TREASURER'];
const SYSADMIN = ['SYSTEM_ADMIN'];
const COMMITTEE_VIEW = ['CHURCH_CLERK', 'CHURCH_ADMIN', 'BOARD_MEMBER', 'COMMITTEE_MEMBER', 'DEPARTMENT_LEADER'];

/** Things a person should look at first. Only sections this person's dashboard shows are considered. */
function attention(d: any, order: Section[]): Alert[] {
  const on = (k: Section) => order.includes(k) && !!d?.[k];
  const out: Alert[] = [];
  if (on('governance')) {
    const g = d.governance;
    out.push({ key: 'overdue', one: 'overdue resolution', many: 'overdue resolutions', count: g.overdueResolutions, href: '/committees', roles: COMMITTEE_VIEW, icon: 'bell', color: '#d64545' });
    out.push({ key: 'review', one: 'agenda item awaiting review', many: 'agenda items awaiting review', count: g.awaitingReview, href: '/clerk/governance', roles: CLERK, icon: 'file', color: '#7c5cd6' });
  }
  if (on('membership')) {
    const m = d.membership;
    out.push({ key: 'dedication', one: 'child dedication request', many: 'child dedication requests', count: m.dedications, href: '/clerk/dedications', roles: CLERK, icon: 'heart', color: '#c2528b' });
    out.push({ key: 'pending', one: 'member awaiting verification', many: 'members awaiting verification', count: m.pending, href: '/clerk/members', roles: CLERK, icon: 'check', color: '#e08a1e' });
    out.push({ key: 'nocell', one: 'member without a prayer cell', many: 'members without a prayer cell', count: m.withoutCell, href: '/clerk/members', roles: CLERK, icon: 'cell', color: '#7c5cd6' });
  }
  if (on('finance')) {
    const f = d.finance;
    out.push({ key: 'unmatched', one: 'unmatched payment', many: 'unmatched payments', count: f.unmatched?.count, href: '/treasurer/unmatched-payments', roles: TREASURER, icon: 'wallet', color: '#e08a1e' });
    out.push({ key: 'requests', one: 'request awaiting approval', many: 'requests awaiting approval', count: f.pendingRequests, href: '/treasurer/requests', roles: TREASURER, icon: 'file', color: '#7c5cd6' });
    out.push({ key: 'disburse', one: 'approved request to disburse', many: 'approved requests to disburse', count: f.awaitingDisbursement?.count, href: '/treasurer', roles: TREASURER, icon: 'wallet', color: '#c99a2e' });
  }
  if (on('system')) {
    const s = d.system;
    out.push({ key: 'locked', one: 'locked account', many: 'locked accounts', count: s.locked, href: '/admin/system', roles: SYSADMIN, icon: 'shield', color: '#d64545' });
    out.push({ key: 'failed', one: 'failed message this week', many: 'failed messages this week', count: s.failedMessages, href: '/admin/system', roles: SYSADMIN, icon: 'mail', color: '#7c5cd6' });
  }
  return out.filter((a) => Number(a.count) > 0);
}

function Membership({ m }: { m: any }) {
  const linked = m.total ? Math.round((m.welfareLinked / m.total) * 100) : 0;
  return (
    <>
      <h3 className="rd-h">Membership</h3>
      <div className="rd-stats">
        <Stat label="Total membership" value={m.total} icon="users" color="#1d5f8a" spark={m.growth.map((g: any) => g.value)} hint="new members per month" />
        <Stat label="Awaiting verification" value={m.pending} icon="check" color="#e08a1e" />
        <Stat label="Transferred" value={m.transferred ?? 0} icon="users" color="#1d5f8a" hint="not in the total" />
        <Stat label="Deceased" value={m.deceased ?? 0} icon="users" color="#627d98" hint="not in the total" />
        <Stat label="Without a prayer cell" value={m.withoutCell} icon="cell" color="#7c5cd6" />
        <Stat label="Linked to Welfare" value={`${linked}%`} icon="shield" color="#2f9e6f" hint={`${m.welfareLinked} members`} />
      </div>
      <div className="rd-grid">
        <Card title="Members by status"><Donut sub="members" data={slices(m.byStatus, (l) => MEMBER_COLORS[l] ?? '#627d98')} /></Card>
        <Card title="New members, last 6 months"><AreaChart labels={m.growth.map((g: any) => g.label)} series={[{ name: 'new members', color: '#1d5f8a', values: m.growth.map((g: any) => g.value) }]} /></Card>
        <Card title="Welfare linking"><Gauge value={linked} label="members linked to the Welfare System" color="#2f9e6f" /></Card>
      </div>
    </>
  );
}

function Cells({ c }: { c: any }) {
  return (
    <>
      <h3 className="rd-h">Prayer cells</h3>
      <div className="rd-stats">
        <Stat label="Active cells" value={c.active} icon="cell" color="#0e9aa7" />
        <Stat label="Members in cells" value={c.inCells} icon="users" color="#1d5f8a" />
        <Stat label="Given, last 30 days" value={kes(c.given30)} icon="wallet" color="#c99a2e" />
        <Stat label="Reports published" value={c.reportsThisMonth} icon="file" color="#2f9e6f" hint="this month" />
      </div>
      <div className="rd-grid">
        <Card title="Members per cell">{c.perCell.length ? <HBars rows={c.perCell.map((p: any) => ({ label: p.name, value: p.members, color: '#0e9aa7' }))} /> : <Empty>No active cells.</Empty>}</Card>
        <Card title="Giving per cell, last 30 days (KES)">{c.perCell.length ? <Columns labels={c.perCell.map((p: any) => String(p.name).split(' ')[0].slice(0, 9))} values={c.perCell.map((p: any) => Math.round(p.given))} color="#c99a2e" /> : <Empty>No data yet.</Empty>}</Card>
      </div>
    </>
  );
}

function Governance({ g }: { g: any }) {
  const open = g.resolutions.filter((r: any) => ['OPEN', 'IN_PROGRESS'].includes(r.label)).reduce((t: number, r: any) => t + r.value, 0);
  const flow = AGENDA_FLOW.map((s) => ({ label: nice(s), value: g.agenda.find((a: any) => a.label === s)?.value ?? 0, color: tone(s) }));
  return (
    <>
      <h3 className="rd-h">Governance</h3>
      <div className="rd-stats">
        <Stat label="Upcoming meetings" value={g.upcoming.length} icon="calendar" color="#1d5f8a" spark={g.meetings.map((x: any) => x.value)} hint="meetings per month" />
        <Stat label="Agenda awaiting review" value={g.awaitingReview} icon="file" color="#7c5cd6" />
        <Stat label="Open resolutions" value={open} icon="scale" color="#c99a2e" />
        <Stat label="Overdue resolutions" value={g.overdueResolutions} icon="bell" color="#d64545" />
        <Stat label="Active committees" value={g.committees} icon="users" color="#0e9aa7" />
      </div>
      <div className="rd-grid">
        <Card title="Agenda pipeline"><Funnel rows={flow} /></Card>
        <Card title="Resolutions"><Donut sub="resolutions" data={slices(g.resolutions, tone)} /></Card>
        <Card title="Meetings, last 6 months"><Columns labels={g.meetings.map((x: any) => x.label)} values={g.meetings.map((x: any) => x.value)} color="#1d5f8a" /></Card>
        <Card title="Next meetings">
          {g.upcoming.length ? <ul className="rd-list">{g.upcoming.map((u: any) => <li key={u.id}><span>{u.title ?? 'Meeting'}{u.committee && <small> &middot; {u.committee}</small>}</span><small>{fmtWhen(u.at)}</small></li>)}</ul> : <Empty>Nothing scheduled.</Empty>}
        </Card>
      </div>
    </>
  );
}

function Finance({ f }: { f: any }) {
  return (
    <>
      <h3 className="rd-h">Finance</h3>
      <div className="rd-stats">
        <Stat label="Awaiting disbursement" value={kes(f.awaitingDisbursement.amount)} icon="wallet" color="#c99a2e" hint={`${f.awaitingDisbursement.count} approved requests`} />
        <Stat label="Pending requests" value={f.pendingRequests} icon="file" color="#7c5cd6" hint={kes(f.pendingAmount)} />
        <Stat label="Unmatched payments" value={f.unmatched.count} icon="bell" color="#e08a1e" hint={kes(f.unmatched.amount)} />
        <Stat label="Cell giving, 6 months" value={kes(f.contributions.reduce((t: number, x: number) => t + x, 0))} icon="chart" color="#2f9e6f" spark={f.contributions} />
      </div>
      <div className="rd-grid">
        <Card title="Cash flow, last 6 months (KES)">
          <AreaChart labels={f.months} series={[
            { name: 'cell giving', color: '#2f9e6f', values: f.contributions },
            { name: 'income', color: '#1d5f8a', values: f.income },
            { name: 'disbursed', color: '#c99a2e', values: f.disbursed },
          ]} />
        </Card>
        <Card title="Requests by status"><Donut sub="requests" data={slices(f.requests, tone)} /></Card>
        <Card title="Budgets"><Gauge value={f.budgetsApprovedPct} label="of departmental budgets approved" color="#2f9e6f" /><StackedBar segments={slices(f.budgets, tone)} /></Card>
      </div>
    </>
  );
}

function Channel({ name, state }: { name: string; state: 'ok' | 'warn' | 'off' }) {
  const text = { ok: 'Live', warn: 'Sandbox only', off: 'Not configured' }[state];
  return <li><span>{name}</span><span className={`rd-state ${state}`}>{text}</span></li>;
}

function System({ s }: { s: any }) {
  const active = s.byStatus.find((x: any) => x.label === 'ACTIVE')?.value ?? 0;
  return (
    <>
      <h3 className="rd-h">System</h3>
      <div className="rd-stats">
        <Stat label="Accounts" value={s.accounts} icon="users" color="#1d5f8a" hint={`${active} active`} />
        <Stat label="Locked accounts" value={s.locked} icon="shield" color="#d64545" />
        <Stat label="Never signed in" value={s.neverSignedIn} icon="key" color="#e08a1e" hint="invited, not started" />
        <Stat label="Failed messages, 7 days" value={s.failedMessages} icon="mail" color="#7c5cd6" />
      </div>
      <div className="rd-grid">
        <Card title="Office seats (3 per office)">
          <div className="rd-rings">{s.seats.map((x: any) => <Ring key={x.role} value={Math.round((x.used / x.max) * 100)} label={`${nice(x.role)} ${x.used}/${x.max}`} color={OFFICE_COLORS[x.role]} />)}</div>
        </Card>
        <Card title="Audit activity, last 14 days"><Columns labels={s.activity.map((a: any) => a.label)} values={s.activity.map((a: any) => a.value)} color="#7c5cd6" /></Card>
        <Card title="Most common actions">{s.topActions.length ? <HBars rows={s.topActions.map((a: any) => ({ label: nice(a.label), value: a.value, color: '#19c3d9' }))} /> : <Empty>No activity yet.</Empty>}</Card>
        <Card title="Delivery channels and integrations">
          <ul className="rd-list">
            <Channel name="Email (sign-in codes, invitations)" state={s.channels.email ? 'ok' : 'off'} />
            <Channel name="SMS (sign-in codes, invitations)" state={!s.channels.sms ? 'off' : s.channels.smsSandbox ? 'warn' : 'ok'} />
            <li><span>M-Pesa environment</span><b>{nice(s.mpesaEnv)}</b></li>
          </ul>
        </Card>
        <Card title="Latest sign-ins">{s.recentSignIns.length ? <ul className="rd-list">{s.recentSignIns.map((r: any, i: number) => <li key={i}><span>{r.name}</span><small>{fmtWhen(r.at)}</small></li>)}</ul> : <Empty>No sign-ins yet.</Empty>}</Card>
      </div>
    </>
  );
}

export default function RoleDash({ title, subtitle, focus, actions = [] }: { title: string; subtitle: string; focus?: Section[]; actions?: Action[] }) {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState('');
  const [today, setToday] = useState('');
  const { has } = useRoles();

  const load = useCallback(() => {
    setError('');
    return call('/dashboard/overview')
      .then((x) => { setD(x); setUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    setToday(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }));
  }, [load]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const order: Section[] = focus ?? ['system', 'membership', 'cells', 'governance', 'finance'];
  const alerts = d ? attention(d, order) : [];
  const view = (k: Section) => {
    if (!d?.[k]) return null;
    switch (k) {
      case 'membership': return <Membership m={d.membership} />;
      case 'cells': return <Cells c={d.cells} />;
      case 'governance': return <Governance g={d.governance} />;
      case 'finance': return <Finance f={d.finance} />;
      case 'system': return <System s={d.system} />;
    }
  };
  return (
    <div className="rd">
      <div className="rd-hero">
        <div>
          <span className="rd-eyebrow">{today}{d ? ` \u00b7 ${greeting}, ${String(d.name).split(' ')[0]}` : ''}</span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="rd-actions">{actions.map((a) => <a key={a.href} href={a.href}><Icon name={a.icon} size={18} />{a.label}</a>)}</div>
      </div>

      {error && <div className="rd-error" role="alert"><span>{error}</span><button type="button" onClick={load}>Try again</button></div>}

      {!d && !error && (
        <>
          <div className="rd-stats">{[0, 1, 2, 3].map((i) => <div key={i} className="rd-skel" style={{ height: 104 }} />)}</div>
          <div className="rd-grid"><div className="rd-skel" style={{ height: 240 }} /><div className="rd-skel" style={{ height: 240 }} /></div>
        </>
      )}

      {d && (
        <>
          <LiveTick load={load} ms={20000} />
          <div className="rd-bar">
            <span>Updated {updated}</span>
            <button type="button" className="rd-refresh" onClick={load} aria-label="Refresh dashboard"><Icon name="refresh" size={15} />Refresh</button>
          </div>
          <div className="rd-attn">
            <h3 className="rd-h">Needs attention</h3>
            {alerts.length ? (
              <ul className="rd-attn-list">
                {alerts.map((a) => {
                  const inner = (
                    <>
                      <span className="rd-attn-ico" style={{ ['--c' as any]: a.color }}><Icon name={a.icon} size={15} /></span>
                      <b>{a.count}</b><span>{Number(a.count) === 1 ? a.one : a.many}</span>
                    </>
                  );
                  return <li key={a.key}>{has(...a.roles) ? <a className="rd-attn-item" href={a.href}>{inner}</a> : <span className="rd-attn-item">{inner}</span>}</li>;
                })}
              </ul>
            ) : <p className="rd-clear">All clear. Nothing needs attention right now.</p>}
          </div>
        </>
      )}

      {order.map((k) => <div key={k} style={{ display: 'contents' }}>{view(k)}</div>)}
      {d && !order.some((k) => d[k]) && <Empty>There is nothing to show for your offices yet.</Empty>}
    </div>
  );
}
