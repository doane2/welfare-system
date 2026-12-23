'use client';
import { Empty } from './ui';

export type Cel = { id: string; name: string; type: 'BIRTHDAY' | 'BAPTISM' | 'MEMBERSHIP'; on: string; daysAway: number; years: number };
export const WINDOWS = [7, 30, 60];
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const yrs = (n: number) => `${n} year${n === 1 ? '' : 's'}`;
const text = (c: Cel, own: boolean) =>
  c.type === 'BIRTHDAY' ? (own ? `Your birthday, turning ${c.years}` : `${c.name} turns ${c.years}`)
    : c.type === 'BAPTISM' ? (own ? `Your baptism anniversary, ${yrs(c.years)}` : `${c.name}: baptism anniversary, ${yrs(c.years)}`)
    : (own ? `Your membership anniversary, ${yrs(c.years)}` : `${c.name}: membership anniversary, ${yrs(c.years)}`);

export function WindowSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <select className="chip-btn" aria-label="Show celebrations for" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {WINDOWS.map((w) => <option key={w} value={w}>Next {w} days</option>)}
    </select>
  );
}

export function CelebrationList({ items, days, own = false, empty }: { items: Cel[]; days: number; own?: boolean; empty: string }) {
  const rows = items.filter((c) => c.daysAway <= days);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="rd-list">
      {rows.map((c) => (
        <li key={`${c.id}-${c.type}`}>
          <span>{text(c, own)}</span>
          {c.daysAway === 0 ? <b className="cel-today">Today</b> : <small>{day(c.on)}</small>}
        </li>
      ))}
    </ul>
  );
}