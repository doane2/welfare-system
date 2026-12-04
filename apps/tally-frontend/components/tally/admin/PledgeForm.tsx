'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { createPledge, errMsg, updatePledge } from '../../../lib/tallyApi'
import { DEPARTMENTS } from '../../../lib/tallyConstants'
import { Modal, btnPrimary, inputCls, labelCls } from '../ui'

// Create (no `pledge`) or edit (`pledge` given) a pledge.
export default function PledgeForm({ pledge, onClose, onSaved }: { pledge?: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    pledgerName: pledge?.pledgerName || '', phone: pledge?.phone || '', amount: pledge ? String(pledge.amount) : '',
    department: pledge?.department || 'UNALLOCATED', dueDate: pledge?.dueDate ? String(pledge.dueDate).slice(0, 10) : '', notes: pledge?.notes || '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const body = { ...f, amount: f.amount.replace(/,/g, '') }
      const { data } = pledge ? await updatePledge(pledge.id, body) : await createPledge(body)
      toast.success(data.message); onSaved()
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Modal title={pledge ? 'Edit pledge' : 'Record a pledge'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg bg-[#f5f6f8] p-3 text-xs text-gray-600">A pledge is a promise. It is tracked separately and never counts toward the tally until real payments are linked to it.</p>
        <div><label className={labelCls}>Pledger name *</label><input className={inputCls} value={f.pledgerName} onChange={(e) => setF({ ...f, pledgerName: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Pledged amount (KSh) *</label><input className={inputCls} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.,]/g, '') })} /></div>
          <div><label className={labelCls}>Phone (optional)</label><input className={inputCls} placeholder="+2547XXXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div><label className={labelCls}>Department</label>
            <select className={inputCls} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>{DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></div>
          <div><label className={labelCls}>Due date (optional)</label><input className={inputCls} type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></div>
        </div>
        <div><label className={labelCls}>Notes (optional)</label><input className={inputCls} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className={`${btnPrimary} w-full`} disabled={busy || !f.pledgerName.trim() || !f.amount}>{busy ? 'Saving...' : pledge ? 'Save changes' : 'Record pledge'}</button>
      </form>
    </Modal>
  )
}