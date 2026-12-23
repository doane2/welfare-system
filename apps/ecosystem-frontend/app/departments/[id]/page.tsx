'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { call, download } from '../../../lib/api';
import { useApi } from '../../../components/dx/useApi';
import { Badge, Drawer, Empty, Field, Skel, Tabs, day, kes, nice, statusTone, useAsk, useToast } from '../../../components/dx/ui';
import { Bars, Columns, Donut, MonthHeat, Ring, Timeline } from '../../../components/dx/charts';
import ElderInCharge from '../../../components/governance/ElderInCharge';
import JoinRequests from '../../../components/JoinRequests';
import { CouncilPanel } from '../../../components/governance/Councils';
import AnnouncementFeed from '../../../components/AnnouncementFeed';

const STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED'];
const ROLES = ['LEADER', 'ASSISTANT_LEADER', 'SECRETARY', 'TREASURER', 'COMMITTEE_MEMBER', 'MEMBER'];
const STATUS_COLOR: Record<string, string> = { NOT_STARTED: '#94a3b8', IN_PROGRESS: '#1d5f8a', DONE: '#15803d', BLOCKED: '#dc2626', CANCELLED: '#cbd5e1' };
const TYPE_COLOR: Record<string, string> = { ACTIVITY: '#1d5f8a', MILESTONE: '#c99a2e', EVENT: '#7c3aed', MEETING: '#0d9488' };
const TABS: [string, string][] = [['overview', 'Overview'], ['roster', 'People'], ['plan', 'Work plan'], ['calendar', 'Calendar'], ['budget', 'Budget'], ['meetings', 'Meetings'], ['documents', 'Documents'], ['elders', 'Elders in charge'], ['council', 'Council']];
const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
type Act = (fn: () => Promise<any>, ok: string, after?: () => void) => Promise<boolean>;

