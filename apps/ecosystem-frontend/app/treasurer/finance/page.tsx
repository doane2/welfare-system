'use client';
import '../../../components/giving.css';
import { useCallback, useEffect, useState } from 'react';
import { call, download } from '../../../lib/api';
import { Card, Empty, Kpi, fmtDay } from '../../../components/ui';
import LiveTick from '../../../components/LiveTick';

const kes = (n: any) => `KES ${Number(n || 0).toLocaleString()}`;
const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const TABS: [string, string][] = [['summary', 'Funds'], ['cell-giving', 'Prayer cell giving'], ['church-giving', 'Church giving'], ['expenses', 'Expenses']];

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (!rows.length) return <Empty>Nothing in this period.</Empty>;
  return (
    <div className="gv-scroll"><table className="gv-table">
      <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export default function Books() {
  const [tab, setTab] = useState('summary');
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [state, setState] = useState<{ tab: string; d: any }>({ tab: '', d: null });
  const [accounts, setAccounts] = useState<any[]>([]);
  const [category, setCategory] = useState('SALARY');
  const [error, setError] = useState('');
  const range = `from=${from}&to=${to}`;
  const load = useCallback(async () => {
    try {
      const d = await call(`/books/${tab}?${range}`);
      setState({ tab, d });
      if (tab === 'summary') setAccounts(d.accounts);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, [tab, range]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { call('/books/summary').then((s) => setAccounts(s.accounts)).catch(() => {}); }, []);
  const d = state.tab === tab ? state.d : null;

  const act = async (path: string, body: object) => {
    try { await call(path, body); setError(''); await load(); return true; } catch (e) { setError((e as Error).message); return false; }
  };
  const ask = (path: string) => { const reason = prompt('Reason'); if (reason) act(path, { reason }); };
  const get = (path: string, name: string) => download(path, name).catch((e) => setError(e.message));
  const send = (path: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (await act(path, Object.fromEntries(new FormData(form)))) form.reset();
  };
  const attach = (id: string, file?: File) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => act(`/books/expenses/${id}/proof`, { title: file.name, mimeType: file.type, data: String(r.result).split(',')[1] });
    r.readAsDataURL(file);
  };
  const btn = (label: string, run: () => void, ghost = true) => <button type="button" className={`gx-btn sm ${ghost ? 'ghost' : ''}`} onClick={run}>{label}</button>;
  const pdfName: Record<string, string> = { summary: 'fund-summary', 'cell-giving': 'prayer-cell-giving', 'church-giving': 'church-giving', expenses: 'expenditure-report' };

  return (
    <div className="rd">
      <LiveTick load={load} ms={15000} />
      <div className="gx-hero"><h2>Church books</h2><p>Fund balances, giving and every shilling paid out.</p></div>
      <div className="gv-switch">{TABS.map(([k, l]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="gv-form">
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className="gv-go" onClick={() => get(`/books/${tab}.pdf?${range}`, `${pdfName[tab]}.pdf`)}>Download PDF</button>
      </div>
      {error && <p className="gv-msg bad" role="alert">{error}</p>}
      {!d && !error && <Empty>Loading...</Empty>}

      {d && tab === 'summary' && (
        <>
          <div className="gx-kpis">
            <Kpi title="Church funds received" value={kes(d.received)} color="#2f9e6f" />
            <Kpi title="Spent" value={kes(d.spent)} color="#B23A48" />
            <Kpi title="Balance" value={kes(d.balance)} color="#14324A" />
            <Kpi title="Prayer cell giving" value={kes(d.cellGiving)} color="#c99a2e" />
          </div>
          <p className="gv-note">Waiting: {d.pendingGifts} church gifts, {d.pendingCell} cell entries, {d.pendingExpenses} expenses. Cell leaders confirm cell entries. <a href="/treasurer/harambees">View harambee reports</a></p>
          <Card title="Funds">
            <Table head={['Fund', 'Received', 'Spent', 'Balance']} rows={d.funds.map((f: any) => [f.label, kes(f.received), kes(f.spent), <b key="b" style={{ color: f.balance < 0 ? '#B23A48' : undefined }}>{kes(f.balance)}</b>])} />
          </Card>
          <Card title="Add a church fund">
            <form className="gv-form" onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (await act('/pay/church-accounts', { accounts: [...accounts, Object.fromEntries(new FormData(form))] })) form.reset();
            }}>
              <label>Name<input name="label" placeholder="e.g. Building fund" required /></label>
              <label>Paybill account name<input name="account" placeholder="e.g. BUILDING" maxLength={12} required /></label>
              <button className="gv-go">Add fund</button>
            </form>
          </Card>
          <Card title="Close the books">
            <p className="gv-note">{d.closedTo ? `Closed up to ${d.closedTo}.` : 'Nothing is closed yet.'} Money records dated on or before this day cannot be changed. Church Administrator only.</p>
            <form className="gv-form" onSubmit={send('/books/close')}><label>Close up to<input type="date" name="to" max={today()} /></label><button className="gv-go">Save</button></form>
          </Card>
        </>
      )}

      {d && tab === 'cell-giving' && (
        <Card title={`${d.count} entries, ${kes(d.total)}`}>
          <Table head={['Date', 'Receipt', 'Name', 'Cell', 'For', 'Reference', 'Amount']} rows={d.rows.map((r: any) => [fmtDay(r.date), r.receiptNo, r.name, r.cell, r.purpose, r.code, kes(r.amount)])} />
        </Card>
      )}

      {d && tab === 'church-giving' && (
        <>
          <Card title={`Awaiting confirmation (${d.pending.length})`}>
            <p className="gv-note">Check each reference against the M-Pesa or bank statement first.</p>
            <Table head={['Date', 'Name', 'Fund', 'Reference', 'Amount', '']} rows={d.pending.map((r: any) => [fmtDay(r.date), r.name, r.fund, `${r.method} ${r.code}`, kes(r.amount),
              r.mine ? 'Needs another officer' : <span key="a">{btn('Confirm', () => act(`/books/church-giving/${r.id}/confirm`, {}), false)} {btn('Reject', () => ask(`/books/church-giving/${r.id}/reject`))}</span>])} />
          </Card>
          <Card title={`${d.count} confirmed, ${kes(d.total)}`}>
            <Table head={['Date', 'Receipt', 'Name', 'Fund', 'Reference', 'Amount', '']} rows={d.rows.map((r: any) => [fmtDay(r.date), r.receiptNo, r.name, r.fund, r.code, kes(r.amount),
              <span key="p">{btn('Receipt', () => get(`/books/church-giving/${r.id}/receipt.pdf`, `${r.receiptNo}.pdf`))}</span>])} />
          </Card>
        </>
      )}

      {d && tab === 'expenses' && (
        <>
          {d.canRecord && (
            <Card title="Record a payment">
              <form className="gv-form" onSubmit={send('/books/expenses')}>
                <label>Category<select name="category" value={category} onChange={(e) => setCategory(e.target.value)}>{d.categories.map((c: string) => <option key={c} value={c}>{nice(c)}</option>)}</select></label>
                <label>Paid from<select name="fund"><option value="GENERAL">General</option>{accounts.map((a) => <option key={a.account} value={a.account}>{a.label}</option>)}</select></label>
                <label>Paid to<input name="payee" list="payees" required /><datalist id="payees">{d.payees.map((p: string) => <option key={p} value={p} />)}</datalist></label>
                <label>Payee phone<input name="payeePhone" inputMode="tel" /></label>
                <label>Purpose<input name="purpose" placeholder="e.g. December salary, roof repair" required /></label>
                <label>{category === 'SALARY' ? 'Gross pay (KES)' : 'Amount (KES)'}<input name="amount" type="number" min="1" step="0.01" required /></label>
                {category === 'SALARY' && ['paye:PAYE', 'shif:SHIF', 'nssf:NSSF', 'housing:Housing levy'].map((x) => { const [n, l] = x.split(':'); return <label key={n}>{l}<input name={n} type="number" min="0" step="0.01" defaultValue="0" /></label>; })}
                <label>Method<select name="method"><option value="MPESA">M-Pesa</option><option value="BANK">Bank</option><option value="CASH">Cash</option></select></label>
                <label>Reference or cash voucher no.<input name="reference" required /></label>
                <label>Date paid<input name="paidOn" type="date" max={today()} defaultValue={today()} required /></label>
                <button className="gv-go">Save for approval</button>
              </form>
            </Card>
          )}
          <Card title={`Payments, approved total ${kes(d.total)}`}>
            <Table head={['Date', 'Voucher', 'Paid to', 'Purpose', 'Fund', 'Amount', 'Status', '']} rows={d.rows.map((r: any) => [
              fmtDay(r.paidOn), r.voucherNo, r.payee, `${nice(r.category)}: ${r.purpose}`, r.fundName,
              <span key="m">{kes(r.amount)}{r.category === 'SALARY' && <><br /><small>Net {kes(r.net)}</small></>}</span>,
              r.status === 'VOIDED' ? `Void: ${r.voidReason}` : nice(r.status),
              <span key="a">
                {r.status === 'PENDING' && !r.mine && btn('Approve', () => act(`/books/expenses/${r.id}/approve`, {}), false)}{' '}
                {btn('Voucher', () => get(`/books/expenses/${r.id}/voucher.pdf`, `${r.voucherNo}.pdf`))}{' '}
                {r.status !== 'VOIDED' && btn('Void', () => ask(`/books/expenses/${r.id}/void`))}
                {r.proofs.map((p: any) => <span key={p.id}> {btn(p.title, () => get(`/books/proof/${p.id}`, p.title))}</span>)}
                {d.canRecord && <input type="file" aria-label="Attach proof" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => attach(r.id, e.target.files?.[0])} />}
              </span>,
            ])} />
          </Card>
        </>
      )}
    </div>
  );
}
