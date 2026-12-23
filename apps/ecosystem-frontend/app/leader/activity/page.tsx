'use client';
import { Card, Empty } from '../../../components/ui';
import { AreaChart } from '../../../components/Charts';
import { useEffect, useState } from 'react';
import { call } from '../../../lib/api';

export default function Activity() {
  const [cells, setCells] = useState<any[]>([]);
  const [cellId, setCellId] = useState('');
  const [data, setData] = useState<any>({ activities: [], visitors: [] });
  const [error, setError] = useState('');

  async function load(id: string) { if (id) setData(await call(`/cell-activity/${id}`)); }
  async function run(task: () => Promise<unknown>) {
    setError('');
    try { await task(); await load(cellId); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { call('/my-cells').then((c) => { setCells(c); setCellId(c[0]?.id ?? ''); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => { load(cellId).catch((e) => setError(e.message)); }, [cellId]);

  const save = (path: string) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    run(async () => {
      await call(`/cell-activity/${cellId}/${path}`, { ...Object.fromEntries(values), presentIds: values.getAll('present') });
      form.reset();
    });
  };
  const members = cells.find((c) => c.id === cellId)?.memberships.map((m: any) => m.member) ?? [];

  return (
    <>
      <div className="gx-hero"><h2>Attendance and visitors</h2><p>Record each meeting and follow up those who visit.</p></div>
      <select value={cellId} onChange={(e) => setCellId(e.target.value)}>
        {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <p className="error">{error}</p>
      <Card title="Attendance trend">
        {data.activities.length > 1 ? <AreaChart labels={data.activities.slice(0, 8).reverse().map((a: any) => a.heldOn.slice(5, 10))} series={[{ name: 'present', color: '#0e9aa7', values: data.activities.slice(0, 8).reverse().map((a: any) => a.attendance.filter((x: any) => x.status === 'PRESENT').length) }]} /> : <Empty>Record two meetings to see a trend.</Empty>}
      </Card>
      <section>
        <h3>Record a meeting</h3>
        <form key={cellId} onSubmit={save('meetings')}>
          <input name="title" placeholder="Meeting title" required />
          <input name="heldOn" type="date" required />
          {members.map((m: any) => <label key={m.id} style={{ display: 'block' }}><input type="checkbox" name="present" value={m.id} /> {m.fullName}</label>)}
          <button>Save attendance</button>
        </form>
        {data.activities.map((a: any) => (
          <p key={a.id}>{a.heldOn.slice(0, 10)}: {a.title}, {a.attendance.filter((x: any) => x.status === 'PRESENT').length} of {a.attendance.length} present</p>
        ))}
      </section>
      <section>
        <h3>Visitors</h3>
        <form onSubmit={save('visitors')}>
          <input name="fullName" placeholder="Visitor name" required />
          <input name="phone" placeholder="Phone" />
          <input name="visitedOn" type="date" required />
          <label><input type="checkbox" name="consent" /> Agrees to be contacted</label>
          <button>Add visitor</button>
        </form>
        {data.visitors.map((v: any) => (
          <p key={v.id}>
            {v.fullName} {v.phone} ({v.visitedOn.slice(0, 10)}) {v.followUpNotes && `Followed up: ${v.followUpNotes}`}{' '}
            {v.consentToContact && (
              <button onClick={() => {
                const notes = prompt('Follow-up note');
                if (notes) run(() => call(`/cell-activity/${cellId}/visitors/${v.id}/follow-up`, { notes }));
              }}>Follow up</button>
            )}
          </p>
        ))}
      </section>
    </>
  );
}