export default function Workspace() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState('overview');
  const [year, setYear] = useState(new Date().getFullYear());
  const [editing, setEditing] = useState(false);
  const dept = useApi(`/departments/${id}`);
  const plan = useApi(`/departments/${id}/plan?year=${year}`);
  const { push, node: toast } = useToast();
  const { ask, node: askNode } = useAsk();
  const d = dept.data;
  const color = d?.color || '#1d5f8a';
  const refreshTop = () => { dept.reload(); plan.reload(); };

  const act: Act = async (fn, ok, after) => {
    try { const res = await fn(); push(res?.note ?? ok); (after ?? refreshTop)(); return true; }
    catch (e) { push((e as Error).message, true); return false; }
  };
  async function archive() { const reason = await ask('Archive this department'); if (reason) act(() => call(`/departments/${id}/archive`, { reason }), 'Department archived'); }
  async function destroy() {
    if (!window.confirm('Delete this department permanently? This only works because it has no history.')) return;
    if (await act(() => call(`/departments/${id}`, undefined, 'DELETE'), 'Department deleted', () => router.replace('/departments'))) return;
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    const body = d.canManage ? f : { description: f.description, mission: f.mission };
    if (await act(() => call(`/departments/${id}`, body, 'PATCH'), 'Department updated')) setEditing(false);
  }

  if (dept.error && !d) return <div className="dx"><p className="error">{dept.error}</p><Link href="/departments">Back to departments</Link></div>;
  if (!d) return <div className="dx"><Skel h={120} /><Skel h={260} /></div>;

  return (
    <div className="dx">
      <div className="dx-hero" style={{ background: `radial-gradient(520px 200px at 92% -30%, ${color}aa, transparent), radial-gradient(420px 220px at 0% 130%, rgba(201,154,46,.4), transparent), linear-gradient(120deg, #0b1b2b, #123a5a)` }}>
        <div className="dx-row" style={{ flexWrap: 'nowrap', gap: 16 }}>
          <span className="dx-ico">{d.icon || d.name[0]}</span>
          <div>
            <h2>{d.name} {d.archivedAt && <Badge tone="mute">Archived</Badge>}</h2>
            <p>{d.mission || d.description || 'Add a mission so everyone knows what this department is for.'}</p>
            <p>{d.leader ? `Leader: ${d.leader}` : 'No leader appointed'}{d.assistant ? `. Assistant: ${d.assistant}` : ''}</p>
          </div>
        </div>
        <div className="dx-row">
          <Link href="/departments" className="dx-btn ghost" style={{ textDecoration: 'none' }}>All departments</Link>
          {d.canLead && !d.archivedAt && <button className="dx-btn ghost" onClick={() => setEditing(true)}>Edit profile</button>}
          <button className="dx-btn ghost" onClick={() => download(`/departments/${id}/report.pdf?year=${year}`, `${d.slug || 'department'}-${year}-work-plan.pdf`).catch((e) => push(e.message, true))}>Plan report (PDF)</button>
          {d.canManage && !d.archivedAt && <button className="dx-btn danger" onClick={archive}>Archive</button>}
          {d.canManage && d.archivedAt && <button className="dx-btn" onClick={() => act(() => call(`/departments/${id}/restore`, {}), 'Department restored')}>Restore</button>}
          {d.canManage && d.isEmpty && <button className="dx-btn danger" onClick={destroy}>Delete</button>}
        </div>
      </div>
      {d.archivedAt && <p className="error">This department is archived{d.archiveReason ? `: ${d.archiveReason}` : ''}. It is read-only until the Church Clerk restores it.</p>}

      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'overview' && <>
        {d.canLead && !d.archivedAt && <>
          <div className="dx-row">
            <button className="dx-btn" onClick={() => setTab('roster')}>Add a person</button>
            <button className="dx-btn ghost" onClick={() => setTab('plan')}>Plan an activity</button>
            <button className="dx-btn ghost" onClick={() => setTab('documents')}>Upload a report</button>
            <button className="dx-btn ghost" onClick={() => router.push('/announcements')}>Announcements</button>
          </div>
          <JoinRequests id={id} onChange={refreshTop} />
        </>}
        {plan.data ? <Overview d={d} p={plan.data} year={year} setYear={setYear} color={color} /> : <Skel h={260} />}
        <div><h3 className="rd-h">Latest announcements</h3><AnnouncementFeed limit={3} /></div>
      </>}
      {tab === 'roster' && <RosterTab id={id} act={act} ask={ask} refreshTop={refreshTop} />}
      {tab === 'plan' && (plan.data ? <PlanTab id={id} p={plan.data} year={year} setYear={setYear} act={act} /> : <Skel h={260} />)}
      {tab === 'calendar' && <CalendarTab id={id} />}
      {tab === 'budget' && <BudgetTab id={id} />}
      {tab === 'meetings' && <MeetingsTab id={id} />}
      {tab === 'documents' && <DocsTab id={id} canLead={d.canLead && !d.archivedAt} act={act} />}
      {tab === 'elders' && <ElderInCharge id={id} />}
      {tab === 'council' && <CouncilPanel departmentId={id} />}

      <Drawer open={editing} title="Edit profile" onClose={() => setEditing(false)}>
        <form onSubmit={save}>
          {d.canManage && <Field label="Name"><input name="name" defaultValue={d.name} required maxLength={80} /></Field>}
          <Field label="What this department does"><textarea name="description" rows={3} defaultValue={d.description ?? ''} maxLength={500} /></Field>
          <Field label="Mission"><textarea name="mission" rows={2} defaultValue={d.mission ?? ''} maxLength={500} /></Field>
          {d.canManage && <div className="dx-row"><Field label="Colour"><input type="color" name="color" defaultValue={d.color || '#1d5f8a'} /></Field><Field label="Icon (one emoji)"><input name="icon" defaultValue={d.icon ?? ''} maxLength={4} /></Field></div>}
          <div className="dx-row"><button className="dx-btn">Save changes</button><button type="button" className="dx-btn ghost" onClick={() => setEditing(false)}>Cancel</button></div>
        </form>
      </Drawer>
      {toast}{askNode}
    </div>
  );
}

function YearPick({ p, year, setYear }: { p: any; year: number; setYear: (y: number) => void }) {
  const cur = new Date().getFullYear();
  const years = Array.from(new Set<number>([...p.years, cur, cur + 1])).sort();
  return <select className="inline" aria-label="Plan year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select>;
}

