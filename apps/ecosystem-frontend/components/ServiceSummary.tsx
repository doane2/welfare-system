'use client';
import Link from 'next/link';
import { call } from '../lib/api';
import { useApi } from './dx/useApi';
import { Card, Empty, fmtDay, fmtWhen } from './ui';

export default function ServiceSummary({ kind }: { kind: 'member' | 'leader' }) {
  const duties = useApi<any[]>('/rosters/mine');
  const roster = useApi<any>('/rosters/services');
  const books = useApi<any>('/bookings/requests');
  const week = useApi<any>('/bookings/week');
  const noms = useApi<any[]>('/nominations/mine');
  const cycles = useApi<any[]>('/nominations/cycles');
  const answer = (path: string, body: object, reload: () => void) => call(path, body, 'POST').then(reload).catch((e) => window.alert(e.message));
  const next = roster.data?.services?.find((s: any) => s.status === 'PUBLISHED');
  return (
    <div className="gx-grid2">
      <Card title="My duties" action={<Link href="/rosters">Open rosters</Link>}>
        {(duties.data ?? []).slice(0, 4).map((d) => <p key={d.id}><b>{d.duty}</b> {fmtDay(d.date)} {d.status === 'CONFIRMED' ? '(confirmed)' : <button className="gx-btn sm" onClick={() => answer(`/rosters/assignments/${d.id}/respond`, { response: 'CONFIRM' }, duties.reload)}>Confirm</button>}</p>)}
        {!duties.data?.length && <Empty>No upcoming duties.</Empty>}
      </Card>
      <Card title="My bookings" action={<Link href="/bookings">Open bookings</Link>}>
        {(books.data?.items ?? []).slice(0, 4).map((x: any) => <p key={x.id}><b>{x.title}</b> {fmtWhen(x.startsAt)} ({x.status.toLowerCase()})</p>)}
        {!books.data?.items?.length && <Empty>No bookings or requests.</Empty>}
      </Card>
      <Card title="My nominations" action={<Link href="/nominations">Open nominations</Link>}>
        {(noms.data ?? []).map((x) => <p key={x.id}><b>{x.office}</b> {x.target} <button className="gx-btn sm" onClick={() => answer(`/nominations/nominations/${x.id}/respond`, { response: 'ACCEPT' }, noms.reload)}>Accept</button> <button className="gx-btn ghost sm" onClick={() => answer(`/nominations/nominations/${x.id}/respond`, { response: 'DECLINE' }, noms.reload)}>Decline</button></p>)}
        {!noms.data?.length && <Empty>Nothing waiting for you.</Empty>}
      </Card>
      {kind === 'leader' && (
        <Card title="Church service at a glance">
          <p>Next programme: {next ? `${fmtDay(next.serviceDate)}, ${next.assignments.length} duties assigned` : 'none published'}</p>
          <p>Venue bookings this week: {week.data?.items?.length ?? 0}</p>
          {(cycles.data ?? []).filter((c) => c.status === 'OPEN').map((c) => <p key={c.id}>{c.title}: {c.counts.total} nominated, {c.counts.accepted} accepted, {c.counts.ratified} ratified</p>)}
        </Card>
      )}
    </div>
  );
}