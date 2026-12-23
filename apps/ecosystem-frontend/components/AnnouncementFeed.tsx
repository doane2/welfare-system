'use client';
import './announcements.css';
import { useEffect, useState, type FormEvent } from 'react';
import { useLoad } from './useLoad';
import { apiBase, call, download } from '../lib/api';
import { useT } from '../lib/i18n';
import { readB64 } from './rx/kit';
import { Empty, fmtDay, fmtWhen } from './ui';

const COLOR: Record<string, string> = { 'Church Clerk': '#1d5f8a', Pastor: '#8a6414', 'Communication Leader': '#0e7490', 'Deaconry Leader': '#6d28d9' };
const blank = { title: '', body: '', titleSw: '', bodySw: '', audience: 'all', expiresAt: '', mode: 'now', publishAt: '', urgent: false, pinned: false, rsvpEnabled: false };
const nairobi = (d: string) => new Date(+new Date(d) + 3 * 3600_000).toISOString().slice(0, 16);

/** Images need the session cookie, so they are fetched and shown from memory. */
function Poster({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let made = '', on = true;
    fetch(`${apiBase}/announcements/files/${id}`, { credentials: 'include', headers: { 'X-Requested-With': 'crater' } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => { if (on) { made = URL.createObjectURL(b); setUrl(made); } }).catch(() => {});
    return () => { on = false; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  return url ? <img src={url} alt={alt} style={{ display: 'block', maxWidth: '100%', maxHeight: 420, borderRadius: 12, marginTop: 10 }} /> : null;
}

function Item({ a, full, run, edit }: { a: any; full: boolean; run: (f: () => Promise<any>) => void; edit: () => void }) {
  const { lang } = useT();
  const title = (lang === 'sw' && a.titleSw) || a.title;
  const body = (lang === 'sw' && a.bodySw) || a.body;
  const say = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  useEffect(() => { if (a.live) call(`/announcements/${a.id}/seen`, {}).catch(() => {}); }, [a.id, a.live]);
  return (
    <article className={`an${a.urgent ? ' urgent' : ''}`} style={{ ['--a' as any]: COLOR[a.authorOffice] ?? '#52606d' }}>
      <div className="an-by">
        <span className="an-tag">{a.authorOffice ?? 'Church office'}{a.authorName && a.authorName !== a.authorOffice ? ` \u00b7 ${a.authorName}` : ''}</span>
        <span>{a.publishedAt ? (a.state === 'Scheduled' ? fmtWhen(a.publishedAt) : fmtDay(a.publishedAt)) : ''}{a.editedAt ? ', edited' : ''}</span>
        {a.urgent && <b>{say('Urgent', 'Dharura')}</b>}{a.pinned && <b>{say('Pinned', 'Imebandikwa')}</b>}{a.state && <b>{a.state}</b>}
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {a.files.map((f: any) => (
        <div key={f.id}>
          {f.mimeType.startsWith('image/') && <Poster id={f.id} alt={f.title} />}
          <div className="an-foot">
            <button type="button" className="gx-btn ghost sm" onClick={() => run(() => download(`/announcements/files/${f.id}`, f.title))}>{say('Download', 'Pakua')} {f.title}</button>
            {full && a.canManage && <button type="button" className="gx-btn ghost danger sm" onClick={() => window.confirm('Remove this file?') && run(() => call(`/announcements/files/${f.id}/delete`, {}))}>Remove</button>}
          </div>
        </div>
      ))}
      {a.rsvpEnabled && a.live && (
        <div className="an-foot">
          {([['YES', say('I will attend', 'Nitahudhuria')], ['NO', say('I cannot attend', 'Sitaweza')]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={a.myRsvp === k} className={`gx-btn sm ${a.myRsvp === k ? '' : 'ghost'}`} onClick={() => run(() => call(`/announcements/${a.id}/rsvp`, { answer: k }))}>{l}</button>
          ))}
        </div>
      )}
      {full && a.stats && (
        <div className="an-foot">
          <span>Seen by {a.stats.seen}</span>
          {a.rsvpEnabled && <details><summary>{a.stats.yes} attending, {a.stats.no} not</summary>{a.stats.attending.join(', ') || 'No names yet'}</details>}
        </div>
      )}
      {full && (
        <div className="an-foot">
          {a.live && <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n\n${body}`)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>}
          {a.canManage && <>
            <button type="button" className="gx-btn ghost sm" onClick={edit}>Edit</button>
            <button type="button" className="gx-btn ghost sm" onClick={() => run(() => call(`/announcements/${a.id}/archive`, { archived: !a.archivedAt }))}>{a.archivedAt ? 'Restore' : 'Archive'}</button>
            <button type="button" className="gx-btn ghost danger sm" onClick={() => window.confirm('Delete this announcement for good?') && run(() => call(`/announcements/${a.id}/delete`, {}))}>Delete</button>
          </>}
        </div>
      )}
    </article>
  );
}

export default function AnnouncementFeed({ limit }: { limit?: number }) {
  const { data, error, run } = useLoad('/announcements');
  const [f, setF] = useState<any>(blank);
  const [id, setId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [archived, setArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data) return <Empty>{error || 'Loading announcements...'}</Empty>;
  const full = !limit;
  const items = data.items.filter((a: any) => (full ? (archived ? !!a.archivedAt : !a.archivedAt) : a.live)).slice(0, limit ?? 100);
  const editing = data.items.find((a: any) => a.id === id);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const reset = () => { setF(blank); setId(''); setFile(null); setFileKey((k) => k + 1); };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (file && file.size > 2_500_000) { window.alert('The file must be under 2.5 MB'); return; }
    setBusy(true);
    run(async () => {
      try {
        const r = await call(id ? `/announcements/${id}/edit` : '/announcements', f);
        setId(r.id);
        if (file) await call(`/announcements/${r.id}/files`, { name: file.name, mimeType: file.type, data: await readB64(file) });
        reset();
      } finally { setBusy(false); }
    });
  };
  const edit = (a: any) => {
    reset(); setId(a.id);
    const later = a.state === 'Scheduled';
    setF({ title: a.title, body: a.body, titleSw: a.titleSw ?? '', bodySw: a.bodySw ?? '', urgent: a.urgent, pinned: a.pinned, rsvpEnabled: a.rsvpEnabled,
      mode: !a.publishedAt ? 'draft' : later ? 'schedule' : 'now', publishAt: later ? nairobi(a.publishedAt) : '',
      expiresAt: a.expiresAt ? nairobi(a.expiresAt).slice(0, 10) : '', audience: a.cellId ? `cell:${a.cellId}` : a.departmentId ? `dept:${a.departmentId}` : 'all' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const published = editing?.publishedAt && editing.state !== 'Scheduled';
  const action = published ? 'Save changes' : f.mode === 'draft' ? 'Save draft' : f.mode === 'schedule' ? 'Schedule' : `Publish as ${data.office}`;
  return (
    <div>
      {error && <p className="error">{error}</p>}
      {full && data.office && (
        <form className="gx-card gx-form" onSubmit={save}>
          <label className="wide">Title<input required maxLength={160} value={f.title} onChange={set('title')} /></label>
          <label className="wide">Message<textarea required rows={4} maxLength={4000} value={f.body} onChange={set('body')} /></label>
          <details className="wide">
            <summary>Kiswahili version (optional)</summary>
            <label>Kichwa<input maxLength={160} value={f.titleSw} onChange={set('titleSw')} /></label>
            <label>Ujumbe<textarea rows={4} maxLength={4000} value={f.bodySw} onChange={set('bodySw')} /></label>
          </details>
          <label>Who sees it<select value={f.audience} onChange={set('audience')}>
            <option value="all">Whole church</option>
            {data.targets.cells.map((c: any) => <option key={c.id} value={`cell:${c.id}`}>Cell: {c.name}</option>)}
            {data.targets.departments.map((d: any) => <option key={d.id} value={`dept:${d.id}`}>Department: {d.name}</option>)}
          </select></label>
          {!published && <label>When<select value={f.mode} onChange={set('mode')}><option value="now">Publish now</option><option value="schedule">Schedule</option><option value="draft">Keep as draft</option></select></label>}
          {!published && f.mode === 'schedule' && <label>Publish at (Nairobi time)<input type="datetime-local" required value={f.publishAt} onChange={set('publishAt')} /></label>}
          <label>Expires (optional)<input type="date" value={f.expiresAt} onChange={set('expiresAt')} /></label>
          <label className="wide">Poster or PDF (optional, under 2.5 MB)<input key={fileKey} type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <label className="gx-check"><input type="checkbox" checked={f.urgent} onChange={set('urgent')} /> Urgent (sends SMS when first published)</label>
          <label className="gx-check"><input type="checkbox" checked={f.pinned} onChange={set('pinned')} /> Pin to top</label>
          <label className="gx-check"><input type="checkbox" checked={f.rsvpEnabled} onChange={set('rsvpEnabled')} /> Ask who will attend</label>
          <div className="wide gx-row">
            <button className="gx-btn" disabled={busy}>{busy ? 'Saving...' : action}</button>
            {id && <button type="button" className="gx-btn ghost" onClick={reset}>Cancel</button>}
          </div>
        </form>
      )}
      {full && data.items.some((a: any) => a.canManage) && <p><button type="button" className="gx-btn ghost sm" onClick={() => setArchived(!archived)}>{archived ? 'Show current' : 'Show archived'}</button></p>}
      {items.map((a: any) => <Item key={a.id} a={a} full={full} run={run} edit={() => edit(a)} />)}
      {!items.length && <Empty>No announcements right now.</Empty>}
      {!full && <p><a href="/announcements">See all announcements</a></p>}
    </div>
  );
}