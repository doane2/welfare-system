'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { getVerificationRequests, matchVerification, rejectVerification, reopenVerification, createContribution, autoMatchVerification, bulkRejectVerification, errMsg } from '../../../lib/tallyApi'
import { CATEGORIES, DEPARTMENTS, labelOf } from '../../../lib/tallyConstants'
import { formatKsh, formatDateTime } from '../../../lib/format'
import { Card, Badge, Modal, btnPrimary, btnGhost, btnDanger, inputCls, labelCls } from '../../../components/tally/ui'

const TABS = [{ v: 'PENDING', label: 'Pending' }, { v: 'MATCHED', label: 'Matched' }, { v: 'REJECTED', label: 'Rejected' }]
const ALL_LABELS = [...DEPARTMENTS, ...CATEGORIES]

function RecordModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [department, setDepartment] = useState(DEPARTMENTS.some((d) => d.value === item.category) ? item.category : 'UNALLOCATED')
  const [category, setCategory] = useState(CATEGORIES.some((c) => c.value === item.category) ? item.category : 'GENERAL')
  const [name, setName] = useState(item.contributorName || '')
  const [phone, setPhone] = useState(item.contact && !String(item.contact).includes('@') ? item.contact : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const { data } = await createContribution({
        transactionCode: item.transactionCode, amount: String(item.amount), category, department,
        contributorName: name, contributorPhone: phone, notes: 'Recorded from a public payment claim',
      })
      try { await matchVerification(item.id, { acceptAmountMismatch: true }) } catch { /* can be matched manually afterwards */ }
      toast.success(data.message); onDone()
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Modal title="Record this payment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg bg-[#f5f6f8] p-3 text-sm">
          <div><span className="text-gray-500">Code:</span> <code className="font-semibold">{item.transactionCode}</code></div>
          <div><span className="text-gray-500">Amount:</span> <span className="font-semibold">{formatKsh(item.amount)}</span></div>
        </div>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Only record this after you have seen the payment on the M-Pesa statement. Recording adds the amount to the official tally.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={labelCls}>Category</label>
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
          <div><label className={labelCls}>Department</label>
            <select className={inputCls} value={department} onChange={(e) => setDepartment(e.target.value)}>{DEPARTMENTS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
          <div><label className={labelCls}>Contributor name</label><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className={labelCls}>Phone</label><input className={inputCls} placeholder="+2547XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy}>{busy ? 'Recording...' : 'Record and match'}</button>
        </div>
      </form>
    </Modal>
  )
}

function RejectModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { const { data } = await rejectVerification(item.id, reason); toast.success(data.message); onDone() }
    catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  return (
    <Modal title="Reject submission" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">Code <code className="font-semibold">{item.transactionCode}</code>, {formatKsh(item.amount)}. Nothing in the tally changes.</p>
        <div><label className={labelCls}>Reason (required)</label>
          <textarea className={inputCls} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Code not found on the statement" /></div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy || reason.trim().length < 3}>{busy ? 'Rejecting...' : 'Reject'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function VerificationPage() {
  const [tab, setTab] = useState('PENDING')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [pending, setPending] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [recordFor, setRecordFor] = useState<any>(null)
  const [rejectFor, setRejectFor] = useState<any>(null)
  const [busyId, setBusyId] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await getVerificationRequests({ status: tab, q: q || undefined, page })
      setItems(data.items); setPending(data.pendingCount); setPages(data.pages)
    } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }, [tab, q, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const match = async (r: any) => {
    const differs = r.recorded && !r.recorded.amountMatches
    if (differs && !window.confirm(`The register shows ${formatKsh(r.recorded.amount)} but the contributor submitted ${formatKsh(r.amount)}. Match anyway?`)) return
    setBusyId(r.id)
    try { const { data } = await matchVerification(r.id, { acceptAmountMismatch: !!differs }); toast.success(data.message); await load() }
    catch (e) { toast.error(errMsg(e)) } finally { setBusyId('') }
  }
  const reopen = async (r: any) => {
    setBusyId(r.id)
    try { await reopenVerification(r.id); toast.success('Submission reopened.'); await load() }
    catch (e) { toast.error(errMsg(e)) } finally { setBusyId('') }
  }

  const autoMatch = async () => {
    setBulkBusy(true)
    try { const { data } = await autoMatchVerification(); toast.success(data.message); await load() }
    catch (e) { toast.error(errMsg(e)) } finally { setBulkBusy(false) }
  }
  const clearStale = async () => {
    if (!window.confirm('Reject every pending submission that is at least 7 days old and whose code is NOT in the register? Submissions already in the register are kept.')) return
    setBulkBusy(true)
    try { const { data } = await bulkRejectVerification({ reason: 'Not found in the register after 7 days', olderThanDays: 7 }); toast.success(data.message); await load() }
    catch (e) { toast.error(errMsg(e)) } finally { setBulkBusy(false) }
  }

  const registerBadge = (r: any) => {
    const rec = r.recorded
    if (!rec) return <Badge tone="gray">Not in register yet</Badge>
    if (rec.status === 'VOIDED') return <Badge tone="red">In register but voided</Badge>
    if (rec.amountMatches) return <Badge tone="green">In register, amount matches</Badge>
    return <Badge tone="gold">In register, amount differs ({formatKsh(rec.amount)})</Badge>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Payment claims</h1>
        <p className="text-sm text-gray-500">Payment details submitted by contributors on the public page. A claim never adds money to the tally. Match it to the verified entry in the register, or record the payment first if it is not there yet. {pending > 0 ? `${pending} pending.` : ''}</p>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <button key={t.v} onClick={() => { setTab(t.v); setPage(1) }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === t.v ? 'bg-[#247a58] text-white' : 'bg-[#f5f6f8] text-gray-600 hover:bg-gray-200'}`}>{t.label}</button>
          ))}
          {tab === 'PENDING' && (
            <>
              <button className={btnGhost} disabled={bulkBusy} onClick={autoMatch} title="Match every pending claim whose code and amount agree with the register">{bulkBusy ? 'Working...' : 'Auto-match all'}</button>
              <button className={btnGhost} disabled={bulkBusy} onClick={clearStale} title="Reject old claims that never appeared in the register">Clear stale (7+ days)</button>
            </>
          )}
          <input className={`${inputCls} sm:ml-auto sm:max-w-xs`} placeholder="Search code, name or contact" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        </div>

        {loading ? <p className="text-sm text-gray-500">Loading...</p> : !items.length ? <p className="text-sm text-gray-500">Nothing here.</p> : (
          <ul className="space-y-3">
            {items.map((r) => (
              <li key={r.id} className="break-words rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold text-[#247a58]">{formatKsh(r.amount)} <code className="ml-2 rounded bg-[#f5f6f8] px-2 py-0.5 text-sm font-semibold text-gray-800">{r.transactionCode}</code></p>
                    <p className="mt-1 text-xs text-gray-500">
                      {r.contributorName || 'Name not given'}{r.contact ? ` · ${r.contact}` : ''}{r.category ? ` · ${labelOf(ALL_LABELS, r.category)}` : ''} · {formatDateTime(r.createdAt)}
                    </p>
                    {r.status === 'REJECTED' && r.rejectReason && <p className="mt-1 text-xs text-red-700">Rejected: {r.rejectReason}</p>}
                  </div>
                  <div className="flex flex-col items-start gap-1 sm:items-end">{r.status === 'MATCHED' ? <Badge tone="green">Matched</Badge> : registerBadge(r)}</div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === 'PENDING' && r.recorded && r.recorded.status !== 'VOIDED' && (
                    <button className={btnPrimary} disabled={busyId === r.id} onClick={() => match(r)}>{busyId === r.id ? 'Matching...' : 'Match to register'}</button>
                  )}
                  {r.status === 'PENDING' && !r.recorded && <button className={btnPrimary} onClick={() => setRecordFor(r)}>Record payment</button>}
                  {r.status === 'PENDING' && <button className={btnDanger} onClick={() => setRejectFor(r)}>Reject</button>}
                  {r.status === 'REJECTED' && <button className={btnGhost} disabled={busyId === r.id} onClick={() => reopen(r)}>Reopen</button>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-xs">
            <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span className="text-gray-500">Page {page} of {pages}</span>
            <button className={btnGhost} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        )}
      </Card>

      {recordFor && <RecordModal item={recordFor} onClose={() => setRecordFor(null)} onDone={() => { setRecordFor(null); load() }} />}
      {rejectFor && <RejectModal item={rejectFor} onClose={() => setRejectFor(null)} onDone={() => { setRejectFor(null); load() }} />}
    </div>
  )
}