'use client';
import { useState } from 'react';
import { useApi } from '../../../components/dx/useApi';
import { Badge, Empty, Skel, nice } from '../../../components/dx/ui';
import { Icon } from '../../../components/Icon';

const when = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });

export default function SystemPage() {
  const ov = useApi<any>('/dashboard/overview');
  const logs = useApi<any[]>('/users/audit');
  const [q, setQ] = useState('');
  const s = ov.data?.system;
  const rows = (logs.data ?? []).filter((l) => `${l.by} ${l.action} ${l.entity}`.toLowerCase().includes(q.toLowerCase()));
  const sms = !s ? null : !s.channels.sms ? ['bad', 'Not configured'] : s.channels.smsSandbox ? ['gold', 'Sandbox: messages do not reach phones'] : ['ok', 'Live'];
  return (
    <div className="dx">
      <div className="dx-hero">
        <div className="dx-row" style={{ gap: 16 }}><span className="dx-ico"><Icon name="gear" size={26} /></span>
          <div><h2>System and audit</h2><p>Delivery channels, integrations and the latest recorded activity.</p></div></div>
      </div>
      <div className="dx-grid">
        <div className="dx-card"><h4>Email</h4>{s ? <Badge tone={s.channels.email ? 'ok' : 'bad'}>{s.channels.email ? 'Live' : 'Not configured'}</Badge> : <Skel h={30} />}<p className="mute">Sign-in codes and invitations by email.</p></div>
        <div className="dx-card"><h4>SMS</h4>{sms ? <Badge tone={sms[0]}>{sms[1]}</Badge> : <Skel h={30} />}<p className="mute">Set AT_ENVIRONMENT=production with the live username and key for real delivery.</p></div>
        <div className="dx-card"><h4>M-Pesa</h4>{s ? <Badge tone="info">{nice(s.mpesaEnv)}</Badge> : <Skel h={30} />}<p className="mute">Callback environment for the church paybill.</p></div>
        <div className="dx-card"><h4>Failed messages (7 days)</h4>{s ? <b style={{ fontSize: 28 }}>{s.failedMessages}</b> : <Skel h={30} />}</div>
      </div>
      <div className="dx-card">
        <div className="dx-row" style={{ justifyContent: 'space-between' }}><h4 style={{ margin: 0 }}>Latest activity</h4>
          <input style={{ maxWidth: 240 }} placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {logs.loading ? <Skel h={200} /> : rows.length ? (
          <div className="dx-scroll"><table className="dx-table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead>
            <tbody>{rows.map((l) => <tr key={l.id}><td>{when(l.at)}</td><td>{l.by}</td><td>{nice(l.action)}</td><td>{l.entity}</td></tr>)}</tbody></table></div>
        ) : <Empty title="Nothing matches" />}
      </div>
    </div>
  );
}