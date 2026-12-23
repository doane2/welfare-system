'use client';
import { useEffect, useState } from 'react';
import { useLoad } from '../../components/useLoad';
import { call } from '../../lib/api';
import Attachments from '../../components/Attachments';
import Recusal from '../../components/governance/Recusal';
import BoardRoster from '../../components/governance/BoardRoster';
import { Card, Empty, Pill, Tabs, fmtDay, fmtWhen } from '../../components/ui';

const TABS: [string, string][] = [['agenda', 'Agenda'], ['meetings', 'Meetings'], ['members', 'Board members']];
const STATES: [string, string][] = [['PRESENT', 'Present'], ['ABSENT', 'Absent'], ['APOLOGY', 'Absent with apology']];
const stateLabel = (s: string | null) => STATES.find(([k]) => k === s)?.[1] ?? 'No response';

function Agenda() {
  const { data, error, run } = useLoad('/board/agenda');
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  const isClerk: boolean = data.me.isClerk;
  const open: any[] = data.items.filter((i: any) => i.status !== 'DECIDED');
  const decided: any[] = data.items.filter((i: any) => i.status === 'DECIDED' && i.meeting?.status !== 'CLOSED');
  const archived: any[] = data.items.filter((i: any) => i.status === 'DECIDED' && i.meeting?.status === 'CLOSED');
  const edit = (c: any) => { const body = prompt('Edit your comment', c.body); if (body && body.trim()) run(() => call(`/board/comments/${c.id}/edit`, { body })); };
  const del = (c: any) => { if (window.confirm('Delete this comment?')) run(() => call(`/board/comments/${c.id}/delete`, {})); };

  const card = (i: any) => (
    <Card key={i.id} title={i.title} action={<Pill value={i.status} />}>
      <p className="gx-muted">{i.department ?? 'Church Clerk'}{i.meeting ? ` | ${i.meeting.title}, ${fmtWhen(i.meeting.startsAt)}` : ''}</p>
      {i.background && <p style={{ whiteSpace: 'pre-wrap' }}>{i.background}</p>}
      {i.departmentDecision && <p className="gx-muted">Department&apos;s view: {i.departmentDecision}</p>}
      {i.boardDecision && <p><b>Board decision:</b> {i.boardDecision}</p>}
      <Recusal itemId={i.id} />
      {(isClerk || ['SCHEDULED', 'DECIDED'].includes(i.status)) && <Attachments itemId={i.id} canAdd={false} />}
      <div className="gx-row">
        <button className={`gx-chip ${i.liked ? 'on' : ''}`} onClick={() => run(() => call(`/board/agenda/${i.id}/like`, {}))}>{i.liked ? 'Liked' : 'Like'} ({i.likes})</button>
        <span className="gx-muted">{i.comments.length} comment(s)</span>
      </div>
      <ul className="gx-trail">{i.comments.map((c: any) => (
        <li key={c.id}>{c.body}
          <small>{c.by}, {fmtWhen(c.at)}{c.editedAt ? ' (edited)' : ''}
            {c.canEdit && <> <button className="link" onClick={() => edit(c)}>Edit</button> <button className="link" onClick={() => del(c)}>Delete</button></>}</small>
        </li>
      ))}</ul>
      <form className="gx-row" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const body = String(new FormData(form).get('body') ?? '').trim(); if (body) run(async () => { await call(`/board/agenda/${i.id}/comments`, { body }); form.reset(); }); }}>
        <input name="body" aria-label="Comment" placeholder="Add a comment" maxLength={1000} style={{ flex: 1, minWidth: 200 }} />
        <button className="gx-btn sm">Comment</button>
      </form>
    </Card>
  );

  return (
    <>
      <p className="error">{error}</p>
      <Card title="Next Board meeting">
        {data.next ? <p><b>{data.next.title}</b><br />{fmtWhen(data.next.startsAt)}{data.next.venue ? `, ${data.next.venue}` : ''}</p> : <p className="gx-muted">No Board meeting is scheduled yet. Items below will be on the next one.</p>}
        <p className="gx-muted">Items appear here once the Church Clerk approves them.</p>
      </Card>
      {isClerk && (
        <Card title="Record an agenda item">
          <form className="gx-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const body = Object.fromEntries(new FormData(form)); run(async () => { await call('/board/agenda', body); form.reset(); }); }}>
            <label>Title<input name="title" required maxLength={200} /></label>
            <label className="wide">Background<textarea name="background" /></label>
            <div className="wide"><button className="gx-btn">Add to the next Board agenda</button></div>
          </form>
        </Card>
      )}
      <h3 className="gx-muted" style={{ fontSize: 14 }}>To be discussed</h3>
      {open.length ? open.map(card) : <Empty>No agenda items yet.</Empty>}
      {archived.length > 0 && <details><summary>Archive ({archived.length})</summary>{archived.map(card)}</details>}
      {decided.length > 0 && <><h3 className="gx-muted" style={{ fontSize: 14 }}>Decided</h3>{decided.map(card)}</>}
    </>
  );
}

