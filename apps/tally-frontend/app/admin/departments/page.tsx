'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Reveal from '../../../components/tally/public/Reveal'
import CountUp from '../../../components/tally/public/CountUp'
import GlowProgressBar from '../../../components/tally/charts/GlowProgressBar'
import KpiCard from '../../../components/tally/charts/KpiCard'
import { Badge, Card, btnGhost, btnPrimary, inputCls } from '../../../components/tally/ui'
import { assignDepartment, errMsg, getDepartmentSummary, getUnallocated } from '../../../lib/tallyApi'
import { CATEGORIES, DEPARTMENTS, labelOf } from '../../../lib/tallyConstants'
import { formatDate, formatKsh } from '../../../lib/format'

const ASSIGNABLE = DEPARTMENTS.filter((d) => d.value !== 'UNALLOCATED')

export default function DepartmentsPage() {
  const [sum, setSum] = useState<any>(null)
  const [list, setList] = useState<any>({ items: [], total: 0, page: 1, pages: 1 })
  const [page, setPage] = useState(1)
  const [sel, setSel] = useState<string[]>([])
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([getDepartmentSummary(), getUnallocated({ page, limit: 25 })])
      if (!l.data.items.length && page > 1) { setPage(page - 1); return }
      setSum(s.data); setList(l.data); setError('')
      setSel((cur) => cur.filter((id) => l.data.items.some((i: any) => i.id === id)))
    } catch (e) { setError(errMsg(e)) }
  }, [page])
  useEffect(() => { load() }, [load])

  const assign = async (ids: string[], dept: string) => {
    if (!ids.length || !dept) return
    setBusy(true)
    try {
      const { data } = await assignDepartment(ids, dept)
      toast.success(data.message); setSel([]); setTarget(''); await load()
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }

  const items: any[] = list.items
  const allOn = items.length > 0 && items.every((i) => sel.includes(i.id))
  const toggle = (id: string) => setSel((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const allocated = sum ? sum.total - sum.unallocated.amount : 0

  return (
    <div className="space-y-6">
      <Reveal variant="down">
        <h1 className="text-2xl font-bold text-gray-900">Departments</h1>
        <p className="text-sm text-gray-500">A department is only a tag on a payment. Assigning it never adds or moves money, so the overall total is never counted twice.</p>
      </Reveal>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {sum && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Reveal variant="pop"><KpiCard label="Total counted" value={formatKsh(sum.total)} tone="green" /></Reveal>
            <Reveal variant="pop" delay={80}><KpiCard label="Assigned to departments" value={formatKsh(allocated)} tone="green" /></Reveal>
            <Reveal variant="pop" delay={160}><KpiCard label="Not yet assigned" value={formatKsh(sum.unallocated.amount)} sub={`${sum.unallocated.count} payment(s)`} tone="gold" /></Reveal>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {sum.departments.map((d: any, i: number) => (
              <Reveal key={d.key} variant={i % 2 === 0 ? 'left' : 'right'} delay={i * 80}>
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md">
                  <div className="mb-3 flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-gray-900">{d.label}</h3>
                    <span className="text-xs font-semibold text-gray-500">Target {formatKsh(d.target)}</span>
                  </div>
                  <GlowProgressBar percent={d.percent} height={16} />
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="font-semibold text-[#247a58]"><CountUp value={d.raised} format={(n) => formatKsh(n)} /></span>
                    <span className="font-bold text-[#d9a441]">{d.percent}%</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">{d.count} payment(s) - {formatKsh(Math.max(0, d.target - d.raised))} to go</p>
                </div>
              </Reveal>
            ))}
          </div>
        </>
      )}

      <Reveal variant="up">
        <Card title={`Unallocated queue (${list.total})`}>
          {list.total === 0 ? (
            <p className="py-6 text-center text-sm text-emerald-700">All counted payments have a department. Well done!</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-gray-600">{sel.length} selected</span>
                <select className={`${inputCls} sm:max-w-[180px]`} value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">Assign to...</option>
                  {ASSIGNABLE.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
                <button className={`${btnPrimary} w-full sm:w-auto`} disabled={busy || !sel.length || !target} onClick={() => assign(sel, target)}>{busy ? 'Saving...' : 'Assign selected'}</button>
              </div>
              <div className="overflow-x-auto">
                <table className="tally-rt w-full min-w-[720px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="w-8 py-2"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? [] : items.map((i) => i.id))} aria-label="Select all" /></th>
                      <th className="pr-3">Paid on</th><th className="pr-3">M-Pesa code</th><th className="pr-3">Contributor</th><th className="pr-3">Category</th><th className="pr-3 text-right">Amount</th><th className="text-right">Assign</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.map((r) => (
                      <tr key={r.id} className={sel.includes(r.id) ? 'bg-emerald-50/50' : ''}>
                        <td className="py-2.5"><input type="checkbox" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.transactionCode}`} /></td>
                        <td className="whitespace-nowrap pr-3">{formatDate(r.transactionDate)}</td>
                        <td className="pr-3"><code className="text-xs">{r.transactionCode}</code></td>
                        <td className="pr-3">{r.contributorName || <span className="text-gray-400">Not given</span>}{r.isAnonymous && <span className="ml-1 text-[10px] text-amber-700">(anonymous)</span>}</td>
                        <td className="pr-3"><Badge tone="gray">{labelOf(CATEGORIES, r.category)}</Badge></td>
                        <td className="pr-3 text-right font-semibold">{formatKsh(r.amount)}</td>
                        <td className="text-right">
                          <select className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-base sm:w-auto sm:py-1 sm:text-xs" value="" disabled={busy} onChange={(e) => assign([r.id], e.target.value)} aria-label={`Assign ${r.transactionCode}`}>
                            <option value="">Choose...</option>
                            {ASSIGNABLE.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span className="text-xs text-gray-500">Page {list.page} of {list.pages}</span>
                <button className={btnGhost} disabled={page >= list.pages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </>
          )}
        </Card>
      </Reveal>
    </div>
  )
}