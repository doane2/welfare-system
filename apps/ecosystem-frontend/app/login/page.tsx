'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api';

export default function Login() {
  const router = useRouter();
  const [mustChange, setMustChange] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setError('');
    try {
      const data = mustChange
        ? await call('/auth/change-password', { currentPassword: f.password, newPassword: f.newPassword })
        : await call('/auth/login', f);
      sessionStorage.setItem('token', data.token);
      if (data.mustChangePassword) return setMustChange(true);
      const { roles } = await call('/auth/me');
      router.push(roles.includes('SYSTEM_ADMIN') ? '/admin' : roles.includes('CHURCH_CLERK') ? '/clerk/prayer-cells' : roles.some((r: string) => r.startsWith('CELL_')) ? '/leader' : '/reports');
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <section>
      <h2>{mustChange ? 'Set a new password' : 'Sign in'}</h2>
      <form onSubmit={submit}>
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password" required />
        {mustChange && <input name="newPassword" type="password" placeholder="New password (12+)" minLength={12} required />}
        <button>Continue</button>
      </form>
      <p className="error">{error}</p>
    </section>
  );
}
