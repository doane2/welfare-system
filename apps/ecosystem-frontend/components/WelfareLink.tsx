'use client';
import { useState } from 'react';
import { call } from '../lib/api';

type Match = { welfare_user_id: string; full_name: string; member_number: string | null; phone: string | null };

export default function WelfareLink({ id, linked }: { id: string; linked: boolean }) {
  const [done, setDone] = useState(linked);
  const [found, setFound] = useState<Match[] | null>(null);
  const [number, setNumber] = useState('');
  const [error, setError] = useState('');

  async function run(task: () => Promise<void>) {
    setError('');
    try { await task(); } catch (e) { setError((e as Error).message); }
  }
  if (done) return <span>Welfare linked</span>;

  return (
    <div>
      <input placeholder="Welfare member no. (optional)" value={number} onChange={(e) => setNumber(e.target.value)} />
      <button onClick={() => run(async () => setFound(await call(`/welfare-links/${id}?memberNo=${encodeURIComponent(number)}`)))}>
        Check welfare
      </button>
      {found?.length === 0 && <p>No welfare record found.</p>}
      {found?.map((m) => (
        <p key={m.welfare_user_id}>
          {m.full_name} · {m.member_number} · {m.phone}{' '}
          <button onClick={() => run(async () => {
            await call(`/welfare-links/${id}`, { welfareUserId: m.welfare_user_id, memberNo: number });
            setDone(true);
          })}>Same person, link</button>
        </p>
      ))}
      <span className="error">{error}</span>
    </div>
  );
}