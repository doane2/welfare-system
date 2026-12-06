'use client'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { checkTransactionCode, createContribution, errMsg } from '../../../lib/tallyApi'
import { CATEGORIES, DEPARTMENTS } from '../../../lib/tallyConstants'
import { formatKsh, formatDateTime } from '../../../lib/format'
import { Card, btnPrimary, inputCls, labelCls } from '../ui'

type Check = { s: 'idle' | 'checking' | 'ok' | 'dup' | 'invalid'; msg?: string }
const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export default function ContributionForm({ onSaved }: { onSaved: () => void }) {
  const [code, setCode] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('GENERAL')
  const [department, setDepartment] = useState('UNALLOCATED')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [notes, setNotes] = useState('')
  const [earlier, setEarlier] = useState(false)
  const [when, setWhen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [check, setCheck] = useState<Check>({ s: 'idle' })

  useEffect(() => {
    if (code.length !== 10) { setCheck({ s: 'idle' }); return }
    setCheck({ s: 'checking' })
    const t = setTimeout(async () => {
      try {
        const { data } = await checkTransactionCode(code)
        if (!data.valid) setCheck({ s: 'invalid' })
        else if (data.exists) setCheck({ s: 'dup', msg: data.status === 'VOIDED' ? 'Already recorded and voided - ask the primary admin to restore it.' : `Already recorded: ${formatKsh(data.amount)} on ${formatDateTime(data.recordedAt)}.` })
        else setCheck({ s: 'ok' })
      } catch { setCheck({ s: 'idle' }) }
    }, 300)
    return () => clearTimeout(t)
  }, [code])

  const amountOk = /^\d+(\.\d{1,2})?$/.test(amount.replace(/,/g, '')) && Number(amount.replace(/,/g, '')) > 0
  const canSubmit = code.length === 10 && amountOk && check.s !== 'dup' && check.s !== 'checking' && !busy

  const reset = () => { setCode(''); setAmount(''); setCategory('GENERAL'); setDepartment('UNALLOCATED'); setName(''); setPhone(''); setAnonymous(false); setNotes(''); setEarlier(false); setWhen(''); setError('') }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const { data } = await createContribution({
        transactionCode: code, amount: amount.replace(/,/g, ''), category, department,
        contributorName: name, contributorPhone: phone, isAnonymous: anonymous, notes,
        ...(earlier && when ? { transactionDate: new Date(when).toISOString() } : {}),
      })
      toast.success(data.message)
      reset(); onSaved()
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Card title="Record a contribution">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelCls}>M-Pesa transaction code *</label>
            <input
              className={`${inputCls} font-mono uppercase tracking-widest`} placeholder="e.g. UBC1X2Y3Z4" maxLength={10} autoComplete="off"
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
            />
            <p className={`mt-1 text-[11px] ${check.s === 'dup' ? 'font-semibold text-red-600' : check.s === 'ok' ? 'text-emerald-700' : 'text-gray-500'}`}>
              {check.s === 'dup' ? check.msg
                : check.s === 'ok' ? 'Code is new - OK to record.'
                : check.s === 'checking' ? 'Checking...'
                : `${code.length}/10 characters - capital letters and numbers only.`}
            </p>
          </div>
          <div>
            <label className={labelCls}>Amount (KSh) *</label>
            <input className={inputCls} inputMode="decimal" placeholder="e.g. 5000" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} />
          </div>
          <div>
            <label className={labelCls}>Contribution category</label>
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Department</label>
            <select className={inputCls} value={department} onChange={(e) => setDepartment(e.target.value)}>
              {DEPARTMENTS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Contributor name (optional)</label>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Phone (optional)</label>
            <input className={inputCls} placeholder="+2547XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        <div>
          <label className={labelCls}>Notes (optional)</label>
          <input className={inputCls} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-700">
          <label className="flex items-center gap-2"><input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> Contributor prefers to stay anonymous</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={earlier} onChange={(e) => setEarlier(e.target.checked)} /> Payment was made earlier</label>
        </div>
        {earlier && (
          <div className="max-w-xs">
            <label className={labelCls}>Date and time of the M-Pesa payment</label>
            <input className={inputCls} type="datetime-local" max={nowLocal()} value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
        )}
        <p className="text-xs text-gray-500">The recording date and time are added automatically. Only the M-Pesa date needs entering for older payments.</p>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className={`${btnPrimary} w-full sm:w-auto`} disabled={!canSubmit}>{busy ? 'Saving...' : 'Record contribution'}</button>
      </form>
    </Card>
  )
}