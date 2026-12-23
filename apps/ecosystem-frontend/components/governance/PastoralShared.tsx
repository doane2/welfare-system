'use client';
import { useState } from 'react';
import { useApi } from '../dx/useApi';
import { Badge, Empty, Skel, day, nice } from '../dx/ui';
import PastoralNotes from './PastoralNotes';

/** Cases that a holder has shared with the pastoral council. Notes are read-only here. */
export default function PastoralShared() {
  const s = useApi<any[]>('/pastoral-notes/council');
  const [sel, setSel] = useState('');
  if (s.error && !s.data) return <p className="error">{s.error}</p>;
  if (!s.data) return <Skel h={120} />;
  return (
    <>
      <div className="dx-card"><h4>Shared with the pastoral council</h4>
        {!s.data.length ? <Empty title="Nothing has been shared yet" hint="A case holder can share a case from its notes." /> : s.data.map((c) => (
          <div className="dx-item" key={c.id}>
            <span><b>{c.member}</b> <Badge tone="info">{nice(c.type)}</Badge> <Badge tone={c.status === 'CLOSED' ? 'mute' : 'ok'}>{nice(c.status)}</Badge><br /><span className="mute">Held by {c.holder}. Shared {day(c.sharedAt)}</span></span>
            <button className="dx-btn ghost sm" onClick={() => setSel(sel === c.id ? '' : c.id)}>{sel === c.id ? 'Hide notes' : 'Read notes'}</button>
          </div>
        ))}
      </div>
      {sel && <PastoralNotes key={sel} caseId={sel} />}
    </>
  );
}