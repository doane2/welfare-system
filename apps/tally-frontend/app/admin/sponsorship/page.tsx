'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Reveal from '../../../components/tally/public/Reveal'
import KpiCard from '../../../components/tally/charts/KpiCard'
import SponsorshipGrid from '../../../components/tally/admin/SponsorshipGrid'
import { Modal, btnDanger, btnGhost, btnPrimary, inputCls, labelCls } from '../../../components/tally/ui'
import { allocateToUnit, errMsg, getSponsorshipAvailable, getSponsorshipUnits, removeAllocation, updateSponsorshipUnit } from '../../../lib/tallyApi'
import { formatDate, formatKsh } from '../../../lib/format'

export default function SponsorshipPage() {
  const [units, setUnits] = useState<any[]>([])
  const [adopted, setAdopted] = useState(0)
  const [selNo, setSelNo] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try { const { data } = await getSponsorshipUnits(); setUnits(data.units); setAdopted(data.adopted); setError('') }
    catch (e) { setError(errMsg(e)) }
  }, [])
  useEffect(() => { load() }, [load])

  const raised = units.reduce((s, u) => s + u.raised, 0)
  const target = units.reduce((s, u) => s + u.target, 0)
  const unit = units.find((u) => u.number === selNo)

  return (
    <div className="space-y-6">
      <Reveal variant="down">
        <h1 className="text-2xl font-bold text-gray-900">Sponsorship portions</h1>
        <p className="text-sm text-gray-500">Eight portions of KSh 119,500 across two screens. Assigning a payment to a portion splits existing money; it never adds to the total.</p>
      </Reveal>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <Reveal variant="pop"><KpiCard label="Portions adopted" value={`${adopted} / ${units.length || 8}`} tone="gold" /></Reveal>
        <Reveal variant="pop" delay={80}><KpiCard label="Assigned to portions" value={formatKsh(raised)} tone="green" /></Reveal>
        <Reveal variant="pop" delay={160}><KpiCard label="Still to assign" value={formatKsh(Math.max(0, target - raised))} tone="gray" /></Reveal>
      </div>

      {units.length > 0 && <SponsorshipGrid units={units} onSelect={setSelNo} />}
      {unit && <UnitModal unit={unit} onClose={() => setSelNo(null)} onChanged={load} />}
    </div>
  )
}

function UnitModal({ unit, onClose, onChanged }: { unit: any; onClose: () => void; onChanged: () => Promise<void> }) {
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [pick, setPick] = useState<any>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(unit.sponsorName || '')
  const [anon, setAnon] = useState(!!unit.isAnonymous)

  const loadOptions = useCallback(async (term: string) => {
    try { const { data } = await getSponsorshipAvailable(term); setOptions(data.items) }
    catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { const t = setTimeout(() => loadOptions(q), 300); return () => clearTimeout(t) }, [q, loadOptions])

  const choose = (o: any) => { setPick(o); setAmount(String(Math.min(o.free, unit.remaining))) }

  const allocate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pick) return
    setBusy(true)
    try {
      const { data } = await allocateToUnit({ contributionId: pick.id, unitId: unit.id, amount: amount.replace(/,/g, '') })
      toast.success(data.message); setPick(null); setAmount('')
      await Promise.all([onChanged(), loadOptions(q)])
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }

  const remove = async (a: any) => {
    if (!window.confirm(`Remove ${formatKsh(a.amount)} (${a.transactionCode}) from Portion ${unit.number}? The money still counts toward the total.`)) return
    try { const { data } = await removeAllocation(a.id); toast.success(data.message); await Promise.all([onChanged(), loadOptions(q)]) }
    catch (err) { toast.error(errMsg(err)) }
  }

  const saveSponsor = async () => {
    try { const { data } = await updateSponsorshipUnit(unit.id, { sponsorName: name, isAnonymous: anon }); toast.success(data.message); await onChanged() }
    catch (err) { toast.error(errMsg(err)) }
  }

  return (
    <Modal title={`${unit.label}`} onClose={onClose}>
      <div className="space-y-5">
        <div className="rounded-xl bg-[#f5f6f8] p-3 text-sm text-gray-700">
          <p><strong>{formatKsh(unit.raised)}</strong> of {formatKsh(unit.target)} ({unit.percent}%)</p>
          <p className="text-xs text-gray-500">{unit.adopted ? 'Fully adopted.' : `${formatKsh(unit.remaining)} still needed.`}</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-600">Sponsor (optional)</p>
          <input className={inputCls} placeholder="Family, group or person" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> Prefers to stay anonymous</label>
          <button type="button" className={btnGhost} onClick={saveSponsor}>Save sponsor</button>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-gray-600">Payments assigned ({unit.allocations.length})</p>
          {!unit.allocations.length && <p className="text-xs text-gray-400">Nothing assigned yet.</p>}
          <ul className="space-y-1.5">
            {unit.allocations.map((a: any) => (
              <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs">
                <span><code>{a.transactionCode}</code> {a.contributorName ? `- ${a.contributorName}` : ''}<br /><span className="font-semibold text-gray-900">{formatKsh(a.amount)}</span></span>
                <button className={btnDanger} onClick={() => remove(a)}>Remove</button>
              </li>
            ))}
          </ul>
        </div>

        {!unit.adopted && (
          <form onSubmit={allocate} className="space-y-3 border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold text-gray-600">Assign a payment to this portion</p>
            <input className={inputCls} placeholder="Search code, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="max-h-44 space-y-1 overflow-y-auto">
              {loading && <p className="text-xs text-gray-400">Loading...</p>}
              {!loading && !options.length && <p className="text-xs text-gray-400">No payments with unassigned money found.</p>}
              {options.map((o) => (
                <button type="button" key={o.id} onClick={() => choose(o)} className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${pick?.id === o.id ? 'border-[#247a58] bg-emerald-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <code>{o.transactionCode}</code> {o.contributorName ? `- ${o.contributorName}` : ''}
                  <span className="block text-gray-500">{formatDate(o.transactionDate)} - {formatKsh(o.amount)} paid, <strong className="text-gray-800">{formatKsh(o.free)} free</strong></span>
                </button>
              ))}
            </div>
            {pick && (
              <div>
                <label className={labelCls}>Amount to assign (KSh)</label>
                <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} />
                <p className="mt-1 text-[11px] text-gray-500">Up to {formatKsh(Math.min(pick.free, unit.remaining))}. Any extra stays in general funds.</p>
              </div>
            )}
            <button className={`${btnPrimary} w-full`} disabled={!pick || !amount || busy}>{busy ? 'Saving...' : 'Assign to this portion'}</button>
          </form>
        )}
      </div>
    </Modal>
  )
}