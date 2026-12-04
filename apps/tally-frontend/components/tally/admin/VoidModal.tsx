'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { voidContribution, errMsg } from '../../../lib/tallyApi'
import { formatKsh } from '../../../lib/format'
import { Modal, btnDanger, btnGhost, inputCls, labelCls } from '../ui'

export default function VoidModal({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { const { data } = await voidContribution(item.id, reason); toast.success(data.message); onDone() }
    catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <Modal title="Void contribution" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg bg-[#f5f6f8] p-3 text-sm">
          <div><span className="text-gray-500">Code:</span> <code className="font-semibold">{item.transactionCode}</code></div>
          <div><span className="text-gray-500">Amount:</span> <span className="font-semibold">{formatKsh(item.amount)}</span></div>
        </div>
        <p className="text-xs text-gray-600">This removes the amount from the tally. The record is kept for the audit trail, and only the primary administrator can restore it.</p>
        <div>
          <label className={labelCls}>Reason (required)</label>
          <textarea className={inputCls} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered against the wrong payment" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy || reason.trim().length < 5}>{busy ? 'Voiding...' : 'Void contribution'}</button>
        </div>
      </form>
    </Modal>
  )
}