'use client';
import { useState } from 'react';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtWhen } from '../ui';

export default function BusinessMeetings() {
  const list = useLoad('/board/business');
  const agenda = useLoad('/board/agenda');
  const [picked, setPicked] = useState<string[]>([]);
  if (!list.data) return <Empty>{list.error || 'Loading...'}</Empty>;
  const open: any[] = (agenda.data?.items ?? []).filter((i: any) => i.status !== 'DECIDED');
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const create = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form)), agendaItemIds: picked };
    list.run(async () => { await call('/board/business', body); form.reset(); setPicked([]); });
  };
  const cancel = (b: any) => { const reason = prompt(`Reason for cancelling "${b.title}"`); if (reason) list.run(() => call(`/board/business/${b.id}/cancel`, { reason })); };

  return (
    <>
      <p className="error">{list.error}</p>
      <Card title="Call a church business meeting">
        <p className="gx-muted">Every active member is notified by SMS or email, and the notice appears on the Announcements page. It is archived automatically at midnight after the meeting day.</p>
        <form className="gx-form" onSubmit={create}>
          <label className="wide">Title<input name="title" required maxLength={160} /></label>
          <label>Date<input name="date" type="date" required /></label>
          <label>Time<input name="time" type="time" defaultValue="10:00" required /></label>
          <label className="wide">Venue<input name="venue" required maxLength={200} /></label>
          {open.length > 0 && (
            <div className="wide"><b style={{ fontSize: 13 }}>Include Board agenda items</b>
              {open.map((i: any) => <label key={i.id} className="gx-check"><input type="checkbox" checked={picked.includes(i.id)} onChange={() => toggle(i.id)} /> {i.title}{i.department ? ` (${i.department})` : ''}</label>)}
            </div>
          )}
          <label className="wide">Other agenda items (one per line)<textarea name="agendaText" rows={4} /></label>
          <label className="wide">Note to members (optional)<input name="note" maxLength={600} /></label>
          <div className="wide"><button className="gx-btn">Publish notice and notify members</button></div>
        </form>
      </Card>
      <Card title="Business meetings">
        {list.data.items.length ? (
          <ul className="gx-trail">{list.data.items.map((b: any) => (
            <li key={b.id}><b>{b.title}</b> <Pill value={b.state === 'UPCOMING' ? 'SCHEDULED' : b.state === 'HELD' ? 'CLOSED' : 'CANCELLED'} text={b.state === 'UPCOMING' ? 'Upcoming' : b.state === 'HELD' ? 'Held' : 'Cancelled'} />
              <small>{fmtWhen(b.startsAt)}, {b.venue} | {(b.items ?? []).length} agenda item(s){b.cancelReason ? ` | ${b.cancelReason}` : ''}</small>
              {b.state === 'UPCOMING' && <button className="gx-btn ghost danger sm" onClick={() => cancel(b)}>Cancel</button>}
            </li>
          ))}</ul>
        ) : <Empty>No business meetings yet.</Empty>}
      </Card>
    </>
  );
}