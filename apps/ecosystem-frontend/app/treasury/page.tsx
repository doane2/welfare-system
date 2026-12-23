'use client';
import './treasury.css';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { Files, Money } from './extras';
import { useApi } from '../../components/dx/useApi';
import { Badge, Empty, Skel, day, kes, nice, useAsk, useToast } from '../../components/dx/ui';
import { Bars, Columns, Donut, Ring, Timeline } from '../../components/dx/charts';
import { AreaChart } from '../../components/Charts';

const C = { paid: '#1F6F6B', committed: '#14324A', waiting: '#C08A1E', free: '#cfdcdf', over: '#B23A48' };
const PAL = ['#14324A', '#1F6F6B', '#C08A1E', '#B23A48', '#5B8DA6', '#8AAE92', '#94a3b8'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const total = (xs: any[], f: (x: any) => number) => xs.reduce((t, x) => t + f(x), 0);
const amountIn = (reqs: any[], ...s: string[]) => total(reqs.filter((r) => s.includes(r.status)), (r) => Number(r.amount));
const sumItems = (items: any[]) => {
  const reqs = items.flatMap((i) => i.requests);
  const approved = total(items, (i) => Number(i.approvedAmount ?? 0));
  const paid = amountIn(reqs, 'DISBURSED'), committed = amountIn(reqs, 'APPROVED');
  return { requested: total(items, (i) => Number(i.requestedAmount)), approved, paid, committed, waiting: amountIn(reqs, 'SUBMITTED', 'UNDER_REVIEW'), free: approved - paid - committed };
};

function Allocation({ s }: { s: ReturnType<typeof sumItems> }) {
  const waiting = Math.min(s.waiting, Math.max(0, s.free));
  const parts: [string, number, number, string][] = [['Paid', s.paid, s.paid, C.paid], ['Committed', s.committed, s.committed, C.committed],
    ['Awaiting approval', s.waiting, waiting, C.waiting], ['Available', s.free, Math.max(0, s.free - waiting), C.free]];
  return (
    <>
      <div className="ty-bar">{parts.map(([n, , w, c]) => <i key={n} style={{ width: `${s.approved ? (w / s.approved) * 100 : 0}%`, background: c }} />)}</div>
      <div className="ty-key">{parts.map(([n, v, , c]) => <span key={n}><i style={{ background: c }} />{n} {kes(v)}</span>)}</div>
    </>
  );
}

export default function Treasury() {
  const { data, error, reload } = useApi('/treasury');
  const [picked, setYear] = useState<number | null>(null);
  const { push, node: toast } = useToast();
  const { ask, node: askNode } = useAsk();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  if (!data) return <div className="dx ty">{error ? <p className="error">{error}</p> : <><Skel h={120} /><Skel h={260} /></>}</div>;

  const now = new Date();
  const years: number[] = Array.from(new Set<number>(data.budgets.map((b: any) => b.financialYear.year))).sort((a, b) => b - a);
  const year = picked ?? (years.includes(now.getFullYear()) ? now.getFullYear() : years[0] ?? now.getFullYear());
  const budgets = data.budgets.filter((b: any) => b.financialYear.year === year);
  const items = budgets.flatMap((b: any) => b.items);
  const requests = items.flatMap((i: any) => i.requests);
  const all = sumItems(items);
  const elapsed = year < now.getFullYear() ? 1 : year > now.getFullYear() ? 0 : (now.getTime() - new Date(year, 0, 1).getTime()) / 31536e6;
  const monthly = MONTHS.map((_, m) => total(requests.filter((r: any) => r.disbursement && new Date(r.disbursement.paidAt).getMonth() === m), (r) => Number(r.disbursement.amount)) / 1000);

  const act = async (path: string, body: object, ok: string) => {
    try { await call(path, body); push(ok); await reload(); return true; } catch (e) { push((e as Error).message, true); return false; }
  };
  const send = (path: string, extra: object = {}) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (await act(path, { ...Object.fromEntries(new FormData(form)), ...extra }, 'Saved')) form.reset();
  };
  const isBoard = (kind: string, row: any) => data.boardLimit !== null && (kind === 'budget' ? sumItems(row.items).requested : Number(row.amount)) > data.boardLimit;
  const agree = (id: string, max: any) => <input type="number" min="0" max={Number(max)} step="0.01" aria-label="Amount to approve" placeholder={`Approve (up to ${max})`} value={amounts[id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [id]: e.target.value })} />;
  const choices = (kind: string, row: any, mine: boolean) => {
    const s = row.status, edit = ['DRAFT', 'AMENDMENT_REQUESTED'].includes(s), open = ['SUBMITTED', 'UNDER_REVIEW'].includes(s);
    const review = data.treasurer || data.approver || (data.clerk && isBoard(kind, row));
    return [mine && edit && 'submit', mine && (edit || s === 'SUBMITTED') && 'cancel', mine && ['REJECTED', 'CANCELLED'].includes(s) && 'reopen',
      data.treasurer && s === 'SUBMITTED' && (kind !== 'budget' || row.boardApproved) && 'recommend', (isBoard(kind, row) ? data.clerk : data.approver) && s === 'UNDER_REVIEW' && 'approve',
      review && open && 'amend', review && open && 'reject', review && kind === 'request' && s === 'APPROVED' && 'release'].filter(Boolean) as string[];
  };
  const buttons = (kind: string, row: any, mine: boolean) => (
    <div className="dx-row">{choices(kind, row, mine).map((a) => (
      <button key={a} className={`dx-btn sm ${['reject', 'cancel', 'release', 'amend'].includes(a) ? 'ghost' : ''}`} onClick={async () => {
        const comment = ['amend', 'reject', 'cancel', 'release'].includes(a) ? await ask(`${nice(a)}: why?`) : '';
        if (comment === null) return;
        const extra: any = {};
        if (a === 'approve') {
          if (isBoard(kind, row)) {
            const ref = await ask('Church Board resolution reference, e.g. RES-2026-0001');
            if (!ref) return;
            extra.resolution = ref;
          }
          if (kind === 'request') extra.amount = amounts[row.id]; else extra.amounts = amounts;
        }
        act(`/treasury/${kind}/${row.id}/${a}`, { comment, ...extra }, 'Done');
      }}>{nice(a)}</button>
    ))}</div>
  );
  const history = (id: string) => {
    const rows = data.history.filter((h: any) => h.entityId === id);
    return rows.length > 0 && <details><summary>History ({rows.length})</summary>
      <Timeline items={rows.map((h: any) => ({ key: h.id, title: `${nice(h.action)} by ${h.by}`, sub: `${day(h.createdAt)} ${h.comment ?? ''}`, color: C.paid }))} /></details>;
  };
  const queue = [
    ...budgets.map((b: any) => ({ id: b.id, label: `${b.department.name} budget`, status: b.status, todo: choices('budget', b, b.mine).filter((a) => ['submit', 'recommend', 'approve'].includes(a))[0] })),
    ...requests.map((r: any) => ({ id: r.id, label: `${r.reference} ${r.purpose}`, status: r.status, todo: data.treasurer && r.status === 'APPROVED' ? 'pay' : choices('request', r, budgets.some((b: any) => b.mine && b.items.some((i: any) => i.id === r.budgetItemId))).filter((a) => ['submit', 'recommend', 'approve'].includes(a))[0] })),
  ].filter((q) => q.todo);

  const mineDepts = data.departments.filter((d: any) => d.mine);

  return (
    <div className="dx ty">
      <div className="dx-hero">
        <div><h2>Treasury</h2><p>Budgets, requests and payments for {year}.</p></div>
        <div className="dx-row">
          <select className="inline" aria-label="Financial year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{(years.length ? years : [year]).map((y) => <option key={y}>{y}</option>)}</select>
          <button className="dx-btn ghost" onClick={() => download(`/treasury/report.pdf?year=${year}`, `treasury-${year}.pdf`).catch((e) => push(e.message, true))}>Download PDF report</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="dx-kpis">
        <div className="dx-kpi"><div><b>{kes(all.approved)}</b><span>Approved</span></div></div>
        <div className="dx-kpi"><div><b>{kes(all.paid)}</b><span>Paid out</span></div></div>
        <div className="dx-kpi"><div><b>{kes(all.free)}</b><span>Available</span></div></div>
        <div className="dx-kpi"><Ring value={all.approved ? Math.round(((all.paid + all.committed) / all.approved) * 100) : 0} color={C.paid} /><div><span>Budget used</span></div></div>
      </div>

      <div className="dx-card"><h4>Waiting for you ({queue.length})</h4>
        {queue.length ? queue.map((q) => <div className="dx-item" key={q.id}><a href={`#t-${q.id}`}>{q.label}</a><Badge tone="gold">{nice(q.todo as string)}</Badge></div>) : <p className="mute">Nothing to action.</p>}
      </div>

      {budgets.length > 0 && (
        <div className="dx-grid wide">
          <div className="dx-card"><h4>Budget against spending</h4>
            <Columns rows={budgets.map((b: any) => { const s = sumItems(b.items); return { label: b.department.name, values: [s.requested, s.approved, s.paid] }; })} names={['Requested', 'Approved', 'Paid']} colors={[C.waiting, C.committed, C.paid]} fmt={kes} /></div>
          <div className="dx-card"><h4>Approved allocation by department</h4>
            <Donut centre={`${Math.round(all.approved / 1000)}k`} parts={budgets.map((b: any, n: number) => ({ label: b.department.name, value: sumItems(b.items).approved, color: PAL[n % PAL.length] }))} /></div>
          <div className="dx-card"><h4>Payments by month (KES thousands)</h4>
            <AreaChart labels={MONTHS} series={[{ name: 'Paid', color: C.paid, values: monthly }]} /></div>
          <div className="dx-card"><h4>Request stages</h4>
            <Bars rows={['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'DISBURSED', 'REJECTED'].map((s) => { const n = requests.filter((r: any) => r.status === s).length; return { label: s === 'DISBURSED' ? 'Paid' : nice(s), value: requests.length ? (n / requests.length) * 100 : 0, note: String(n), color: C.committed }; })} /></div>
        </div>
      )}

      {(data.treasurer || data.approver || data.clerk) && <Money year={year} spent={monthly} data={data} act={act} />}
      {mineDepts.length > 0 && (
        <form className="dx-card dx-row" onSubmit={send('/treasury/budgets')}>
          <select name="departmentId" aria-label="Department">{mineDepts.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <input name="year" type="number" aria-label="Year" defaultValue={now.getFullYear() + 1} required />
          <button className="dx-btn">Start budget</button>
        </form>
      )}

      {!budgets.length && <div className="dx-card"><Empty title={`No budgets for ${year}`} hint="A department leader starts one above." /></div>}
      {budgets.map((b: any) => {
        const s = sumItems(b.items), edit = b.mine && ['DRAFT', 'AMENDMENT_REQUESTED'].includes(b.status);
        return (
          <div className="dx-card" key={b.id} id={`t-${b.id}`}>
            <div className="dx-row" style={{ justifyContent: 'space-between' }}><h4>{b.department.name}</h4><Badge tone={b.status === 'APPROVED' ? 'ok' : 'info'}>{nice(b.status)}</Badge></div>
            {s.approved ? <Allocation s={s} /> : <p className="mute">Requested {kes(s.requested)}</p>}
            {s.approved > 0 && elapsed > 0 && elapsed < 1 && (s.paid + s.committed) / s.approved > elapsed + 0.2 && <p><Badge tone="bad">Spending is running ahead of the year</Badge></p>}
            {b.status === 'SUBMITTED' && <p><Badge tone={b.boardApproved ? 'ok' : 'gold'}>{b.boardApproved ? 'Approved by the Church Board: ready for the Treasurer' : 'Waiting for the Church Board'}</Badge></p>}
            {buttons('budget', b, b.mine)}
            <Files kind="budget" id={b.id} canAdd={b.mine || data.treasurer} />
            {history(b.id)}
            {b.items.map((i: any) => (
              <div className="ty-line" key={i.id}>
                <b>{i.category}</b>: {i.description}. Requested {kes(i.requestedAmount)}
                {choices('budget', b, b.mine).includes('approve') && agree(i.id, i.requestedAmount)}
                {edit && <button className="dx-btn ghost sm" onClick={() => act(`/treasury/items/${i.id}/remove`, {}, 'Line removed')}>Remove</button>}
                {b.status === 'APPROVED' && <Allocation s={sumItems([i])} />}
                {i.requests.map((r: any) => (
                  <div className="ty-req" key={r.id} id={`t-${r.id}`}>
                    <div className="dx-row" style={{ justifyContent: 'space-between' }}><span>{r.reference}: {r.purpose}, {kes(r.amount)}</span><Badge tone={r.status === 'DISBURSED' ? 'ok' : 'info'}>{r.status === 'DISBURSED' ? 'Paid' : nice(r.status)}</Badge></div>
                    {choices('request', r, b.mine).includes('approve') && agree(r.id, r.amount)}
                    {buttons('request', r, b.mine)}
                    <Files kind="request" id={r.id} canAdd={b.mine || data.treasurer} />
                    {data.treasurer && r.status === 'APPROVED' && (
                      <form className="dx-row" onSubmit={send(`/treasury/requests/${r.id}/disburse`)}>
                        <select name="method" aria-label="Method"><option>MPESA</option><option>BANK</option><option>CASH</option></select>
                        <input name="paymentRef" placeholder="Transaction or voucher number" required />
                        <button className="dx-btn">Record payment</button>
                      </form>
                    )}
                    {history(r.id)}
                  </div>
                ))}
                {b.mine && b.status === 'APPROVED' && (
                  <form className="dx-row" onSubmit={send('/treasury/requests', { budgetItemId: i.id })}>
                    <input name="purpose" placeholder="What is the money for?" required />
                    <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (KES)" required />
                    <button className="dx-btn ghost">Draft request</button>
                  </form>
                )}
              </div>
            ))}
            {edit && (
              <form className="dx-row" onSubmit={send(`/treasury/budgets/${b.id}/items`)}>
                <input name="category" placeholder="Category" required />
                <input name="description" placeholder="Description" required />
                <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (KES)" required />
                <button className="dx-btn ghost">Add line</button>
              </form>
            )}
          </div>
        );
      })}
      {toast}{askNode}
    </div>
  );
}