function Overview({ d, p, year, setYear, color }: { d: any; p: any; year: number; setYear: (y: number) => void; color: string }) {
  const today = todayStr();
  const acts: any[] = p.objectives.flatMap((o: any) => o.activities);
  const miles: any[] = p.objectives.flatMap((o: any) => o.milestones.map((m: any) => ({ ...m, objective: o.title })));
  const open = (x: any) => !['DONE', 'CANCELLED'].includes(x.status);
  const overdue = miles.filter((m) => open(m) && day(m.dueOn) < today);
  const next = miles.filter((m) => open(m) && day(m.dueOn) >= today).slice(0, 6);
  const upcoming = acts.filter((a) => open(a) && day(a.startsOn) >= today).length;
  return (
    <>
      <div className="dx-row"><b>Plan year</b><YearPick p={p} year={year} setYear={setYear} /></div>
      <div className="dx-kpis">
        <div className="dx-kpi"><Ring value={p.progress} size={64} stroke={7} color={color} /><div><span>Overall progress</span></div></div>
        <div className="dx-kpi"><div><b>{p.objectives.length}</b><span>Objectives</span></div></div>
        <div className="dx-kpi"><div><b>{upcoming}</b><span>Upcoming activities</span></div></div>
        <div className="dx-kpi"><div><b style={{ color: overdue.length ? '#b00020' : undefined }}>{overdue.length}</b><span>Overdue milestones</span></div></div>
      </div>
      {!p.objectives.length ? <div className="dx-card"><Empty title={`No plan for ${year} yet`} hint={p.canEdit ? 'Open the Work plan tab and add your first objective.' : 'The department leader has not planned this year yet.'} /></div> : (
        <div className="dx-grid wide">
          <div className="dx-card"><h4>Objective progress</h4><Bars rows={p.objectives.map((o: any) => ({ label: o.title, value: o.progress, color }))} /></div>
          <div className="dx-card"><h4>Activities by status</h4><Donut parts={STATUSES.map((s) => ({ label: nice(s), value: p.byStatus[s] ?? 0, color: STATUS_COLOR[s] }))} /></div>
          <div className="dx-card"><h4>Busy months</h4><MonthHeat values={p.monthly} /></div>
          <div className="dx-card"><h4>Next milestones</h4>
            {next.length ? <Timeline items={next.map((m) => ({ key: m.id, title: m.title, sub: `Due ${day(m.dueOn)}. ${m.objective}`, color: '#c99a2e' }))} /> : <p className="mute">Nothing coming up.</p>}
            {overdue.length > 0 && <p className="error">{overdue.length} milestone{overdue.length > 1 ? 's are' : ' is'} overdue.</p>}
          </div>
        </div>
      )}
    </>
  );
}

