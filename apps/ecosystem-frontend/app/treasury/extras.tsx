'use client';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { useApi } from '../../components/dx/useApi';
import { day, kes } from '../../components/dx/ui';
import { AreaChart } from '../../components/Charts';

export function Files({ kind, id, canAdd }: { kind: string; id: string; canAdd: boolean }) {
  const [files, setFiles] = useState<any[] | null>(null);
  const [note, setNote] = useState('');
  const load = () => call(`/treasury/docs/${kind}/${id}`).then(setFiles).catch((e) => setNote(e.message));
  const upload = (f?: File) => {
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => call(`/treasury/docs/${kind}/${id}`, { title: f.name, mimeType: f.type, data: String(rd.result).split(',')[1] }).then(load).catch((e) => setNote(e.message));
    rd.readAsDataURL(f);
  };
  return (
    <details onToggle={(e) => e.currentTarget.open && load()}>
      <summary>Documents and payment evidence</summary>
      {files?.map((f) => <button key={f.id} className="dx-btn ghost sm" onClick={() => download(`/treasury/file/${f.id}`, f.title).catch((e) => setNote(e.message))}>{f.title}</button>)}
      {files && !files.length && <p className="mute">Nothing attached yet.</p>}
      {canAdd && <input type="file" aria-label="Attach a file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => upload(e.target.files?.[0])} />}
      <p className="error">{note}</p>
    </details>
  );
}

export function Money({ year, spent, data, act }: { year: number; spent: number[]; data: any; act: (p: string, b: object, ok: string) => Promise<boolean> }) {
  const income = useApi(`/treasury/income?year=${year}`);
  const rows: any[] = income.data ?? [];
  const live = rows.filter((r) => !r.voidedAt);
  const got = live.reduce((t, r) => t + Number(r.amount), 0), paid = spent.reduce((t, n) => t + n, 0) * 1000;
  const months = spent.map((_, m) => live.filter((r) => new Date(r.receivedOn).getUTCMonth() === m).reduce((t, r) => t + Number(r.amount), 0) / 1000);
  const submit = (path: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (await act(path, Object.fromEntries(new FormData(form)), 'Saved')) { form.reset(); income.reload(); }
  };
  return (
    <div className="dx-card">
      <h4>Income and expenditure</h4>
      <p>Income {kes(got)}. Paid out {kes(paid)}. Net {kes(got - paid)}.</p>
      <AreaChart labels={['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']}
        series={[{ name: 'Income (KES thousands)', color: '#1F6F6B', values: months }, { name: 'Paid (KES thousands)', color: '#B23A48', values: spent }]} />
      {data.treasurer && (
        <form className="dx-row" onSubmit={submit('/treasury/income')}>
          <input name="receivedOn" type="date" aria-label="Date received" required />
          <input name="category" placeholder="Category" required />
          <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (KES)" required />
          <select name="method" aria-label="Method"><option>MPESA</option><option>BANK</option><option>CASH</option></select>
          <input name="reference" placeholder="Reference" required />
          <button className="dx-btn">Record income</button>
        </form>
      )}
      <details><summary>Entries ({rows.length})</summary>
        {rows.map((r) => (
          <div className="dx-item" key={r.id}>
            <span>{day(r.receivedOn)} {r.category}, {kes(r.amount)}, {r.reference}{r.voidedAt ? ` (void: ${r.voidReason})` : ''}</span>
            {data.treasurer && !r.voidedAt && <button className="dx-btn ghost sm" onClick={async () => {
              const reason = window.prompt('Reason for voiding');
              if (reason && await act(`/treasury/income/${r.id}/void`, { reason }, 'Voided')) income.reload();
            }}>Void</button>}
          </div>
        ))}
      </details>
      {data.approver && (
        <form className="dx-row" onSubmit={submit('/treasury/board-limit')}>
          <input name="limit" type="number" min="0" defaultValue={data.boardLimit ?? ''} placeholder="Board approval needed above (KES)" />
          <button className="dx-btn ghost">Save Board limit</button>
        </form>
      )}
    </div>
  );
}