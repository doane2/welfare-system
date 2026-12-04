'use client'
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { acceptInvite, errMsg } from '../../../lib/tallyApi'
import { AuthCard, btnPrimary, inputCls, labelCls } from '../../../components/tally/ui'

function Form() {
  const token = useSearchParams().get('token') || ''
  const [tempPassword, setTemp] = useState('')
  const [newPassword, setNew] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (newPassword !== confirm) return setError('The new passwords do not match.')
    setBusy(true)
    try { await acceptInvite({ token, tempPassword, newPassword }); setDone(true); toast.success('Account ready') }
    catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  if (!token) return <AuthCard title="Invalid link"><p className="text-sm text-gray-600">This invitation link is incomplete. Ask the primary administrator to send a new one.</p></AuthCard>
  if (done) return (
    <AuthCard title="You are all set" subtitle="Your password has been saved.">
      <a href="/admin/login" className={`${btnPrimary} block text-center`}>Go to sign in</a>
    </AuthCard>
  )
  return (
    <AuthCard title="Set up your account" subtitle="Enter the temporary password from your invitation, then choose your own.">
      <form onSubmit={submit} className="space-y-4">
        <div><label className={labelCls}>Temporary password</label><input className={inputCls} type="text" value={tempPassword} onChange={(e) => setTemp(e.target.value)} required /></div>
        <div><label className={labelCls}>New password</label><input className={inputCls} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNew(e.target.value)} required />
          <p className="mt-1 text-[11px] text-gray-500">At least 10 characters with upper case, lower case and a number.</p></div>
        <div><label className={labelCls}>Confirm new password</label><input className={inputCls} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className={`${btnPrimary} w-full`} disabled={busy}>{busy ? 'Saving...' : 'Save and continue'}</button>
      </form>
    </AuthCard>
  )
}

export default function AcceptInvitePage() {
  return <Suspense fallback={null}><Form /></Suspense>
}