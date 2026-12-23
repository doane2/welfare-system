'use client';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';
import { Card } from './ui';

const day = (s?: string | null) => (s ? String(s).slice(0, 10) : '');
function line(r: any) {
  if (r.status === 'REQUESTED') return 'Waiting for the Church Clerk';
  if (r.status === 'APPROVED') return `Approved for ${day(r.scheduledOn)}${r.place ? ` at ${r.place}` : ''}`;
  if (r.status === 'COMPLETED') return `Dedicated${r.scheduledOn ? ` on ${day(r.scheduledOn)}` : ''}`;
  if (r.status === 'REJECTED') return `Not approved${r.decisionNote ? `: ${r.decisionNote}` : ''}`;
  return `Cancelled${r.decisionNote ? `: ${r.decisionNote}` : ''}`;
}

/** Shows open and recently answered child dedication requests on the member dashboard. Refreshes every 30 seconds. */
export default function DedicationStatus() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    let on = true;
    const run = () => { if (!document.hidden) call('/child-dedications/mine').then((d) => on && setItems(d.items ?? [])).catch(() => {}); };
    run();
    const h = setInterval(run, 30_000);
    return () => { on = false; clearInterval(h); };
  }, []);
  const recent = items.filter((r) => ['REQUESTED', 'APPROVED'].includes(r.status) || Date.now() - +new Date(r.updatedAt) < 30 * 864e5);
  if (!recent.length) return null;
  return (
    <Card title="Child dedication" action={<a href="/privacy-centre">Request or view</a>}>
      <ul className="rd-list">{recent.map((r) => <li key={r.id}><span><b>{r.childName}</b> <small>{r.requestNo}</small></span><small>{line(r)}</small></li>)}</ul>
    </Card>
  );
}