function PlanTab({ id, p, year, setYear, act }: { id: string; p: any; year: number; setYear: (y: number) => void; act: Act }) {
  const [form, setForm] = useState<{ kind: string; oid?: string } | null>(null);
  const patch = (path: string, body: object, ok = 'Saved') => act(() => call(path, body, 'PATCH'), ok);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const body: any = Object.fromEntries(new FormData(e.currentTarget));
    const path = form.kind === 'objective' ? `/departments/${id}/objectives` : `/departments/objectives/${form.oid}/${form.kind === 'milestone' ? 'milestones' : 'activities'}`;
    if (form.kind === 'objective') body.year = year;
    if (await act(() => call(path, body), 'Saved')) setForm(null);
  }
  const today = todayStr();
  return (
    <>
      <div className="dx-row"><b>Plan year</b><YearPick p={p} year={year} setYear={setYear} />
        {p.canEdit && <button className="dx-btn" onClick={() => setForm({ kind: 'objective' })}>Add objective</button>}</div>
      {!p.objectives.length && <div className="dx-card"><Empty title={`No objectives for ${year}`} hint="An objective is a goal for the year. Add milestones and activities under it." /></div>}
      {p.objectives.map((o: any) => (
        <div className="dx-obj" key={o.id}>
          <div className="dx-row" style={{ justifyContent: 'space-between' }}>
            <b>{o.title}</b>
            <span className="dx-row">
              {p.canEdit ? <select className="inline" aria-label="Objective status" value={o.status} onChange={(e) => patch(`/departments/objectives/${o.id}`, { status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select> : <Badge tone={statusTone(o.status)}>{nice(o.status)}</Badge>}
              {p.canEdit && <button className="dx-btn ghost sm" onClick={() => window.confirm('Archive this objective?') && act(() => call(`/departments/objectives/${o.id}`, undefined, 'DELETE'), 'Objective archived')}>Archive</button>}
            </span>
          </div>
          {o.description && <p className="mute">{o.description}</p>}
          <div className="dx-prog" role="progressbar" aria-valuenow={o.progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${o.progress}%` }} /></div>
          <span className="mute">{o.progress}% complete</span>

          <h4 style={{ marginTop: 12, fontSize: 14 }}>Milestones</h4>
          {!o.milestones.length && <p className="mute">No milestones yet.</p>}
          {o.milestones.map((m: any) => (
            <div className="dx-item" key={m.id}>
              <label className="dx-row"><input type="checkbox" disabled={!p.canEdit} checked={m.status === 'DONE'} onChange={(e) => patch(`/departments/milestones/${m.id}`, { status: e.target.checked ? 'DONE' : 'NOT_STARTED' })} />{m.title}</label>
              <span className="dx-row">Due {day(m.dueOn)} {m.status !== 'DONE' && day(m.dueOn) < today && <Badge tone="bad">Overdue</Badge>}
                {p.canEdit && <button className="dx-btn ghost sm" onClick={() => act(() => call(`/departments/milestones/${m.id}`, undefined, 'DELETE'), 'Milestone removed')}>Remove</button>}</span>
            </div>
          ))}
          {p.canEdit && <button className="dx-btn ghost sm" onClick={() => setForm({ kind: 'milestone', oid: o.id })}>Add milestone</button>}

          <h4 style={{ marginTop: 12, fontSize: 14 }}>Activities</h4>
          {!o.activities.length && <p className="mute">No activities yet.</p>}
          {o.activities.map((a: any) => (
            <div className="dx-item" key={a.id}>
              <span><b>{a.title}</b><br /><span className="mute">{day(a.startsOn)}{a.endsOn ? ` to ${day(a.endsOn)}` : ''}{a.venue ? `, ${a.venue}` : ''}</span></span>
              {p.canEdit ? (
                <span className="dx-row">
                  <input type="range" min={0} max={100} step={5} defaultValue={a.progress} aria-label={`Progress for ${a.title}`}
                    onPointerUp={(e) => patch(`/departments/activities/${a.id}`, { progress: Number(e.currentTarget.value) })}
                    onKeyUp={(e) => patch(`/departments/activities/${a.id}`, { progress: Number(e.currentTarget.value) })} />
                  <select className="inline" aria-label="Activity status" value={a.status} onChange={(e) => patch(`/departments/activities/${a.id}`, { status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>
                </span>
              ) : <span className="dx-row">{a.progress}% <Badge tone={statusTone(a.status)}>{nice(a.status)}</Badge></span>}
            </div>
          ))}
          {p.canEdit && <button className="dx-btn ghost sm" onClick={() => setForm({ kind: 'activity', oid: o.id })}>Add activity</button>}
        </div>
      ))}

      <Drawer open={!!form} title={form?.kind === 'objective' ? `New objective for ${year}` : form?.kind === 'milestone' ? 'New milestone' : 'New activity'} onClose={() => setForm(null)}>
        <form onSubmit={submit}>
          <Field label={form?.kind === 'objective' ? 'Objective' : form?.kind === 'milestone' ? 'Milestone' : 'Activity'}><input name="title" required maxLength={160} autoFocus /></Field>
          {form?.kind === 'milestone' && <Field label="Due date"><input type="date" name="dueOn" required /></Field>}
          {form?.kind === 'activity' && <><div className="dx-row"><Field label="Starts"><input type="date" name="startsOn" required /></Field><Field label="Ends (optional)"><input type="date" name="endsOn" /></Field></div><Field label="Venue"><input name="venue" maxLength={120} /></Field></>}
          {form?.kind !== 'milestone' && <Field label="Notes"><textarea name="description" rows={3} maxLength={800} /></Field>}
          <div className="dx-row"><button className="dx-btn">Save</button><button type="button" className="dx-btn ghost" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      </Drawer>
    </>
  );
}

function RosterTab({ id, act, ask, refreshTop }: { id: string; act: Act; ask: (q: string) => Promise<string | null>; refreshTop: () => void }) {
  const r = useApi(`/departments/${id}/roster`);
  const hist = useApi(`/departments/${id}/history`);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<any[]>([]);
  const [pick, setPick] = useState<any>(null);
  const [role, setRole] = useState('MEMBER');
  const [find, setFind] = useState('');
  const [pg, setPg] = useState(0);
  useEffect(() => {
    if (q.length < 2 || pick) { setHits([]); return; }
    const t = setTimeout(() => call(`/departments/member-lookup?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, pick]);
  const refresh = () => { r.reload(); hist.reload(); refreshTop(); };
  if (!r.data) return <Skel h={220} />;
  const { rows, canLead, canAppoint } = r.data;
  const active = rows.filter((x: any) => !x.leftAt), former = rows.filter((x: any) => x.leftAt);
  const roles = canAppoint ? ROLES : ROLES.filter((x) => !x.includes('LEADER') && x !== 'SECRETARY');
  const matches = active.filter((x: any) => `${x.name} ${x.membershipNo}`.toLowerCase().includes(find.toLowerCase()));
  const pages = Math.max(1, Math.ceil(matches.length / 10)), at = Math.min(pg, pages - 1);
  const locked = (x: any) => !canLead || (!canAppoint && (x.role.includes('LEADER') || x.role === 'SECRETARY'));
  return (
    <>
      {canLead && (
        <div className="dx-card"><h4>Add a person</h4>
          <div className="dx-row">
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <input aria-label="Find a member" placeholder="Search active members by name or number" value={pick ? pick.fullName : q} onChange={(e) => { setPick(null); setQ(e.target.value); }} />
              {hits.length > 0 && <div className="dx-card" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, padding: 6 }}>
                {hits.map((h) => <button key={h.id} className="dx-btn ghost sm" style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 4 }} onClick={() => { setPick(h); setHits([]); }}>{h.fullName} ({h.membershipNo}){h.hasLogin ? '' : ', no sign-in yet'}</button>)}
              </div>}
            </div>
            <select className="inline" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((x) => <option key={x} value={x}>{nice(x)}</option>)}</select>
            <button className="dx-btn" disabled={!pick} onClick={async () => { if (await act(() => call(`/departments/${id}/roster`, { memberId: pick.id, role }), 'Added to the roster', refresh)) { setPick(null); setQ(''); } }}>Add to roster</button>
          </div>
        </div>
      )}
      <div className="dx-card"><h4>Current roster ({active.length})</h4>
        {!active.length ? <Empty title="No one on the roster yet" hint={canLead ? 'Search for a member above to add them.' : undefined} /> : (
          <><input aria-label="Search the roster" placeholder="Search the roster" value={find} onChange={(e) => { setFind(e.target.value); setPg(0); }} />
          <div className="dx-scroll"><table className="dx-table"><thead><tr><th>Name</th><th>Role</th><th>Since</th>{canLead && <th>Phone</th>}<th /></tr></thead><tbody>
            {matches.slice(at * 10, (at + 1) * 10).map((x: any) => (
              <tr key={x.id}>
                <td>{x.name} <span className="mute">{x.membershipNo}</span></td>
                <td>{locked(x) ? <Badge tone={x.role.includes('LEADER') ? 'gold' : 'plain'}>{nice(x.role)}</Badge> :
                  <select className="inline" aria-label={`Role for ${x.name}`} value={x.role} onChange={(e) => act(() => call(`/departments/${id}/roster/${x.id}`, { role: e.target.value }, 'PATCH'), 'Role updated', refresh)}>{roles.map((o) => <option key={o} value={o}>{nice(o)}</option>)}</select>}
                  {(x.role.includes('LEADER') || x.role === 'SECRETARY') && !x.hasLogin && <> <Badge tone="bad">No sign-in</Badge></>}</td>
                <td>{day(x.joinedAt)}</td>
                {canLead && <td>{x.phone ?? ''}</td>}
                <td>{!locked(x) && <button className="dx-btn ghost sm" onClick={async () => { const reason = await ask(`Retire ${x.name}`); if (reason) act(() => call(`/departments/${id}/roster/${x.id}/retire`, { reason }), 'Retired', refresh); }}>Retire</button>}</td>
              </tr>
            ))}
          </tbody></table></div>
          {pages > 1 && <div className="dx-row"><button className="dx-btn ghost sm" disabled={!at} onClick={() => setPg(at - 1)}>Previous</button><span>Page {at + 1} of {pages}</span><button className="dx-btn ghost sm" disabled={at >= pages - 1} onClick={() => setPg(at + 1)}>Next</button></div>}</>
        )}
      </div>
      {former.length > 0 && <details className="dx-card"><summary>Former members ({former.length})</summary>
        {former.map((x: any) => <p key={x.id} className="mute">{x.name}, {nice(x.role)}. {day(x.joinedAt)} to {day(x.leftAt)}. {x.leftReason}</p>)}</details>}
      <details className="dx-card"><summary>Change history</summary>
        {hist.data?.length ? hist.data.map((h: any) => <p key={h.id} className="mute">{day(h.at)}: {h.name}, {nice(h.action)}{h.toRole ? ` as ${nice(h.toRole)}` : ''}{h.fromRole && !h.toRole ? ` (was ${nice(h.fromRole)})` : ''}{h.reason ? `. ${h.reason}` : ''}</p>) : <p className="mute">No changes recorded yet.</p>}</details>
    </>
  );
}

