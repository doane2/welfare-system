'use client';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api';
import { useApi } from '../../components/dx/useApi';
import { Badge, Skel, useToast } from '../../components/dx/ui';

type Prefs = { sms: boolean; email: boolean; reminders: boolean };
const ROWS: [keyof Prefs, string, string][] = [
  ['sms', 'Text messages (SMS)', 'Meeting calls, agenda and budget updates, and reminders sent to your phone.'],
  ['email', 'Email', 'The same notices sent to your email address.'],
  ['reminders', 'Reminders', 'Due-date reminders for resolutions and reminders that a term is ending. When off, you still see them in the portal.'],
];

export default function NotificationSettings() {
  const s = useApi<any>('/notification-prefs');
  const { push, node } = useToast();
  const [f, setF] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s.data) setF({ sms: s.data.sms, email: s.data.email, reminders: s.data.reminders }); }, [s.data]);
  if (s.error && !s.data) return <div className="dx"><p className="error">{s.error}</p></div>;
  if (!s.data || !f) return <div className="dx"><Skel h={120} /><Skel h={220} /></div>;

  const save = async () => {
    setBusy(true);
    try { await call('/notification-prefs', f); push('Saved'); s.reload(); } catch (e) { push((e as Error).message, true); } finally { setBusy(false); }
  };
  const dest = (k: keyof Prefs) => (k === 'sms' ? s.data.phone : k === 'email' ? s.data.emailAddress : null);

  return (
    <div className="dx">
      <div className="dx-hero"><div><h2>Notification settings</h2><p>Choose how the church reaches you. Notices always appear in your portal inbox.</p></div></div>
      <div className="dx-card">
        {ROWS.map(([k, title, hint]) => (
          <label key={k} className="dx-item" style={{ cursor: 'pointer' }}>
            <span>
              <b>{title}</b> {dest(k) ? <Badge tone="info">{dest(k)}</Badge> : (k !== 'reminders' && <Badge tone="bad">None on file</Badge>)}
              <br /><span className="mute">{hint}</span>
            </span>
            <input type="checkbox" checked={f[k]} aria-label={title} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />
          </label>
        ))}
        <div className="dx-row" style={{ marginTop: 12 }}><button className="dx-btn" disabled={busy} onClick={save}>Save settings</button></div>
        <p className="mute">If you turn text messages off and keep email on, you will get email only, and the other way round. Church-wide notices, such as a church business meeting, are always sent. Security messages, such as sign-in codes, are not affected by these choices. To change your phone number or email address, ask the Church Clerk.</p>
      </div>
      {node}
    </div>
  );
}