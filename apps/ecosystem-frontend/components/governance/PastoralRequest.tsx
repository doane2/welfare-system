'use client';
import { useState, type FormEvent } from 'react';
import { call } from '../../lib/api';
import { useLoad } from '../useLoad';
import { Card, Empty, Pill, fmtDay, label } from '../ui';

const TYPES: [string, string][] = [['VISIT', 'A visit'], ['SPIRITUAL', 'Prayer and spiritual support'], ['ILLNESS', 'Illness'], ['BEREAVEMENT', 'Bereavement'], ['COUNSELLING', 'Counselling'], ['OTHER', 'Something else']];
const STATUS: Record<string, string> = { REQUESTED: 'Waiting for the Clerk', OPEN: 'Carer assigned', FOLLOW_UP: 'Follow-up planned', CLOSED: 'Closed' };

export default function PastoralRequest() {
  const { data, error, run } = useLoad('/pastoral/mine');
  const [type, setType] = useState('VISIT');
  const [concern, setConcern] = useState('');
  if (!data?.linked) return null;
  const waiting = data.items.some((i: any) => i.status === 'REQUESTED');
  const send = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await call('/pastoral/requests', { type, concern }); setConcern(''); });
  };
  return (
    <Card title="Pastoral care">
      {error && <p className="error">{error}</p>}
      {waiting ? <p className="gx-muted">Your request has been sent. You will be told when someone is assigned.</p> : (
        <form className="gx-form" onSubmit={send}>
          <label className="wide">What do you need?<select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="wide">Your message<textarea rows={3} required maxLength={2000} value={concern} onChange={(e) => setConcern(e.target.value)} /></label>
          <p className="gx-muted wide">The Church Clerk reads this first, then assigns someone to care for you.</p>
          <div className="wide"><button className="gx-btn" disabled={!concern.trim()}>Send request</button></div>
        </form>
      )}
      {data.items.length === 0 ? <Empty>You have no pastoral care requests.</Empty> : (
        <ul className="rd-list">
          {data.items.map((i: any) => (
            <li key={i.id}>
              <span><b>{label(i.type)}</b><br /><small>{fmtDay(i.openedOn)}{i.carer ? `, with ${i.carer}` : ''}{i.nextVisitOn ? `, next visit ${fmtDay(i.nextVisitOn)}` : ''}</small></span>
              <span>
                <Pill value={i.status} text={STATUS[i.status] ?? label(i.status)} />
                {i.status !== 'CLOSED' && i.nextVisitOn && (i.visitReply ? <small>{i.visitReply === 'CONFIRMED' ? 'You confirmed' : `You asked for ${fmtDay(i.proposedOn)}`}</small> : <>
                  <button type="button" className="gx-btn sm" onClick={() => run(() => call(`/pastoral/mine/${i.id}/reply`, { reply: 'CONFIRMED' }))}>Confirm visit</button>
                  <label><small>Or pick another date</small><input type="date" onChange={(e) => e.target.value && run(() => call(`/pastoral/mine/${i.id}/reply`, { reply: 'RESCHEDULE', proposedOn: e.target.value }))} /></label>
                </>)}
                {i.canRate && <select aria-label="Rate the care you received" defaultValue="" onChange={(e) => run(() => call(`/pastoral/mine/${i.id}/feedback`, { rating: Number(e.target.value) }))}>
                  <option value="" disabled>Rate your care</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}
                </select>}
                {i.status === 'REQUESTED' && <button type="button" className="gx-btn ghost sm" onClick={() => run(() => call(`/pastoral/requests/${i.id}/withdraw`, {}))}>Withdraw</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}