function CalendarTab({ id }: { id: string }) {
  const fmt = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const [m, setM] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const last = new Date(m.getFullYear(), m.getMonth() + 1, 0);
  const cal = useApi(`/departments/${id}/calendar?from=${fmt(m)}&to=${fmt(last)}`);
  const [sel, setSel] = useState<string | null>(null);
  const items: any[] = cal.data ?? [];
  const lead = (m.getDay() + 6) % 7;
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: last.getDate() }, (_, i) => i + 1)];
  const key = (n: number) => fmt(new Date(m.getFullYear(), m.getMonth(), n));
  const shown = sel ? items.filter((i) => i.date === sel) : items;
  const today = todayStr();
  return (
    <div className="dx-grid wide">
      <div className="dx-card">
        <div className="dx-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <button className="dx-btn ghost sm" onClick={() => { setSel(null); setM(new Date(m.getFullYear(), m.getMonth() - 1, 1)); }}>Previous</button>
          <b>{m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
          <button className="dx-btn ghost sm" onClick={() => { setSel(null); setM(new Date(m.getFullYear(), m.getMonth() + 1, 1)); }}>Next</button>
        </div>
        <div className="dx-cal">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <b key={w}>{w}</b>)}
          {cells.map((n, i) => n === null ? <span key={i} className="dx-day blank" /> : (
            <button key={i} className={`dx-day ${key(n) === today ? 'today' : ''} ${sel === key(n) ? 'sel' : ''}`} onClick={() => setSel(sel === key(n) ? null : key(n))}>
              {n}<span className="dots">{items.filter((x) => x.date === key(n)).slice(0, 5).map((x) => <i key={x.id} style={{ background: TYPE_COLOR[x.type] }} />)}</span>
            </button>
          ))}
        </div>
        <ul className="dx-legend" style={{ marginTop: 10 }}>{Object.entries(TYPE_COLOR).map(([k, c]) => <li key={k}><i style={{ background: c }} />{nice(k)}</li>)}</ul>
      </div>
      <div className="dx-card"><h4>{sel ? `On ${sel}` : 'This month'}</h4>
        {cal.loading ? <Skel h={80} /> : !shown.length ? <Empty title="Nothing scheduled" hint="Activities, milestones, events and committee meetings appear here." /> :
          <Timeline items={shown.map((x) => ({ key: x.type + x.id, title: x.title, sub: `${nice(x.type)}, ${x.date}${x.endDate ? ` to ${x.endDate}` : ''}${x.time ? ` at ${x.time}` : ''}${x.venue ? `, ${x.venue}` : ''}`, color: TYPE_COLOR[x.type] }))} />}
      </div>
    </div>
  );
}

