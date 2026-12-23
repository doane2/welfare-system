'use client';
import { useState } from 'react';
import { call } from '../../../lib/api';
import { Badge, Tabs, day, kes } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Bars, Donut, Ring } from '../../../components/dx/charts';
import { Card, Hero, Kpis, PALETTE, Table, readB64, useDo } from '../../../components/rx/kit';
import { useT } from '../../../lib/i18n';

export default function Reconcile() {
  const { t } = useT();
  const hist = useApi<any[]>('/reconcile/history');
  const act = useDo(hist.reload);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState('mpesa');
  const [password, setPassword] = useState('');
  const [save, setSave] = useState(true);
  const [r, setR] = useState<any>(null);
  const [tab, setTab] = useState('newList');
  const run = () => act.run(async () => { setR(await call('/reconcile', { name: file!.name, data: await readB64(file!), kind, save, password })); }, 'Checked');
  const lists: Record<string, [string, (x: any) => any][]> = {
    newList: [['Code', (x) => x.code], ['Paid', (x) => day(x.paidAt)], ['Amount', (x) => kes(x.amount)], ['Account', (x) => x.account], ['Cell', (x) => x.cell ?? <Badge tone="bad">Unmatched</Badge>]],
    missingList: [['Code', (x) => x.code], ['Paid', (x) => day(x.paidAt)], ['Amount', (x) => kes(x.amount)], ['Route', (x) => x.route]],
    mismatchedList: [['Code', (x) => x.code], ['Statement', (x) => kes(x.statement)], ['In the system', (x) => kes(x.system)]],
    duplicateList: [['Code', (x) => x.code], ['Times in the file', (x) => x.count]],
  };
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🧾" title="Statement import and reconciliation" sub="Compare an M-Pesa or bank statement with what is in the system. Nothing is posted by this check." />
      <Card title="Check a statement">
        <div className="dx-row">
          <input type="file" accept=".csv,.xlsx,.xls,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ width: 'auto' }} />
          <select className="inline" value={kind} onChange={(e) => setKind(e.target.value)}><option value="mpesa">M-Pesa statement</option><option value="bank">Bank statement</option></select>
          <label className="dx-row"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} style={{ width: 18, height: 18 }} /> Save this run</label>
          <input type="password" autoComplete="off" aria-label="PDF password" placeholder="PDF password, if protected" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: 'auto' }} />
          <button className="dx-btn" disabled={!file} onClick={run}>Check</button>
        </div>
      </Card>
      {r && <>
        {r.previous && <Card><Badge tone="gold">This file was already checked on {day(r.previous.at)} ({r.previous.fileName})</Badge></Card>}
        <Kpis items={[['Rows', r.rows], ['Already recorded', r.recorded], ['New', r.newItems], ['Missing from file', r.missing], ['Amount differs', r.mismatched], ['Repeated in file', r.duplicates], ['New and unmatched', r.newUnmatched]]} />
        <div className="dx-grid">
          <Card title="Match rate"><Ring value={r.rows ? Math.round((100 * r.recorded) / r.rows) : 0} color={PALETTE[3]} size={110} /></Card>
          <Card title="Breakdown"><Donut parts={[{ label: 'Recorded', value: r.recorded, color: PALETTE[3] }, { label: 'New', value: r.newItems, color: PALETTE[1] }, { label: 'Amount differs', value: r.mismatched, color: PALETTE[2] }, { label: 'Missing', value: r.missing, color: PALETTE[4] }]} centre={String(r.rows)} /></Card>
          <Card title="Totals"><Bars rows={[{ label: 'Statement', value: 100, note: kes(r.statementTotal) }, { label: 'System', value: r.statementTotal ? Math.min(100, Math.round((100 * r.systemTotal) / r.statementTotal)) : 0, note: kes(r.systemTotal), color: PALETTE[2] }]} /></Card>
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[['newList', `New (${r.newItems})`], ['missingList', `Missing (${r.missing})`], ['mismatchedList', `Differs (${r.mismatched})`], ['duplicateList', `Repeated (${r.duplicates})`]]} />
        <Card><Table rows={r[tab] as any[]} empty="Nothing to show" cols={lists[tab]} /><p className="mute">Lists show the first 200 items.</p></Card>
      </>}
      <Card title="Previous runs">
        <Table rows={hist.data ?? []} empty="No saved runs" cols={[['Date', (x) => day(x.createdAt)], ['File', (x) => x.fileName], ['Kind', (x) => x.kind], ['Rows', (x) => x.rows], ['New', (x) => x.newItems], ['Missing', (x) => x.missing], ['Differs', (x) => x.mismatched], ['Statement', (x) => kes(x.statementTotal)]]} />
      </Card>
    </div>
  );
}
