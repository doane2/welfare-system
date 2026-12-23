'use client';
import { useState } from 'react';
import { call } from '../../../lib/api';
import { day } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Bars, Donut } from '../../../components/dx/charts';
import { Card, Hero, Load, Table, toBars, toParts, useDo } from '../../../components/rx/kit';
import { useT } from '../../../lib/i18n';

export default function Broadcast() {
  const { t } = useT();
  const hist = useApi<any[]>('/broadcast/history');
  const sum = useApi<any>('/broadcast/summary');
  const tg = useApi<any>('/lookup/targets');
  const act = useDo(() => { hist.reload(); sum.reload(); });
  const [en, setEn] = useState(''); const [sw, setSw] = useState(''); const [aud, setAud] = useState('ALL'); const [cell, setCell] = useState('');
  const send = () => act.run(async () => {
    const r = await call('/broadcast', { textEn: en, textSw: sw, audience: aud, cellId: cell });
    act.push(`${r.recipients} recipients, ${r.skipped} skipped (opted out)`); setEn(''); setSw('');
  }, 'Sending');
  return (
    <div className="dx">
      {act.node}
      <Hero icon="📣" title="Broadcast SMS" sub="Each member gets the message in their own language. Members who opted out of notices are skipped and recorded." />
      <div className="dx-grid wide">
        <Card title="Compose">
          <label className="dx-field">{t('Message in English')}<textarea rows={3} maxLength={320} value={en} onChange={(e) => setEn(e.target.value)} /><small className="mute">{en.length}/320</small></label>
          <label className="dx-field">{t('Message in Swahili')}<textarea rows={3} maxLength={320} value={sw} onChange={(e) => setSw(e.target.value)} /><small className="mute">{sw.length}/320</small></label>
          <label className="dx-field">Audience<select value={aud} onChange={(e) => setAud(e.target.value)}><option value="ALL">{t('Everyone')}</option><option value="CELL">{t('One prayer cell')}</option></select></label>
          {aud === 'CELL' && <label className="dx-field">Prayer cell<select value={cell} onChange={(e) => setCell(e.target.value)}><option value="">—</option>{(tg.data?.cells ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <button className="dx-btn" disabled={!en.trim() && !sw.trim()} onClick={() => { if (confirm('Send this SMS now?')) send(); }}>{t('Send')}</button>
        </Card>
        <Load s={sum}>{(d) => (<div style={{ display: 'grid', gap: 14 }}>
          <Card title="Delivery, last 30 days"><Donut parts={toParts(d.byStatus)} /></Card>
          <Card title="By kind of message"><Bars rows={toBars(d.byKind)} /></Card></div>)}</Load>
      </div>
      <Card title="Recent broadcasts">
        <Table rows={hist.data ?? []} empty="No broadcasts yet" cols={[['Date', (r) => day(r.at)], ['Message', (r) => r.sample], ['Sent', (r) => r.SENT], ['Failed', (r) => r.FAILED], ['Skipped', (r) => r.SKIPPED], ['Pending', (r) => r.PENDING]]} />
      </Card>
    </div>
  );
}
