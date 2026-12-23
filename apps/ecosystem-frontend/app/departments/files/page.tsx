'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useGovernance } from '../../../components/useGovernance';
import { call, download } from '../../../lib/api';

function Files({ item }: { item: any }) {
  const [files, setFiles] = useState<any[] | null>(null);
  const [note, setNote] = useState('');
  const load = () => call(`/attachments/${item.id}`).then(setFiles).catch((e) => setNote(e.message));
  function upload(f?: File) {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => call(`/attachments/${item.id}`, { title: f.name, mimeType: f.type, data: String(reader.result).split(',')[1] })
      .then(() => { setNote('Uploaded'); load(); }).catch((e) => setNote(e.message));
    reader.readAsDataURL(f);
  }
  return (
    <section>
      <b>{item.title}</b> ({item.status.toLowerCase().replace(/_/g, ' ')}) <button onClick={load}>Show files</button>
      <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(e) => upload(e.target.files?.[0])} />
      <p role="status">{note}</p>
      {files?.map((f) => <button key={f.id} onClick={() => download(`/attachment-file/${f.id}`, f.title).catch((e) => setNote(e.message))}>{f.title}</button>)}
    </section>
  );
}

export default function AgendaFiles() {
  const { data } = useGovernance();
  return (
    <>
      <p><Link href="/departments">Back to departments</Link></p>
      <h2>Agenda attachments</h2>
      {data?.items.map((i: any) => <Files key={i.id} item={i} />)}
    </>
  );
}