'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtWhen } from '../ui';
import MemberPicker, { type Picked } from './MemberPicker';

type Send = (to: string, extra?: object) => (e: React.FormEvent<HTMLFormElement>) => void;

function Cards({ items }: { items: any[] }) {
  return (
    <div className="gx-grid3">
      {items.map((c: any) => (
        <a key={c.id} href={`/committees/${c.id}`} className="gx-ccard" style={c.archivedAt ? { opacity: 0.6 } : undefined}>
          <div className="gx-row" style={{ justifyContent: 'space-between' }}>
            <Pill value={c.type} />
            {c.isConfidential && <Pill value="REVOKED" text="Confidential" />}
            {c.archivedAt && <Pill value="CANCELLED" text="Archived" />}
          </div>
          <h3>{c.name}</h3>
          <p className="gx-muted">{c.department?.name ?? c.description ?? 'No description yet'}</p>
          <div className="gx-mini">
            <div><b>{c.memberCount}</b><span>members</span></div>
            <div><b>{c.openAgenda}</b><span>agenda</span></div>
            <div><b style={c.overdueResolutions ? { color: '#d64545' } : undefined}>{c.openResolutions}</b><span>resolutions</span></div>
          </div>
          <p className="gx-muted">Leader: {c.chair ?? 'not appointed'} | Secretary: {c.secretary ?? 'not appointed'}</p>
          {c.expiring > 0 && <p style={{ color: '#e08a1e', fontSize: 13, margin: '4px 0' }}>{c.expiring} term(s) end within 60 days</p>}
          <p className="gx-muted">{c.nextMeeting ? `Next: ${c.nextMeeting.title}, ${fmtWhen(c.nextMeeting.startsAt)}` : 'No meeting scheduled'}</p>
        </a>
      ))}
    </div>
  );
}

export default function CommitteesPanel({ list, run }: { list: any; send?: Send; run: (t?: () => Promise<any>) => void }) {
  const [creating, setCreating] = useState(false);
  const [dept, setDept] = useState('');
  const [chair, setChair] = useState<Picked | null>(null);
  const [sec, setSec] = useState<Picked | null>(null);
  const [members, setMembers] = useState<Picked[]>([]);
  const [adder, setAdder] = useState<Picked | null>(null);
  if (!list) return <Empty>Loading committees...</Empty>;

  const reset = () => { setDept(''); setChair(null); setSec(null); setMembers([]); setAdder(null); setCreating(false); };
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f: any = Object.fromEntries(new FormData(form));
    const body = { ...f, type: dept ? undefined : f.type, isConfidential: f.isConfidential === 'on', chairMemberId: chair?.id, secretaryMemberId: sec?.id, memberIds: members.map((m) => m.id) };
    run(async () => {
      const r = await call('/committees/setup', body);
      const msgs: string[] = [];
      if (r.passwords?.length) msgs.push(`Temporary passwords, shown once:\n${r.passwords.map((p: any) => `${p.name}: ${p.temporaryPassword}`).join('\n')}`);
      if (r.warnings?.length) msgs.push(`Not added:\n${r.warnings.join('\n')}`);
      if (msgs.length) alert(msgs.join('\n\n'));
      form.reset(); reset();
    });
  };
  const seed = () => run(async () => {
    const r = await call('/committees/seed-departmental', {});
    alert(`${r.created} departmental committee(s) created.${r.warnings?.length ? `\n\n${r.warnings.join('\n')}` : ''}`);
  });
  const addMember = (m: Picked | null) => { if (m && !members.some((x) => x.id === m.id)) setMembers([...members, m]); setAdder(null); };

  const board = list.items.filter((c: any) => c.type === 'CHURCH_BOARD');
  const departmental = list.items.filter((c: any) => c.type === 'DEPARTMENTAL');
  const other = list.items.filter((c: any) => !['CHURCH_BOARD', 'DEPARTMENTAL'].includes(c.type));

  return (
    <>
      {list.canManage && (
        <Card title="Set up a committee" action={<span className="gx-row">
          <button className="gx-btn ghost sm" onClick={seed}>Create committees for all departments</button>
          <button className="gx-btn ghost sm" onClick={() => (creating ? reset() : setCreating(true))}>{creating ? 'Hide' : 'New committee'}</button></span>}>
          {creating ? (
            <form className="gx-form" onSubmit={submit}>
              <label>Name<input name="name" required maxLength={100} /></label>
              <label>Department (optional)
                <select name="departmentId" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">Not departmental</option>{list.departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
              </label>
              {!dept && <label>Type<select name="type" defaultValue="OTHER"><option value="OTHER">Committee</option><option value="EXECUTIVE">Executive</option></select></label>}
              <label>Quorum<input name="quorum" type="number" min="1" placeholder="Members needed" /></label>
              <label>Term (months)<input name="termMonths" type="number" min="1" max="60" defaultValue="12" /></label>
              <label className="wide">Description<textarea name="description" placeholder="What does this committee do?" /></label>
              <div className="wide"><MemberPicker label={dept ? 'Leader (defaults to the department leader)' : 'Leader / chairperson'} value={chair} onPick={setChair} /></div>
              <div className="wide"><MemberPicker label={dept ? 'Secretary (defaults to the department secretary)' : 'Secretary'} value={sec} onPick={setSec} /></div>
              <div className="wide">
                <MemberPicker label="Other members: search, then pick to add" value={adder} onPick={addMember} />
                <div className="gx-row" style={{ marginTop: 6 }}>{members.map((m) => (
                  <span key={m.id} className="gx-chip on">{m.fullName} <button type="button" style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }} aria-label={`Remove ${m.fullName}`} onClick={() => setMembers(members.filter((x) => x.id !== m.id))}>&times;</button></span>
                ))}</div>
              </div>
              <label className="gx-check wide"><input name="isConfidential" type="checkbox" /> Confidential: only its members and the Clerk can see it</label>
              <div className="wide"><button className="gx-btn">Create committee and add members</button></div>
            </form>
          ) : <p className="gx-muted">Everyone on a committee comes from the church register, and one person can serve on several committees. Members can be added or retired at any time by the Church Clerk or, for departmental committees, the department leader. Archive instead of deleting so history is kept.</p>}
        </Card>
      )}
      {!list.items.length && <Empty>No committees to show.</Empty>}
      {board.length > 0 && <><h3 className="gx-muted" style={{ fontSize: 14 }}>Church Board</h3><Cards items={board} /></>}
      {departmental.length > 0 && <><h3 className="gx-muted" style={{ fontSize: 14 }}>Departmental committees</h3><Cards items={departmental} /></>}
      {other.length > 0 && <><h3 className="gx-muted" style={{ fontSize: 14 }}>Other committees</h3><Cards items={other} /></>}
    </>
  );
}