function BudgetTab({ id }: { id: string }) {
  const b = useApi(`/departments/${id}/budget`);
  if (!b.data) return <Skel h={200} />;
  if (!b.data.length) return <div className="dx-card"><Empty title="No budget yet" hint="The department leader prepares the annual budget in Budgets." /><p style={{ textAlign: 'center' }}><Link href="/treasury">Open budgets</Link></p></div>;
  return (
    <>
      {b.data.map((x: any) => {
        const req = x.items.reduce((t: number, i: any) => t + i.requested, 0);
        const app = x.items.reduce((t: number, i: any) => t + (i.approved ?? 0), 0);
        const spent = x.items.reduce((t: number, i: any) => t + i.spent, 0);
        return (
          <div className="dx-card" key={x.id}>
            <div className="dx-row" style={{ justifyContent: 'space-between' }}><h4>{x.year} budget</h4><Badge tone={x.status === 'APPROVED' ? 'ok' : 'info'}>{nice(x.status)}</Badge></div>
            <div className="dx-kpis" style={{ marginBottom: 14 }}>
              <div className="dx-kpi"><div><b>{kes(req)}</b><span>Requested</span></div></div>
              <div className="dx-kpi"><div><b>{kes(app)}</b><span>Approved</span></div></div>
              <div className="dx-kpi"><div><b>{kes(spent)}</b><span>Spent</span></div></div>
            </div>
            {x.items.length > 0 && <Columns rows={x.items.map((i: any) => ({ label: i.category, values: [i.requested, i.approved ?? 0, i.spent] }))} names={['Requested', 'Approved', 'Spent']} colors={['#94a3b8', '#1d5f8a', '#c99a2e']} fmt={kes} />}
          </div>
        );
      })}
      <p><Link href="/treasury">Go to budgets and requests</Link></p>
    </>
  );
}

