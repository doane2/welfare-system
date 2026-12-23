'use client';
import { useState } from 'react';
import AnnouncementFeed from '../../components/AnnouncementFeed';
import { useLoad } from '../../components/useLoad';
import { call, download } from '../../lib/api';
import { AreaChart, Donut, HBars } from '../../components/Charts';
import { Card, Empty, Kpi, Pill, Tabs, fmtDay, label } from '../../components/ui';

const COLORS = ['#1d5f8a', '#c99a2e', '#0e9aa7', '#7c5cd6', '#9fb3c8'];
const slices = (xs: any[]) => xs.map((x, i) => ({ label: label(x.label), value: x.value, color: COLORS[i % 5] }));

export default function Church() {
  const { data, error, run, send } = useLoad('/church');
  const [tab, setTab] = useState('me');
  const [edit, setEdit] = useState<any>(null);
  const [found, setFound] = useState<any[] | null>(null);
  if (!data) return <p className="error">{error || 'Loading...'}</p>;
  const { me, admin, manage } = data;
  const tabs: [string, string][] = [['me', 'My profile'], ['news', 'Announcements'], ['docs', 'Documents'], ...(manage ? [['stats', 'Statistics'], ['archive', 'Archive']] as [string, string][] : [])];

  function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, values = new FormData(form), f = values.get('file') as File;
    const reader = new FileReader();
    reader.onload = () => run(async () => {
      await call('/church/documents', { title: f.name, mimeType: f.type, confidential: values.get('confidential') === 'on', data: String(reader.result).split(',')[1] });
      form.reset();
    });
    reader.readAsDataURL(f);
  }

  return (
    <>
      <div className="gx-hero"><h2>Church portal</h2><p>Your details, church notices and shared records.</p></div>
      <p className="error">{error}</p>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'me' && (me ? (
        <Card title={`${me.fullName} (${me.membershipNo})`} action={<Pill value={me.status} />}>
          <p>Phone: {me.phone ?? '-'}<br />Prayer cell: {me.cells.join(', ') || 'None'}<br />Departments: {me.departments.join(', ') || 'None'}</p>
          <form className="gx-form" onSubmit={send('/church/profile')}>
            <label>Email<input name="email" type="email" defaultValue={me.email ?? ''} /></label>
            <label>Next of kin<input name="nextOfKinName" defaultValue={me.nextOfKinName ?? ''} /></label>
            <label>Next of kin phone<input name="nextOfKinPhone" defaultValue={me.nextOfKinPhone ?? ''} /></label>
            <div><button className="gx-btn">Save my details</button></div>
          </form>
        </Card>
      ) : <Empty>No member record is linked to this account.</Empty>)}

      {tab === 'news' && <AnnouncementFeed />}

      {tab === 'docs' && (
        <Card title="Document library">
          {manage && (
            <form className="gx-row" onSubmit={upload}>
              <input type="file" name="file" required accept=".pdf,.docx,.png,.jpg,.jpeg" />
              <label><input type="checkbox" name="confidential" /> Clerk and Administrator only</label>
              <button className="gx-btn">Upload</button>
            </form>
          )}
          <ul className="gx-trail">{data.documents.map((d: any) => (
            <li key={d.id}><button className="link" onClick={() => run(() => download(`/church/documents/${d.id}`, d.title))}>{d.title}</button>
              <small>Version {d.version}, {fmtDay(d.createdAt)}{d.isConfidential ? ', confidential' : ''}</small></li>
          ))}</ul>
          {!data.documents.length && <Empty>No documents yet.</Empty>}
        </Card>
      )}

      {tab === 'stats' && admin && (
        <>
          <div className="gx-kpis">
            <Kpi title="Members on record" value={admin.total} />
            {admin.sms.map((s: any) => <Kpi key={s.label} title={`SMS ${label(s.label)}`} value={s.value} color={s.label === 'FAILED' ? '#d64545' : '#2f9e6f'} />)}
          </div>
          <div className="gx-grid2">
            <Card title="Membership status"><Donut sub="members" data={slices(admin.status)} /></Card>
            <Card title="Gender"><Donut sub="members" data={slices(admin.gender)} /></Card>
            <Card title="Records over 12 months"><AreaChart labels={admin.growth.map((g: any) => g.label)} series={[{ name: 'members', color: '#1d5f8a', values: admin.growth.map((g: any) => g.value) }]} /></Card>
            <Card title="Prayer cell sizes"><HBars rows={admin.cellSizes} /></Card>
          </div>
        </>
      )}

      {tab === 'archive' && manage && (
        <Card title="Historical archive">
          <form className="gx-row" onSubmit={(e) => {
            e.preventDefault();
            const q = String(new FormData(e.currentTarget).get('q'));
            run(async () => setFound(await call(`/church/archive?q=${encodeURIComponent(q)}`)));
          }}>
            <input name="q" placeholder="Search resolutions, minutes, agendas, past members" aria-label="Search the archive" />
            <button className="gx-btn">Search</button>
          </form>
          <ul className="gx-trail">{found?.map((f) => <li key={f.id}><b>{f.title}</b><small>{f.kind}, {fmtDay(f.at)}</small></li>)}</ul>
          {found && !found.length && <Empty>Nothing matched.</Empty>}
        </Card>
      )}
    </>
  );
}