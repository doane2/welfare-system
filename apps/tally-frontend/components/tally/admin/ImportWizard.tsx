'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Reveal from '../public/Reveal'
import KpiCard from '../charts/KpiCard'
import { commitImport, discardImport, errMsg, getImportBatch, getImportBatches, uploadStatement } from '../../../lib/tallyApi'
import { formatDate, formatDateTime, formatKsh } from '../../../lib/format'
import { Badge, Card, Modal, btnDanger, btnGhost, btnPrimary, inputCls, labelCls } from '../ui'

const STATUS_TONE: Record<string, 'green' | 'gold' | 'red' | 'gray'> = { STAGED: 'gold', COMMITTED: 'green', DISCARDED: 'gray' }
const STATUS_LABEL: Record<string, string> = { STAGED: 'Awaiting review', COMMITTED: 'Imported', DISCARDED: 'Discarded' }
const TABS = [
  { k: 'NEW', label: 'To import' },
  { k: 'DUPLICATE', label: 'Already recorded' },
  { k: 'INVALID', label: 'Needs review' },
  { k: 'IGNORED', label: 'Not for this mission' },
]

export default function ImportWizard() {
  const [openId, setOpenId] = useState<string | null>(null)
  const [batches, setBatches] = useState<any[]>([])
  const loadBatches = useCallback(async () => {
    try { const { data } = await getImportBatches(); setBatches(data.items) } catch { /* history is optional */ }
  }, [])
  useEffect(() => { loadBatches() }, [loadBatches])

  const discard = async (b: any) => {
    if (!window.confirm(`Discard ${b.filename}? Nothing will be added to the tally.`)) return
    try { const { data } = await discardImport(b.id); toast.success(data.message); if (openId === b.id) setOpenId(null); loadBatches() }
    catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div className="space-y-6">
      <Reveal variant="down">
        <h1 className="text-2xl font-bold text-gray-900">Statement import</h1>
        <p className="text-sm text-gray-500">Upload the M-Pesa PayBill statement. Only Panel-26 payments received are picked out, and nothing is added until you approve the review.</p>
      </Reveal>

      <Reveal variant="zoom-in"><UploadCard onStaged={(id) => { setOpenId(id); loadBatches() }} onOpen={setOpenId} /></Reveal>

      {openId && <Review key={openId} id={openId} onClose={() => setOpenId(null)} onChanged={loadBatches} />}

      <Reveal variant="up">
        <Card title="Recent imports">
          {!batches.length ? <p className="py-4 text-center text-sm text-gray-400">No statements uploaded yet.</p> : (
            <div className="overflow-x-auto">
              <table className="tally-rt w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-gray-500">
                  <tr><th className="py-2 pr-3">File</th><th className="pr-3">Uploaded</th><th className="pr-3">Status</th><th className="pr-3">New</th><th className="pr-3">Duplicates</th><th className="pr-3">To review</th><th className="text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3"><div className="font-medium text-gray-900">{b.filename}</div><div className="text-xs text-gray-500">{b.importedByName}</div></td>
                      <td className="whitespace-nowrap pr-3">{formatDateTime(b.createdAt)}</td>
                      <td className="pr-3"><Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge></td>
                      <td className="pr-3">{b.newRows}</td><td className="pr-3">{b.duplicateRows}</td><td className="pr-3">{b.invalidRows}</td>
                      <td className="text-right"><div className="flex justify-end gap-1.5">
                        <button className={btnGhost} onClick={() => setOpenId(b.id)}>Open</button>
                        {b.status === 'STAGED' && <button className={btnDanger} onClick={() => discard(b)}>Discard</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </Reveal>
    </div>
  )
}

function UploadCard({ onStaged, onOpen }: { onStaged: (id: string) => void; onOpen: (id: string) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [existingId, setExistingId] = useState('')
  const [needPw, setNeedPw] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const isPdf = !!file && /\.pdf$/i.test(file.name)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return
    setError(''); setExistingId(''); setBusy(true)
    try {
      const { data } = await uploadStatement(file, password)
      toast.success(data.message)
      setFile(null); setPassword(''); setNeedPw(false)
      if (input.current) input.current.value = ''
      onStaged(data.batchId)
    } catch (err: any) {
      const d = err?.response?.data
      setError(errMsg(err))
      if (d?.code === 'PASSWORD_REQUIRED' || d?.code === 'WRONG_PASSWORD') setNeedPw(true)
      if (d?.code === 'FILE_EXISTS' && d.batchId) setExistingId(d.batchId)
    } finally { setBusy(false) }
  }

  return (
    <Card title="1. Upload the statement">
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-[1.4fr_1fr_auto] md:items-end">
        <div>
          <label className={labelCls}>Statement file (PDF, CSV or Excel)</label>
          <input ref={input} type="file" accept=".pdf,.csv,.xlsx" className={`${inputCls} file:mr-3 file:rounded-md file:border-0 file:bg-[#f5f6f8] file:px-3 file:py-1.5 file:text-xs file:font-semibold`} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </div>
        <div>
          <label className={labelCls}>PDF password {isPdf || needPw ? '(if the PDF is protected)' : '(PDF only)'}</label>
          <input type="password" autoComplete="off" className={`${inputCls} ${needPw ? 'border-amber-500 ring-2 ring-amber-200' : ''}`} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty if none" />
        </div>
        <button className={`${btnPrimary} w-full md:w-auto`} disabled={!file || busy}>{busy ? 'Reading...' : 'Upload and check'}</button>
      </form>
      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error} {existingId && <button type="button" className="ml-1 font-semibold underline" onClick={() => onOpen(existingId)}>Open it</button>}
        </p>
      )}
      <p className="mt-3 text-xs text-gray-500">The password is only used to open the file. It is never saved. Large statements can take a few seconds to read.</p>
    </Card>
  )
}