function MeetingsTab({ id }: { id: string }) {
  const m = useApi(`/departments/${id}/meetings`);
  if (!m.data) return <Skel h={200} />;
  return (
    <div className="dx-grid wide">
      <div className="dx-card"><h4>Committees and meetings</h4>
        {!m.data.committees.length ? <Empty title="No committee linked" hint="The Church Clerk links a committee to this department under Governance." /> :
          m.data.committees.map((c: any) => (
            <div key={c.id} style={{ marginBottom: 12 }}><b>{c.name}</b> {!c.isActive && <Badge tone="mute">Inactive</Badge>}
              {c.meetings.length ? <Timeline items={c.meetings.map((x: any) => ({ key: x.id, title: x.title, sub: `${day(x.startsAt)}${x.venue ? `, ${x.venue}` : ''}. ${nice(x.status)}`, color: '#0d9488' }))} /> : <p className="mute">No meetings yet.</p>}</div>
          ))}
      </div>
      <div className="dx-card"><h4>Agenda items for the Church Board</h4>
        {!m.data.agenda.length ? <Empty title="No agenda items" hint="Items the department submits to the Church Clerk appear here." /> :
          m.data.agenda.map((a: any) => <div className="dx-item" key={a.id}><span>{a.title}</span><Badge tone={a.status === 'DECIDED' ? 'ok' : 'info'}>{nice(a.status)}</Badge></div>)}
        <p><Link href="/governance">Open agendas</Link></p>
      </div>
    </div>
  );
}

function DocsTab({ id, canLead, act }: { id: string; canLead: boolean; act: Act }) {
  const docs = useApi(`/departments/${id}/documents`);
  const { push, node } = useToast();
  function upload(f?: File) {
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => act(() => call(`/departments/${id}/documents`, { title: f.name, mimeType: f.type, data: String(rd.result).split(',')[1] }), 'Uploaded', docs.reload);
    rd.readAsDataURL(f);
  }
  return (
    <div className="dx-card"><h4>Reports and supporting documents</h4>
      {canLead && <Field label="Upload a file (PDF, Word, PNG or JPG, up to 3 MB)"><input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} /></Field>}
      {!docs.data ? <Skel h={80} /> : !docs.data.length ? <Empty title="No documents yet" hint="Uploaded reports, minutes and plans are kept here with their versions." /> : (
        <div className="dx-scroll"><table className="dx-table"><thead><tr><th>File</th><th>Version</th><th>Size</th><th>Added</th><th /></tr></thead><tbody>
          {docs.data.map((f: any) => (
            <tr key={f.id}><td>{f.title}</td><td>v{f.version}</td><td>{Math.max(1, Math.round(f.sizeBytes / 1024))} KB</td><td>{day(f.createdAt)}</td>
              <td><button className="dx-btn ghost sm" onClick={() => download(`/departments/${id}/documents/${f.id}/file`, f.title).catch((e) => push(e.message, true))}>Download</button></td></tr>
          ))}
        </tbody></table></div>
      )}
      {node}
    </div>
  );
}