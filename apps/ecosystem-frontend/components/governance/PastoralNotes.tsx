'use client';
import { useState } from 'react';
import { call } from '../../lib/api';
import { useApi } from '../dx/useApi';
import { Badge, Empty, Skel, day, nice, useToast } from '../dx/ui';

const KINDS: [string, string][] = [['GENERAL', 'General note'], ['VISIT', 'Visit'], ['PRAYER', 'Prayer'], ['COUNSEL', 'Counselling'], ['FOLLOW_UP', 'Follow-up'], ['REFERRAL', 'Referral']];

/** Encrypted case notes. Holders can write and share; council members read shared cases. */
export default function PastoralNotes({ caseId }: { caseId: string }) {
  const s = useApi<any>(`/pastoral-notes/${caseId}/notes`);
  const team = useApi<any[]>('/pastoral-notes/team');
  const { push, node } = useToast();
  const [kind, setKind] = useState('GENERAL');
  const [body, setBody] = useState('');
  const [to, setTo] = useState('');
  if (s.error && !s.data) return <p className="error">{s.error}</p>;
  if (!s.data) return <Skel h={100} />;
  const { notes, canWrite, canShare, shared } = s.data;
  const act = async (fn: () => Promise<any>, ok: string) => {
    try { await fn(); push(ok); s.reload(); return true; } catch (e) { push((e as Error).message, true); return false; }
  };
  const add = async (e: React.FormEvent) => { e.preventDefault(); if (await act(() => call(`/pastoral-notes/${caseId}/notes`, { kind, body }), 'Note added')) setBody(''); };
  const share = () => {
    const on = !shared;
    if (on && !window.confirm('Share this case with the pastoral council? Every member of the pastoral care team will be able to read its notes. Only do this with the member\u2019s knowledge.')) return;
    act(() => call(`/pastoral-notes/${caseId}/share`, { shared: on }), on ? 'Shared with the pastoral council' : 'No longer shared');
  };
  const others = (team.data ?? []);
  return (
    <div className="dx-card"><h4>Case notes</h4>
      <div className="dx-row">
        <Badge tone="gold">Encrypted. Every read is recorded</Badge>
        <Badge tone={shared ? 'info' : 'mute'}>{shared ? 'Shared with the pastoral council' : 'Private to the case holders'}</Badge>
        {canShare && <button className="dx-btn ghost sm" onClick={share}>{shared ? 'Stop sharing' : 'Share with council'}</button>}
      </div>
      {canWrite && (
        <form onSubmit={add} style={{ margin: '10px 0' }}>
          <div className="dx-row">
            <select className="inline" aria-label="Kind of note" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          <textarea aria-label="Note" rows={3} maxLength={4000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a note (encrypted)" style={{ width: '100%', marginTop: 6 }} />
          <button className="dx-btn sm" disabled={!body.trim()}>Add note</button>
        </form>
      )}
      {!notes.length ? <Empty title="No notes yet" /> : notes.map((n: any) => (
        <div className="dx-item" key={n.id}>
          <span><Badge tone="info">{nice(n.kind)}</Badge> {n.body}<br /><span className="mute">{n.by}, {day(n.at)}</span></span>
        </div>
      ))}
      {canShare && others.length > 1 && (
        <div className="dx-row" style={{ marginTop: 10 }}>
          <select className="inline" aria-label="Hand over to" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Hand this case to...</option>
            {others.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="dx-btn ghost sm" disabled={!to} onClick={async () => { if (await act(() => call(`/pastoral-notes/${caseId}/reassign`, { assignedToId: to }), 'Case reassigned')) setTo(''); }}>Reassign</button>
        </div>
      )}
      {node}
    </div>
  );
}