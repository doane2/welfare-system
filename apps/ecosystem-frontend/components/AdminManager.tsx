'use client';
import { useState } from 'react';
import { call } from '../lib/api';
import { useApi } from './dx/useApi';
import { Badge, Drawer, Empty, Field, Skel, nice, useAsk, useToast } from './dx/ui';
import { Ring } from './dx/charts';
import { Icon } from './Icon';

const COLORS: Record<string, string> = { SYSTEM_ADMIN: '#7c5cd6', CHURCH_ADMIN: '#1d5f8a', CHURCH_CLERK: '#c99a2e', TREASURER: '#0e9aa7' };
const when = (s?: string | null) => (s ? new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) : 'Never');

export default function AdminManager() {
  const meta = useApi<any>('/users/meta');
  const list = useApi<any[]>('/users');
  const logs = useApi<any[]>('/users/audit');
  const toast = useToast();
  const reason = useAsk();
  const [temp, setTemp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(task: () => Promise<any>, done: string) {
    setBusy(true);
    try {
      const r = await task();
      if (r?.temporaryPassword) setTemp(r.temporaryPassword);
      toast.push(r && r.delivered === false && !r.temporaryPassword ? done : r?.delivered ? `${done}. Sign-in details were sent.` : done);
      await Promise.all([meta.reload(), list.reload(), logs.reload()]);
    } catch (e) { toast.push((e as Error).message, true); } finally { setBusy(false); }
  }

  const grant: string[] = meta.data?.grantable ?? [];
  const removable = (u: any, r: any) => u.manageable && !u.self && (meta.data?.isPrimary || grant.includes(r.role));

  return (
    <div className="dx">
      <div className="dx-hero">
        <div className="dx-row" style={{ gap: 16 }}>
          <span className="dx-ico"><Icon name="key" size={26} /></span>
          <div>
            <h2>Offices and administrators</h2>
            <p>{meta.data?.isPrimary
              ? 'As the primary administrator you appoint the Church Administrator and the Church Clerk. They appoint the other office holders.'
              : 'Appoint and manage the church office holders you are responsible for. Each office has at most three active holders.'}</p>
          </div>
        </div>
      </div>

      <div className="dx-grid">
        <div className="dx-card">
          <h4>Seats in use</h4>
          {meta.loading ? <Skel /> : (
            <div className="dx-row" style={{ justifyContent: 'space-around' }}>
              {(meta.data?.seats ?? []).map((s: any) => (
                <div key={s.role} style={{ textAlign: 'center' }}>
                  <Ring value={Math.round((s.used / s.max) * 100)} color={COLORS[s.role]}>{s.used}/{s.max}</Ring>
                  <p className="mute" style={{ marginTop: 6 }}>{nice(s.role)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="dx-card">
          <h4>Appoint an office holder</h4>
          {grant.length ? (
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const body = Object.fromEntries(new FormData(form));
              act(async () => { const r = await call('/users', body); form.reset(); return r; }, 'Office assigned');
            }}>
              <Field label="Full name"><input name="fullName" required /></Field>
              <Field label="Email"><input name="email" type="email" required /></Field>
              <Field label="Phone"><input name="phone" inputMode="tel" placeholder="07XX XXX XXX" required /></Field>
              <Field label="Office"><select name="role">{grant.map((r) => <option key={r} value={r}>{nice(r)}</option>)}</select></Field>
              <button className="dx-btn" disabled={busy}>Appoint and send sign-in details</button>
            </form>
          ) : <Empty title="You cannot appoint offices" />}
        </div>
      </div>

      <div className="dx-card">
        <h4>Office holders</h4>
        {list.loading ? <Skel h={160} /> : (
          <div className="dx-scroll">
            <table className="dx-table">
              <thead><tr><th>Person</th><th>Offices</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
              <tbody>
                {(list.data ?? []).map((u: any) => (
                  <tr key={u.id}>
                    <td><b>{u.fullName}</b>{u.isPrimary && <> <Badge tone="gold">Primary</Badge></>}<br /><small className="mute">{u.email}</small></td>
                    <td>
                      <div className="dx-chips">
                        {u.roles.map((r: any) => (
                          <Badge key={r.id} tone="info">
                            {nice(r.role)}
                            {removable(u, r) && (
                              <button className="dx-btn ghost sm" style={{ padding: '0 6px', marginLeft: 6 }} aria-label={`Remove ${nice(r.role)}`}
                                onClick={async () => { const why = await reason.ask(`Why is ${u.fullName} losing the ${nice(r.role)} office?`); if (why) act(() => call(`/users/roles/${r.id}/revoke`, { reason: why }), 'Office removed'); }}>×</button>
                            )}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td><Badge tone={u.status === 'ACTIVE' ? 'ok' : 'bad'}>{nice(u.status)}</Badge></td>
                    <td>{when(u.lastLoginAt)}</td>
                    <td>
                      {u.manageable && (
                        <div className="dx-row">
                          <button className="dx-btn ghost sm" disabled={busy} onClick={() => act(() => call(`/users/${u.id}/status`, { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }), u.status === 'ACTIVE' ? 'Account suspended' : 'Account reactivated')}>{u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button>
                          <button className="dx-btn ghost sm" disabled={busy} onClick={async () => { const why = await reason.ask(`Why reset the password for ${u.fullName}?`); if (why) act(() => call(`/users/${u.id}/reset`, {}), 'Password reset'); }}>Reset password</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="dx-card">
        <h4>Recent changes</h4>
        {(logs.data ?? []).length ? (
          <ul className="dx-line">
            {(logs.data ?? []).slice(0, 12).map((l: any) => <li key={l.id} style={{ ['--c' as any]: '#19c3d9' }}><b>{nice(l.action)}</b><small>{l.by} · {when(l.at)}</small></li>)}
          </ul>
        ) : <Empty title="No activity yet" />}
      </div>

      <Drawer open={!!temp} title="Temporary password" onClose={() => setTemp(null)}>
        <p>The sign-in details could not be sent by email or SMS. Give this temporary password to the person privately. It is shown only once, and they must change it at first sign-in.</p>
        <p style={{ fontFamily: 'monospace', fontSize: 22, fontWeight: 800, wordBreak: 'break-all' }}>{temp}</p>
        <div className="dx-row">
          <button className="dx-btn" onClick={() => { navigator.clipboard?.writeText(temp ?? ''); toast.push('Copied'); }}>Copy</button>
          <button className="dx-btn ghost" onClick={() => setTemp(null)}>Done</button>
        </div>
      </Drawer>
      {toast.node}{reason.node}
    </div>
  );
}