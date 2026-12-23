'use client';
import { useLoad } from '../useLoad';
import { call } from '../../lib/api';

/** Declared interests on a Church Board agenda item. Members declare their own; the Church Clerk can record one for someone. */
export default function Recusal({ itemId }: { itemId: string }) {
  const { data, error, run } = useLoad(`/board/agenda/${itemId}/recusals`);
  if (!data) return error ? <p className="gx-muted">{error}</p> : null;
  const declare = () => {
    const note = window.prompt('What is the interest? (optional)');
    if (note === null) return;
    run(() => call(`/board/agenda/${itemId}/recuse`, { note }));
  };
  const record = (userId: string) => {
    if (!userId) return;
    const note = window.prompt('What is the interest? (optional)');
    if (note === null) return;
    run(() => call(`/board/agenda/${itemId}/recuse/record`, { userId, note }));
  };
  return (
    <div className="gx-muted" style={{ margin: '6px 0' }}>
      {data.people.length > 0 && (
        <p><b>Declared interests:</b> {data.people.map((p: any) => `${p.name}${p.note ? ` (${p.note})` : ''}`).join(', ')}. These members take no part in the vote.
          {data.canRecord && data.people.map((p: any) => <button key={p.userId} className="gx-btn ghost sm" style={{ marginLeft: 6 }} onClick={() => run(() => call(`/board/agenda/${itemId}/recuse/record`, { userId: p.userId, withdraw: true }))}>Remove {p.name}</button>)}
        </p>
      )}
      <div className="gx-row">
        {data.canDeclare && (data.mine
          ? <button className="gx-btn ghost sm" onClick={() => run(() => call(`/board/agenda/${itemId}/recuse/withdraw`, {}))}>Withdraw my declaration</button>
          : <button className="gx-btn ghost sm" onClick={declare}>Declare an interest</button>)}
        {data.canRecord && data.members.length > 0 && (
          <select aria-label="Record an interest for" value="" onChange={(e) => record(e.target.value)}>
            <option value="">Record an interest for...</option>
            {data.members.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}