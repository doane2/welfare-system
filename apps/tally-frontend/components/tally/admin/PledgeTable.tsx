'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Reveal from '../public/Reveal'
import KpiCard from '../charts/KpiCard'
import PledgeForm from './PledgeForm'
import {
  cancelPledge, errMsg, getLinkablePayments, getPledge, getPledges, linkPledgePayment, reopenPledge, unlinkPledgePayment,
} from '../../../lib/tallyApi'
import { DEPARTMENTS, labelOf } from '../../../lib/tallyConstants'
import { formatDate, formatKsh } from '../../../lib/format'
import { Badge, Card, Modal, btnDanger, btnGhost, inputCls } from '../ui'

const TONE: Record<string, 'green' | 'gold' | 'red' | 'gray'> = { FULFILLED: 'green', PARTIAL: 'gold', OPEN: 'gray', CANCELLED: 'red' }
const LABEL: Record<string, string> = { FULFILLED: 'Fulfilled', PARTIAL: 'Partly paid', OPEN: 'Open', CANCELLED: 'Cancelled' }

export default function PledgeTable({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<any>({ items: [], total: 0, pages: 1, summary: null })
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [editing, setEditing] = useState<any>(null)
  const [linking, setLinking] = useState<any>(null)
  const [viewing, setViewing] = useState<any>(null)

  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1) }, 350); return () => clearTimeout(t) }, [q])

  const load = useCallback(async () => {
    try { const { data } = await getPledges({ page, limit: 15, q: dq || undefined, status: status || undefined }); setData(data); setError('') }
    catch (e) { setError(errMsg(e)) } finally { setLoading(false) }
  }, [page, dq, status])
  useEffect(() => { load() }, [load, refreshKey, tick])

  const refresh = () => setTick((t) => t + 1)
  const act = async (fn: () => Promise<any>) => {
    try { const { data } = await fn(); toast.success(data.message); refresh() } catch (e) { toast.error(errMsg(e)) }
  }
  const s = data.summary

  return (
    <div className="space-y-5">
      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Reveal variant="pop"><KpiCard label="Total pledged" value={formatKsh(s.pledged)} sub={`${s.count} active pledge(s)`} tone="gold" /></Reveal>
          <Reveal variant="pop" delay={70}><KpiCard label="Received against pledges" value={formatKsh(s.received)} tone="green" /></Reveal>
          <Reveal variant="pop" delay={140}><KpiCard label="Still outstanding" value={formatKsh(s.outstanding)} tone="gray" /></Reveal>
          <Reveal variant="pop" delay={210}><KpiCard label="Overdue" value={String(s.overdue)} sub="past their due date" tone="gold" /></Reveal>
        </div>
      )}

      <Card title="Pledge register">
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <input className={`${inputCls} md:col-span-2`} placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={inputCls} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">All statuses</option><option value="OPEN">Open</option><option value="PARTIAL">Partly paid</option>
            <option value="FULFILLED">Fulfilled</option><option value="OVERDUE">Overdue</option><option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="overflow-x-auto">
          <table className="tally-rt w-full min-w-[820px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-gray-500">
              <tr><th className="py-2 pr-3">Pledger</th><th className="pr-3">Department</th><th className="pr-3 text-right">Pledged</th><th className="pr-3">Paid</th><th className="pr-3">Due</th><th className="pr-3">Status</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && <tr><td colSpan={7} className="py-6 text-center text-gray-400">Loading...</td></tr>}
              {!loading && !data.items.length && <tr><td colSpan={7} className="py-8 text-center text-gray-400">No pledges found</td></tr>}
              {data.items.map((p: any) => (
                <tr key={p.id} className={p.status === 'CANCELLED' ? 'bg-gray-50 text-gray-400' : ''}>
                  <td className="py-2.5 pr-3"><div className="font-medium text-gray-900">{p.pledgerName}</div>{p.phone && <div className="text-xs">{p.phone}</div>}</td>
                  <td className="pr-3">{labelOf(DEPARTMENTS, p.department)}</td>
                  <td className="pr-3 text-right font-semibold">{formatKsh(p.amount)}</td>
                  <td className="min-w-[140px] pr-3">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-gradient-to-r from-[#d9a441] to-[#247a58] transition-all duration-700" style={{ width: `${p.percent}%` }} /></div>
                    <div className="mt-1 text-xs">{formatKsh(p.paid)} <span className="text-gray-400">({p.percent}%)</span>{p.excess > 0 && <span className="ml-1 text-emerald-700">+{formatKsh(p.excess)} extra</span>}</div>
                  </td>
                  <td className="whitespace-nowrap pr-3">{p.dueDate ? formatDate(p.dueDate) : '-'}</td>
                  <td className="pr-3"><div className="flex flex-wrap gap-1"><Badge tone={TONE[p.status]}>{LABEL[p.status]}</Badge>{p.overdue && <Badge tone="red">Overdue</Badge>}</div></td>
                  <td className="text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button className={btnGhost} onClick={() => setViewing(p)}>Payments</button>
                      {p.status !== 'CANCELLED' && <button className={btnGhost} onClick={() => setLinking(p)}>Link payment</button>}
                      {p.status !== 'CANCELLED' && <button className={btnGhost} onClick={() => setEditing(p)}>Edit</button>}
                      {p.status !== 'CANCELLED' && <button className={btnDanger} onClick={() => window.confirm(`Cancel ${p.pledgerName}'s pledge?`) && act(() => cancelPledge(p.id))}>Cancel</button>}
                      {p.status === 'CANCELLED' && <button className={btnGhost} onClick={() => act(() => reopenPledge(p.id))}>Reopen</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-xs text-gray-500">Page {data.page || page} of {data.pages}</span>
          <button className={btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </Card>

      {editing && <PledgeForm pledge={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }} />}
      {linking && <LinkModal pledge={linking} onClose={() => setLinking(null)} onDone={() => { setLinking(null); refresh() }} />}
      {viewing && <PaymentsModal pledge={viewing} onClose={() => setViewing(null)} onChanged={refresh} />}
    </div>
  )
}

function LinkModal({ pledge, onClose, onDone }: { pledge: any; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')

  useEffect(() => {
    const t = setTimeout(async () => {
      try { const { data } = await getLinkablePayments(q); setItems(data.items) } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const link = async (id: string) => {
    setBusyId(id)
    try { const { data } = await linkPledgePayment(pledge.id, id); toast.success(data.message); onDone() }
    catch (e) { toast.error(errMsg(e)) } finally { setBusyId('') }
  }

  return (
    <Modal title={`Link a payment to ${pledge.pledgerName}`} onClose={onClose}>
      <p className="mb-3 rounded-lg bg-[#f5f6f8] p-3 text-xs text-gray-600">Pledged {formatKsh(pledge.amount)}, paid {formatKsh(pledge.paid)}. Linking does not change the tally: the payment is already counted.</p>
      <input className={`${inputCls} mb-3`} placeholder="Search code, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-72 space-y-1.5 overflow-y-auto">
        {loading && <p className="text-xs text-gray-400">Loading...</p>}
        {!loading && !items.length && <p className="text-xs text-gray-400">No unlinked payments found.</p>}
        {items.map((o) => (
          <div key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs">
            <span><code>{o.transactionCode}</code> {o.contributorName ? `- ${o.contributorName}` : ''}<br /><span className="text-gray-500">{formatDate(o.transactionDate)} - </span><strong className="text-gray-900">{formatKsh(o.amount)}</strong></span>
            <button className={btnGhost} disabled={busyId === o.id} onClick={() => link(o.id)}>{busyId === o.id ? '...' : 'Link'}</button>
          </div>
        ))}
      </div>
    </Modal>
  )
}

function PaymentsModal({ pledge, onClose, onChanged }: { pledge: any; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<any>(null)
  const load = useCallback(async () => {
    try { const { data } = await getPledge(pledge.id); setD(data) } catch (e) { toast.error(errMsg(e)) }
  }, [pledge.id])
  useEffect(() => { load() }, [load])

  const unlink = async (id: string) => {
    if (!window.confirm('Unlink this payment from the pledge? It will still count toward the tally.')) return
    try { const { data } = await unlinkPledgePayment(pledge.id, id); toast.success(data.message); await load(); onChanged() }
    catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <Modal title={`${pledge.pledgerName}: payments`} onClose={onClose}>
      {!d && <p className="text-sm text-gray-400">Loading...</p>}
      {d && (
        <div className="space-y-3">
          <p className="rounded-lg bg-[#f5f6f8] p-3 text-xs text-gray-600">Pledged {formatKsh(d.pledge.amount)} - paid {formatKsh(d.pledge.paid)} - balance {formatKsh(d.pledge.balance)}</p>
          {!d.payments.length && <p className="text-xs text-gray-400">No payments linked yet.</p>}
          <ul className="space-y-1.5">
            {d.payments.map((x: any) => (
              <li key={x.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs">
                <span><code>{x.transactionCode}</code> {x.status === 'VOIDED' && <Badge tone="red">Voided</Badge>}<br /><span className="text-gray-500">{formatDate(x.transactionDate)} - </span><strong className="text-gray-900">{formatKsh(x.amount)}</strong></span>
                <button className={btnDanger} onClick={() => unlink(x.id)}>Unlink</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}