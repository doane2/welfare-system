'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { getAdmins, createAdmin, deactivateAdmin, reactivateAdmin, resetAdminCredentials, deleteAdmin, errMsg } from '../../../lib/tallyApi'
import { Badge, Card, Modal, btnPrimary, btnGhost, btnDanger, inputCls, labelCls } from '../../../components/tally/ui'

const STATUS: Record<string, { tone: 'green' | 'gold' | 'red' | 'gray'; text: string }> = {
  ACTIVE: { tone: 'green', text: 'Active' },
  INVITE_PENDING: { tone: 'gold', text: 'Invite pending' },
  INVITE_EXPIRED: { tone: 'red', text: 'Invite expired' },
  DEACTIVATED: { tone: 'gray', text: 'Deactivated' },
}

export default function AdminsPage() {
  const [admins, setAdmins] = useState<any[]>([])
  const [limits, setLimits] = useState({ max: 5, used: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ fullName: '', email: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [creds, setCreds] = useState<any>(null)

  const load = useCallback(async () => {
    try { const { data } = await getAdmins(); setAdmins(data.admins); setLimits(data.limits); setError('') }
    catch (e) { setError(errMsg(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const { data } = await createAdmin(form)
      toast.success(data.delivery?.email ? 'Invitation emailed' : 'Administrator created')
      if (data.manualCredentials) setCreds(data.manualCredentials)
      setShowAdd(false); setForm({ fullName: '', email: '', phone: '' }); load()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }

  const act = async (fn: () => Promise<any>, ok: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    try {
      const { data } = await fn()
      toast.success(data?.message || ok)
      if (data?.manualCredentials) setCreds(data.manualCredentials)
      load()
    } catch (err) { toast.error(errMsg(err)) }
  }

  if (loading) return <p className="text-sm text-gray-500">Loading...</p>
  if (error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>

  const full = limits.used >= limits.max

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Administrators</h1>
          <p className="text-sm text-gray-500">{limits.used} of {limits.max} active administrators (including the primary)</p>
        </div>
        <button className={btnPrimary} disabled={full} onClick={() => setShowAdd(true)} title={full ? 'Limit reached' : ''}>Add administrator</button>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="tally-rt w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-gray-500">
              <tr><th className="py-2 pr-3">Name</th><th className="pr-3">Contact</th><th className="pr-3">Role</th><th className="pr-3">Status</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {admins.map((a) => {
                const s = STATUS[a.status] || STATUS.ACTIVE
                return (
                  <tr key={a.id}>
                    <td className="py-3 pr-3 font-medium text-gray-900">{a.fullName}</td>
                    <td className="pr-3 text-gray-600"><div>{a.email}</div><div className="text-xs">{a.phone}</div></td>
                    <td className="pr-3"><Badge tone={a.isPrimary ? 'gold' : 'gray'}>{a.label}</Badge></td>
                    <td className="pr-3"><Badge tone={s.tone}>{s.text}</Badge></td>
                    <td className="text-right">
                      {a.canManage ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {a.status !== 'DEACTIVATED' && (
                            <button className={btnGhost} onClick={() => act(() => resetAdminCredentials(a.id), 'Credentials reset', `Issue new temporary credentials to ${a.fullName}? Their current sessions will end.`)}>Reset</button>
                          )}
                          {a.isActive
                            ? <button className={btnGhost} onClick={() => act(() => deactivateAdmin(a.id), 'Deactivated', `Deactivate ${a.fullName}?`)}>Deactivate</button>
                            : <button className={btnGhost} onClick={() => act(() => reactivateAdmin(a.id), 'Reactivated')}>Reactivate</button>}
                          <button className={btnDanger} onClick={() => act(() => deleteAdmin(a.id), 'Deleted', `Delete ${a.fullName}? This only works if they have no activity yet.`)}>Delete</button>
                        </div>
                      ) : <span className="text-xs text-gray-400">-</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {showAdd && (
        <Modal title="Add administrator" onClose={() => setShowAdd(false)}>
          <form onSubmit={add} className="space-y-4">
            <div><label className={labelCls}>Full name</label><input className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></div>
            <div><label className={labelCls}>Email</label><input className={inputCls} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+2547XXXXXXXX" required /></div>
            <p className="text-xs text-gray-500">They receive a temporary password and an invite link by email, then choose their own password.</p>
            <button className={`${btnPrimary} w-full`} disabled={busy}>{busy ? 'Creating...' : 'Create and send invite'}</button>
          </form>
        </Modal>
      )}

      {creds && (
        <Modal title="Share these credentials" onClose={() => setCreds(null)}>
          <p className="mb-3 text-sm text-gray-600">The email could not be sent, so give these to the administrator privately. They are shown only once.</p>
          <div className="space-y-2 rounded-lg bg-[#f5f6f8] p-3 text-sm">
            <div><span className="text-gray-500">Temporary password:</span> <code className="font-semibold">{creds.tempPassword}</code></div>
            <div className="break-all"><span className="text-gray-500">Invite link:</span> <code className="text-xs">{creds.inviteLink}</code></div>
          </div>
          <button className={`${btnPrimary} mt-4 w-full`} onClick={() => setCreds(null)}>Done</button>
        </Modal>
      )}
    </div>
  )
}