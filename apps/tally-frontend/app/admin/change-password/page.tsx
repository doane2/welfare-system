'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { changePassword, errMsg } from '../../../lib/tallyApi'
import { Card, btnPrimary, inputCls, labelCls } from '../../../components/tally/ui'

export default function ChangePasswordPage() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (next !== confirm) return setError('The new passwords do not match.')
    setBusy(true)
    try {
      const { data } = await changePassword(current, next)
      if (data.token) localStorage.setItem('tally_token', data.token)
      toast.success('Password changed')
      setCurrent(''); setNext(''); setConfirm('')
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-md">
      <h1 className="mb-4 text-2xl font-bold text-gray-900">Change password</h1>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <div><label className={labelCls}>Current password</label><input className={inputCls} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></div>
          <div><label className={labelCls}>New password</label><input className={inputCls} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
            <p className="mt-1 text-[11px] text-gray-500">At least 10 characters with upper case, lower case and a number.</p></div>
          <div><label className={labelCls}>Confirm new password</label><input className={inputCls} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className={btnPrimary} disabled={busy}>{busy ? 'Saving...' : 'Update password'}</button>
        </form>
      </Card>
    </div>
  )
}