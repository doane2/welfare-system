'use client';
import { useState } from 'react';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';
import { Card, Empty, Pill, fmtDay, label } from '../ui';
import MemberPicker, { type Picked } from './MemberPicker';

const List = ({ members }: { members: any[] }) => (
  <ul className="gx-trail">{members.map((m) => <li key={m.id}><b>{m.name}</b>{m.title ? `, ${m.title}` : ''}{m.visitor ? ' (Sabbath School visitor)' : ''}{m.removedAt ? <small>Removed {fmtDay(m.removedAt)}: {m.removeReason}</small> : null}</li>)}</ul>
);

export function CouncilPanel({ departmentId }: { departmentId: string }) {
  const { data, error, run } = useLoad(`/councils/department/${departmentId}`);
  const [who, setWho] = useState<Picked | null>(null);
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  const c = data.current;
  const add = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form)), memberId: who?.id };
    run(async () => { await call(`/councils/${c.id}/members`, body); form.reset(); setWho(null); });
  };
  const retitle = (m: any) => { const title = window.prompt(`Role of ${m.name} on the council`, m.title ?? ''); if (title !== null) run(() => call(`/councils/members/${m.id}/update`, { title })); };
  const remove = (m: any) => { const reason = window.prompt(`Reason for removing ${m.name}`); if (reason) run(() => call(`/councils/members/${m.id}/remove`, { reason })); };
  const end = () => { const reason = window.prompt('Reason for ending this council term'); if (reason) run(() => call(`/councils/${c.id}/archive`, { reason })); };
  const active = c ? c.members.filter((m: any) => !m.removedAt) : [];
  return (
    <>
      <p className="error">{error}</p>
      {!c ? (
        <Card title="Department council">
          <p className="gx-muted">{data.hasLeader ? 'No council for the current leadership yet.' : 'The Church Clerk needs to appoint a department leader first.'}</p>
          {data.hasLeader && data.canManage && <button className="gx-btn" onClick={() => run(() => call(`/councils/department/${departmentId}`, {}))}>Create council</button>}
        </Card>
      ) : (
        <Card title={`Council under ${c.leader} (${active.length})`}>
          <p className="gx-muted">{c.sentAt ? `Sent to the Church Clerk on ${fmtDay(c.sentAt)}` : 'Not yet sent to the Church Clerk'}</p>
          <ul className="gx-trail">{active.map((m: any) => (
            <li key={m.id}><b>{m.name}</b>{m.title ? `, ${m.title}` : ''}{m.visitor ? ' (Sabbath School visitor)' : ''}{' '}
              {data.canManage && <><button className="gx-btn ghost sm" onClick={() => retitle(m)}>Edit role</button> <button className="gx-btn ghost danger sm" onClick={() => remove(m)}>Remove</button></>}
            </li>
          ))}</ul>
          {data.canManage && <form className="gx-form" onSubmit={add}>
            <div className="wide"><MemberPicker label="Member from the church register" value={who} onPick={setWho} endpoint="/councils/members/search" /></div>
            {!who && <><label>Or Sabbath School visitor<input name="visitorName" maxLength={100} /></label><label>Visitor phone (optional)<input name="visitorPhone" /></label></>}
            <label>Role on council<input name="title" maxLength={60} /></label>
            <div className="wide"><button className="gx-btn">Add to council</button></div>
          </form>}
          <div className="gx-row">
            {data.canManage && <button className="gx-btn" disabled={!active.length} onClick={() => run(() => call(`/councils/${c.id}/send`, {}))}>Send to Church Clerk</button>}
            {data.canEnd && <button className="gx-btn ghost danger" onClick={end}>End term</button>}
          </div>
          {c.members.length > active.length && <details><summary>Removed members</summary><List members={c.members.filter((m: any) => m.removedAt)} /></details>}
        </Card>
      )}
      <Card title="Archive">
        {!data.past.length && <Empty>No past councils.</Empty>}
        {data.past.map((p: any) => <details key={p.id}><summary>{p.leader}: {fmtDay(p.createdAt)} to {fmtDay(p.archivedAt)}</summary><p className="gx-muted">{p.archiveReason}</p><List members={p.members} /></details>)}
        <details><summary>Department agendas ({data.agendas.length})</summary>
          <ul className="gx-trail">{data.agendas.map((a: any) => <li key={a.id}><b>{a.title}</b> <Pill value={a.status} /><small>{fmtDay(a.updatedAt)}{a.boardDecision ? ` | ${label(a.boardDecision)}` : ''}</small></li>)}</ul>
        </details>
      </Card>
    </>
  );
}

export function CouncilOverview() {
  const { data, error } = useLoad('/councils/overview');
  const [sel, setSel] = useState('');
  if (!data) return <Empty>{error || 'Loading...'}</Empty>;
  return (
    <>
      <Card title="Department councils">
        {!data.length && <Empty>You are not in a department yet.</Empty>}
        <ul className="gx-trail">{data.map((d: any) => (
          <li key={d.id}><b>{d.name}</b> {d.count === null ? 'no council yet' : `${d.count} member(s)`}{' '}
            <button className="gx-btn ghost sm" onClick={() => setSel(sel === d.id ? '' : d.id)}>{sel === d.id ? 'Close' : 'Open'}</button>
            <small>Elder in charge: {d.elders.join(', ') || 'none'}{d.sentAt ? ` | sent ${fmtDay(d.sentAt)}` : ''}</small>
          </li>
        ))}</ul>
      </Card>
      {sel && <CouncilPanel key={sel} departmentId={sel} />}
    </>
  );
}

export function CouncilInbox() {
  const { data } = useLoad('/councils/overview');
  const sent = (data ?? []).filter((d: any) => d.sentAt);
  return (
    <Card title={`Department councils received (${sent.length})`}>
      <p className="gx-muted">{sent.map((d: any) => `${d.name} (${d.count})`).join(', ') || 'None yet.'}</p>
      <a className="gx-btn ghost sm" href="/councils">Open councils</a>
    </Card>
  );
}
