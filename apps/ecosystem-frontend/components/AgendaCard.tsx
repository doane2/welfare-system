'use client';
import { call } from '../lib/api';
import { Pill, fmtWhen, label } from './ui';

const FLOW = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED', 'DECIDED'];

export default function AgendaCard({ item, leader, clerk, meetings, run }: {
  item: any; leader: boolean; clerk: boolean; meetings: any[]; run: (task: () => Promise<any>) => void;
}) {
  const act = (action: string, body: object = {}) => run(() => call(`/governance/items/${item.id}/${action}`, body));
  const ask = (action: string) => { const comment = prompt('Reason'); if (comment) act(action, { comment }); };
  const editable = leader && ['DRAFT', 'AMENDMENT_REQUESTED'].includes(item.status);
  const at = item.status === 'AMENDMENT_REQUESTED' ? 1 : FLOW.indexOf(item.status);

  return (
    <div className="gx-agenda">
      <div className="gx-row" style={{ justifyContent: 'space-between' }}>
        <b>{item.title}</b>
        <Pill value={item.status} />
      </div>
      <p className="gx-muted">{item.department?.name ?? 'No department'}</p>
      {at >= 0 && (
        <ol className="gx-steps" aria-label="Progress">
          {FLOW.map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>{label(s)}</li>)}
        </ol>
      )}
      {item.background && <p>{item.background}</p>}
      {item.departmentDecision && <p><b>Department decision:</b> {item.departmentDecision}</p>}
      {item.meeting && <p><b>Meeting:</b> {item.meeting.title}, {fmtWhen(item.meeting.startsAt)}</p>}
      {item.boardDecision && (
        <p><b>Board decision:</b> {item.boardDecision}
          {item.votesFor !== null && ` (for ${item.votesFor}, against ${item.votesAgainst ?? 0}, abstained ${item.votesAbstain ?? 0})`}</p>
      )}

      {editable && (
        <form className="gx-form" onSubmit={(e) => {
          e.preventDefault();
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          act(submitter.value, Object.fromEntries(new FormData(e.currentTarget)));
        }}>
          <label className="wide">Title<input name="title" defaultValue={item.title} required /></label>
          <label className="wide">Background<textarea name="background" placeholder="Background" defaultValue={item.background ?? ''} /></label>
          <label className="wide">Department decision<textarea name="departmentDecision" placeholder="What did the department decide?" defaultValue={item.departmentDecision ?? ''} /></label>
          <div className="gx-row wide">
            <button className="gx-btn ghost" value="edit">Save draft</button>
            <button className="gx-btn" value="submit">Submit to Clerk</button>
          </div>
        </form>
      )}

      <div className="gx-row" style={{ margin: '8px 0' }}>
        {leader && ['DRAFT', 'SUBMITTED', 'AMENDMENT_REQUESTED'].includes(item.status) && <button className="gx-btn ghost danger" onClick={() => ask('withdraw')}>Withdraw</button>}
        {clerk && ['SUBMITTED', 'UNDER_REVIEW'].includes(item.status) && <button className="gx-btn" onClick={() => act('approve')}>Approve for next meeting</button>}
        {clerk && item.status === 'SUBMITTED' && <button className="gx-btn" onClick={() => act('review')}>Start review</button>}
        {clerk && item.status === 'UNDER_REVIEW' && (
          <>
            <select aria-label="Board meeting" value="" onChange={(e) => e.target.value && act('schedule', { meetingId: e.target.value })}>
              <option value="">Schedule for a meeting</option>
              {meetings.filter((m) => ['SCHEDULED', 'IN_PROGRESS'].includes(m.status)).map((m) => (
                <option key={m.id} value={m.id}>{m.title}, {fmtWhen(m.startsAt)}</option>
              ))}
            </select>
            <button className="gx-btn ghost" onClick={() => ask('amend')}>Ask for changes</button>
            <button className="gx-btn ghost danger" onClick={() => ask('reject')}>Reject</button>
          </>
        )}
      </div>

      {clerk && item.status === 'SCHEDULED' && (
        <>
          <form className="gx-form" onSubmit={(e) => { e.preventDefault(); act('decide', Object.fromEntries(new FormData(e.currentTarget))); }}>
            <label className="wide">Board decision<textarea name="boardDecision" placeholder="Board decision" required /></label>
            <label>Outcome<select name="outcome" defaultValue="APPROVED"><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="DEFERRED">Deferred</option></select></label>
            <label>For<input name="votesFor" type="number" min="0" /></label>
            <label>Against<input name="votesAgainst" type="number" min="0" /></label>
            <label>Abstained<input name="votesAbstain" type="number" min="0" /></label>
            <label className="wide">Resolution to follow up (optional)<textarea name="resolution" placeholder="Resolution text" /></label>
            <div className="gx-row wide">
              <button className="gx-btn">Record decision</button>
              <button type="button" className="gx-btn ghost" onClick={() => ask('defer')}>Return to review</button>
            </div>
          </form>
        </>
      )}

      <details>
        <summary>History ({item.history.length})</summary>
        <ul className="gx-trail">
          {item.history.map((h: any) => <li key={h.id}><b>{label(h.action)}</b> by {h.by}<small>{fmtWhen(h.at)}{h.comment && ` - ${h.comment}`}</small></li>)}
        </ul>
      </details>
    </div>
  );
}
