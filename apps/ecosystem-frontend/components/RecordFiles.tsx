'use client';
import { useState } from 'react';
import { call, download } from '../lib/api';

export default function RecordFiles({ entity, id, manage }: { entity: 'Event' | 'Asset'; id: string; manage: boolean }) {
  const [files, setFiles] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const load = () => call(`/calendar/files/${entity}/${id}`).then(setFiles);
  const act = (fn: () => Promise<unknown>) => { setError(''); fn().catch((e) => setError(e.message)); };
  const upload = (f?: File) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => act(async () => { await call(`/calendar/files/${entity}/${id}`, { name: f.name, mimeType: f.type, data: String(reader.result).split(',')[1] }); await load(); });
    reader.readAsDataURL(f);
  };
  if (!files) return <button type="button" className="gx-btn ghost sm" onClick={() => act(load)}>Files</button>;
  return (
    <div>
      {error && <p className="error">{error}</p>}
      {files.map((f) => (
        <div key={f.id} className="gx-row">
          <button type="button" className="gx-btn ghost sm" onClick={() => act(() => download(`/calendar/file/${f.id}`, f.title))}>{f.title}</button>
          {manage && <button type="button" className="gx-btn ghost danger sm" onClick={() => window.confirm('Delete this file?') && act(async () => { await call(`/calendar/file/${f.id}/delete`, {}); await load(); })}>Delete</button>}
        </div>
      ))}
      {!files.length && <small className="gx-muted">No files.</small>}
      {manage && <input type="file" aria-label="Attach file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => upload(e.target.files?.[0])} />}
    </div>
  );
}