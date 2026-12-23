'use client';
import { useState } from 'react';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtDay } from '../ui';
import MemberPicker, { type Picked } from './MemberPicker';
import BoardRoster from './BoardRoster';

const OFFICES: [string, string][] = [['PASTOR', 'Pastor'], ['ELDER', 'Elder'], ['DEACON', 'Deacon'], ['DEACONESS', 'Deaconess']];

export default function BoardOffices() {
  const { data, error, run } = useLoad('/board/roster');
  const [who, setWho] = useState<Picked | null>(null);
  const [office, setOffice] = useState('PASTOR');
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;

  const add = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form)), memberId: who?.id, office, isChair: (new FormData(form)).get('isChair') === 'on' };
    run(async () => {
      const r = await call('/board/offices', body);
      if (r?.temporaryPassword) alert(`Temporary password, shown once: ${r.temporaryPassword}`);
      form.reset(); setWho(null);
    });
  };
  const revoke = (o: any) => { const reason = prompt(`Reason for ending ${o.name} as ${o.label}`); if (reason) run(() => call(`/board/offices/${o.id}/revoke`, { reason })); };
  const retitle = (o: any) => { const title = window.prompt('Elder title, for example First Elder', o.label); if (title !== null) run(() => call(`/board/offices/${o.id}/update`, { title })); };
  const makeChair = (o: any) => run(() => call(`/board/offices/${o.id}/update`, { isChair: true }));
  const extend = (o: any) => { const to = prompt(`New end date for ${o.name} (YYYY-MM-DD)`, ''); if (to) run(() => call(`/board/offices/${o.id}/update`, { endsOn: to })); };

  return (
    <>
      <p className="error">{error}</p>
      <Card title="Who is on the Church Board">
        <p className="gx-muted">Automatic: every department leader, the Church Clerk and the Treasurer. Added here: the Pastor (Chairman), Elders, Deacons and Deaconesses. Prayer cell leaders join only if they also hold one of these offices.</p>
        <BoardRoster entries={data.entries} />
      </Card>
      <div className="gx-grid2">
        <Card title="Add a Pastor, Elder, Deacon or Deaconess">
          <form className="gx-form" onSubmit={add}>
            <label>Office<select value={office} onChange={(e) => setOffice(e.target.value)}>{OFFICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <div className="wide"><MemberPicker label="Member (from the church register)" value={who} onPick={setWho} /></div>
            <label>Serving from<input name="startsOn" type="date" /></label>
            <label>Term ends (optional)<input name="endsOn" type="date" /></label>
            {office === 'ELDER' && <label>Elder title<select name="title" defaultValue="Elder">{['First Elder', 'Second Elder', 'Third Elder', 'Elder'].map((t) => <option key={t}>{t}</option>)}</select></label>}
            {office === 'PASTOR' && <label className="gx-check wide"><input name="isChair" type="checkbox" defaultChecked /> Chairman of the Church Board</label>}
            <div className="wide"><button className="gx-btn" disabled={!who}>Add to the Church Board</button></div>
          </form>
          <p className="gx-muted">Pastors and elders also form the Pastoral Council that members see under Pastoral care. Elders are attached to departments from each department&apos;s &quot;Elders in charge&quot; tab, or by their leader.</p>
        </Card>
        <Card title="Office holders">
          {data.offices.length ? (
            <div className="scroll"><table>
              <thead><tr><th>Name</th><th>Office</th><th>Term</th><th>In charge of</th><th /></tr></thead>
              <tbody>{data.offices.map((o: any) => (
                <tr key={o.id}>
                  <td><b>{o.name}</b></td>
                  <td>{o.label}{o.isChair && <> <Pill value="ACTIVE" text="Chairman" /></>}</td>
                  <td>{fmtDay(o.startsAt)} to {o.endsAt ? fmtDay(o.endsAt) : 'open'}{o.state !== 'ACTIVE' && <small style={{ display: 'block' }}>{o.state.toLowerCase()}</small>}{o.expiring && <small style={{ display: 'block', color: '#e08a1e' }}>Term ends within 60 days</small>}</td>
                  <td>{o.inCharge.length ? o.inCharge.join(', ') : '-'}</td>
                  <td>{o.office === 'PASTOR' && !o.isChair && <button className="gx-btn ghost sm" onClick={() => makeChair(o)}>Make chairman</button>} {o.office === 'ELDER' && <button className="gx-btn ghost sm" onClick={() => retitle(o)}>Set title</button>} <button className="gx-btn ghost sm" onClick={() => extend(o)}>Extend term</button> <button className="gx-btn ghost danger sm" onClick={() => revoke(o)}>End office</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No Pastor, Elders or Deacons added yet.</Empty>}
        </Card>
      </div>
    </>
  );
}