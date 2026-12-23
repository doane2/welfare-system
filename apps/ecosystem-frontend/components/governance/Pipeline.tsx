'use client';
import { useState } from 'react';
import AgendaCard from '../AgendaCard';
import { Drawer, Empty, fmtDay, label, tone } from '../ui';

const COLS: [string, string][] = [
  ['SUBMITTED', 'Awaiting review'], ['UNDER_REVIEW', 'Under review'], ['AMENDMENT_REQUESTED', 'Amendments'],
  ['SCHEDULED', 'On Board agenda'], ['DECIDED', 'Decided'],
];

export default function Pipeline({ data, run, clerk }: { data: any; run: (t: () => Promise<any>) => void; clerk: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const cols = clerk ? COLS : ([['DRAFT', 'My drafts'], ...COLS] as [string, string][]);
  const item = data.items.find((i: any) => i.id === sel);
  const closed = data.items.filter((i: any) => ['REJECTED', 'WITHDRAWN'].includes(i.status)).length;
  if (!data.items.length) return <Empty>No agenda items yet.</Empty>;
  return (
    <>
      <div className="gx-board">
        {cols.map(([status, title]) => {
          const rows = data.items.filter((i: any) => i.status === status).slice(0, status === 'DECIDED' ? 10 : 50);
          return (
            <div key={status} className="gx-col">
              <h4><span>{title}</span><span>{rows.length}</span></h4>
              {rows.map((i: any) => (
                <button key={i.id} className="gx-kcard" style={{ ['--c' as any]: tone(i.status) }} onClick={() => setSel(i.id)}>
                  <b>{i.title}</b>
                  <small>{i.department?.name ?? 'No department'}</small>
                  <small>Updated {fmtDay(i.updatedAt)}</small>
                </button>
              ))}
              {!rows.length && <p className="gx-muted">Nothing here</p>}
            </div>
          );
        })}
      </div>
      {closed > 0 && <p className="gx-muted">{closed} rejected or withdrawn item(s) are not shown. Open the item history to review them.</p>}
      <Drawer open={!!item} title={item ? `${item.title} (${label(item.status)})` : ''} onClose={() => setSel(null)}>
        {item && <AgendaCard key={`${item.id}-${item.updatedAt}`} item={item} leader={data.leads.includes(item.departmentId)} clerk={clerk} meetings={data.meetings} run={run} />}
      </Drawer>
    </>
  );
}
