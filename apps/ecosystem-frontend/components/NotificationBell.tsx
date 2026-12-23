'use client';
import './announcements.css';
import { useEffect } from 'react';
import { useApi } from './dx/useApi';
import { call } from '../lib/api';

export default function NotificationBell() {
  const s = useApi<any>('/announcements/inbox/list');
  const { reload } = s;
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);
  const n = s.data?.unread ?? 0;
  return (
    <details className="an-bell" onToggle={(e) => { if (!e.currentTarget.open && n) call('/announcements/inbox/read', {}).then(reload).catch(() => {}); }}>
      <summary aria-label={`${n} unread notifications`}>{'\uD83D\uDD14'} {n}</summary>
      <div>
        {(s.data?.items ?? []).map((i: any) => <article key={i.id} className={i.readAt ? '' : 'new'}><b>{i.title}</b><br />{i.body}</article>)}
        {!s.data?.items?.length && <article>Nothing yet.</article>}
      </div>
    </details>
  );
}