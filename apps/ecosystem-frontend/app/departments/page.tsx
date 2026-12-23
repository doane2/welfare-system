'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api';
import { useApi } from '../../components/dx/useApi';
import { Badge, Drawer, Empty, Field, Skel, useToast } from '../../components/dx/ui';

const PER_PAGE = 12;
const health = (d: any) => Math.max(0, Math.min(100, (d.leader ? 30 : 0) + (d.assistant ? 10 : 0) + Math.min(20, d.memberCount * 4) + Math.round(d.progress * 0.3) + (d.upcoming ? 10 : 0) - d.overdue * 5));
const FILTERS: [string, string, (d: any) => boolean][] = [
  ['all', 'All', (d) => d.isActive],
  ['noleader', 'No leader', (d) => d.isActive && !d.leader],
  ['overdue', 'Overdue', (d) => d.isActive && d.overdue > 0],
  ['archived', 'Archived', (d) => !d.isActive],
];

export default function Departments() {
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const { data, error, loading, reload } = useApi('/departments?archived=1');
  const { push, node } = useToast();

  useEffect(() => {
    if (data && data.items.length === 1 && !data.canManage) router.replace(`/departments/${data.items[0].id}`);
  }, [data, router]);

  const all: any[] = data?.items ?? [];
  const test = FILTERS.find((f) => f[0] === filter)![2];
  const found = all.filter((d) => test(d) && d.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const t = data?.totals;

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try { await call('/departments', Object.fromEntries(new FormData(e.currentTarget))); push('Department added'); setAdding(false); reload(); }
    catch (x) { push((x as Error).message, true); }
  }

  return (
    <div className="dx">
      <div className="dx-hero">
        <div>
          <h2>Departments</h2>
          <p>{t ? `${t.departments} ministries, ${t.members} people serving, ${t.progress}% average plan progress.` : 'Loading ministries.'}</p>
        </div>
        <div className="dx-row">
          {data?.canManage && <button className="dx-btn" onClick={() => setAdding(true)}>Add department</button>}
          <Link href="/departments/files" className="dx-btn ghost" style={{ textDecoration: 'none' }}>Agenda attachments</Link>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <input aria-label="Search departments" placeholder="Search departments" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
      <div className="dx-row">
        {FILTERS.filter((f) => data?.canManage || f[0] !== 'archived').map(([k, label, fn]) => (
          <button key={k} type="button" aria-pressed={filter === k} className={`dx-btn sm ${filter === k ? '' : 'ghost'}`} onClick={() => { setFilter(k); setPage(0); }}>{label} ({all.filter(fn).length})</button>
        ))}
      </div>
      {loading && !data && <Skel h={220} />}
      {data && !found.length && <Empty title="No departments match" hint="Try another name or filter." />}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))' }}>
        {found.slice(at * PER_PAGE, (at + 1) * PER_PAGE).map((d) => {
          const h = health(d);
          return (
            <Link key={d.id} href={`/departments/${d.id}`} className={`dx-dept ${d.isActive ? '' : 'off'}`} style={{ ['--c' as any]: d.color || '#1d5f8a' }}>
              <div className="dx-row" style={{ flexWrap: 'nowrap' }}>
                <span className="dx-ico">{d.icon || d.name[0]}</span>
                <div style={{ minWidth: 0 }}><h3>{d.name}</h3><p className="mute">{d.leader ?? 'No leader yet'}</p></div>
              </div>
              <div className="dx-mini">
                <span>{d.memberCount} members</span>
                <Badge tone={h >= 70 ? 'ok' : h >= 40 ? 'gold' : 'bad'}>Health {h}</Badge>
                {d.overdue > 0 && <Badge tone="bad">{d.overdue} overdue</Badge>}
              </div>
            </Link>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="dx-row" style={{ justifyContent: 'center' }}>
          <button className="dx-btn ghost sm" disabled={!at} onClick={() => setPage(at - 1)}>Previous</button>
          <span>Page {at + 1} of {pages}</span>
          <button className="dx-btn ghost sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button>
        </div>
      )}
      <Drawer open={adding} title="Add department" onClose={() => setAdding(false)}>
        <form onSubmit={add}>
          <Field label="Name"><input name="name" required maxLength={80} /></Field>
          <Field label="What this department does"><textarea name="description" rows={3} maxLength={500} /></Field>
          <Field label="Mission"><textarea name="mission" rows={2} maxLength={500} /></Field>
          <div className="dx-row"><Field label="Colour"><input type="color" name="color" defaultValue="#1d5f8a" /></Field><Field label="Icon (one emoji)"><input name="icon" maxLength={4} /></Field></div>
          <div className="dx-row"><button className="dx-btn">Add department</button><button type="button" className="dx-btn ghost" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      </Drawer>
      {node}
    </div>
  );
}