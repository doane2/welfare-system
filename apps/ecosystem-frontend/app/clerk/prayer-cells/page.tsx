'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { call } from '../../../lib/api';
import { Badge, Field, Skel, nice, useAsk } from '../../../components/dx/ui';
import { Donut } from '../../../components/dx/charts';
import { Hero, Kpis } from '../../../components/rx/kit';
import { Btn, LinkModal, Modal, inviteNote, useTask, type Task } from '../../../components/cx/kit';

type Cell = { _count: { memberships: number }; id: string; name: string; status: string; meetingDay?: string | null; venue?: string | null; description?: string | null; aliases: { alias: string }[] };
type Leader = { id: string; role: string; cellId: string; user: { fullName: string } };
const title = (role: string) => (role === 'CELL_LEADER' ? 'Chairperson' : 'Secretary');
const STATUS_TONE: Record<string, string> = { ACTIVE: 'ok', INACTIVE: 'gold', REVOKED: 'bad' };

type ModalState = null | { kind: 'new' } | { kind: 'edit' | 'alias' | 'appoint' | 'members'; cell: Cell };

function Manage({ cell, cells, t, onChanged }: { cell: Cell; cells: Cell[]; t: Task; onChanged: () => void }) {
  const [tab, setTab] = useState<'in' | 'add'>('in');
  const [inCell, setInCell] = useState<any[] | null>(null);
  const [everyone, setEveryone] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const others = cells.filter((c) => c.status === 'ACTIVE' && c.id !== cell.id);
  const names = useMemo(() => new Map(cells.map((c) => [c.id, c.name])), [cells]);

  const load = async () => {
    const [a, b] = await Promise.all([call(`/prayer-cells/${cell.id}/members`), call('/members')]);
    setInCell(a); setEveryone(b);
  };
  useEffect(() => { t.run('manage-load', load); setPick(new Set()); }, [cell.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = async (msg: string) => { setPick(new Set()); setReason(''); await load(); onChanged(); t.push(msg); };
  const match = (m: any) => `${m.fullName} ${m.membershipNo} ${m.phone ?? ''}`.toLowerCase().includes(q.toLowerCase());
  const rows = tab === 'in' ? (inCell ?? []).filter(match) : everyone.filter((m) => m.status === 'ACTIVE' && m.cells[0]?.cellId !== cell.id && match(m)).slice(0, 200);
  const ids = [...pick];
  const toggle = (id: string) => setPick((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every((m) => pick.has(m.id));

  const add = () => t.run('add', async () => {
    const r = await call(`/prayer-cells/${cell.id}/members`, { memberIds: ids, reason });
    await done(`${r.assigned} allocated, ${r.moved} transferred in${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`);
  });
  const move = () => t.run('move', async () => {
    const r = await call('/members/bulk-cell', { memberIds: ids, cellId: target, reason });
    await done(`${r.moved} moved to ${names.get(target)}${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`);
  });
  const remove = () => {
    if (!reason.trim()) { t.push('Enter a reason for removing them from the cell', true); return; }
    return t.run('remove', async () => {
      const r = await call(`/prayer-cells/${cell.id}/members/remove`, { memberIds: ids, reason });
      await done(`${r.removed} removed from ${cell.name}.`);
    });
  };

  return (
    <>
      <div className="dx-tabs" role="tablist" style={{ marginBottom: 12 }}>
        <button className="dx-tab" role="tab" aria-selected={tab === 'in'} onClick={() => { setTab('in'); setPick(new Set()); }}>In this cell ({inCell?.length ?? '…'})</button>
        <button className="dx-tab" role="tab" aria-selected={tab === 'add'} onClick={() => { setTab('add'); setPick(new Set()); }}>Add or transfer in</button>
      </div>
      <input type="search" placeholder="Search name, number or phone" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      {pick.size > 0 && (
        <div className="cx-bulk">
          <b>{pick.size} selected</b>
          <input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: '1 1 160px', width: 'auto' }} />
          {tab === 'add' ? (
            <Btn variant="sm" tip={`Allocate or transfer the selected members into ${cell.name}`} busy={t.busy === 'add'} busyText="Adding…" onClick={add}>Add to {cell.name}</Btn>
          ) : (
            <>
              <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ width: 'auto' }}><option value="">Move to…</option>{others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <Btn variant="sm" tip="Transfer the selected members to the chosen cell" disabled={!target} busy={t.busy === 'move'} busyText="Moving…" onClick={move}>Move</Btn>
              <Btn variant="sm danger" tip="Take the selected members out of this cell (they become unassigned)" busy={t.busy === 'remove'} busyText="Removing…" onClick={remove}>Remove</Btn>
            </>
          )}
        </div>
      )}
      {!inCell ? <Skel h={160} /> : (
        <div className="dx-scroll cx-list">
          <table className="dx-table">
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all" checked={allOn} onChange={() => setPick(allOn ? new Set() : new Set(rows.map((m) => m.id)))} /></th>
              <th>Name</th><th>Number</th><th>Phone</th><th>{tab === 'in' ? 'Position' : 'Current cell'}</th>
            </tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id}>
                <td><input type="checkbox" aria-label={`Select ${m.fullName}`} checked={pick.has(m.id)} onChange={() => toggle(m.id)} /></td>
                <td>{m.fullName}</td><td>{m.membershipNo}</td><td>{m.phone}</td>
                <td>{tab === 'in' ? (m.position ? <Badge tone="gold">{title(m.position)}</Badge> : '') : names.get(m.cells[0]?.cellId) ?? <Badge tone="mute">Unassigned</Badge>}</td>
              </tr>
            ))}</tbody>
          </table>
          {!rows.length && <p className="mute" style={{ padding: 12 }}>{tab === 'in' ? 'No members in this cell yet. Use “Add or transfer in”.' : 'No other active members found.'}</p>}
        </div>
      )}
    </>
  );
}

