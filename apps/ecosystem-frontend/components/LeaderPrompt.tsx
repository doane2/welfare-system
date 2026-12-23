'use client';
import './giving.css';
import { useState } from 'react';
import { call } from '../lib/api';
import { Card } from './ui';

type Tone = 'info' | 'ok' | 'bad';

/** Lets a cell officer search a member of the cell and send an M-Pesa prompt to any phone number. */
export default function LeaderPrompt({ cellId, members, harambees, onDone }: { cellId: string; members: any[]; harambees: any[]; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [memberId, setMemberId] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [harambeeId, setHarambeeId] = useState('');
  const [msg, setMsg] = useState('');
  const [tone, setTone] = useState<Tone>('info');
  const [busy, setBusy] = useState(false);

  const needle = q.trim().toLowerCase();
  const found = members.filter((m) => !needle || `${m.fullName} ${m.membershipNo} ${m.phone ?? ''}`.toLowerCase().includes(needle)).slice(0, 30);
  const open = harambees.filter((h) => h.status === 'OPEN');
  const pick = (id: string) => { setMemberId(id); setPhone(members.find((m) => m.id === id)?.phone ?? ''); };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!memberId) { setTone('bad'); setMsg('Search and choose a member first.'); return; }
    setBusy(true); setTone('info'); setMsg('Sending the prompt...');
    try {
      const { id } = await call('/pay/stk', { cellId, harambeeId, memberId, phone, amount });
      setMsg('Prompt sent. Ask the member to enter their M-Pesa PIN.');
      for (let i = 0; i < 18; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const s = await call(`/pay/stk/${id}`);
        if (s.status === 'SUCCESS') { setTone('ok'); setMsg('Received. The contribution has been recorded.'); setAmount(''); onDone(); return; }
        if (s.status === 'FAILED') { setTone('bad'); setMsg(`Not completed: ${s.message ?? 'cancelled'}`); return; }
      }
      setMsg('No answer yet. The contribution will appear once M-Pesa confirms it.');
    } catch (err) { setTone('bad'); setMsg((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <Card title="Send an M-Pesa prompt to a member">
      <p className="gv-note">Search the member, then edit the phone number if they are paying from a different line.</p>
      <form className="gv-form" onSubmit={send}>
        <label>Search member
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, number or phone" />
        </label>
        <label>Member
          <select value={memberId} onChange={(e) => pick(e.target.value)}>
            <option value="">Choose ({found.length})</option>
            {found.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNo})</option>)}
          </select>
        </label>
        <label>Giving to
          <select value={harambeeId} onChange={(e) => setHarambeeId(e.target.value)}>
            <option value="">General</option>
            {open.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
          </select>
        </label>
        <label>M-Pesa number
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" required />
        </label>
        <label>Amount (KES)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min="1" step="1" inputMode="numeric" required />
        </label>
        <button className="gv-go" disabled={busy}>{busy ? 'Waiting for M-Pesa...' : 'Send prompt'}</button>
      </form>
      {msg && <p className={`gv-msg ${tone === 'info' ? '' : tone}`} role="status">{msg}</p>}
    </Card>
  );
}