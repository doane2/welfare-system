'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useLoad } from '../../../components/useLoad';
import { call, download } from '../../../lib/api';
import MemberPicker from '../../../components/governance/MemberPicker';
import { Donut, StackedBar, Timeline } from '../../../components/Charts';
import { Card, Drawer, Empty, Kpi, Pill, Tabs, fmtDay, fmtWhen, label, tone } from '../../../components/ui';

const TABS: [string, string][] = [['roster', 'Roster and terms'], ['meetings', 'Meetings'], ['agenda', 'Agenda'], ['resolutions', 'Resolutions'], ['history', 'History']];
const POSITIONS = ['CHAIRPERSON', 'VICE_CHAIRPERSON', 'SECRETARY', 'TREASURER', 'MEMBER'];
const AGENDA = ['SUBMITTED', 'UNDER_REVIEW', 'AMENDMENT_REQUESTED', 'SCHEDULED', 'DECIDED', 'REJECTED', 'WITHDRAWN', 'DRAFT'];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (months: number) => { const d = new Date(); d.setMonth(d.getMonth() + months); return iso(d); };
type Run = (t: () => Promise<any>) => void;

function AppointForm({ c, run }: { c: any; run: Run }) {
  const [who, setWho] = useState<any>(null);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form)), memberId: who?.id };
    run(async () => {
      const r = await call(`/committees/${c.id}/members`, body);
      if (r?.temporaryPassword) alert(`Temporary password, shown once: ${r.temporaryPassword}`);
      form.reset();
      setWho(null);
    });
  };
  return (
    <form className="gx-form" onSubmit={submit}>
      <div className="wide"><MemberPicker label="Find a member in the church register" value={who} onPick={setWho} /></div>
      <label>Position<select name="position" defaultValue="MEMBER">{POSITIONS.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></label>
      <label>Term starts<input name="startsAt" type="date" defaultValue={iso(new Date())} /></label>
      <label>Term ends<input name="endsAt" type="date" defaultValue={plus(c.termMonths)} /></label>
      <div className="wide"><button className="gx-btn" disabled={!who}>Add to committee</button></div>
    </form>
  );
}
export default function CommitteePage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, run } = useLoad(`/committees/${id}`);
  const acc = useLoad(`/committees/${id}/access`);
  const [tab, setTab] = useState('roster');
  const [panel, setPanel] = useState<null | 'settings' | { seat: any }>(null);
  if (!data) return <p className="error">{error || 'Loading...'}</p>;

  const c = data.committee, manage: boolean = data.canManage, seatManage: boolean = !!(data.canManage || acc.data?.canManage);
  const active = data.members.filter((m: any) => m.state === 'ACTIVE');
  const past = data.members.filter((m: any) => m.state !== 'ACTIVE');
  const openRes = data.resolutions.filter((r: any) => ['OPEN', 'IN_PROGRESS'].includes(r.status)).length;
  const resBy = (s: string) => data.resolutions.filter((r: any) => r.status === s).length;
  const agendaBy = (s: string) => data.agenda.filter((a: any) => a.status === s).length;
  const retire = (m: any) => { const reason = prompt(`Reason for retiring ${m.name}`); if (reason) run(() => call(`/committees/${c.id}/members/${m.id}/retire`, { reason })); };
  const archive = () => { const reason = prompt('Reason for archiving this committee'); if (reason) run(() => call(`/committees/${c.id}/archive`, { reason })); };

  return (
    <>
      <div className="gx-hero">
        <a className="gx-back" href="/committees">&larr; All committees</a>
        <h2>{c.name}</h2>
        <p>{c.description ?? c.department?.name ?? 'No description yet'}</p>
        <div className="gx-row">
          <Pill value={c.type} />
          {c.isConfidential && <Pill value="REVOKED" text="Confidential" />}
          {c.archivedAt && <Pill value="CANCELLED" text={`Archived: ${c.archiveReason ?? ''}`} />}
          {manage && <button className="gx-btn light" onClick={() => setPanel('settings')}>Settings</button>}
          {manage && !c.archivedAt && c.type !== 'CHURCH_BOARD' && <button className="gx-btn light" onClick={archive}>Archive</button>}
          {manage && c.archivedAt && <button className="gx-btn light" onClick={() => run(() => call(`/committees/${c.id}/restore`, {}))}>Restore</button>}
        </div>
      </div>
      <p className="error">{error}</p>

      <div className="gx-kpis">
        <Kpi title="Serving now" value={active.length} color="#0e9aa7" />
        <Kpi title="Quorum" value={c.quorum ?? 'Not set'} color="#7c5cd6" />
        <Kpi title="Default term" value={`${c.termMonths} mo`} color="#1d5f8a" />
        <Kpi title="Open resolutions" value={openRes} color="#c99a2e" />
      </div>
      <div className="gx-grid2">
        <Card title="Resolutions"><Donut sub="resolutions" data={['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => ({ label: label(s), value: resBy(s), color: tone(s) }))} /></Card>
        <Card title="Agenda items"><StackedBar segments={AGENDA.map((s) => ({ label: label(s), value: agendaBy(s), color: tone(s) }))} /></Card>
      </div>

      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === 'roster' && (
        <>
          <Card title="Term timeline">
            <Timeline rows={data.members.map((m: any) => ({
              label: `${m.name} (${label(m.position)})`, start: m.startsAt, end: m.revokedAt ?? m.endsAt, color: tone(m.position),
              faded: m.state !== 'ACTIVE', note: `${m.name}: ${label(m.state)}`,
            }))} />
          </Card>
          <Card title="Current members">
            {active.length ? (
              <div className="scroll"><table>
                <thead><tr><th>Name</th><th>Position</th><th>Term</th>{seatManage && <th />}</tr></thead>
                <tbody>{active.map((m: any) => {
                  const days = m.endsAt ? Math.ceil((+new Date(m.endsAt) - Date.now()) / 864e5) : null;
                  return (
                    <tr key={m.id}>
                      <td><b>{m.name}</b>{m.email && <small style={{ display: 'block' }}>{m.email}</small>}</td>
                      <td><Pill value={m.position} /></td>
                      <td>{fmtDay(m.startsAt)} to {m.endsAt ? fmtDay(m.endsAt) : 'open'}{days !== null && days <= 60 && <small style={{ display: 'block', color: '#e08a1e' }}>Ends in {days} day(s)</small>}</td>
                      {seatManage && <td>{manage && <button className="gx-btn ghost sm" onClick={() => setPanel({ seat: m })}>Edit term</button>} <button className="gx-btn ghost danger sm" onClick={() => retire(m)}>Retire</button></td>}
                    </tr>
                  );
                })}</tbody>
              </table></div>
            ) : <Empty>No one is serving yet.</Empty>}
          </Card>
          {c.type === 'CHURCH_BOARD' && <Card title="Church Board membership"><p className="gx-muted">Board seats are automatic: department leaders, the Church Clerk and the Treasurer, plus the Pastor, Elders and Deacons added by the Church Clerk. <a href="/clerk/governance">Manage the Church Board</a>.</p></Card>}
          {seatManage && !c.archivedAt && c.type !== 'CHURCH_BOARD' && <Card title="Add a member from the church register"><AppointForm c={c} run={run} /></Card>}
          {past.length > 0 && (
            <Card title="Past members (history is kept)">
              <div className="scroll"><table>
                <thead><tr><th>Name</th><th>Position</th><th>Term</th><th>Outcome</th></tr></thead>
                <tbody>{past.map((m: any) => (
                  <tr key={m.id}><td>{m.name}</td><td>{label(m.position)}</td><td>{fmtDay(m.startsAt)} to {fmtDay(m.revokedAt ?? m.endsAt)}</td>
                    <td><Pill value={m.state} />{m.revokeReason && <small style={{ display: 'block' }}>{m.revokeReason}</small>}</td></tr>
                ))}</tbody>
              </table></div>
            </Card>
          )}
        </>
      )}

      {tab === 'meetings' && (
        <Card title="Recent meetings">
          {data.meetings.length ? (
            <div className="scroll"><table>
              <thead><tr><th>Meeting</th><th>When</th><th>Status</th><th>Present</th>{manage && <th />}</tr></thead>
              <tbody>{data.meetings.map((m: any) => (
                <tr key={m.id}><td><b>{m.title}</b><small style={{ display: 'block' }}>{m.venue ?? ''}</small></td><td>{fmtWhen(m.startsAt)}</td><td><Pill value={m.status} /></td>
                  <td>{m.recorded ? `${m.present} of ${m.recorded}` : '-'}</td>
                  {manage && <td><button className="gx-btn ghost sm" onClick={() => run(() => download(`/meetings/${m.id}/pdf`, 'minutes.pdf'))}>Minutes PDF</button></td>}</tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No meetings yet.</Empty>}
        </Card>
      )}

      {tab === 'agenda' && (
        <Card title="Agenda items">
          {data.agenda.length ? (
            <ul className="gx-trail">{data.agenda.map((a: any) => (
              <li key={a.id}><b>{a.title}</b> <Pill value={a.status} />
                <small>{a.department ?? 'No department'} | updated {fmtDay(a.updatedAt)}</small>
                {a.boardDecision && <small>Decision: {a.boardDecision}{a.votesFor !== null && ` (for ${a.votesFor}, against ${a.votesAgainst ?? 0}, abstained ${a.votesAbstain ?? 0})`}</small>}
              </li>
            ))}</ul>
          ) : <Empty>No agenda items.</Empty>}
        </Card>
      )}

      {tab === 'resolutions' && (
        <Card title="Resolutions" action={<a className="gx-btn ghost sm" href="/committees">Open register</a>}>
          {data.resolutions.length ? (
            <ul className="gx-trail">{data.resolutions.map((r: any) => (
              <li key={r.id}><b>{r.reference}</b> <Pill value={r.status} /> {r.text}
                <small>{r.assignee ?? 'Unassigned'} | due {fmtDay(r.dueOn)} | {r.meeting}{r.latest ? ` | latest: ${r.latest}` : ''}</small></li>
            ))}</ul>
          ) : <Empty>No resolutions yet.</Empty>}
        </Card>
      )}

      {tab === 'history' && (
        <Card title="Audit trail">
          {manage ? (data.audit.length
            ? <ul className="gx-trail">{data.audit.map((a: any) => <li key={a.id}><b>{label(a.action.replace(/\./g, ' '))}</b> by {a.by}<small>{fmtWhen(a.at)}{a.details?.reason ? ` - ${a.details.reason}` : ''}{a.details?.name ? ` - ${a.details.name}` : ''}</small></li>)}</ul>
            : <Empty>No recorded changes yet.</Empty>) : <Empty>Only the Church Clerk can view the audit trail.</Empty>}
        </Card>
      )}

      <Drawer open={panel === 'settings'} title="Committee settings" onClose={() => setPanel(null)}>
        <form className="gx-form" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body = { name: f.get('name'), description: f.get('description'), quorum: f.get('quorum'), termMonths: f.get('termMonths'), isConfidential: f.get('isConfidential') === 'on' };
          run(async () => { await call(`/committees/${c.id}/update`, body); setPanel(null); });
        }}>
          <label className="wide">Name<input name="name" defaultValue={c.name} disabled={c.type === 'CHURCH_BOARD'} required /></label>
          <label className="wide">Description<textarea name="description" defaultValue={c.description ?? ''} /></label>
          <label>Quorum<input name="quorum" type="number" min="1" defaultValue={c.quorum ?? ''} /></label>
          <label>Default term (months)<input name="termMonths" type="number" min="1" max="60" defaultValue={c.termMonths} /></label>
          <label className="gx-check wide"><input name="isConfidential" type="checkbox" defaultChecked={c.isConfidential} /> Confidential: only its members and the Clerk can see it</label>
          <div className="wide"><button className="gx-btn">Save settings</button></div>
        </form>
      </Drawer>

      <Drawer open={!!panel && panel !== 'settings'} title="Edit term" onClose={() => setPanel(null)}>
        {panel && panel !== 'settings' && (
          <form className="gx-form" onSubmit={(e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            const seat = panel.seat;
            run(async () => { await call(`/committees/${c.id}/members/${seat.id}/update`, body); setPanel(null); });
          }}>
            <p className="wide"><b>{panel.seat.name}</b></p>
            <label>Position<select name="position" defaultValue={panel.seat.position}>{POSITIONS.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></label>
            <label>Term ends<input name="endsAt" type="date" required defaultValue={panel.seat.endsAt ? String(panel.seat.endsAt).slice(0, 10) : plus(c.termMonths)} /></label>
            <div className="wide"><button className="gx-btn">Save</button></div>
          </form>
        )}
      </Drawer>
    </>
  );
}
