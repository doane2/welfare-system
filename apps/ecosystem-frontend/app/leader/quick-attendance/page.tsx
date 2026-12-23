'use client';
import { useCallback, useEffect, useState } from 'react';
import { call } from '../../../lib/api';
import { Badge, Empty } from '../../../components/dx/ui';
import { Ring } from '../../../components/dx/charts';
import { Card, Hero, Kpis, todayNairobi } from '../../../components/rx/kit';
import { useT } from '../../../lib/i18n';

type Cell = { id: string; name: string; members: { id: string; fullName: string }[] };
type Item = { clientId: string; cellId: string; title: string; heldOn: string; presentIds: string[]; error?: string };
const QK = 'eco.qa.queue', RK = 'eco.qa.cells';
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export default function QuickAttendance() {
  const { t } = useT();
  const [cells, setCells] = useState<Cell[]>([]);
  const [queue, setQueue] = useState<Item[]>([]);
  const [online, setOnline] = useState(true);
  const [cellId, setCellId] = useState('');
  const [title, setTitle] = useState('Prayer cell meeting');
  const [date, setDate] = useState(todayNairobi());
  const [present, setPresent] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState('');

  const sync = useCallback(async (q: Item[]) => {
    if (!q.length) return;
    try {
      const r = await call('/quick-attendance/sync', { items: q.map(({ error, ...i }) => i) });
      const by = new Map<string, any>(r.results.map((x: any) => [x.clientId, x]));
      const left = q.filter((i) => { const x = by.get(i.clientId); return !x || x.status === 'error'; }).map((i) => ({ ...i, error: by.get(i.clientId)?.error }));
      setQueue(left); write(QK, left);
      setMsg(left.length ? `${left.length} could not be sent` : 'All attendance sent');
    } catch { /* offline or signed out: keep the queue on the phone */ }
  }, []);

  useEffect(() => {
    setCells(read<Cell[]>(RK, [])); setQueue(read<Item[]>(QK, [])); setOnline(navigator.onLine);
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  useEffect(() => { call('/quick-attendance/cells').then((c: Cell[]) => { setCells(c); write(RK, c); }).catch(() => {}); }, []);
  useEffect(() => { if (!cellId && cells[0]) setCellId(cells[0].id); }, [cells, cellId]);
  useEffect(() => { if (online) sync(read<Item[]>(QK, [])); }, [online, sync]);

  const cell = cells.find((c) => c.id === cellId);
  const members = cell?.members ?? [];
  const toggle = (id: string) => setPresent((p) => { const x = new Set(p); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const save = () => {
    const item: Item = { clientId: crypto.randomUUID(), cellId, title: title.trim() || 'Prayer cell meeting', heldOn: date, presentIds: [...present] };
    const q = [...queue, item];
    setQueue(q); write(QK, q); setPresent(new Set()); setMsg(t('Saved on this phone.'));
    if (navigator.onLine) sync(q);
  };
  const discard = (id: string) => { const q = queue.filter((i) => i.clientId !== id); setQueue(q); write(QK, q); };
  return (
    <div className="dx">
      <Hero icon="📶" title="Quick attendance" sub="Works without a connection. Records stay on this phone and send when you are back online.">
        <Badge tone={online ? 'ok' : 'bad'}>{online ? 'Online' : t('Offline')}</Badge>
      </Hero>
      <Kpis items={[[t('Waiting to send'), queue.length], ['Present now', present.size]]} />
      {msg && <Card><b>{msg}</b></Card>}
      {cells.length === 0 ? <Empty title="No prayer cell loaded" hint="Open this page once while online so your cell list is saved on the phone." /> : (
        <Card title="Take attendance">
          <div className="dx-grid">
            <label className="dx-field">Prayer cell<select value={cellId} onChange={(e) => { setCellId(e.target.value); setPresent(new Set()); }}>{cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="dx-field">Meeting<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></label>
            <label className="dx-field">Date<input type="date" value={date} max={todayNairobi()} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <div className="dx-row" style={{ margin: '8px 0' }}>
            <Ring value={members.length ? Math.round((100 * present.size) / members.length) : 0} size={72} color="#19c3d9" />
            <button className="dx-btn sm ghost" onClick={() => setPresent(new Set(members.map((m) => m.id)))}>{t('Select all')}</button>
            <button className="dx-btn sm ghost" onClick={() => setPresent(new Set())}>Clear</button>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {members.map((m) => <label key={m.id} className={`dx-tap ${present.has(m.id) ? 'on' : ''}`}><input type="checkbox" checked={present.has(m.id)} onChange={() => toggle(m.id)} />{m.fullName}</label>)}
          </div>
          <div className="dx-row" style={{ marginTop: 12 }}><button className="dx-btn" disabled={!cellId || !members.length} onClick={save}>{t('Save attendance')}</button></div>
        </Card>
      )}
      {queue.length > 0 && (
        <Card title="Waiting to send">
          {queue.map((i) => (
            <div className="dx-item" key={i.clientId}>
              <div><b>{cells.find((c) => c.id === i.cellId)?.name ?? 'Cell'}</b> · {i.heldOn} · {i.presentIds.length} present {i.error && <Badge tone="bad">{i.error}</Badge>}</div>
              {i.error && <button className="dx-btn sm ghost" onClick={() => discard(i.clientId)}>Discard</button>}
            </div>))}
          <button className="dx-btn" disabled={!online} onClick={() => sync(queue)}>{t('Sync now')}</button>
        </Card>
      )}
    </div>
  );
}
