'use client';
import { useState } from 'react';
import { call } from '../lib/api';

export default function ImportBox({ path, title, extra, onDone }: { path: string; title: string; extra?: object; onDone?: () => void }) {
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [rows, setRows] = useState<{ label: string; status: string }[]>([]);
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');

  async function send(f: { name: string; data: string }, commit: boolean) {
    setNote('Working…');
    try {
      setRows(await call(path, { ...f, ...extra, commit, password }));
      setNote(commit ? 'Imported.' : 'Check the rows below, then import.');
      if (commit) { setFile(null); onDone?.(); }
    } catch (e) { setRows([]); setNote((e as Error).message); }
  }

  return (
    <section>
      <h3>{title}</h3>
      <input type="file" accept=".xlsx,.csv,.pdf" onChange={(e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          const next = { name: f.name, data: String(reader.result).split(',')[1] };
          setFile(next);
          send(next, false);
        };
        reader.readAsDataURL(f);
      }} />
      <input type="password" autoComplete="off" aria-label="PDF password" placeholder="PDF password, if protected" value={password} onChange={(e) => setPassword(e.target.value)} />
      {file && !rows.length && <button onClick={() => send(file, false)}>Check again</button>}
      {file && rows.length > 0 && <button onClick={() => send(file, true)}>Import</button>}
      <p role="status">{note}</p>
      {rows.map((r, i) => <p key={i}>{r.label}: <b>{r.status}</b></p>)}
    </section>
  );
}