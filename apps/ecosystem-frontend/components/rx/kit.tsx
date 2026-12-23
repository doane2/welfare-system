'use client';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { call } from '../../lib/api';
import { Badge, Drawer, Empty, Field, Skel, nice, useAsk, useToast } from '../dx/ui';
import { useT } from '../../lib/i18n';

export const PALETTE = ['#1d5f8a', '#19c3d9', '#c99a2e', '#0b6b3a', '#a30f1f', '#7a4fb5', '#52606d'];
type Pair = { label: string; value: number };
export const toBars = (xs: Pair[] = []) => { const max = Math.max(1, ...xs.map((x) => x.value)); return xs.map((x, i) => ({ label: x.label, value: Math.round((100 * x.value) / max), note: String(x.value), color: PALETTE[i % PALETTE.length] })); };
export const toParts = (xs: Pair[] = []) => xs.map((x, i) => ({ label: x.label, value: x.value, color: PALETTE[i % PALETTE.length] }));
const GOOD = ['COMPLETED', 'APPROVED', 'CONFIRMED', 'SENT', 'PUBLISHED', 'ACTIVATED', 'RATIFIED', 'ACCEPTED', 'ISSUED', 'CLOSED'];
const WARN = ['REQUESTED', 'OPEN', 'NOMINATED', 'PENDING', 'ASSIGNED', 'IN_PROGRESS', 'FOLLOW_UP', 'DRAFT'];
const BAD = ['REJECTED', 'FAILED', 'DECLINED', 'CANCELLED', 'VOIDED', 'REMOVED'];
export const tone = (s: string) => (GOOD.includes(s) ? 'ok' : WARN.includes(s) ? 'info' : BAD.includes(s) ? 'bad' : 'mute');
export const when = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const todayNairobi = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
export const readB64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('Could not read the file')); r.readAsDataURL(f); });

export function St({ s }: { s: string }) { const { t } = useT(); return <Badge tone={tone(s)}>{t(nice(s))}</Badge>; }

export function useRoles() {
  const [roles, setRoles] = useState<string[]>([]);
  useEffect(() => { call('/auth/me').then((m: any) => setRoles(m.roles)).catch(() => setRoles([])); }, []);
  return { roles, has: (...r: string[]) => r.some((x) => roles.includes(x)) };
}

