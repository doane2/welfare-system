'use client';
import { useEffect, type ReactNode } from 'react';

export const label = (s?: string | null) => (s ?? '').toLowerCase().replace(/_/g, ' ');
export const fmtDay = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric' }) : '-');
export const fmtWhen = (d?: string | null) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) : '-');

export const TYPE_LABEL: Record<string, string> = { CHURCH_BOARD: 'Church Board', EXECUTIVE: 'Executive', DEPARTMENTAL: 'Departmental', OTHER: 'Committee' };

export const TONE: Record<string, string> = {
  OPEN: '#c99a2e', IN_PROGRESS: '#1d5f8a', COMPLETED: '#2f9e6f', CANCELLED: '#9fb3c8',
  DRAFT: '#9fb3c8', SUBMITTED: '#1d5f8a', UNDER_REVIEW: '#7c5cd6', AMENDMENT_REQUESTED: '#e08a1e',
  SCHEDULED: '#0e9aa7', DECIDED: '#2f9e6f', REJECTED: '#d64545', WITHDRAWN: '#9fb3c8',
  CLOSED: '#2f9e6f', ACTIVE: '#2f9e6f', EXPIRED: '#e08a1e', REVOKED: '#d64545',
  CHURCH_BOARD: '#c99a2e', EXECUTIVE: '#7c5cd6', DEPARTMENTAL: '#0e9aa7', OTHER: '#1d5f8a',
  CHAIRPERSON: '#c99a2e', VICE_CHAIRPERSON: '#e08a1e', SECRETARY: '#1d5f8a', TREASURER: '#0e9aa7', MEMBER: '#829ab1',
};
export const tone = (s: string) => TONE[s] ?? '#627d98';

export function Pill({ value, text }: { value: string; text?: string }) {
  const c = tone(value);
  return <span className="gx-pill" style={{ color: c, background: `${c}1c`, borderColor: `${c}55` }}>{text ?? (TYPE_LABEL[value] ?? label(value))}</span>;
}

export function Kpi({ title, value, hint, color = '#1d5f8a' }: { title: string; value: ReactNode; hint?: string; color?: string }) {
  return <div className="gx-kpi" style={{ ['--c' as any]: color }}><span>{title}</span><b>{value}</b>{hint && <small>{hint}</small>}</div>;
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`gx-card ${className}`}>
      {(title || action) && <div className="gx-card-head"><h3>{title}</h3>{action}</div>}
      {children}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="gx-empty">{children}</p>;

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="gx-tabs" role="tablist">
      {tabs.map(([k, t]) => <button key={k} role="tab" aria-selected={value === k} className="gx-tab" onClick={() => onChange(k)}>{t}</button>)}
    </div>
  );
}

export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="gx-overlay" onClick={onClose}>
      <aside className="gx-drawer" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="gx-card-head"><h3>{title}</h3><button className="gx-btn ghost sm" onClick={onClose}>Close</button></div>
        {children}
      </aside>
    </div>
  );
}
