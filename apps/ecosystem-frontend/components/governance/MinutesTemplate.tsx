'use client';
import { useState } from 'react';
import { call } from '../../lib/api';

/** Sits inside the minutes form and fills its textarea (named minutesText) from the meeting's own data. */
export default function MinutesTemplate({ meetingId }: { meetingId: string }) {
  const [style, setStyle] = useState('standard');
  const [err, setErr] = useState('');
  async function insert(e: React.MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form;
    const ta = form?.elements.namedItem('minutesText') as HTMLTextAreaElement | null;
    if (!ta) return;
    if (ta.value.trim() && !window.confirm('Replace the minutes you have typed with this template?')) return;
    setErr('');
    try { const r = await call(`/meetings/${meetingId}/minutes-template?style=${style}`); ta.value = r.text; }
    catch (x) { setErr((x as Error).message); }
  }
  return (
    <div className="gx-row" style={{ marginBottom: 8 }}>
      <select aria-label="Minutes template" value={style} onChange={(e) => setStyle(e.target.value)}>
        <option value="standard">Standard minutes</option>
        <option value="brief">Brief (decisions only)</option>
      </select>
      <button type="button" className="gx-btn ghost sm" onClick={insert}>Insert template</button>
      <span className="error">{err}</span>
    </div>
  );
}