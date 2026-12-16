'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { call } from '../lib/api';

export default function Nav() {
  const path = usePathname();
  const [roles, setRoles] = useState<string[]>([]);
  useEffect(() => { call('/auth/me').then((me) => setRoles(me.roles)).catch(() => setRoles([])); }, [path]);
  const has = (...r: string[]) => r.some((x) => roles.includes(x));
  return (
    <nav style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12 }}>
      {has('SYSTEM_ADMIN') && <a href="/admin">Administration</a>}
      {has('CHURCH_CLERK') && <><a href="/clerk/prayer-cells">Prayer cells</a><a href="/clerk/members">Members</a><a href="/clerk/import">Import register</a></>}{has('TREASURER') && <a href="/treasurer">Payments</a>}
      {has('CELL_LEADER', 'CELL_SECRETARY') && <><a href="/leader">My cell</a><a href="/leader/contributions">Contributions</a><a href="/leader/activity">Attendance</a></>}
      {has('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY') && <a href="/dashboard">Dashboard</a>}{has('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY') && <a href="/reports">Reports</a>}
      <a href="/login" onClick={() => sessionStorage.clear()}>{roles.length ? 'Sign out' : 'Sign in'}</a>
    </nav>
  );
}