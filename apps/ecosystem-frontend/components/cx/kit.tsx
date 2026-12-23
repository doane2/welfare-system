'use client';
import './cx.css';
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useToast } from '../dx/ui';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tip?: string; busy?: boolean; busyText?: string; variant?: string };
/** A button with a tooltip and a spinner label while its action runs. */
export function Btn({ tip, busy, busyText, variant = '', className = '', children, disabled, ...rest }: BtnProps) {
  return (
    <button type="button" {...rest} className={`dx-btn ${variant} cx-tip ${className}`.replace(/\s+/g, ' ').trim()} data-tip={tip} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <><span className="cx-spin" aria-hidden="true" />{busyText ?? 'Working…'}</> : children}
    </button>
  );
}

const stack: number[] = [];
let seq = 0;

/** Fits the screen, scrolls inside, closes on Esc, the X, Cancel or a click outside. */
export function Modal({ open, title, onClose, dirty = false, wide = false, footer, children }: { open: boolean; title: string; onClose: () => void; dirty?: boolean; wide?: boolean; footer?: ReactNode; children: ReactNode }) {
  const idRef = useRef(0);
  if (!idRef.current) idRef.current = ++seq;
  const down = useRef(false);
  const attempt = () => { if (dirty && !window.confirm('Close without saving what you typed?')) return; onClose(); };
  const latest = useRef(attempt);
  latest.current = attempt;
  useEffect(() => {
    if (!open) return;
    const me = idRef.current;
    stack.push(me);
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && stack[stack.length - 1] === me) latest.current(); };
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('keydown', esc);
      const i = stack.indexOf(me);
      if (i >= 0) stack.splice(i, 1);
      if (!stack.length) document.body.style.overflow = '';
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="cx-overlay" onMouseDown={(e) => { down.current = e.target === e.currentTarget; }} onClick={(e) => { if (down.current && e.target === e.currentTarget) attempt(); }}>
      <div className={`cx-modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="cx-head">
          <h3>{title}</h3>
          <button type="button" className="cx-x cx-tip" data-tip="Close" aria-label="Close" onClick={attempt}>×</button>
        </div>
        <div className="cx-body">{children}</div>
        {footer && <div className="cx-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** await confirm('Delete?', 'Delete', true) */
export function useConfirm() {
  const [q, setQ] = useState<{ text: string; label: string; danger: boolean; done: (v: boolean) => void } | null>(null);
  const confirm = (text: string, label = 'Confirm', danger = false) => new Promise<boolean>((done) => setQ({ text, label, danger, done }));
  const end = (v: boolean) => { q?.done(v); setQ(null); };
  const node = q ? (
    <Modal open title="Please confirm" onClose={() => end(false)}
      footer={<><Btn variant="ghost" onClick={() => end(false)}>Cancel</Btn><Btn variant={q.danger ? 'danger' : ''} onClick={() => end(true)}>{q.label}</Btn></>}>
      <p style={{ margin: 0 }}>{q.text}</p>
    </Modal>
  ) : null;
  return { confirm, node };
}

/** Runs an action with a busy key (for button labels) and reports failures in a toast. */
export function useTask() {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const run = async <T,>(key: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast.push(ok); return r; }
    catch (e) { toast.push((e as Error).message, true); return undefined; }
    finally { setBusy(''); }
  };
  return { busy, run, push: toast.push, toast: toast.node };
}
export type Task = ReturnType<typeof useTask>;

export const inviteNote = (i: any) =>
  !i ? '' : i.state === 'sent' ? `Invitation sent by ${(i.via ?? []).join(' and ') || 'message'}.`
    : i.state === 'already' ? 'Already has portal access.'
    : i.state === 'skipped' ? `No invitation sent: ${i.reason}.`
    : 'The invitation could not be delivered. Share the activation link manually.';

/** Shown when a message could not be delivered, so the clerk can pass the link on. */
export function LinkModal({ data, onClose }: { data: { name: string; url: string } | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); }, [data?.url]);
  return (
    <Modal open={!!data} title="Share the activation link" onClose={onClose} footer={<Btn onClick={onClose}>Done</Btn>}>
      <p style={{ marginTop: 0 }}>The email or SMS to <b>{data?.name}</b> could not be delivered. Send them this link yourself. It works once and expires in 7 days.</p>
      <input readOnly value={data?.url ?? ''} onFocus={(e) => e.currentTarget.select()} />
      <div className="dx-row" style={{ marginTop: 10 }}>
        <Btn tip="Copy the link to the clipboard" onClick={() => navigator.clipboard.writeText(data?.url ?? '').then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</Btn>
      </div>
    </Modal>
  );
}