'use client';
import './giving.css';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const PRESETS = [100, 200, 500, 1000];

export default function PayBox({ onPaid }: { onPaid: () => void }) {
  const [o, setO] = useState<any>(null);
  const [target, setTarget] = useState<'cell' | 'church'>('cell');
  const [mode, setMode] = useState<'stk' | 'manual'>('stk');
  const [f, setF] = useState({ cellId: '', harambeeId: '', fund: '', phone: '', name: '', amount: '', method: 'MPESA', reference: '', paidOn: today() });
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    call('/pay/options').then((r) => {
      setO(r);
      setF((x) => ({ ...x, cellId: r.cells[0]?.id ?? '', fund: r.churchAccounts[0]?.account ?? '', phone: r.phone ?? '', name: r.name ?? '' }));
      if (!r.cells.length) setTarget('church');
      if (!r.enabled) setMode('manual');
    }).catch((e) => setMsg({ tone: 'bad', text: e.message }));
  }, []);
  if (!o) return msg ? <p className="gv-msg bad">{msg.text}</p> : null;

  const cell = o.cells.find((c: any) => c.id === f.cellId);
  const account = target === 'cell' ? cell?.account : f.fund;
  const done = () => { window.dispatchEvent(new Event('eco:given')); onPaid(); };
  const clear = () => setF((x) => ({ ...x, amount: '', reference: '' }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg({ tone: '', text: mode === 'stk' ? 'Sending the prompt...' : 'Saving...' });
    try {
      const body = { target, cellId: f.cellId, harambeeId: f.harambeeId, fund: f.fund, phone: f.phone, amount: f.amount };
      if (mode === 'manual') {
        const r = await call('/giving/manual', { ...body, name: f.name, method: f.method, reference: f.reference, paidOn: f.paidOn });
        setMsg({ tone: 'ok', text: r.status === 'POSTED' ? `Recorded and confirmed. Receipt ${r.receiptNo}.` : 'Recorded. It shows as pending until an officer confirms it.' });
        clear(); done();
        return;
      }
      const { id } = await call('/pay/stk', body);
      setMsg({ tone: '', text: 'Enter your M-Pesa PIN on your phone. Do not record this payment manually.' });
      for (let i = 0; i < 18; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const s = await call(`/pay/stk/${id}`);
        if (s.status === 'SUCCESS') { setMsg({ tone: 'ok', text: 'Received and recorded. Thank you.' }); clear(); done(); return; }
        if (s.status === 'FAILED') { setMsg({ tone: 'bad', text: `Not completed: ${s.message ?? 'cancelled'}` }); return; }
      }
      setMsg({ tone: '', text: 'No answer yet. If money left your phone, do not pay or record it again. It will appear once M-Pesa confirms.' });
    } catch (err) {
      setMsg({ tone: 'bad', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const tab = (on: boolean, label: string, pick: () => void, off = false) => (
    <button type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={off || busy} onClick={() => { pick(); setMsg(null); }}>{label}</button>
  );

  return (
    <div className="gx-card gv-give" id="give">
      <h3>Give</h3>
      <div className="gv-switch">
        {tab(target === 'cell', 'Prayer cell and harambee', () => setTarget('cell'), !o.cells.length)}
        {tab(target === 'church', 'Tithe, offering and church', () => setTarget('church'))}
      </div>
      <div className="gv-switch">
        {tab(mode === 'stk', 'M-Pesa prompt', () => setMode('stk'), !o.enabled)}
        {tab(mode === 'manual', 'I have already paid', () => setMode('manual'))}
      </div>
      <p className="gv-note">Paybill <b>{o.paybill}</b>{account ? <> · Account <b>{account}</b></> : null}</p>
      <form className="gv-form" onSubmit={submit}>
        {target === 'cell' ? (
          <>
            <label>Prayer cell<select value={f.cellId} onChange={(e) => { set('cellId', e.target.value); set('harambeeId', ''); }}>{o.cells.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Giving to<select value={f.harambeeId} onChange={(e) => set('harambeeId', e.target.value)}><option value="">General</option>{cell?.harambees.map((h: any) => <option key={h.id} value={h.id}>{h.title}</option>)}</select></label>
          </>
        ) : (
          <label>Giving to<select value={f.fund} onChange={(e) => set('fund', e.target.value)}>{o.churchAccounts.map((a: any) => <option key={a.account} value={a.account}>{a.label}</option>)}</select></label>
        )}
        {mode === 'manual' && (
          <>
            <label>Paid through<select value={f.method} onChange={(e) => { set('method', e.target.value); set('reference', ''); }}><option value="MPESA">M-Pesa</option><option value="BANK">Bank</option></select></label>
            <label>Name<input value={f.name} onChange={(e) => set('name', e.target.value)} required /></label>
          </>
        )}
        <label>Phone number<input value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" required /></label>
        <label>Amount (KES)<input value={f.amount} onChange={(e) => set('amount', e.target.value)} type="number" min="1" step={mode === 'stk' ? '1' : '0.01'} required /></label>
        {mode === 'manual' && (
          <>
            <label>{f.method === 'BANK' ? 'Bank reference' : 'M-Pesa code'}<input value={f.reference} onChange={(e) => set('reference', e.target.value.toUpperCase())} maxLength={f.method === 'BANK' ? 30 : 10} required /></label>
            <label>Date paid<input type="date" max={today()} value={f.paidOn} onChange={(e) => set('paidOn', e.target.value)} required /></label>
          </>
        )}
        {mode === 'stk' && <div className="gv-chips">{PRESETS.map((p) => <button type="button" key={p} onClick={() => set('amount', String(p))}>{p.toLocaleString()}</button>)}</div>}
        <button className="gv-go" disabled={busy}>{busy ? 'Please wait...' : mode === 'stk' ? 'Send prompt' : 'Record payment'}</button>
      </form>
      {msg && <p className={`gv-msg ${msg.tone}`} role="status">{msg.text}</p>}
    </div>
  );
}
