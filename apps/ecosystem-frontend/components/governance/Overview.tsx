'use client';
import { AreaChart, Columns, Donut, HBars, Ring, StackedBar } from '../Charts';
import { Card, Empty, Kpi, fmtDay, fmtWhen, label, tone } from '../ui';

const RES = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const PIPE = ['SUBMITTED', 'UNDER_REVIEW', 'AMENDMENT_REQUESTED', 'SCHEDULED', 'DECIDED', 'REJECTED', 'WITHDRAWN'];

export default function Overview({ s }: { s: any }) {
  if (!s) return <Empty>Loading analytics...</Empty>;
  const k = s.kpis;
  const months: any[] = s.months;
  const votes = s.votes;
  return (
    <>
      <div className="gx-kpis">
        <Kpi title="Active committees" value={k.committees} color="#1d5f8a" />
        <Kpi title="People serving" value={k.members} color="#0e9aa7" />
        <Kpi title="Open agenda items" value={k.openAgenda} color="#7c5cd6" />
        <Kpi title="Open resolutions" value={k.openResolutions} color="#c99a2e" />
        <Kpi title="Overdue" value={k.overdue} color={k.overdue ? '#d64545' : '#2f9e6f'} hint={k.overdue ? 'Needs follow-up' : 'All on track'} />
        <Kpi title="Upcoming meetings" value={k.upcomingMeetings} color="#2f9e6f" />
      </div>

      <div className="gx-grid2">
        <Card title="Resolutions by status">
          <Donut sub="resolutions" data={RES.map((r) => ({ label: label(r), value: s.resolutions[r] ?? 0, color: tone(r) }))} />
        </Card>
        <Card title="Agenda pipeline">
          <StackedBar segments={PIPE.map((p) => ({ label: label(p), value: s.agenda[p] ?? 0, color: tone(p) }))} />
        </Card>
        <Card title="Decisions per month">
          <AreaChart labels={months.map((m) => m.label)} series={[{ name: 'Board decisions', color: '#1d5f8a', values: months.map((m) => m.decisions) }]} />
        </Card>
        <Card title="Meetings per month">
          <Columns labels={months.map((m) => m.label)} values={months.map((m) => m.meetings)} color="#0e9aa7" />
        </Card>
        <Card title="Attendance">
          <div className="gx-row" style={{ alignItems: 'flex-start' }}>
            <Ring value={s.attendance.overall} label="Overall present" />
            <div style={{ flex: 1, minWidth: 180 }}>
              {s.attendance.byCommittee.length
                ? <HBars max={100} suffix="%" rows={s.attendance.byCommittee.map((c: any) => ({ label: c.name, value: c.rate, color: c.rate >= 75 ? '#2f9e6f' : c.rate >= 50 ? '#e08a1e' : '#d64545' }))} />
                : <Empty>Attendance appears once a meeting is closed.</Empty>}
            </div>
          </div>
        </Card>
        <Card title="Votes cast on decided items">
          <Donut sub="votes" data={[
            { label: 'For', value: votes.for, color: '#2f9e6f' },
            { label: 'Against', value: votes.against, color: '#d64545' },
            { label: 'Abstained', value: votes.abstain, color: '#9fb3c8' },
          ]} />
        </Card>
        <Card title="Upcoming meetings">
          {s.upcoming.length ? (
            <ul className="gx-trail">{s.upcoming.map((m: any) => <li key={m.id}><b>{m.title}</b> ({m.committee})<small>{fmtWhen(m.startsAt)}{m.venue ? `, ${m.venue}` : ''}</small></li>)}</ul>
          ) : <Empty>No meetings scheduled.</Empty>}
        </Card>
        <Card title="Overdue resolutions">
          {s.overdueList.length ? (
            <ul className="gx-trail">{s.overdueList.map((r: any) => <li key={r.id}><b>{r.reference}</b> {r.text.slice(0, 90)}<small style={{ color: '#d64545' }}>Due {fmtDay(r.dueOn)}{r.assignee ? `, ${r.assignee}` : ''}</small></li>)}</ul>
          ) : <Empty>Nothing overdue.</Empty>}
        </Card>
      </div>
    </>
  );
}
