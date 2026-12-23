'use client';
export const dayKey = (d: string | Date) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });

export default function MonthGrid({ month, onMonth, marks, picked, onPick }: { month: string; onMonth: (m: string) => void; marks: Record<string, number>; picked: string; onPick: (k: string) => void }) {
  const [y, m] = month.split('-').map(Number);
  const shift = (d: number) => onMonth(new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7));
  return (
    <div className="dx-card">
      <div className="dx-row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="dx-btn sm ghost" onClick={() => shift(-1)}>Previous</button>
        <b>{new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
        <button type="button" className="dx-btn sm ghost" onClick={() => shift(1)}>Next</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 8 }}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <small key={d}>{d}</small>)}
        {Array.from({ length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
          const k = `${month}-${String(i + 1).padStart(2, '0')}`;
          return <button type="button" key={k} className={`dx-btn sm ${marks[k] ? '' : 'ghost'}`} style={{ outline: picked === k ? '2px solid #c99a2e' : undefined }} onClick={() => onPick(picked === k ? '' : k)}>{i + 1}{marks[k] ? ` (${marks[k]})` : ''}</button>;
        })}
      </div>
    </div>
  );
}