'use client'
import { useState } from 'react'
import { Modal, btnPrimary, btnGhost, inputCls, labelCls } from '../ui'
import { submitPaymentDetails, errMsg } from '../../../lib/tallyApi'
import { CATEGORIES, DEPARTMENTS } from '../../../lib/tallyConstants'

export default function SubmitPaymentModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [contact, setContact] = useState('')
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const amountOk = /^\d+(\.\d{1,2})?$/.test(amount.replace(/,/g, '')) && Number(amount.replace(/,/g, '')) > 0
  const canSubmit = code.length === 10 && amountOk && !busy

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const { data } = await submitPaymentDetails({
        contributorName: name, transactionCode: code, amount: amount.replace(/,/g, ''), category, contact, website: trap,
      })
      setDone(data.message)
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Modal title="Submit payment details" onClose={onClose}>
      {done ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto h-1 w-14 rounded-full bg-[#d9a441]" />
          <p className="text-sm text-gray-700">{done}</p>
          <button className={btnPrimary} onClick={onClose}>Close</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-xs text-gray-600">Already paid via M-Pesa? Tell us the details so our treasury team can verify your gift. This does not add money to the tally by itself.</p>
          <div>
            <label className={labelCls}>M-Pesa transaction code *</label>
            <input className={`${inputCls} font-mono uppercase tracking-widest`} placeholder="e.g. UBC1X2Y3Z4" maxLength={10} autoComplete="off"
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} />
            <p className="mt-1 text-[11px] text-gray-500">{code.length}/10 characters, from your M-Pesa confirmation message.</p>
          </div>
          <div>
            <label className={labelCls}>Amount (KSh) *</label>
            <input className={inputCls} inputMode="decimal" placeholder="e.g. 5000" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} />
          </div>
          <div>
            <label className={labelCls}>Department or sponsorship category (optional)</label>
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Not specified</option>
              <optgroup label="Department">
                {DEPARTMENTS.filter((d) => d.value !== 'UNALLOCATED').map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </optgroup>
              <optgroup label="Sponsorship">
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </optgroup>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls}>Your name (optional)</label><input className={inputCls} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className={labelCls}>Phone or email (optional)</label><input className={inputCls} maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} /></div>
          </div>
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <p className="text-[11px] text-gray-500">We use these details only to verify your gift. <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">Privacy notice</a></p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
            <button className={btnPrimary} disabled={!canSubmit}>{busy ? 'Sending...' : 'Submit details'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}