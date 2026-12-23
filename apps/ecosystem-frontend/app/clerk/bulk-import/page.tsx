'use client';
import { useState } from 'react';
import { call, download } from '../../../lib/api';
import { Badge } from '../../../components/dx/ui';
import { Donut } from '../../../components/dx/charts';
import { Card, Hero, Kpis, PALETTE, Table, readB64, useDo } from '../../../components/rx/kit';

const COLOR: Record<string, string> = { new: PALETTE[3], duplicate: PALETTE[6], invalid: PALETTE[4], imported: PALETTE[1] };
const LABEL: Record<string, string> = { new: 'New', duplicate: 'Duplicate', invalid: 'Invalid', imported: 'Imported' };
const TONE: Record<string, string> = { new: 'ok', imported: 'ok', duplicate: 'mute', invalid: 'bad' };

export default function BulkImport() {
  const act = useDo(() => {});
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [r, setR] = useState<any>(null);
  const [consent, setConsent] = useState(false);
  const pick = async (f?: File) => { if (!f) return; setFile({ name: f.name, data: await readB64(f) }); setR(null); };
  const preview = () => act.run(async () => { setR(await call('/bulk-members', { name: file!.name, data: file!.data })); }, 'Preview ready');
  const commit = () => act.run(async () => { setR(await call('/bulk-members', { name: file!.name, data: file!.data, commit: true, consent })); }, 'Import finished');
  return (
    <div className="dx">
      {act.node}
      <Hero icon="📥" title="Bulk member import" sub="Load an existing register. A phone number, email or full name already in use, or repeated in the file, is skipped as a duplicate.">
        <button className="dx-btn ghost" onClick={() => act.run(() => download('/bulk-members/template', 'members-template.csv'), 'Downloaded')}>Download template</button>
      </Hero>
      <Card title="1. Choose the file">
        <div className="dx-row"><input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => pick(e.target.files?.[0])} style={{ width: 'auto' }} /><button className="dx-btn" disabled={!file} onClick={preview}>Preview</button></div>
      </Card>
      {r && <>
        <Kpis items={[['Rows', r.summary.total], ['New', r.summary.new], ['Duplicates', r.summary.duplicate], ['Invalid', r.summary.invalid], ['Imported', r.summary.imported]]} />
        <div className="dx-grid">
          <Card title="Outcome"><Donut parts={Object.keys(COLOR).map((k) => ({ label: LABEL[k], value: r.summary[k], color: COLOR[k] }))} centre={String(r.summary.total)} /></Card>
          <Card title="2. Import">
            <label className="dx-row"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 18, height: 18 }} /> The church holds these members’ consent to be recorded</label>
            <button className="dx-btn" style={{ marginTop: 10 }} disabled={!consent || r.summary.imported > 0 || r.summary.new === 0} onClick={commit}>Import {r.summary.new} members</button>
            <p className="mute" style={{ marginTop: 8 }}>Duplicates and invalid rows are never imported. Fix them in the file and run the preview again.</p>
          </Card>
        </div>
        <Card title="Rows">
          <Table rows={r.rows as any[]} empty="No rows" cols={[
            ['Row', (x) => x.row], ['Name', (x) => x.name], ['Phone', (x) => x.phone], ['Cell', (x) => x.cell],
            ['Result', (x) => <Badge tone={TONE[x.status] ?? 'plain'}>{LABEL[x.status] ?? x.status}</Badge>],
            ['Note', (x) => x.note]]} />
        </Card>
      </>}
    </div>
  );
}