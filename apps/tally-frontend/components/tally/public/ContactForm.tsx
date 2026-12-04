'use client'
import { useState } from 'react'
import { submitInquiry, errMsg } from '../../../lib/tallyApi'
import { btnPrimary, inputCls, labelCls } from '../ui'

const blank = { fullName: '', email: '', phone: '', subject: '', message: '' }

export default function ContactForm() {
  const [f, setF] = useState(blank)
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const set = (k: keyof typeof blank, v: string) => setF((p) => ({ ...p, [k]: v }))

  const ready = f.fullName.trim().length >= 2 && (f.email.trim() || f.phone.trim()) && f.subject.trim().length >= 3 && f.message.trim().length >= 10

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try { const { data } = await submitInquiry({ ...f, website: trap }); setDone(data.message); setF(blank) }
    catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-[#d9a441] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-3 h-1 w-14 rounded-full bg-[#d9a441]" />
        <p className="text-base font-semibold text-gray-900">{done}</p>
        <button type="button" onClick={() => setDone('')} className="mt-4 text-sm font-semibold text-[#247a58] underline">Send another message</button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className={labelCls}>Full name *</label><input className={inputCls} maxLength={120} value={f.fullName} onChange={(e) => set('fullName', e.target.value)} /></div>
        <div><label className={labelCls}>Email address</label><input type="email" className={inputCls} maxLength={160} value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div><label className={labelCls}>Phone number</label><input className={inputCls} placeholder="+2547XXXXXXXX" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div><label className={labelCls}>Subject *</label><input className={inputCls} maxLength={150} value={f.subject} onChange={(e) => set('subject', e.target.value)} /></div>
      </div>
      <div>
        <label className={labelCls}>Message *</label>
        <textarea className={inputCls} rows={5} maxLength={2000} value={f.message} onChange={(e) => set('message', e.target.value)} />
      </div>
      <input tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <p className="text-[11px] text-gray-500">Please give an email address or a phone number so we can reply.</p>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button className={btnPrimary} disabled={busy || !ready}>{busy ? 'Sending...' : 'Send message'}</button>
    </form>
  )
}