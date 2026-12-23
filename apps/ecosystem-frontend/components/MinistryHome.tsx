'use client';
import Link from 'next/link';
import EventsCalendar from './EventsCalendar';
import ServiceSummary from './ServiceSummary';
import { useApi } from './dx/useApi';
import { Card, Hero, Kpis, Load } from './rx/kit';

const when = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });

export default function MinistryHome({ kind }: { kind: 'pastor' | 'elder' }) {
  const s = useApi<any>(`/ministry/${kind}`);
  return (
    <div className="dx">
      <Hero icon="🕊️" title={kind === 'pastor' ? 'Pastor dashboard' : 'Elder dashboard'} sub="What needs your care, and what is coming up.">
        <Link className="dx-btn" href="/pastoral">Pastoral care</Link>
        <Link className="dx-btn ghost" href="/board">Church Board</Link>
        {kind === 'pastor' && <><Link className="dx-btn ghost" href="/clerk/transfers">Transfers</Link><Link className="dx-btn ghost" href="/clerk/milestones">Milestones</Link></>}
      </Hero>
      <Load s={s}>{(d) => (
        <>
          <Kpis items={d.kpis} />
          <div className="dx-grid">
            <Card title="Needs attention">{d.attention.length ? d.attention.map((a: any) => <p key={a.text}>{a.href ? <Link href={a.href}>{a.text}</Link> : a.text}</p>) : <p className="mute">All clear.</p>}</Card>
            <Card title="Next Board meetings">{d.meetings.length ? d.meetings.map((m: any) => <p key={m.id}><b>{m.title}</b> <span className="mute">{when(m.startsAt)}</span></p>) : <p className="mute">None scheduled.</p>}</Card>
            {kind === 'elder' && <Card title="Members to follow up">{d.followUps.length ? d.followUps.map((f: string) => <p key={f}>{f}</p>) : <p className="mute">No new members in the last 30 days.</p>}</Card>}
            {kind === 'elder' && <Card title="My departments">{d.departments.length ? d.departments.map((x: any) => <p key={x.id}><Link href={`/departments/${x.id}`}>{x.name}</Link> <span className="mute">{x.leader ?? 'No leader'}, {x.members} serving, {x.overdue} overdue</span></p>) : <p className="mute">No department is assigned to you yet.</p>}</Card>}
          </div>
        </>
      )}</Load>
      <ServiceSummary kind="leader" />
      <EventsCalendar />
    </div>
  );
}