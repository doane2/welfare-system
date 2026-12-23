'use client';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../../lib/api';
import { useMe } from '../../lib/auth';
import PayBox from '../../components/PayBox';
import GivingHistory from '../../components/GivingHistory';
import LiveTick from '../../components/LiveTick';
import MemberReports from '../../components/MemberReports';
import { AreaChart, Columns } from '../../components/Charts';
import { Card, Empty, fmtDay } from '../../components/ui';
import { Stat } from '../../components/Viz';
import { Icon } from '../../components/Icon';
import { useToast } from '../../components/dx/ui';
import { CelebrationList, WindowSelect } from '../../components/Celebrations';
import DedicationStatus from '../../components/DedicationStatus';
import AnnouncementFeed from '../../components/AnnouncementFeed';
import PastoralRequest from '../../components/governance/PastoralRequest';
import JoinDepartment from '../../components/JoinDepartment';
import EventsCalendar from '../../components/EventsCalendar';
import ServiceSummary from '../../components/ServiceSummary';
import LeaderRegister from '../../components/LeaderRegister';

const kes = (n: any) => `KES ${Number(n || 0).toLocaleString()}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export default function Dashboard() {
  const { me } = useMe();
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState('');
  const [today, setToday] = useState('');
  const [allReceipts, setAllReceipts] = useState(false);
  const [celDays, setCelDays] = useState(30);

  const load = useCallback(() => {
    setError('');
    return call('/dashboard')
      .then((x) => { setData(x); setUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    setToday(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }));
  }, [load]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = String(me?.fullName ?? '').split(' ')[0];

  const cells: any[] = data?.cells ?? [];
  const officer = cells.some((c) => c.officer);
  const title = officer ? 'My cell' : 'My dashboard';
  const actions = [
    { href: '/reports', label: 'Reports', icon: 'chart' },
    { href: '/dashboard/contributions', label: 'Give and statements', icon: 'file' },
    { href: '/records', label: 'Events', icon: 'calendar' },
    ...(officer ? [
      { href: '/leader/contributions', label: 'Contributions', icon: 'wallet' },
      { href: '/leader/activity', label: 'Attendance', icon: 'check' },
      { href: '/leader/quick-attendance', label: 'Quick attendance', icon: 'tasks' },
    ] : []),
  ];

  const header = (
    <div className="rd-hero">
      <div>
        <span className="rd-eyebrow">{today}{first ? ` \u00b7 ${greeting}, ${first}` : ''}</span>
        <h2>{title}</h2>
        <p>Your cell, your giving and what is coming up.</p>
      </div>
      <div className="rd-actions">{actions.map((a) => <a key={a.href} href={a.href}><Icon name={a.icon} size={18} />{a.label}</a>)}</div>
    </div>
  );

  if (error && !data) {
    return (
      <div className="rd">
        {header}
        <div className="rd-error" role="alert"><span>{error}</span><button type="button" onClick={load}>Try again</button></div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="rd">
        {header}
        <div className="rd-stats">{[0, 1, 2, 3].map((i) => <div key={i} className="rd-skel" style={{ height: 104 }} />)}</div>
        <div className="rd-grid"><div className="rd-skel" style={{ height: 240 }} /><div className="rd-skel" style={{ height: 240 }} /></div>
      </div>
    );
  }

  const months = Array.from({ length: 6 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth() - 5 + i, 1));
  const given: number[] = months.map((m) => data.mine.filter((c: any) => { const d = new Date(c.paidAt); return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear(); }).reduce((t: number, c: any) => t + Number(c.amount), 0));
  const sixMonths = given.reduce((t, x) => t + x, 0);
  const pledgeTotal = data.pledges.reduce((t: number, p: any) => t + Number(p.amount), 0);
  const receipts = allReceipts ? data.mine : data.mine.slice(0, 6);

  const alerts = cells.filter((c) => c.officer).flatMap((c) => {
    const where = cells.length > 1 ? ` in ${c.name}` : '';
    const cash = Number(c.officer.awaitingConfirmation) || 0;
    const visits = Number(c.officer.followUps) || 0;
    return [
      { key: `${c.id}-cash`, count: cash, icon: 'wallet', color: '#e08a1e', href: '/leader/contributions', text: `${plural(cash, 'cash entry', 'cash entries')} to confirm${where}` },
      { key: `${c.id}-visit`, count: visits, icon: 'users', color: '#7c5cd6', href: '/leader/activity', text: `${plural(visits, 'visitor follow-up', 'visitor follow-ups')}${where}` },
    ].filter((a) => a.count > 0);
  });

  const attention = officer && (
    <div className="rd-attn">
      <h3 className="rd-h">Needs attention</h3>
      {alerts.length ? (
        <ul className="rd-attn-list">
          {alerts.map((a) => (
            <li key={a.key}>
              <a className="rd-attn-item" href={a.href}>
                <span className="rd-attn-ico" style={{ ['--c' as any]: a.color }}><Icon name={a.icon} size={15} /></span>
                <b>{a.count}</b><span>{a.text}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="rd-clear">All clear. Nothing needs attention right now.</p>}
    </div>
  );

  const givingBlock = (
    <>
      <h3 className="rd-h">My prayer cell giving</h3>
      <div className="rd-stats">
        <Stat label="Given this month" value={kes(given[5])} icon="wallet" color="#2f9e6f" spark={given} hint="last 6 months trend" />
        <Stat label="Given, last 6 months" value={kes(sixMonths)} icon="chart" color="#c99a2e" />
        <Stat label="Receipts" value={data.mine.length} icon="file" color="#1d5f8a" hint="all time" />
        <Stat label="My pledges" value={kes(pledgeTotal)} icon="heart" color="#7c5cd6" hint={`${data.pledges.length} ${plural(data.pledges.length, 'pledge', 'pledges')}`} />
      </div>
    </>
  );

  const cellsBlock = cells.length > 0 && (
    <>
      <h3 className="rd-h">{cells.length > 1 ? 'My prayer cells' : 'My prayer cell'}</h3>
      {cells.map((c: any) => (
        <Card key={c.id} className="db-cell">
          <div className="db-cell-head">
            <span className="db-cell-ico"><Icon name="cell" size={20} /></span>
            <div><h3>{c.name}</h3><small>{c.officer ? 'Cell officer view' : 'Your prayer cell'}</small></div>
          </div>

          {c.officer && (
            <>
              <div className="rd-stats">
                <Stat label="Members" value={c.officer.members} icon="users" color="#1d5f8a" />
                <Stat label="This month" value={kes(c.officer.thisMonth)} icon="wallet" color="#2f9e6f" />
                <Stat label="Pledges outstanding" value={kes(c.officer.outstanding)} icon="file" color="#c99a2e" />
                <Stat label="Cash to confirm" value={c.officer.awaitingConfirmation} icon="check" color="#e08a1e" />
                <Stat label="Visitor follow-ups" value={c.officer.followUps} icon="heart" color="#7c5cd6" />
              </div>
              <div className="rd-grid" style={{ marginTop: 14 }}>
                <div className="db-panel">
                  <h4>Attendance</h4>
                  {c.officer.attendance.length > 1
                    ? <AreaChart labels={c.officer.attendance.map((a: any) => a.label)} series={[{ name: 'present', color: '#0e9aa7', values: c.officer.attendance.map((a: any) => a.value) }]} />
                    : <Empty>Record two meetings to see a trend.</Empty>}
                </div>
                <div className="db-panel">
                  <h4>Recent payments</h4>
                  {c.officer.recent.length
                    ? <ul className="rd-list">{c.officer.recent.map((r: any) => <li key={r.id}><span>{r.name ?? 'Not stated'}</span><b>{kes(r.amount)}</b></li>)}</ul>
                    : <Empty>No payments yet.</Empty>}
                </div>
              </div>
              <div className="db-links">
                <a href="/leader/contributions">Contributions</a>
                <a href="/leader/activity">Attendance and visitors</a>
                <a href="/reports">Reports</a>
              </div>
              <details className="db-details">
                <summary>Member roster ({c.officer.roster.length})</summary>
                <ul className="db-roster">{c.officer.roster.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
              </details>
            </>
          )}

          {c.harambees.length > 0 && (
            <div className="db-panel" style={{ marginTop: c.officer ? 14 : 0 }}>
              <h4>Harambee progress</h4>
              <ul className="db-prog">
                {c.harambees.map((h: any) => {
                  const pct = h.target ? Math.round((h.raised / h.target) * 100) : 0;
                  return (
                    <li key={h.title}>
                      <div className="db-prog-top"><b>{h.title}</b><span>{pct}%</span></div>
                      <div className="db-prog-bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></div>
                      <small>{kes(h.raised)} of {kes(h.target)}</small>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {!c.officer && c.harambees.length === 0 && <Empty>No active harambees in your cell right now.</Empty>}
          <div className="db-panel" style={{ marginTop: 14 }}>
            <div className="dx-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ margin: 0 }}>Celebrations in {c.name}</h4>
              <WindowSelect value={celDays} onChange={setCelDays} />
            </div>
            <CelebrationList items={data.celebrations?.cells?.[c.id] ?? []} days={celDays} empty="Nothing coming up in this cell." />
          </div>
        </Card>
      ))}
    </>
  );

  return (
    <div className="rd">
      {toast.node}
      {header}
      {error && <div className="rd-error" role="alert"><span>{error}</span><button type="button" onClick={load}>Try again</button></div>}
      <div className="rd-bar">
        <span>Updated {updated}</span>
        <button type="button" className="rd-refresh" onClick={load} aria-label="Refresh dashboard"><Icon name="refresh" size={15} />Refresh</button>
      </div>
      {attention}
      <h3 className="rd-h">Announcements</h3>
      <AnnouncementFeed limit={3} />
      {officer && <LeaderRegister onDone={load} />}
      {officer && cellsBlock}
      {givingBlock}
      <PayBox onPaid={load} />
      <GivingHistory />
      <LiveTick load={load} ms={15000} />
      <MemberReports />
      <DedicationStatus />
      <h3 className="rd-h">Church calendar</h3>
      <EventsCalendar />
      <ServiceSummary kind="member" />
      <PastoralRequest />
      <JoinDepartment />
      <h3 className="rd-h">My celebrations</h3>
      <Card title="Coming up for me" action={<WindowSelect value={celDays} onChange={setCelDays} />}>
        <CelebrationList items={data.celebrations?.mine ?? []} days={celDays} own empty={`No birthday, baptism or membership anniversary in the next ${celDays} days.`} />
      </Card>
      {!officer && cellsBlock}

      <h3 className="rd-h">Receipts, pledges and notices</h3>
      <div className="rd-grid">
        <Card title="My giving, last 6 months (KES)">
          <Columns labels={months.map((m) => m.toLocaleString('en-GB', { month: 'short' }))} values={given} color="#c99a2e" />
        </Card>
        <Card title="My pledges">
          {data.pledges.length
            ? <ul className="rd-list">{data.pledges.map((p: any) => <li key={p.id}><span>{p.harambee.title}</span><b>{kes(p.amount)}</b></li>)}</ul>
            : <Empty>No pledges yet.</Empty>}
        </Card>
        <Card title="Events" action={<a href="/records">Register for events</a>}>
          {data.events.length > 0 && <ul className="rd-list" style={{ marginTop: 0 }}>{data.events.map((e: any) => <li key={e.id}><span>{e.title}</span><small>{fmtDay(e.startsAt)}</small></li>)}</ul>}
          {!data.events.length && <Empty>Nothing new.</Empty>}
        </Card>
      </div>
    </div>
  );
}
