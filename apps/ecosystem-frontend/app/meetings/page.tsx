'use client';
import './meetings.css';
import Attachments from '../../components/Attachments';
import MinutesTemplate from '../../components/governance/MinutesTemplate';
import Recusal from '../../components/governance/Recusal';
import { useEffect, useState } from 'react';
import LiveAudio from '../../components/governance/LiveAudio';
import { useLoad } from '../../components/useLoad';
import { call, download } from '../../lib/api';
import { Columns, Donut } from '../../components/Charts';
import { Card, Empty, Kpi, Pill, fmtDay, fmtWhen, label, Tabs } from '../../components/ui';

const rate = (m: any) => (m.attendance.length ? Math.round((100 * m.attendance.filter((a: any) => a.status === 'PRESENT').length) / m.attendance.length) : 0);

export default function Meetings() {
  const { data, error, run, send } = useLoad('/meetings');
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [archive, setArchive] = useState(false);
  useEffect(() => { const t = setInterval(() => run(), 20000); return () => clearInterval(t); }, []);
  if (!data) return <p className="error">{error || 'Loading...'}</p>;
  const all: any[] = data.meetings, manage: boolean = data.canManage;
  const closed = all.filter((m) => m.status === 'CLOSED');
  const res = all.flatMap((m) => m.resolutions);
  const late = res.filter((r: any) => ['OPEN', 'IN_PROGRESS'].includes(r.status) && r.dueOn && new Date(r.dueOn) < new Date(Date.now() - 864e5));
  const shown = all.filter((m) => ['CLOSED', 'CANCELLED'].includes(m.status) === archive && `${m.title} ${m.committee.name} ${m.minutesText ?? ''} ${m.resolutions.map((r: any) => r.text).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const m = shown.find((x) => x.id === sel) ?? shown[0];
  const live = manage && m?.status === 'IN_PROGRESS', planned = m?.status === 'SCHEDULED';
  const post = (action: string, body: object = {}) => run(() => call(`/meetings/${m.id}/${action}`, body));
  const get = (path: string, name: string) => run(() => download(path, name));
  const ask = (question: string, then: (v: string) => void) => { const v = window.prompt(question); if (v) then(v); };

  return (
    <div className="mt">
      <div className="gx-hero">
        <h2>Meetings, minutes and resolutions</h2>
        <p>Schedule, record and follow up every committee decision.</p>
        <button className="gx-btn light" onClick={() => get('/meetings/resolutions.pdf', 'resolutions.pdf')}>Resolution register (PDF)</button>
      </div>
      <p className="error">{error}</p>
      <div className="gx-kpis">
        <Kpi title="Upcoming" value={all.filter((x) => x.status === 'SCHEDULED').length} color="#14324A" />
        <Kpi title="Average attendance" value={`${closed.length ? Math.round(closed.reduce((t, x) => t + rate(x), 0) / closed.length) : 0}%`} color="#1F6F6B" />
        <Kpi title="Open resolutions" value={res.filter((r: any) => ['OPEN', 'IN_PROGRESS'].includes(r.status)).length} color="#C08A1E" />
        <Kpi title="Overdue" value={late.length} color="#B23A48" />
      </div>
      <div className="gx-grid2">
        <Card title="Attendance by meeting (%)">
          {closed.length ? <Columns labels={closed.slice(0, 8).reverse().map((x) => fmtDay(x.startsAt).slice(0, 6))} values={closed.slice(0, 8).reverse().map(rate)} color="#1F6F6B" /> : <Empty>Close a meeting to see this.</Empty>}
        </Card>
        <Card title="Resolutions">
          <Donut sub="resolutions" data={[['OPEN', '#C08A1E'], ['IN_PROGRESS', '#14324A'], ['COMPLETED', '#1F6F6B'], ['CANCELLED', '#9fb3c8']].map(([s, color]) => ({ label: label(s), color, value: res.filter((r: any) => r.status === s).length }))} />
        </Card>
      </div>

      {manage && (
        <Card title="Schedule a meeting">
          <form className="gx-form" onSubmit={send('/meetings')}>
            <label>Committee<select name="committeeId" required>{data.committees.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Title<input name="title" required /></label>
            <label>Date and time<input name="startsAt" type="datetime-local" required /></label>
            <label>Venue<input name="venue" /></label>
            <div><button className="gx-btn">Schedule and notify</button></div>
          </form>
        </Card>
      )}

      <Card title="Meetings">
        <Tabs tabs={[['current', 'Upcoming and live'], ['archive', 'Archive']]} value={archive ? 'archive' : 'current'} onChange={(v) => setArchive(v === 'archive')} />
        <div className="gx-row">
          <input aria-label="Search meetings" placeholder="Search titles, minutes, resolutions" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Meeting" value={m?.id ?? ''} onChange={(e) => setSel(e.target.value)}>
            {shown.map((x) => <option key={x.id} value={x.id}>{fmtDay(x.startsAt)}: {x.committee.name}, {x.title}</option>)}
          </select>
        </div>
      </Card>

      {!m ? <Empty>No meetings yet.</Empty> : (
        <div key={m.id}>
          {m.committee.type === 'CHURCH_BOARD' && m.status === 'IN_PROGRESS' && <LiveAudio meetingId={m.id} />}
          <Card title={`${m.title} (${m.committee.name})`} action={<Pill value={m.status} />}>
            <p className="gx-muted">{fmtWhen(m.startsAt)}{m.venue ? `, ${m.venue}` : ''}. Quorum: {m.committee.quorum ?? 'not set'}</p>
            <div className="gx-row">
              <button className="gx-btn ghost" onClick={() => get(`/meetings/${m.id}/agenda.pdf`, 'agenda.pdf')}>Agenda (PDF)</button>
              {(manage || m.status === 'CLOSED') && <>
                <button className="gx-btn ghost" onClick={() => get(`/meetings/${m.id}/pdf`, 'minutes.pdf')}>Minutes (PDF)</button>
                <button className="gx-btn ghost" onClick={() => get(`/meetings/${m.id}/attendance.pdf`, 'attendance.pdf')}>Attendance (PDF)</button>
              </>}
              {manage && planned && <>
                <button className="gx-btn" onClick={() => post('open')}>Open meeting</button>
                <button className="gx-btn ghost" onClick={() => post('remind')}>Send reminder</button>
                <button className="gx-btn ghost" onClick={() => ask('New date and time (YYYY-MM-DDTHH:MM)', (startsAt) => post('reschedule', { startsAt }))}>Reschedule</button>
                <button className="gx-btn ghost danger" onClick={() => ask('Reason for cancelling', (reason) => post('cancel', { reason }))}>Cancel meeting</button>
              </>}
              {manage && <button className="gx-btn ghost" onClick={() => ask('Members needed for quorum (0 for none)', (quorum) => run(() => call(`/meetings/quorum/${m.committee.id}`, { quorum })))}>Set quorum</button>}
            </div>
          </Card>

          {live && (
            <Card title={`Attendance (${rate(m)}% present)`}>
              {!m.people.length && <Empty>No members are appointed to this committee yet.</Empty>}
              {m.people.map((p: any) => (
                <div className="gx-row" key={p.id}><b style={{ minWidth: 180 }}>{p.fullName}</b>
                  {['PRESENT', 'ABSENT', 'APOLOGY'].map((s) => <button key={s} className={`gx-chip ${m.attendance.some((a: any) => a.userId === p.id && a.status === s) ? 'on' : ''}`} onClick={() => post('attendance', { userId: p.id, status: s })}>{label(s)}</button>)}
                </div>
              ))}
            </Card>
          )}

          <Card title="Agenda and decisions">
            {!m.agendaItems.length && <Empty>No agenda items.</Empty>}
            {m.agendaItems.map((i: any) => (
              <div key={i.id}>
                <p><b>{i.title}</b> <Pill value={i.status} /><br />{i.background}{i.boardDecision && ` Decision: ${i.boardDecision}`}</p>
                <Attachments itemId={i.id} canAdd={manage && (planned || live)} />
                {m.committee.type === 'CHURCH_BOARD' && <Recusal itemId={i.id} />}
                {live && i.status === 'SCHEDULED' && (
                  <form className="gx-form" onSubmit={(e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(e.currentTarget)); run(() => call(`/governance/items/${i.id}/decide`, body)); }}>
                    <label className="wide">Decision<input name="boardDecision" required /></label>
                    <label>Outcome<select name="outcome" defaultValue="APPROVED"><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="DEFERRED">Deferred</option></select></label>
                    <label>For<input name="votesFor" type="number" min="0" /></label>
                    <label>Against<input name="votesAgainst" type="number" min="0" /></label>
                    <label>Abstained<input name="votesAbstain" type="number" min="0" /></label>
                    <label className="wide">Resolution to follow up (optional)<input name="resolution" /></label>
                    <div className="gx-row"><button className="gx-btn">Record decision</button>
                      <button type="button" className="gx-btn ghost" onClick={() => ask('Reason for deferring', (comment) => run(() => call(`/governance/items/${i.id}/defer`, { comment })))}>Defer</button></div>
                  </form>
                )}
              </div>
            ))}
            {manage && (planned || live) && (
              <form className="gx-form" onSubmit={send(`/meetings/${m.id}/agenda`)}>
                <label>Agenda item<input name="title" required /></label>
                <label>Background<input name="background" /></label>
                <div><button className="gx-btn ghost">Add item</button></div>
              </form>
            )}
          </Card>

          {live ? (
            <Card title="Minutes">
              <form onSubmit={(e) => { e.preventDefault(); post('minutes', Object.fromEntries(new FormData(e.currentTarget))); }}>
                <MinutesTemplate meetingId={m.id} />
                <textarea name="minutesText" aria-label="Minutes" rows={10} defaultValue={m.minutesText ?? ''} />
                <button className="gx-btn">Save minutes</button>
              </form>
              <button className="gx-btn ghost" onClick={() => { if (window.confirm('Close the meeting? The record will be final.')) post('close'); }}>Close meeting</button>
            </Card>
          ) : m.minutesText && <Card title="Minutes"><p style={{ whiteSpace: 'pre-wrap' }}>{m.minutesText}</p></Card>}

          <Card title="Resolutions and actions">
            {m.resolutions.map((r: any) => (
              <div key={r.id}>
                <p><b>{r.reference}</b> <Pill value={r.status} /> {r.text}<br /><span className="gx-muted">{r.assignee ?? 'Unassigned'}, due {fmtDay(r.dueOn)}</span></p>
                {manage && (
                  <form className="gx-row" onSubmit={send(`/meetings/resolutions/${r.id}`)}>
                    <select name="status" aria-label="Status" defaultValue={r.status}>{['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                    <input name="note" placeholder="Progress note" required />
                    <button className="gx-btn ghost">Update</button>
                  </form>
                )}
              </div>
            ))}
            {!m.resolutions.length && <Empty>No resolutions.</Empty>}
            {live && (
              <form className="gx-form" onSubmit={send(`/meetings/${m.id}/resolutions`)}>
                <label className="wide">New resolution<input name="text" required /></label>
                <label>Action owner<input name="assignee" /></label>
                <label>Due date<input name="dueOn" type="date" /></label>
                <div><button className="gx-btn">Add resolution</button></div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}