'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { getContributions, updateContribution, restoreContribution, errMsg } from '../../../lib/tallyApi'
import { CATEGORIES, DEPARTMENTS, labelOf } from '../../../lib/tallyConstants'
import { formatKsh, formatDate, formatDateTime } from '../../../lib/format'
import { Badge, Card, Modal, btnGhost, btnPrimary, inputCls, labelCls } from '../ui'
import VoidModal from './VoidModal'

export default function ContributionTable({ refreshKey, isPrimary }: { refreshKey: number; isPrimary: boolean }) {
  const [data, setData] = useState<any>({ items: [], total: 0, pages: 1, filteredTotal: 0 })
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [status, setStatus] = useState('')
  const [department, setDepartment] = useState('')
  const [category, setCategory] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [editing, setEditing] = useState<any>(null)
  const [voiding, setVoiding] = useState<any>(null)

  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1) }, 350); return () => clearTimeout(t) }, [q])

  const load = useCallback(async () => {
    try {
      const { data } = await getContributions({ page, limit: 20, q: dq || undefined, status: status || undefined, department: department || undefined, category: category || undefined, from: from || undefined, to: to || undefined })
      setData(data); setError('')
    } catch (e) { setError(errMsg(e)) } finally { setLoading(false) }
  }, [page, dq, status, department, category, from, to])

  useEffect(() => { load() }, [load, refreshKey, tick])

  const restore = async (c: any) => {
    if (!window.confirm(`Restore ${c.transactionCode} (${formatKsh(c.amount)}) and count it again?`)) return
    try { const { data } = await restoreContribution(c.id); toast.success(data.message); setTick((t) => t + 1) }
    catch (e) { toast.error(errMsg(e)) }
  }

  const filtersActive = !!(dq || status || department || category || from || to)
  const clear = () => { setQ(''); setStatus(''); setDepartment(''); setCategory(''); setFrom(''); setTo(''); setPage(1) }

  return (
    <Card title="Contribution register">
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <input className={`${inputCls} col-span-2`} placeholder="Search code, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inputCls} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">All statuses</option><option value="VERIFIED">Counted</option><option value="VOIDED">Voided</option>
        </select>
        <select className={inputCls} value={department} onChange={(e) => { setDepartment(e.target.value); setPage(1) }}>
          <option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
        <select className={inputCls} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}>
          <option value="">All categories</option>{CATEGORIES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
        <div className="col-span-2 flex items-center gap-2 md:col-span-3 lg:col-span-2">
          <input className={inputCls} type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} aria-label="From date" />
          <span className="text-xs text-gray-400">to</span>
          <input className={inputCls} type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} aria-label="To date" />
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-gray-600">{data.total} record(s){filtersActive ? ' match' : ''} - counted total <strong className="text-[#247a58]">{formatKsh(data.filteredTotal)}</strong></span>
        {filtersActive && <button className={btnGhost} onClick={clear}>Clear filters</button>}
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto">
        <table className="tally-rt w-full min-w-[860px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="py-2 pr-3">Paid on</th><th className="pr-3">M-Pesa code</th><th className="pr-3">Contributor</th><th className="pr-3">Category</th><th className="pr-3">Department</th><th className="pr-3 text-right">Amount</th><th className="pr-3">Status</th><th className="text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && <tr><td colSpan={8} className="py-6 text-center text-gray-400">Loading...</td></tr>}
            {!loading && !data.items.length && <tr><td colSpan={8} className="py-8 text-center text-gray-400">No contributions found</td></tr>}
            {data.items.map((c: any) => {
              const voided = c.status === 'VOIDED'
              return (
                <tr key={c.id} className={voided ? 'bg-gray-50 text-gray-400' : ''}>
                  <td className="whitespace-nowrap py-2.5 pr-3" title={`Recorded ${formatDateTime(c.recordedAt)} by ${c.recordedByName || '-'}`}>{formatDate(c.transactionDate)}</td>
                  <td className="pr-3"><code className="text-xs">{c.transactionCode}</code></td>
                  <td className="pr-3">
                    <div className={voided ? 'line-through' : 'text-gray-900'}>{c.contributorName || <span className="text-gray-400">Not given</span>}{c.isAnonymous && <span className="ml-1 text-[10px] text-amber-700">(anonymous)</span>}</div>
                    {c.contributorPhone && <div className="text-xs">{c.contributorPhone}</div>}
                  </td>
                  <td className="pr-3">{labelOf(CATEGORIES, c.category)}</td>
                  <td className="pr-3">{labelOf(DEPARTMENTS, c.department)}</td>
                  <td className={`pr-3 text-right font-semibold ${voided ? 'line-through' : 'text-gray-900'}`}>{formatKsh(c.amount)}</td>
                  <td className="pr-3">{voided ? <span title={`${c.voidReason || ''} - ${c.voidedByName || ''}`}><Badge tone="red">Voided</Badge></span> : <Badge tone="green">Counted</Badge>}</td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {!voided && <button className={btnGhost} onClick={() => setEditing(c)}>Edit</button>}
                      {!voided && <button className={btnGhost} onClick={() => setVoiding(c)}>Void</button>}
                      {voided && isPrimary && <button className={btnGhost} onClick={() => restore(c)}>Restore</button>}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span className="text-xs text-gray-500">Page {data.page || page} of {data.pages}</span>
        <button className={btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>

      {editing && <EditModal item={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); setTick((t) => t + 1) }} />}
      {voiding && <VoidModal item={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); setTick((t) => t + 1) }} />}
    </Card>
  )
}

function EditModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    contributorName: item.contributorName || '', contributorPhone: item.contributorPhone || '', department: item.department,
    category: item.category, isAnonymous: !!item.isAnonymous, notes: item.notes || '',
  })
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { const { data } = await updateContribution(item.id, f); toast.success(data.message); onDone() }
    catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Modal title="Edit contribution details" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <p className="rounded-lg bg-[#f5f6f8] p-3 text-xs text-gray-600">
          <code className="font-semibold">{item.transactionCode}</code> - {formatKsh(item.amount)}. The code and amount cannot be changed: void this entry and record it again if either is wrong.
        </p>
        <div><label className={labelCls}>Contributor name</label><input className={inputCls} value={f.contributorName} onChange={(e) => setF({ ...f, contributorName: e.target.value })} /></div>
        <div><label className={labelCls}>Phone</label><input className={inputCls} value={f.contributorPhone} onChange={(e) => setF({ ...f, contributorPhone: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Department</label>
            <select className={inputCls} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>{DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></div>
          <div><label className={labelCls}>Category</label>
            <select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></div>
        </div>
        <div><label className={labelCls}>Notes</label><input className={inputCls} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={f.isAnonymous} onChange={(e) => setF({ ...f, isAnonymous: e.target.checked })} /> Prefers to stay anonymous</label>
        <button className={`${btnPrimary} w-full`} disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button>
      </form>
    </Modal>
  )
}