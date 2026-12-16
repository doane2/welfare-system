'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api';

export default function Login() {
  const router = useRouter();
  const [step, setStep] = useState<'login' | 'code' | 'change' | 'forgot' | 'reset'>('login');
  const [note, setNote] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    setNote('');
    try {
      if (step === 'forgot') {
        await call('/auth/forgot', f);
        setNote('If that account exists, a code has been sent.');
        return setStep('reset');
      }
      if (step === 'reset') {
        await call('/auth/reset', f);
        setNote('Password changed. Sign in.');
        return setStep('login');
      }
      const data = step === 'change'
        ? await call('/auth/change-password', { currentPassword: f.password, newPassword: f.newPassword })
        : await call(step === 'code' ? '/auth/verify-code' : '/auth/login', f);
      if (data.codeRequired) return setStep('code');
      sessionStorage.setItem('token', data.token);
      if (data.mustChangePassword) return setStep('change');
      const { roles } = await call('/auth/me');
      router.push(roles.includes('SYSTEM_ADMIN') ? '/admin' : roles.includes('TREASURER') ? '/treasurer' : roles.includes('CHURCH_CLERK') ? '/clerk/prayer-cells'
        : roles.some((r: string) => r.startsWith('CELL_')) ? '/leader' : '/reports');
    } catch (err) { setNote((err as Error).message); }
  }

  const recovering = step === 'forgot' || step === 'reset';
  return (
    <section>
      <h2>{recovering ? 'Reset your password' : step === 'change' ? 'Set a new password' : 'Sign in'}</h2>
      <form onSubmit={submit}>
        <input name="email" type="email" placeholder="Email" required />
        {!recovering && <input name="password" type="password" placeholder="Password" required />}
        {(step === 'code' || step === 'reset') && <input name="code" inputMode="numeric" placeholder="6-digit code" required />}
        {(step === 'change' || step === 'reset') && <input name="newPassword" type="password" placeholder="New password (12+)" minLength={12} required />}
        <button>{step === 'forgot' ? 'Send code' : 'Continue'}</button>
      </form>
      <p role="status">{note}</p>
      <button type="button" onClick={() => { setNote(''); setStep(step === 'login' ? 'forgot' : 'login'); }}>
        {step === 'login' ? 'Forgot password?' : 'Back to sign in'}
      </button>
    </section>
  );
}