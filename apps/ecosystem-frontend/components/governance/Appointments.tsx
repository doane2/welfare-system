'use client';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtWhen } from '../ui';

type Send = (path: string, extra?: object) => (e: React.FormEvent<HTMLFormElement>) => void;

export default function Appointments({ data, send, run }: { data: any; send: Send; run: (t: () => Promise<any>) => void }) {
  const board = data.committees.find((c: any) => c.type === 'CHURCH_BOARD');
  const holders = data.departments.flatMap((d: any) => d.roles.map((r: any) => ({ ...r, dept: d.name })));
  return (
    <div className="gx-grid2">
      <Card title="Schedule a Board meeting" action={<a className="gx-btn ghost sm" href="/clerk/meetings">Open meetings</a>}>
        <form className="gx-form" onSubmit={send('meetings')}>
          <label className="wide">Title<input name="title" required /></label>
          <label>Date and time<input name="startsAt" type="datetime-local" required /></label>
          <label>Venue<input name="venue" /></label>
          <div className="wide"><button className="gx-btn">Schedule</button></div>
        </form>
        {data.meetings.length > 0 && (
          <ul className="gx-trail">{data.meetings.slice(0, 5).map((m: any) => <li key={m.id}><b>{m.title}</b> <Pill value={m.status} /><small>{fmtWhen(m.startsAt)}</small></li>)}</ul>
        )}
      </Card>

      <Card title="Appoint a department leader">
        <form className="gx-form" onSubmit={send('appointments', { role: 'DEPARTMENT_LEADER' })}>
          <label className="wide">Department
            <select name="departmentId" required defaultValue=""><option value="">Choose</option>{data.departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </label>
          <label>Full name<input name="fullName" required /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Phone<input name="phone" required /></label>
          <div className="wide"><button className="gx-btn">Appoint</button></div>
        </form>
        <p className="gx-muted">
          Committee and Church Board members, with their terms and positions, are appointed on each committee page.
          {board && <> <a href={`/committees/${board.id}`}>Open the Church Board</a>.</>}
        </p>
      </Card>

      <Card title="Current department leaders" className="gx-span">
        {holders.length ? (
          <div className="scroll"><table>
            <thead><tr><th>Department</th><th>Leader</th><th /></tr></thead>
            <tbody>{holders.map((r: any) => (
              <tr key={r.id}><td>{r.dept}</td><td>{r.user.fullName}</td>
                <td><button className="gx-btn ghost danger sm" onClick={() => { const reason = prompt('Reason for removing'); if (reason) run(() => call(`/governance/appointments/${r.id}/revoke`, { reason })); }}>Remove</button></td></tr>
            ))}</tbody>
          </table></div>
        ) : <Empty>No department leaders appointed yet.</Empty>}
      </Card>
    </div>
  );
}