function Appoint({ cell, t, onDone }: { cell: Cell; t: Task; onDone: (notice: any, name: string) => void }) {
  const [members, setMembers] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<any>(null);
  const [role, setRole] = useState('CELL_LEADER');
  useEffect(() => { call(`/prayer-cells/${cell.id}/members`).then(setMembers).catch((e) => { t.push(e.message, true); setMembers([]); }); }, [cell.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = (members ?? []).filter((m) => !m.position && `${m.fullName} ${m.membershipNo} ${m.phone ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) { t.push('Choose a member of this cell first', true); return; }
    return t.run('appoint', async () => { const r = await call('/cell-leaders', { cellId: cell.id, role, memberId: chosen.id }); onDone(r.notice, chosen.fullName); });
  }
  return (
    <form id="appoint-form" onSubmit={submit}>
      <Field label="Position"><select value={role} onChange={(e) => setRole(e.target.value)}><option value="CELL_LEADER">Chairperson</option><option value="CELL_SECRETARY">Secretary</option></select></Field>
      <Field label="Member of this cell">
        <input type="search" placeholder="Search by name, number or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </Field>
      {chosen && <p style={{ margin: '0 0 8px' }}>Selected: <b>{chosen.fullName}</b> ({chosen.membershipNo})</p>}
      <div className="cx-pick">
        {members === null ? <Skel h={60} /> : hits.map((m) => (
          <button type="button" key={m.id} disabled={!m.email} className={`dx-btn ghost sm${chosen?.id === m.id ? ' on' : ''}`} onClick={() => setChosen(m)}>
            {m.fullName} · {m.membershipNo}{!m.email ? ' · no email on record' : ''}
          </button>
        ))}
        {members && !hits.length && <p className="mute">{members.length ? 'No matching members without a position.' : 'This cell has no members yet. Add members to it first.'}</p>}
      </div>
      <p className="cx-hint" style={{ marginTop: 8 }}>Only members of this cell can be appointed. They receive an email and SMS: an activation link if they have no portal account yet, or an appointment notice if they do. Leaders then sign in with a code sent to their email or phone.</p>
    </form>
  );
}

export default function PrayerCells() {
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [loadErr, setLoadErr] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [limit, setLimit] = useState(30);
  const [limitOpen, setLimitOpen] = useState(false);
  const t = useTask();
  const ask = useAsk();

  async function load() {
    try {
      const [c, l, lim] = await Promise.all([call('/prayer-cells'), call('/cell-leaders'), call('/prayer-cells/limit')]);
      setCells(c); setLeaders(l); setLimit(lim.max); setLoadErr('');
    } catch (e) { setLoadErr((e as Error).message); }
  }
  useEffect(() => { load(); }, []);

  const list = cells ?? [];
  const inCells = list.reduce((s, c) => s + c._count.memberships, 0);
  const maxMembers = Math.max(1, ...list.map((c) => c._count.memberships));
  const noLeader = list.filter((c) => c.status === 'ACTIVE' && !leaders.some((l) => l.cellId === c.id)).length;

  function form(e: FormEvent<HTMLFormElement>, key: string, fn: (b: any) => Promise<unknown>, ok: string) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    return t.run(key, async () => { await fn(body); setModal(null); await load(); }, ok);
  }

  async function setStatus(cell: Cell, status: string) {
    let reason = '';
    if (status !== 'ACTIVE') {
      const r = await ask.ask(`Why is ${cell.name} being ${status === 'INACTIVE' ? 'deactivated' : 'revoked'}?`);
      if (!r) return;
      reason = r;
    }
    await t.run(`status-${cell.id}`, async () => { await call(`/prayer-cells/${cell.id}/status`, { status, reason }); await load(); }, 'Prayer cell updated');
  }
  async function revoke(l: Leader) {
    const reason = await ask.ask(`Why is ${l.user.fullName} no longer ${title(l.role)}?`);
    if (reason) await t.run(`revoke-${l.id}`, async () => { await call(`/cell-leaders/${l.id}/revoke`, { reason }); await load(); }, 'Appointment revoked');
  }

  const cell = modal && modal.kind !== 'new' ? modal.cell : null;
  const smallest = list.filter((c) => c.status === 'ACTIVE').sort((a, b) => a._count.memberships - b._count.memberships)[0];
  const sizeBadge = (c: Cell) => c.status !== 'ACTIVE' ? null
    : c._count.memberships > limit ? <Badge tone="bad">Over limit</Badge>
    : c._count.memberships >= Math.ceil(limit * 0.9) ? <Badge tone="gold">Nearly full</Badge> : null;
  const close = () => setModal(null);
  const cancel = <Btn variant="ghost" tip="Close without saving" onClick={close}>Cancel</Btn>;

  return (
    <div className="dx">
      {t.toast}{ask.node}
      <Hero icon="🙏" title="Prayer cells" sub="Create cells, allocate and transfer members, and appoint leaders from each cell’s own members.">
        <a className="dx-btn ghost cx-tip cx-link" data-tip="Register or edit members" href="/clerk/members">Members</a>
        <Btn variant="ghost" tip="Set how many members a cell can hold before a warning shows" onClick={() => setLimitOpen(true)}>Cell size limit</Btn>
        <Btn tip="Add a new prayer cell" onClick={() => setModal({ kind: 'new' })}>New cell</Btn>
      </Hero>

      {!cells ? (loadErr ? <div className="dx-card"><b>{loadErr}</b></div> : <><Skel h={90} /><Skel h={200} /></>) : (
        <>
          <Kpis items={[['Cells', list.length], ['Active', list.filter((c) => c.status === 'ACTIVE').length], ['Members in cells', inCells], ['Active cells without a chairperson or secretary', noLeader], ['Cells over the size limit', list.filter((c) => c.status === 'ACTIVE' && c._count.memberships > limit).length]]} />
          <div className="dx-grid">
            <div className="dx-card"><h4>Members per cell</h4>{list.map((c) => <div className="dx-bar" key={c.id}><span>{c.name}</span><div><i style={{ width: `${(100 * c._count.memberships) / maxMembers}%` }} /></div><b>{c._count.memberships}</b></div>)}</div>
            <div className="dx-card"><h4>Cell status</h4><Donut parts={[['ACTIVE', '#2a9d8f'], ['INACTIVE', '#c99a2e'], ['REVOKED', '#52606d']].map(([s, color]) => ({ label: nice(s), color, value: list.filter((c) => c.status === s).length }))} centre={String(list.length)} /></div>
          </div>

          <div className="dx-grid wide">
            {list.map((c) => (
              <div className="dx-card cx-cell" key={c.id}>
                <div className="dx-row" style={{ justifyContent: 'space-between' }}>
                  <h3>{c.name}</h3><span className="dx-row">{sizeBadge(c)}<Badge tone={STATUS_TONE[c.status]}>{nice(c.status)}</Badge></span>
                </div>
                <p className="mute" style={{ margin: '4px 0' }}>{c._count.memberships} members · Account code {c.aliases.map((a) => a.alias).join(', ')}{c.meetingDay ? ` · ${c.meetingDay}` : ''}{c.venue ? ` · ${c.venue}` : ''}</p>
                {c.status === 'ACTIVE' && c._count.memberships > limit && (
                  <p className="cx-warn">⚠ {c.name} has {c._count.memberships} members, over the limit of {limit}. Consider splitting it, or moving members to {smallest && smallest.id !== c.id ? `${smallest.name} (${smallest._count.memberships})` : 'a smaller cell'}.</p>
                )}
                {leaders.filter((l) => l.cellId === c.id).map((l) => (
                  <p key={l.id} style={{ margin: '4px 0' }}>
                    {title(l.role)}: <b>{l.user.fullName}</b>{' '}
                    <Btn variant="sm ghost" tip="End this appointment" busy={t.busy === `revoke-${l.id}`} busyText="Revoking…" onClick={() => revoke(l)}>Revoke</Btn>
                  </p>
                ))}
                <div className="dx-row">
                  <Btn variant="sm" tip="See, add, transfer and remove this cell’s members" onClick={() => setModal({ kind: 'members', cell: c })}>Manage members</Btn>
                  {c.status === 'ACTIVE' && <Btn variant="sm" tip="Appoint a chairperson or secretary from this cell’s members" onClick={() => setModal({ kind: 'appoint', cell: c })}>Appoint leader</Btn>}
                  <Btn variant="sm ghost" tip="Change the name, meeting day or venue" onClick={() => setModal({ kind: 'edit', cell: c })}>Edit</Btn>
                  <Btn variant="sm ghost" tip="Accept another spelling of this cell’s M-Pesa account code" onClick={() => setModal({ kind: 'alias', cell: c })}>Add alias</Btn>
                  {c.status === 'ACTIVE' ? (
                    <>
                      <Btn variant="sm ghost" tip="Pause this cell. Members stay on record" busy={t.busy === `status-${c.id}`} busyText="Updating…" onClick={() => setStatus(c, 'INACTIVE')}>Deactivate</Btn>
                      <Btn variant="sm danger" tip="Permanently stop using this cell" onClick={() => setStatus(c, 'REVOKED')}>Revoke cell</Btn>
                    </>
                  ) : <Btn variant="sm" tip="Make this cell active again" busy={t.busy === `status-${c.id}`} busyText="Restoring…" onClick={() => setStatus(c, 'ACTIVE')}>Restore</Btn>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Modal open={modal?.kind === 'new'} title="New prayer cell" onClose={close}
        footer={<>{cancel}<Btn type="submit" form="cell-new" tip="Create the prayer cell" busy={t.busy === 'create'} busyText="Creating…">Create cell</Btn></>}>
        <form id="cell-new" onSubmit={(e) => form(e, 'create', (b) => call('/prayer-cells', b), 'Prayer cell created')}>
          <div className="cx-form">
            <Field label="Cell name *"><input name="name" required /></Field>
            <Field label="Account code *"><input name="accountCode" required placeholder="3 to 12 letters or numbers" /><span className="cx-hint">Members use this as the M-Pesa account reference.</span></Field>
            <Field label="Meeting day"><input name="meetingDay" placeholder="e.g. Wednesday" /></Field>
            <Field label="Venue"><input name="venue" /></Field>
            <div className="full"><Field label="Description"><textarea name="description" rows={3} /></Field></div>
          </div>
        </form>
      </Modal>

      <Modal open={modal?.kind === 'edit'} title={cell ? `Edit ${cell.name}` : ''} onClose={close}
        footer={<>{cancel}<Btn type="submit" form="cell-edit" tip="Save the changes" busy={t.busy === 'edit'} busyText="Saving…">Save changes</Btn></>}>
        {cell && modal?.kind === 'edit' && (
          <form id="cell-edit" key={cell.id} onSubmit={(e) => form(e, 'edit', (b) => call(`/prayer-cells/${cell.id}`, b, 'PATCH'), 'Prayer cell updated')}>
            <div className="cx-form">
              <Field label="Cell name"><input name="name" defaultValue={cell.name} required /></Field>
              <Field label="Meeting day"><input name="meetingDay" defaultValue={cell.meetingDay ?? ''} /></Field>
              <Field label="Venue"><input name="venue" defaultValue={cell.venue ?? ''} /></Field>
              <div className="full"><Field label="Description"><textarea name="description" rows={3} defaultValue={cell.description ?? ''} /></Field></div>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={modal?.kind === 'alias'} title={cell ? `Add an alias for ${cell.name}` : ''} onClose={close}
        footer={<>{cancel}<Btn type="submit" form="cell-alias" tip="Save the extra account code" busy={t.busy === 'alias'} busyText="Adding…">Add alias</Btn></>}>
        {cell && modal?.kind === 'alias' && (
          <form id="cell-alias" onSubmit={(e) => form(e, 'alias', (b) => call(`/prayer-cells/${cell.id}/aliases`, b), 'Alias added')}>
            <Field label="Extra accepted spelling of the account code"><input name="alias" required /></Field>
          </form>
        )}
      </Modal>

      <Modal open={modal?.kind === 'appoint'} title={cell ? `Appoint a leader for ${cell.name}` : ''} onClose={close}
        footer={<>{cancel}<Btn type="submit" form="appoint-form" tip="Appoint the selected member and send their notice" busy={t.busy === 'appoint'} busyText="Appointing…">Appoint</Btn></>}>
        {cell && modal?.kind === 'appoint' && (
          <Appoint cell={cell} t={t} onDone={(notice, name) => {
            close(); load();
            if (notice?.link) setLink({ name, url: notice.link });
            t.push(`${name} appointed. ${inviteNote(notice)}`.trim(), notice?.state === 'failed');
          }} />
        )}
      </Modal>

      <Modal wide open={modal?.kind === 'members'} title={cell ? `Members of ${cell.name}` : ''} onClose={close} footer={<Btn tip="Close" onClick={close}>Done</Btn>}>
        {cell && modal?.kind === 'members' && <Manage cell={cell} cells={list} t={t} onChanged={load} />}
      </Modal>

      <Modal open={limitOpen} title="Prayer cell size limit" onClose={() => setLimitOpen(false)}
        footer={<><Btn variant="ghost" tip="Close without saving" onClick={() => setLimitOpen(false)}>Cancel</Btn><Btn type="submit" form="limit-form" tip="Save the limit" busy={t.busy === 'limit'} busyText="Saving…">Save limit</Btn></>}>
        <form id="limit-form" onSubmit={(e) => {
          e.preventDefault();
          const max = Number(new FormData(e.currentTarget).get('max'));
          return t.run('limit', async () => { const r = await call('/prayer-cells/limit', { max }); setLimit(r.max); setLimitOpen(false); }, 'Limit saved');
        }}>
          <Field label="Warn when a cell has more than this many members"><input name="max" type="number" min={5} max={500} defaultValue={limit} required /></Field>
          <p className="cx-hint">Cells show “Nearly full” at 90% of the limit and “Over limit” above it. Members can still be added.</p>
        </form>
      </Modal>

      <LinkModal data={link} onClose={() => setLink(null)} />
    </div>
  );
}