export function Hero({ icon, title, sub, children }: { icon: string; title: string; sub?: string; children?: ReactNode }) {
  const { t } = useT();
  return (
    <div className="dx-hero">
      <div className="dx-row" style={{ gap: 16, flexWrap: 'nowrap' }}><span className="dx-ico">{icon}</span><div><h2>{t(title)}</h2>{sub && <p>{t(sub)}</p>}</div></div>
      <div className="dx-row">{children}</div>
    </div>
  );
}
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const { t } = useT();
  return <div className="dx-card">{title && <h4>{t(title)}</h4>}{children}</div>;
}
export function Kpis({ items }: { items: [string, string | number][] }) {
  const { t } = useT();
  return <div className="dx-kpis">{items.map(([l, v]) => <div className="dx-kpi" key={l}><div><b>{v}</b><span>{t(l)}</span></div></div>)}</div>;
}
export function Load({ s, children }: { s: { data: any; error: string; loading: boolean }; children: (d: any) => ReactNode }) {
  if (s.loading) return <><Skel h={110} /><Skel h={220} /></>;
  if (s.error) return <Empty title={s.error} hint="You may not have access to this page, or the connection dropped." />;
  return <>{children(s.data)}</>;
}
export function Table<T>({ cols, rows, empty }: { cols: [string, (r: T) => ReactNode][]; rows: T[]; empty: string }) {
  const { t } = useT();
  if (!rows.length) return <Empty title={t(empty)} />;
  return (
    <div className="dx-scroll"><table className="dx-table">
      <thead><tr>{cols.map(([h]) => <th key={h}>{t(h)}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([h, f]) => <td key={h}>{f(r)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export function MemberPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<any[]>([]);
  const [chosen, setChosen] = useState('');
  useEffect(() => {
    if (q.length < 2 || q === chosen) { setHits([]); return; }
    const h = setTimeout(() => call('/lookup/members?q=' + encodeURIComponent(q)).then(setHits).catch(() => setHits([])), 250);
    return () => clearTimeout(h);
  }, [q, chosen]);
  return (
    <div>
      <input placeholder={t('Type a name or membership number')} value={q} onChange={(e) => { setQ(e.target.value); setChosen(''); onChange(''); }} />
      <div className="dx-chips">
        {hits.map((h) => <button type="button" key={h.id} className="dx-btn ghost sm" onClick={() => { setChosen(h.fullName); setQ(h.fullName); onChange(h.id); setHits([]); }}>{h.fullName} · {h.membershipNo}</button>)}
        {value && <Badge tone="ok">✓ {t('Selected')}</Badge>}
      </div>
    </div>
  );
}

export type FieldDef = { name: string; label: string; type?: 'text' | 'textarea' | 'date' | 'datetime-local' | 'number' | 'select' | 'checkbox' | 'member'; options?: [string, string][]; required?: boolean; value?: any; max?: number };
export function FormDrawer({ open, title, fields, submit, onClose, onDone, label = 'Save' }: { open: boolean; title: string; fields: FieldDef[]; submit: (v: any) => Promise<any>; onClose: () => void; onDone?: () => void; label?: string }) {
  const { t } = useT();
  const [v, setV] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setV(Object.fromEntries(fields.map((f) => [f.name, f.value ?? (f.type === 'checkbox' ? false : '')]))); }, [open]);
  const set = (k: string, x: any) => setV((p) => ({ ...p, [k]: x }));
  const control = (f: FieldDef) => {
    const val = v[f.name] ?? '';
    if (f.type === 'textarea') return <textarea rows={4} maxLength={f.max} value={val} onChange={(e) => set(f.name, e.target.value)} />;
    if (f.type === 'select') return <select value={val} onChange={(e) => set(f.name, e.target.value)}>{(f.options ?? []).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>;
    if (f.type === 'checkbox') return <input type="checkbox" checked={!!v[f.name]} onChange={(e) => set(f.name, e.target.checked)} style={{ width: 20, height: 20 }} />;
    if (f.type === 'member') return <MemberPicker value={val} onChange={(id) => set(f.name, id)} />;
    return <input type={f.type ?? 'text'} maxLength={f.max} value={val} onChange={(e) => set(f.name, e.target.value)} />;
  };
  async function go(e: FormEvent) {
    e.preventDefault();
    const missing = fields.find((f) => f.required && (f.type === 'checkbox' ? !v[f.name] : !String(v[f.name] ?? '').trim()));
    if (missing) { toast.push(`${t(missing.label)}: ${t('required')}`, true); return; }
    setBusy(true);
    try { await submit(v); toast.push(t('Saved')); onClose(); onDone?.(); } catch (er) { toast.push((er as Error).message, true); } finally { setBusy(false); }
  }
  return (
    <>
      {toast.node}
      <Drawer open={open} title={t(title)} onClose={onClose}>
        <form onSubmit={go}>
          {fields.map((f) => <Field key={f.name} label={t(f.label) + (f.required ? ' *' : '')}>{control(f)}</Field>)}
          <div className="dx-row"><button className="dx-btn" disabled={busy}>{t(label)}</button><button type="button" className="dx-btn ghost" onClick={onClose}>{t('Cancel')}</button></div>
        </form>
      </Drawer>
    </>
  );
}

export function useDo(reload: () => void) {
  const toast = useToast();
  const a = useAsk();
  const run = async (fn: () => Promise<any>, ok = 'Done') => { try { const r = await fn(); toast.push(ok); reload(); return r; } catch (e) { toast.push((e as Error).message, true); } };
  return { run, ask: a.ask, push: toast.push, node: <>{toast.node}{a.node}</> };
}
