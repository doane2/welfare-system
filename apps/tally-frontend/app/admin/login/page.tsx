'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { login, verifyOtp, errMsg } from '../../../lib/tallyApi'
import { useAuth } from '../../../lib/tallyAuth'
import { AuthCard, btnPrimary, inputCls, labelCls } from '../../../components/tally/ui'

export default function AdminLogin() {
  const { signIn } = useAuth()
  const [step, setStep] = useState<'cred' | 'otp'>('cred')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [masked, setMasked] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submitCred = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const { data } = await login(email.trim(), password)
      setMasked(data.email); setStep('otp'); toast.success('Verification code sent')
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  const submitOtp = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const { data } = await verifyOtp(email.trim(), otp.trim())
      signIn(data.token, data.user)
    } catch (err) { setError(errMsg(err)) } finally { setBusy(false) }
  }

  return (
    <AuthCard title="Treasurer sign in" subtitle={step === 'cred' ? 'Authorised finance administrators only' : `Enter the 6-digit code sent to ${masked}`}>
      {step === 'cred' ? (
        <form onSubmit={submitCred} className="space-y-4">
          <div><label className={labelCls}>Email</label>
            <input className={inputCls} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <div><label className={labelCls}>Password</label>
            <input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className={`${btnPrimary} w-full`} disabled={busy}>{busy ? 'Checking...' : 'Continue'}</button>
        </form>
      ) : (
        <form onSubmit={submitOtp} className="space-y-4">
          <div><label className={labelCls}>Verification code</label>
            <input className={`${inputCls} text-center text-2xl tracking-[0.5em]`} inputMode="numeric" maxLength={6} autoFocus
              value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} required /></div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className={`${btnPrimary} w-full`} disabled={busy || otp.length !== 6}>{busy ? 'Verifying...' : 'Sign in'}</button>
          <button type="button" className="w-full text-xs text-gray-500 underline" onClick={() => { setStep('cred'); setOtp(''); setError('') }}>Start again</button>
        </form>
      )}
    </AuthCard>
  )
}