function Review({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<any>(null)
  const [tab, setTab] = useState('NEW')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<any>(null)

  const load = useCallback(async () => {
    try { const { data } = await getImportBatch(id, { status: tab, page, limit: 50 }); setD(data); setError('') }
    catch (e) { setError(errMsg(e)) }
  }, [id, tab, page])
  useEffect(() => { load() }, [load])

  const commit = async () => {
    setBusy(true)
    try {
      const { data } = await commitImport(id)
      toast.success(data.message); setDone(data); setConfirm(false); onChanged(); await load()
    } catch (e) { toast.error(errMsg(e)); setConfirm(false) } finally { setBusy(false) }
  }
  const discard = async () => {
    if (!window.confirm('Discard this batch? Nothing will be added to the tally.')) return
    try { const { data } = await discardImport(id); toast.success(data.message); onChanged(); onClose() } catch (e) { toast.error(errMsg(e)) }
  }

  if (error && !d) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (!d) return <p className="text-sm text-gray-500">Loading review...</p>

  const { batch, counts, sums, reconciliation: rc } = d
  const staged = batch.status === 'STAGED'
  const matched = counts.NEW + counts.DUPLICATE

  return (
    <Reveal variant="up">
      <div className="space-y-5">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">2. Review</p>
              <h2 className="text-lg font-bold text-gray-900">{batch.filename}</h2>
              <p className="text-xs text-gray-500">{batch.totalRows} transaction(s) read - uploaded {formatDateTime(batch.createdAt)} by {batch.importedByName || '-'}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={STATUS_TONE[batch.status]}>{STATUS_LABEL[batch.status]}</Badge>
              {staged && <button className={btnDanger} onClick={discard}>Discard</button>}
              <button className={btnGhost} onClick={onClose}>Close</button>
            </div>
          </div>
        </Card>

        {done && (
          <div className="tally-fade-zoom rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
            <p className="font-bold">Import complete: {done.created} payment(s), {formatKsh(done.total)}.</p>
            {done.skipped > 0 && <p className="mt-1">{done.skipped} were already recorded by someone else and were skipped.</p>}
            <p className="mt-2">These payments have no department yet. <Link href="/admin/departments" className="font-semibold underline">Assign departments</Link> or <Link href="/admin" className="font-semibold underline">open the dashboard</Link>.</p>
          </div>
        )}

        {matched === 0 && counts.INVALID === 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No Panel-26 payments were found in this statement. Check that it is the right file, or see the &quot;Not for this mission&quot; tab.</p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Reveal variant="pop"><KpiCard label="Statement total (Panel-26)" value={formatKsh(sums.NEW + sums.DUPLICATE)} sub={`${matched} payment(s) matched`} tone="gray" /></Reveal>
          <Reveal variant="pop" delay={70}><KpiCard label={batch.status === 'COMMITTED' ? 'Imported' : 'About to import'} value={formatKsh(sums.NEW)} sub={`${counts.NEW} new payment(s)`} tone="green" /></Reveal>
          <Reveal variant="pop" delay={140}><KpiCard label="Already recorded" value={formatKsh(sums.DUPLICATE)} sub={`${counts.DUPLICATE} payment(s)`} tone="gold" /></Reveal>
          <Reveal variant="pop" delay={210}><KpiCard label="Needs review" value={String(counts.INVALID)} sub="never imported automatically" tone="gold" /></Reveal>
        </div>

        {rc && (
          <Card title="Reconciliation">
            <p className="mb-3 text-xs text-gray-500">Statement period {formatDate(rc.from)} to {formatDate(rc.to)}</p>
            <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              <div><p className="text-xs text-gray-500">Statement Panel-26 credits</p><p className="font-bold">{formatKsh(rc.statementTotal)}</p></div>
              <div><p className="text-xs text-gray-500">Register, same period</p><p className="font-bold">{formatKsh(rc.registerTotal)}</p></div>
              <div><p className="text-xs text-gray-500">{batch.status === 'COMMITTED' ? 'Register total' : 'Register after this import'}</p><p className="font-bold">{formatKsh(rc.expectedAfter)}</p></div>
              <div>
                <p className="text-xs text-gray-500">Difference</p>
                <p className={`font-bold ${Math.abs(rc.gap) < 0.5 ? 'text-emerald-700' : 'text-red-600'}`}>{Math.abs(rc.gap) < 0.5 ? 'None - it balances' : formatKsh(rc.gap)}</p>
              </div>
            </div>
            {Math.abs(rc.gap) >= 0.5 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">A difference means money is on one side only. Check the &quot;Needs review&quot; tab, any voided duplicates, and the list below.</p>}
            {rc.missingCount > 0 && (
              <div className="mt-3">
                <p className="mb-1 text-xs font-semibold text-gray-700">{rc.missingCount} register payment(s) not found on this statement{rc.missingCount > rc.missing.length ? ` (showing ${rc.missing.length})` : ''}:</p>
                <ul className="space-y-1 text-xs text-gray-600">
                  {rc.missing.map((m: any) => <li key={m.transactionCode}><code>{m.transactionCode}</code> - {formatKsh(m.amount)} - {formatDate(m.transactionDate)} {m.contributorName ? `- ${m.contributorName}` : ''}</li>)}
                </ul>
              </div>
            )}
          </Card>
        )}

        <Card>
          <div className="mb-4 flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button key={t.k} onClick={() => { setTab(t.k); setPage(1) }} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${tab === t.k ? 'bg-[#247a58] text-white' : 'bg-[#f5f6f8] text-gray-600 hover:bg-gray-200'}`}>
                {t.label} ({counts[t.k]})
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="tally-rt w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-gray-500">
                <tr><th className="py-2 pr-3">#</th><th className="pr-3">Paid on</th><th className="pr-3">M-Pesa code</th><th className="pr-3">Details</th><th className="pr-3 text-right">Amount</th><th className="pr-3">Reference</th><th>Note</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!d.rows.length && <tr><td colSpan={7} className="py-8 text-center text-gray-400">Nothing in this tab</td></tr>}
                {d.rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 text-xs text-gray-400">{r.rowNumber}</td>
                    <td className="whitespace-nowrap pr-3">{r.transactionDate ? formatDateTime(r.transactionDate) : '-'}</td>
                    <td className="pr-3"><code className="text-xs">{r.transactionCode}</code></td>
                    <td className="max-w-[260px] truncate pr-3 text-xs text-gray-600" title={r.payerDetails || ''}>{r.payerDetails || '-'}</td>
                    <td className="pr-3 text-right font-semibold">{r.amount === null ? '-' : formatKsh(r.amount)}</td>
                    <td className="pr-3 text-xs">{r.reference || '-'}</td>
                    <td className="text-xs text-gray-500">{r.reason || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span className="text-xs text-gray-500">Page {d.page} of {d.pages}</span>
            <button className={btnGhost} disabled={page >= d.pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </Card>

        {staged && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9a441] bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-700">3. When the figures match your statement, approve the import.</p>
            <button className={`${btnPrimary} w-full sm:w-auto`} disabled={!counts.NEW} onClick={() => setConfirm(true)}>Import {counts.NEW} payment(s) - {formatKsh(sums.NEW)}</button>
          </div>
        )}
      </div>

      {confirm && (
        <Modal title="Import these payments?" onClose={() => !busy && setConfirm(false)}>
          <div className="space-y-4 text-sm text-gray-700">
            <p>You are about to add <strong>{counts.NEW}</strong> payment(s) totalling <strong>{formatKsh(sums.NEW)}</strong> to the tally.</p>
            <p className="rounded-lg bg-[#f5f6f8] p-3 text-xs">Statement total {formatKsh(sums.NEW + sums.DUPLICATE)} = {formatKsh(sums.NEW)} new + {formatKsh(sums.DUPLICATE)} already recorded. The public page updates within seconds.</p>
            {counts.INVALID > 0 && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{counts.INVALID} row(s) in &quot;Needs review&quot; will NOT be imported.</p>}
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setConfirm(false)} disabled={busy}>Cancel</button>
              <button className={btnPrimary} onClick={commit} disabled={busy}>{busy ? 'Importing...' : 'Yes, import'}</button>
            </div>
          </div>
        </Modal>
      )}
    </Reveal>
  )
}