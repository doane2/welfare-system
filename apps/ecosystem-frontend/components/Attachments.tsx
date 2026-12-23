'use client';
import { useState } from 'react';
import { call, download } from '../lib/api';

export default function Attachments({ itemId, canAdd }: { itemId: string; canAdd: boolean }) {
  const [files, setFiles] = useState<any[] | null>(null);
  const [note, setNote] = useState('');
  const fail = (e: Error) => setNote(e.message);
  const load = () => call(`/attachments/${itemId}`).then(setFiles).catch(fail);
  function upload(input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > 2_000_000) return setNote('Files must be under 2 MB');
    const reader = new FileReader();
    reader.onload = () => {
      setNote('Uploading...');
      call(`/attachments/${itemId}`, { title: f.name, mimeType: f.type, data: String(reader.result).split(',')[1] })
        .then(() => { setNote('Attached'); load(); }).catch(fail);
    };
    reader.readAsDataURL(f);
  }
  return (
    <div className="gx-row" style={{ marginBottom: 12 }}>
      <button type="button" className="gx-btn ghost sm" onClick={load}>Show files</button>
      {canAdd && <label className="gx-muted">Attach a file <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(e) => upload(e.target)} /></label>}
      {files?.map((f) => <button type="button" key={f.id} className="gx-chip" onClick={() => download(`/attachment-file/${f.id}`, f.title).catch(fail)}>{f.title}</button>)}
      {files && !files.length && <span className="gx-muted">No files</span>}
      <span className="gx-muted" role="status">{note}</span>
    </div>
  );
}