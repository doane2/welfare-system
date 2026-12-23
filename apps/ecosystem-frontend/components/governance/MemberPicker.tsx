'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';

export type Picked = { id: string; fullName: string; membershipNo?: string; hasLogin?: boolean };

/** Search the church register and pick one member. */
export default function MemberPicker({ label, value, onPick, endpoint = '/board/members/search' }: { label: string; value: Picked | null; onPick: (m: Picked | null) => void; endpoint?: string }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Picked[]>([]);
  useEffect(() => {
    if (value || q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => call(`${endpoint}?q=${encodeURIComponent(q.trim())}`).then(setHits).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, value, endpoint]);
  return (
    <div style={{ position: 'relative' }}>
      <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#627d98' }}>{label}</span>
      <input style={{ width: '100%', marginTop: 4 }} placeholder="Search the church register by name or number"
        value={value ? `${value.fullName} (${value.membershipNo ?? ''})` : q}
        onChange={(e) => { if (value) onPick(null); setQ(e.target.value); }} />
      {value && <small className="gx-muted">{value.hasLogin ? 'Has a portal account' : 'No portal account yet: one will be created'}</small>}
      {hits.length > 0 && (
        <div style={{ position: 'absolute', zIndex: 30, left: 0, right: 0, background: '#fff', border: '1px solid #d9e2ec', borderRadius: 10, padding: 6, boxShadow: '0 8px 20px #102a4322' }}>
          {hits.map((h) => (
            <button key={h.id} type="button" className="gx-btn ghost sm" style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 4 }}
              onClick={() => { onPick(h); setHits([]); setQ(''); }}>{h.fullName} ({h.membershipNo}){h.hasLogin ? '' : ', no portal account yet'}</button>
          ))}
        </div>
      )}
    </div>
  );
}