function Meetings() {
  const { data, error, run } = useLoad('/board/meetings');
  useEffect(() => { const t = setInterval(() => run(), 15000); return () => clearInterval(t); }, []);
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  const manage: boolean = data.canManage;
  const respond = (m: any, status: string) => run(() => call(`/board/meetings/${m.id}/respond`, { status }));
  const mark = (m: any, userId: string, status: string) => run(() => call(`/board/meetings/${m.id}/mark`, { userId, status }));
  return (
    <>
      <p className="error">{error}</p>
      {!data.meetings.length && <Empty>No Board meetings yet.</Empty>}
      {data.meetings.map((m: any) => {
        const c = m.counts;
        return (
          <Card key={m.id} title={m.title} action={<Pill value={m.status} />}>
            <p className="gx-muted">{fmtWhen(m.startsAt)}{m.venue ? `, ${m.venue}` : ''}</p>
            <p>Present {c.present} | Absent {c.absent} | With apology {c.apology} | No response {c.pending}
              {m.quorum ? <> | Quorum {c.present >= m.quorum ? 'met' : 'not yet met'} ({c.present} of {m.quorum})</> : null}</p>
            {m.status === 'IN_PROGRESS' && <p><a className="gx-btn" href="/meetings">Join live audio</a></p>}
            {m.canRespond && (
              <div className="gx-row"><b>Your response:</b>
                {STATES.map(([k, l]) => <button key={k} className={`gx-chip ${m.mine?.final === k ? 'on' : ''}`} onClick={() => respond(m, k)}>{l}</button>)}
              </div>
            )}
            {!m.canRespond && m.mine && <p className="gx-muted">Your record: {stateLabel(m.mine.final)}</p>}
            {manage && m.roll && (
              <div className="scroll"><table>
                <thead><tr><th>Member</th><th>Their response</th><th>Recorded</th>{data.canManage && m.status !== 'CANCELLED' && <th>Mark</th>}</tr></thead>
                <tbody>{m.roll.map((p: any) => (
                  <tr key={p.userId}><td><b>{p.name}</b></td><td>{stateLabel(p.rsvp)}</td><td>{stateLabel(p.attendance)}</td>
                    {data.canManage && m.status !== 'CANCELLED' && <td>{STATES.map(([k, l]) => <button key={k} className={`gx-chip ${p.final === k ? 'on' : ''}`} onClick={() => mark(m, p.userId, k)}>{l}</button>)}</td>}</tr>
                ))}</tbody>
              </table></div>
            )}
            {manage && <p className="gx-muted">When the meeting is closed, members who gave no response are registered as absent. Use the buttons above to correct anyone first. <a href="/clerk/meetings">Open meetings and minutes</a></p>}
          </Card>
        );
      })}
    </>
  );
}

function Members() {
  const { data, error } = useLoad('/board/roster');
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  return <Card title="Church Board members"><BoardRoster entries={data.entries} /><p className="gx-muted">Order: Pastor, Elders, Treasurer, Church Clerk, Department leaders, Deacons and Deaconesses.</p></Card>;
}

export default function BoardPage() {
  const [tab, setTab] = useState('agenda');
  return (
    <>
      <div className="gx-hero">
        <h2>Church Board</h2>
        <p>Agenda for the next meeting, your attendance, and the members of the Board.</p>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'agenda' && <Agenda />}
      {tab === 'meetings' && <Meetings />}
      {tab === 'members' && <Members />}
    </>
  );
}