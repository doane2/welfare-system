'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { call } from './api';

export type Me = { fullName: string; email?: string; isPrimary?: boolean; mustChangePassword: boolean; roles: string[] };

export function useMe() {
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    call('/auth/me').then((m) => on && setMe(m)).catch(() => on && setMe(null)).finally(() => on && setReady(true));
    return () => { on = false; };
  }, [path]);
  return { me, ready };
}

/** Where each person lands after signing in. */
export function homeFor(roles: string[]) {
  const has = (...r: string[]) => r.some((x) => roles.includes(x));
  if (has('SYSTEM_ADMIN')) return '/admin';
  if (has('CHURCH_ADMIN')) return '/church-admin';
  if (has('CHURCH_CLERK')) return '/clerk';
  if (has('PASTOR')) return '/pastor';
  if (has('ELDER')) return '/elder';
  if (has('TREASURER')) return '/treasurer/overview';
  if (has('CELL_LEADER', 'CELL_SECRETARY')) return '/leader';
  if (has('DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER')) return '/overview';
  return '/dashboard';
}

export async function signOut() {
  try { await call('/auth/logout', {}); } catch { /* the cookie may already be gone */ }
  window.location.assign('/login');
}