'use client';
import './dx.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const kes = (n: number) => `KES ${Math.round(Number(n)).toLocaleString()}`;
export const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
export const day = (s?: string | null) => (s ? String(s).slice(0, 10) : '');
export const statusTone = (s: string) => (({ DONE: 'ok', IN_PROGRESS: 'info', BLOCKED: 'bad', CANCELLED: 'mute' }) as Record<string, string>)[s] ?? 'plain';

export const Badge = ({ tone = 'plain', children }: { tone?: string; children: ReactNode }) => <span className={`dx-badge ${tone}`}>{children}</span>;
export const Skel = ({ h = 90 }: { h?: number }) => <div className="dx-skel" style={{ height: h }} aria-busy="true" />;
export const Empty = ({ title, hint }: { title: string; hint?: string }) => <div className="dx-empty"><b>{title}</b>{hint}</div>;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="dx-field">{label}{children}</label>;

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="dx-tabs" role="tablist">
      {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={value === k} className="dx-tab" onClick={() => onChange(k)}>{label}</button>)}
    </div>
  );
}

export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="dx-scrim" onClick={onClose} />
      <aside className="dx-drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h3>{title}</h3>
        {children}
      </aside>
    </>
  );
}

export function useToast() {
  const [t, setT] = useState<{ m: string; bad: boolean } | null>(null);
  const push = (m: string, bad = false) => { setT({ m, bad }); setTimeout(() => setT(null), 4200); };
  const node = t ? <div className={`dx-toast ${t.bad ? 'bad' : ''}`} role="status">{t.m}</div> : null;
  return { push, node };
}

// A reason prompt that is recorded in the audit trail: await ask('Why?') returns the text or null
export function useAsk() {
  const [q, setQ] = useState<{ text: string; done: (v: string | null) => void } | null>(null);
  const ask = (text: string) => new Promise<string | null>((done) => setQ({ text, done }));
  const finish = (v: string | null) => { q?.done(v); setQ(null); };
  const node = (
    <Drawer open={!!q} title={q?.text ?? ''} onClose={() => finish(null)}>
      <form onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('reason') ?? '').trim(); if (v.length >= 3) finish(v); }}>
        <Field label="Reason (kept in the audit trail)"><textarea name="reason" required minLength={3} maxLength={300} rows={4} autoFocus /></Field>
        <div className="dx-row"><button className="dx-btn">Confirm</button><button type="button" className="dx-btn ghost" onClick={() => finish(null)}>Cancel</button></div>
      </form>
    </Drawer>
  );
  return { ask, node };
}