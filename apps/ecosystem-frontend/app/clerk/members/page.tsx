'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { call, download } from '../../../lib/api';
import WelfareLink from '../../../components/WelfareLink';
import MemberFields from '../../../components/MemberFields';
import JoinLink from '../../../components/JoinLink';
import { Area } from '../../../components/Charts';
import { Badge, Field, Skel, day, nice } from '../../../components/dx/ui';
import { Donut } from '../../../components/dx/charts';
import { Hero, Kpis } from '../../../components/rx/kit';
import { Btn, LinkModal, Modal, inviteNote, useConfirm, useTask } from '../../../components/cx/kit';

const COLORS: Record<string, string> = { ACTIVE: '#2a9d8f', PENDING: '#c99a2e', INACTIVE: '#8797a8', TRANSFERRED: '#1d5f8a', DECEASED: '#52606d' };
const OUT = ['TRANSFERRED', 'DECEASED'];
const CURRENT_STATUSES = ['ACTIVE', 'PENDING', 'INACTIVE'];
const INVITE: Record<string, [string, string]> = { NONE: ['Not invited', 'mute'], INVITED: ['Invited', 'info'], EXPIRED: ['Invite expired', 'gold'], ACTIVATED: ['Activated', 'ok'], BLOCKED: ['Blocked', 'bad'] };
const COMPLETE = ['phone', 'email', 'gender', 'dateOfBirth', 'joinedOn', 'nextOfKinName'];
const MALE = '#1d5f8a', FEMALE = '#c2528b', UNKNOWN = '#9fb3c8';
const FIELD_LABEL: Record<string, string> = { phone: 'Phone number', email: 'Email', name: 'Full name' };
type Tab = 'current' | 'transferred' | 'deceased' | 'all';
const TAB_LABEL: Record<Tab, string> = { current: 'Current members', transferred: 'Transferred', deceased: 'Deceased', all: 'All records' };
const short = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

export default function Members() {
  const [members, setMembers] = useState<any[] | null>(null);
  const [cells, setCells] = useState<any[]>([]);
  const [limit, setLimit] = useState(30);
  const [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState<Tab>('current');
  const [modal, setModal] = useState<null | { kind: 'new' } | { kind: 'view'; m: any }>(null);
  const [dirty, setDirty] = useState(false);
  const [dup, setDup] = useState<any>(null);
  const [filter, setFilter] = useState({ q: '', status: '', cell: '', gender: '', invite: '' });
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'fullName', dir: 1 });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState('');
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [hhOpen, setHhOpen] = useState(false);
  const [hh, setHh] = useState<any[] | null>(null);
  const [hhq, setHhq] = useState('');
  const [dupOpen, setDupOpen] = useState(false);
  const [audit, setAudit] = useState<any>(null);
  const [celDays, setCelDays] = useState(30);
  const [cel, setCel] = useState<any>(null);
  const [celTab, setCelTab] = useState<'birthdays' | 'baptisms' | 'anniversaries'>('birthdays');
  const t = useTask();
  const cf = useConfirm();

  async function load() {
    try {
      const [m, c, l] = await Promise.all([call('/members'), call('/prayer-cells'), call('/prayer-cells/limit')]);
      setMembers(m); setCells(c); setLimit(l.max); setLoadErr('');
    } catch (e) { setLoadErr((e as Error).message); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { call(`/members/celebrations?days=${celDays}`).then(setCel).catch(() => setCel(null)); }, [celDays]);

  const all = members ?? [];
  const cur = useMemo(() => all.filter((m) => !OUT.includes(m.status)), [members]); // eslint-disable-line react-hooks/exhaustive-deps
  const transferred = all.filter((m) => m.status === 'TRANSFERRED');
  const deceased = all.filter((m) => m.status === 'DECEASED');
  const inTab = tab === 'all' ? all : tab === 'current' ? cur : tab === 'transferred' ? transferred : deceased;
  const ended = tab === 'transferred' || tab === 'deceased';
  const activeCells = cells.filter((c) => c.status === 'ACTIVE');
  const cellById = useMemo(() => new Map(cells.map((c) => [c.id, c.name as string])), [cells]);
  const cellName = (m: any) => cellById.get(m.cells[0]?.cellId);
  const households = useMemo(() => [...new Map(all.filter((m) => m.household).map((m) => [m.household.id, m.household])).values()], [members]); // eslint-disable-line react-hooks/exhaustive-deps
  const expired = cur.filter((m) => m.status === 'ACTIVE' && m.invite === 'EXPIRED');

  const shown = useMemo(() => {
    const q = filter.q.toLowerCase();
    const val = (m: any) => (sort.key === 'cell' ? cellName(m) ?? '' : sort.key === 'invite' ? m.invite : m[sort.key] ?? '');
    return inTab
      .filter((m) => `${m.fullName} ${m.phone ?? ''} ${m.email ?? ''} ${m.membershipNo}`.toLowerCase().includes(q)
        && (!filter.status || m.status === filter.status)
        && (!filter.cell || (m.cells[0]?.cellId ?? 'none') === filter.cell)
        && (!filter.gender || (m.gender ?? 'none') === filter.gender)
        && (!filter.invite || m.invite === filter.invite))
      .sort((a, b) => String(val(a)).localeCompare(String(val(b))) * sort.dir);
  }, [members, tab, filter, sort, cellById]); // eslint-disable-line react-hooks/exhaustive-deps

  const men = cur.filter((m) => m.gender === 'Male').length;
  const women = cur.filter((m) => m.gender === 'Female').length;
  const unknown = cur.length - men - women;
  const pct = (n: number) => (cur.length ? Math.round((100 * n) / cur.length) : 0);
  const filled = cur.reduce((s, m) => s + COMPLETE.filter((k) => m[k]).length, 0);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - 11 + i, 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { label: d.toLocaleString('en', { month: 'short', year: '2-digit' }), value: cur.filter((m) => new Date(m.joinedOn ?? m.createdAt) < end).length };
  });
  const perCell = activeCells.map((c) => ({ label: c.name as string, value: cur.filter((m) => m.cells[0]?.cellId === c.id).length }));
  const maxCell = Math.max(1, ...perCell.map((c) => c.value));

  const refresh = async (id: string) => { await load(); setModal({ kind: 'view', m: await call(`/members/${id}`) }); };
  const openMember = (id: string) => t.run('open', async () => { setDirty(false); setModal({ kind: 'view', m: await call(`/members/${id}`) }); });
  const showLink = (m: any, i: any) => { if (i?.link) setLink({ name: m.fullName, url: i.link }); };

  async function register(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body: any = Object.fromEntries(fd);
    body.consent = fd.get('consent') === 'on';
    body.sendInvite = fd.get('sendInvite') === 'on';
    await t.run('register', async () => {
      const created = await call('/members', body);
      setModal(null); setDirty(false);
      await load();
      showLink(created, created.invite);
      t.push(`${created.fullName} registered as ${created.membershipNo}. ${inviteNote(created.invite)}`.trim());
    });
  }

  function checkDuplicates() {
    const f = document.getElementById('member-form') as HTMLFormElement | null;
    if (!f) return;
    const fd = new FormData(f);
    const qs = new URLSearchParams({ name: String(fd.get('fullName') ?? ''), phone: String(fd.get('phone') ?? ''), email: String(fd.get('email') ?? '') });
    return t.run('check', async () => setDup(await call(`/members/check?${qs}`)));
  }

  async function saveEdit(e: FormEvent<HTMLFormElement>, m: any) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    await t.run('save', async () => { await call(`/members/${m.id}`, body, 'PATCH'); await refresh(m.id); setDirty(false); }, 'Changes saved');
  }

  async function remove(m: any) {
    const ok = await cf.confirm(`Delete ${m.fullName} (${m.membershipNo})? The record and portal account are removed and this cannot be undone. Members with contribution or attendance history cannot be deleted; mark them Inactive instead.`, 'Delete member', true);
    if (!ok) return;
    await t.run('delete', async () => { await call(`/members/${m.id}`, {}, 'DELETE'); setModal(null); setDirty(false); await load(); }, 'Member deleted');
  }

  function post(e: FormEvent<HTMLFormElement>, m: any, path: string, key: string, ok: string) {
    e.preventDefault();
    const f = e.currentTarget;
    const body = Object.fromEntries(new FormData(f));
    return t.run(key, async () => { await call(`/members/${m.id}/${path}`, body); f.reset(); await refresh(m.id); }, ok);
  }

  async function changeStatus(e: FormEvent<HTMLFormElement>, m: any) {
    e.preventDefault();
    const f = e.currentTarget;
    const body: any = Object.fromEntries(new FormData(f));
    if (OUT.includes(body.status)) {
      if (!String(body.reason ?? '').trim()) { t.push('Enter a reason. For a death, include the date and any notes', true); return; }
      const ok = await cf.confirm(`Record ${m.fullName} as ${nice(body.status).toLowerCase()}? They leave the total membership, are removed from their prayer cell, and their portal access ends. They are then counted under ${nice(body.status)} and can be printed in that register.`, 'Confirm', true);
      if (!ok) return;
    }
    await t.run('status', async () => { await call(`/members/${m.id}/status`, body); f.reset(); await refresh(m.id); }, 'Status updated');
  }

  const invite = (m: any) => t.run(`invite-${m.id}`, async () => {
    const i = await call(`/members/${m.id}/invite`, {});
    showLink(m, i);
    await load();
    if (modal?.kind === 'view' && modal.m.id === m.id) setModal({ kind: 'view', m: await call(`/members/${m.id}`) });
    t.push(inviteNote(i) || 'Done', i.state === 'failed' || i.state === 'skipped');
  });

  const sendBatch = (ids: string[], key: string) => t.run(key, async () => {
    const r = await call('/members/invite-batch', { memberIds: ids });
    setPicked(new Set()); await load();
    t.push(`Invitations: ${r.sent} sent, ${r.already} already active, ${r.failed} not delivered, ${r.skipped} skipped.${r.problems[0] ? ` First issue: ${r.problems[0].name}, ${r.problems[0].reason}.` : ''}`);
  });

  async function moveSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    await t.run('move', async () => {
      const r = await call('/members/bulk-cell', { memberIds: [...picked], cellId: f.cellId, reason: f.reason });
      setMoveOpen(false); setPicked(new Set()); await load();
      t.push(`${r.assigned} allocated, ${r.moved} transferred${r.skipped.length ? `, ${r.skipped.length} skipped (${r.skipped[0]})` : ''}.`);
    });
  }

  const exportPdf = () => {
    const qs = new URLSearchParams({ scope: tab });
    (Object.entries(filter) as [string, string][]).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return t.run('download', () => download(`/members/export?${qs}`, `members-${tab}.pdf`), 'Download complete');
  };

  const loadHouseholds = () => t.run('hh', async () => setHh(await call('/members/households')));
  const openHouseholds = () => { setHhOpen(true); setHh(null); loadHouseholds(); };
  const setHead = (h: any, memberId: string) => t.run(`head-${h.id}-${memberId}`, async () => {
    await call(`/members/households/${h.id}/head`, { memberId });
    setHh(await call('/members/households'));
  }, 'Head of household updated');
  const openAudit = () => { setDupOpen(true); setAudit(null); t.run('audit', async () => setAudit(await call('/members/duplicates'))); };

  const allShown = shown.length > 0 && shown.every((m) => picked.has(m.id));
  const toggleAll = () => setPicked(allShown ? new Set() : new Set(shown.map((m) => m.id)));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const th = (k: string, l: string) => (
    <th key={k}><button type="button" className="cx-sort cx-tip" data-tip={`Sort by ${l.toLowerCase()}`} onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))}>{l}{sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button></th>
  );

  const view = modal?.kind === 'view' ? modal.m : null;
  const currentCell = view?.cells?.find((c: any) => !c.leftAt)?.cellId ?? '';
  const targetCell = cells.find((c) => c.id === moveTarget);
  const incoming = [...picked].filter((id) => all.find((m) => m.id === id)?.cells[0]?.cellId !== moveTarget).length;
  const overLimit = !!targetCell && targetCell._count.memberships + incoming > limit;
  const hhNoHead = (hh ?? []).filter((h) => !h.headId).length;
  const hhShown = (hh ?? []).filter((h) => `${h.name} ${h.members.map((m: any) => m.fullName).join(' ')}`.toLowerCase().includes(hhq.toLowerCase()));
  const celList: any[] = cel?.[celTab] ?? [];
  const closeView = () => { setModal(null); setDirty(false); };

  return (
    <div className="dx">
      {t.toast}
      <JoinLink />
      <Hero icon="👥" title="Membership" sub="Register members, invite them to the portal and keep prayer cell allocation in step.">
        <Btn variant="ghost" tip={`Download the “${TAB_LABEL[tab]}” list as a PDF. Filters apply`} busy={t.busy === 'download'} busyText="Downloading…" onClick={exportPdf}>Download PDF</Btn>
        <Btn variant="ghost" tip="See families grouped by household and choose each head" onClick={openHouseholds}>Households</Btn>
        <Btn variant="ghost" tip="Find members who share a phone, email or name" onClick={openAudit}>Duplicates audit</Btn>
        <a className="dx-btn ghost cx-tip cx-link" data-tip="Load an existing register from Excel or CSV" href="/clerk/bulk-import">Import register</a>
        <Btn tip="Add a new member to the register" onClick={() => { setDup(null); setDirty(false); setModal({ kind: 'new' }); }}>Register member</Btn>
      </Hero>

      {!members ? (loadErr ? <div className="dx-card"><b>{loadErr}</b></div> : <><Skel h={90} /><Skel h={240} /></>) : (
        <>
          <Kpis items={[
            ['Total membership', cur.length],
            ['Transferred', transferred.length],
            ['Deceased', deceased.length],
            ['Awaiting verification', cur.filter((m) => m.status === 'PENDING').length],
            ['Without a prayer cell', cur.filter((m) => m.status === 'ACTIVE' && !m.cells.length).length],
            ['Portal activated', cur.filter((m) => m.invite === 'ACTIVATED').length],
            ['Not yet invited', cur.filter((m) => m.status === 'ACTIVE' && m.invite === 'NONE').length],
            ['Invites expired', expired.length],
            ['Records complete', `${cur.length ? Math.round((filled / (cur.length * COMPLETE.length)) * 100) : 0}%`],
          ]} />
          <p className="mute" style={{ marginTop: -6 }}>Total membership excludes transferred and deceased members. Percentages and prayer cell counts below are for current members.</p>

          <div className="dx-grid">
            <div className="dx-card"><h4>Men and women</h4>
              <div className="cx-split" role="img" aria-label={`Men ${pct(men)} percent, women ${pct(women)} percent`}>
                <i style={{ width: `${pct(men)}%`, background: MALE }} /><i style={{ width: `${pct(women)}%`, background: FEMALE }} /><i style={{ width: `${pct(unknown)}%`, background: UNKNOWN }} />
              </div>
              <div className="cx-legend">
                <span><b style={{ color: MALE }}>{pct(men)}%</b>Men · {men}</span>
                <span><b style={{ color: FEMALE }}>{pct(women)}%</b>Women · {women}</span>
                {unknown > 0 && <span><b style={{ color: '#627d98' }}>{pct(unknown)}%</b>Not recorded · {unknown}</span>}
              </div>
            </div>
            <div className="dx-card"><h4>Status</h4><Donut parts={Object.keys(COLORS).map((s) => ({ label: nice(s), color: COLORS[s], value: all.filter((m) => m.status === s).length }))} centre={String(cur.length)} /></div>
            <div className="dx-card"><h4>Register growth</h4><Area points={months} /></div>
            <div className="dx-card"><h4>Members per prayer cell</h4>
              {perCell.length ? perCell.map((c) => <div className="dx-bar" key={c.label}><span>{c.label}</span><div><i style={{ width: `${(100 * c.value) / maxCell}%` }} /></div><b>{c.value}</b></div>) : <p className="mute">No active cells yet.</p>}
            </div>
            <div className="dx-card cx-cel">
              <div className="dx-row" style={{ justifyContent: 'space-between' }}>
                <h4 style={{ margin: 0 }}>Celebrations</h4>
                <select className="inline" aria-label="Window" value={celDays} onChange={(e) => setCelDays(Number(e.target.value))}><option value={7}>Next 7 days</option><option value={30}>Next 30 days</option><option value={60}>Next 60 days</option></select>
              </div>
              <div className="dx-tabs" role="tablist" style={{ margin: '10px 0 0' }}>
                {([['birthdays', 'Birthdays'], ['baptisms', 'Baptisms'], ['anniversaries', 'Membership']] as const).map(([k, l]) => (
                  <button key={k} className="dx-tab" role="tab" aria-selected={celTab === k} onClick={() => setCelTab(k)}>{l} ({cel?.[k]?.length ?? 0})</button>
                ))}
              </div>
              <ul>
                {celList.map((c) => (
                  <li key={c.id}>
                    <span><b>{c.name}</b> <span className="cx-sub" style={{ display: 'inline' }}>{celTab === 'birthdays' ? `turns ${c.years}` : `${c.years} year${c.years === 1 ? '' : 's'}`}{c.phone ? ` · ${c.phone}` : ''}</span></span>
                    {c.daysAway === 0 ? <Badge tone="ok">Today</Badge> : <span className="mute">{short(c.on)}</span>}
                  </li>
                ))}
              </ul>
              {!celList.length && <p className="mute">Nothing coming up in this window.</p>}
            </div>
          </div>

          <div className="dx-card">
            <div className="cx-tabs-row" role="tablist">
              {(Object.keys(TAB_LABEL) as Tab[]).map((k) => {
                const n = k === 'current' ? cur.length : k === 'transferred' ? transferred.length : k === 'deceased' ? deceased.length : all.length;
                return <button key={k} className="dx-tab" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setPicked(new Set()); setFilter((f) => ({ ...f, status: '' })); }}>{TAB_LABEL[k]} ({n})</button>;
              })}
            </div>
            {ended && <p className="cx-note">{tab === 'transferred' ? 'These members moved to another church. They are not counted in the total membership.' : 'These members have passed away. They are not counted in the total membership. Handle with care.'}</p>}
            <div className="cx-filters">
              <input type="search" placeholder="Search name, phone, email or number" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
              {!ended && <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}><option value="">All statuses</option>{(tab === 'all' ? Object.keys(COLORS) : CURRENT_STATUSES).map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>}
              {!ended && <select value={filter.cell} onChange={(e) => setFilter({ ...filter, cell: e.target.value })}><option value="">All cells</option><option value="none">No cell</option>{activeCells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
              <select value={filter.gender} onChange={(e) => setFilter({ ...filter, gender: e.target.value })}><option value="">All genders</option><option value="Male">Men</option><option value="Female">Women</option><option value="none">Not recorded</option></select>
              {!ended && <select value={filter.invite} onChange={(e) => setFilter({ ...filter, invite: e.target.value })}><option value="">All portal states</option>{Object.entries(INVITE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>}
            </div>

            {picked.size > 0 && (
              <div className="cx-bulk" role="region" aria-label="Bulk actions">
                <b>{picked.size} selected</b>
                <Btn variant="sm" tip="Move the selected members into one prayer cell" onClick={() => { setMoveTarget(''); setMoveOpen(true); }}>Move to cell</Btn>
                <Btn variant="sm" tip="Email and SMS portal invitations to the selected members" busy={t.busy === 'bulk-invite'} busyText="Inviting…" onClick={() => sendBatch([...picked], 'bulk-invite')}>Send invitations</Btn>
                <Btn variant="sm ghost" tip="Clear the selection" onClick={() => setPicked(new Set())}>Clear</Btn>
              </div>
            )}
            {!ended && expired.length > 0 && picked.size === 0 && (
              <div className="cx-bulk">
                <b>{expired.length} invitation{expired.length === 1 ? ' has' : 's have'} expired</b>
                <span className="mute">Fresh links are also sent automatically, up to twice per member.</span>
                <Btn variant="sm" tip="Send a fresh activation link to everyone whose invitation expired" busy={t.busy === 'expired'} busyText="Sending…" onClick={() => sendBatch(expired.map((m) => m.id), 'expired')}>Resend expired invites</Btn>
              </div>
            )}

            <div className="dx-scroll">
              <table className="dx-table">
                <thead><tr>
                  <th><input type="checkbox" aria-label="Select all shown" checked={allShown} onChange={toggleAll} /></th>
                  {th('fullName', 'Name')}{th('membershipNo', 'Number')}{th('phone', 'Phone')}
                  {ended ? <>{th('statusSince', tab === 'transferred' ? 'Transferred on' : 'Recorded on')}<th>Reason</th></> : <>{th('cell', 'Prayer cell')}{th('status', 'Status')}{th('invite', 'Portal')}<th /></>}
                </tr></thead>
                <tbody>{shown.map((m) => (
                  <tr key={m.id} className="cx-row" tabIndex={0} onClick={() => openMember(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') openMember(m.id); }}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${m.fullName}`} checked={picked.has(m.id)} onChange={() => toggle(m.id)} /></td>
                    <td><b>{m.fullName}</b>{m.email && <span className="cx-sub">{m.email}</span>}</td>
                    <td>{m.membershipNo}</td><td>{m.phone}</td>
                    {ended ? <><td>{day(m.statusSince)}</td><td>{m.statusReason ?? ''}</td></> : (
                      <>
                        <td>{cellName(m) ?? 'None'}</td>
                        <td><i className="dx-dot" style={{ background: COLORS[m.status] }} />{nice(m.status)}</td>
                        <td><Badge tone={INVITE[m.invite]?.[1]}>{INVITE[m.invite]?.[0]}</Badge></td>
                        <td onClick={(e) => e.stopPropagation()}>
                          {m.status === 'ACTIVE' && m.invite !== 'ACTIVATED' && (
                            <Btn variant="sm ghost" tip={m.invite === 'NONE' ? 'Send a portal invitation' : 'Send the invitation again'} busy={t.busy === `invite-${m.id}`} busyText="Inviting…" onClick={() => invite(m)}>{m.invite === 'NONE' ? 'Invite' : 'Resend'}</Btn>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {!shown.length && <p className="mute" style={{ padding: 12 }}>No members match. Change the filters or register one.</p>}
            <p className="mute" style={{ marginTop: 8 }}>Click a member to view, edit or delete their record. “Download PDF” prints the list you are looking at.</p>
          </div>
        </>
      )}

      {/* Register */}
      <Modal open={modal?.kind === 'new'} title="Register member" dirty={dirty} onClose={() => { setModal(null); setDirty(false); }}
        footer={<>
          <Btn variant="ghost left" tip="Look for an existing member with the same name, phone or email" busy={t.busy === 'check'} busyText="Checking…" onClick={checkDuplicates}>Check duplicates</Btn>
          <Btn variant="ghost" tip="Close without registering" onClick={() => { setModal(null); setDirty(false); }}>Cancel</Btn>
          <Btn type="submit" form="member-form" tip="Save this member to the register" busy={t.busy === 'register'} busyText="Registering…">Register member</Btn>
        </>}>
        {dup && (
          <div className="cx-panel" role="status">
            {dup.conflicts.length ? (
              <>
                <b style={{ color: '#a30f1f' }}>This member cannot be registered: already in use</b>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{dup.conflicts.map((x: any) => <li key={x.field}>{FIELD_LABEL[x.field]} belongs to {x.fullName} ({x.membershipNo})</li>)}</ul>
              </>
            ) : <b style={{ color: '#0b6b3a' }}>No duplicates found. Phone, email and name are all unique.</b>}
            {dup.emailTaken && <p style={{ margin: '6px 0 0' }}>That email already has a portal account, so an invitation cannot be sent to it.</p>}
          </div>
        )}
        {modal?.kind === 'new' && (
          <form id="member-form" onSubmit={register} onChange={() => setDirty(true)}>
            <MemberFields m={{}} households={households} cells={activeCells} isNew />
          </form>
        )}
      </Modal>

      {/* Details */}
      <Modal open={!!view} wide title={view ? `${view.fullName} (${view.membershipNo})` : ''} dirty={dirty} onClose={closeView}
        footer={view && <>
          <Btn variant="danger left" tip="Permanently delete this member record" busy={t.busy === 'delete'} busyText="Deleting…" onClick={() => remove(view)}>Delete</Btn>
          <Btn variant="ghost" tip="Close the details" onClick={closeView}>Close</Btn>
          <Btn type="submit" form="edit-form" tip="Save the changes to this member" busy={t.busy === 'save'} busyText="Saving…">Save changes</Btn>
        </>}>
        {view && (
          <>
            <div className="dx-row" style={{ marginBottom: 12 }}>
              <Badge tone="plain"><i className="dx-dot" style={{ background: COLORS[view.status] }} />{nice(view.status)}</Badge>
              <Badge tone={INVITE[view.invite]?.[1]}>Portal: {INVITE[view.invite]?.[0]}</Badge>
              <Badge tone="plain">{cellById.get(currentCell) ?? 'No prayer cell'}</Badge>
              {view.household?.headId === view.id && <Badge tone="gold">Head of household</Badge>}
            </div>
            {OUT.includes(view.status) && <p className="cx-note">This member is counted under {nice(view.status)}, not in the total membership.</p>}
            <form id="edit-form" key={`${view.id}-${view.updatedAt}`} onSubmit={(e) => saveEdit(e, view)} onChange={() => setDirty(true)}>
              <MemberFields m={view} households={households} cells={activeCells} isNew={false} />
            </form>

            <div className="cx-panel">
              <h4>Portal access</h4>
              <p className="mute" style={{ marginBottom: 8 }}>
                {view.invite === 'ACTIVATED' ? `Activated${view.lastLoginAt ? `. Last sign-in ${day(view.lastLoginAt)}` : ''}. They sign in with their email at the portal.`
                  : 'The invitation email and SMS carry a one-time link where the member chooses a password. They then sign in with their email.'}
              </p>
              {view.invite !== 'ACTIVATED' && view.status === 'ACTIVE' && (
                <Btn tip={view.invite === 'NONE' ? 'Create the portal account and send the invitation' : 'Send a fresh activation link'} busy={t.busy === `invite-${view.id}`} busyText="Inviting…" onClick={() => invite(view)}>{view.invite === 'NONE' ? 'Send invitation' : 'Resend invitation'}</Btn>
              )}
              {view.status !== 'ACTIVE' && <p className="mute">Only active members can be invited.</p>}
            </div>

            <div className="cx-panel">
              <h4>Prayer cell</h4>
              <form onSubmit={(e) => post(e, view, 'cell', 'cell', 'Prayer cell updated')}>
                <div className="dx-row">
                  <select name="cellId" defaultValue={currentCell} required>{!currentCell && <option value="">Choose a cell</option>}{activeCells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  <input name="reason" placeholder="Reason (required for a transfer)" />
                  <Btn type="submit" tip="Allocate to this cell, or transfer from the current one" busy={t.busy === 'cell'} busyText="Saving…">{currentCell ? 'Transfer' : 'Allocate'}</Btn>
                </div>
              </form>
            </div>

            <div className="cx-panel">
              <h4>Status</h4>
              <form onSubmit={(e) => changeStatus(e, view)}>
                <div className="dx-row">
                  <select name="status">{Object.keys(COLORS).filter((s) => s !== view.status).map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>
                  <input name="reason" placeholder="Reason (for a death, add the date and notes)" />
                  <Btn type="submit" tip="Change this member’s status" busy={t.busy === 'status'} busyText="Saving…">Change status</Btn>
                </div>
              </form>
              <p className="cx-hint" style={{ marginTop: 6 }}>Transferred or deceased removes the member from the total membership, their prayer cell and portal access.</p>
            </div>

            <div className="cx-panel"><h4>Welfare link</h4><WelfareLink id={view.id} linked={!!view.welfareUserId} /></div>

            <div className="cx-panel">
              <h4>History</h4>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {view.history.map((h: any) => <li key={h.id}>{day(h.createdAt)}: {nice(h.toStatus)}{h.reason ? `, ${h.reason}` : ''}</li>)}
                {view.cells.map((c: any) => <li key={c.id}>{day(c.joinedAt)}: joined {c.cell.name}{c.leftAt ? `, left ${day(c.leftAt)}` : ''}</li>)}
              </ul>
              {view.household && <p className="mute" style={{ marginTop: 8 }}>Household {view.household.name}: {view.household.members.map((x: any) => (x.id === view.household.headId ? `${x.fullName} (head)` : x.fullName)).join(', ')}</p>}
            </div>
          </>
        )}
      </Modal>

      {/* Bulk move */}
      <Modal open={moveOpen} title={`Move ${picked.size} member${picked.size === 1 ? '' : 's'} to a prayer cell`} onClose={() => setMoveOpen(false)}
        footer={<><Btn variant="ghost" tip="Close without moving anyone" onClick={() => setMoveOpen(false)}>Cancel</Btn><Btn type="submit" form="move-form" tip="Allocate or transfer the selected members" busy={t.busy === 'move'} busyText="Moving…">Move members</Btn></>}>
        <form id="move-form" onSubmit={moveSubmit}>
          <Field label="Prayer cell"><select name="cellId" required value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)}><option value="">Choose a cell</option>{activeCells.map((c) => <option key={c.id} value={c.id}>{c.name} ({c._count.memberships})</option>)}</select></Field>
          {overLimit && <p className="cx-warn">⚠ {targetCell.name} would have {targetCell._count.memberships + incoming} members, over the limit of {limit}. You can still continue, or choose a smaller cell.</p>}
          <Field label="Reason (kept in the history)"><input name="reason" placeholder="e.g. Cells realigned by location" /></Field>
          <p className="cx-hint">Members with no cell are allocated. Members already in another cell are transferred, and any leadership position they held there ends. Only active members can be moved.</p>
        </form>
      </Modal>

      {/* Households */}
      <Modal wide open={hhOpen} title="Households" onClose={() => setHhOpen(false)} footer={<Btn tip="Close" onClick={() => setHhOpen(false)}>Done</Btn>}>
        {hh === null ? <Skel h={160} /> : (
          <>
            <div className="dx-row" style={{ marginBottom: 10 }}>
              <Badge tone="info">{hh.length} household{hh.length === 1 ? '' : 's'}</Badge>
              <Badge tone={hhNoHead ? 'gold' : 'ok'}>{hhNoHead} without a head</Badge>
              <input type="search" placeholder="Search households or members" value={hhq} onChange={(e) => setHhq(e.target.value)} style={{ flex: '1 1 220px', width: 'auto' }} />
            </div>
            {hhShown.map((h) => (
              <div className="cx-hh" key={h.id}>
                <div className="dx-row" style={{ justifyContent: 'space-between' }}>
                  <b>{h.name}</b>
                  <span className="mute">{h.members.length} member{h.members.length === 1 ? '' : 's'} · {h.headId ? `Head: ${h.members.find((x: any) => x.id === h.headId)?.fullName ?? ''}` : 'No head set'}</span>
                </div>
                <ul>
                  {h.members.map((m: any) => (
                    <li key={m.id}>
                      <span>{m.fullName} <span className="cx-sub" style={{ display: 'inline' }}>{m.membershipNo} · {m.minor ? 'Child' : 'Adult'}{OUT.includes(m.status) ? ` · ${nice(m.status)}` : ''}</span></span>
                      {h.headId === m.id ? <Badge tone="gold">Head</Badge> : (!OUT.includes(m.status) && !m.minor && (
                        <Btn variant="sm ghost" tip={`Make ${m.fullName} the head of ${h.name}`} busy={t.busy === `head-${h.id}-${m.id}`} busyText="Saving…" onClick={() => setHead(h, m.id)}>Make head</Btn>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!hhShown.length && <p className="mute">No households yet. Create one from a member’s record.</p>}
          </>
        )}
      </Modal>

      {/* Duplicates audit */}
      <Modal wide open={dupOpen} title="Duplicates audit" onClose={() => setDupOpen(false)} footer={<Btn tip="Close" onClick={() => setDupOpen(false)}>Done</Btn>}>
        {!audit ? <Skel h={160} /> : (
          <>
            <p className="mute" style={{ marginTop: 0 }}>Phone numbers, emails and full names must belong to one member only. These records pre-date that rule. Open each one and correct or delete the wrong record. Until then, editing a member in a group may be refused.</p>
            {(['phone', 'email', 'name'] as const).map((k) => (
              <div key={k}>
                <h4 style={{ margin: '12px 0 6px' }}>{FIELD_LABEL[k]}: {audit[k].length} clash{audit[k].length === 1 ? '' : 'es'}</h4>
                {audit[k].map((g: any) => (
                  <div className="cx-dupgroup" key={g.key}>
                    {g.members.map((m: any) => (
                      <div key={m.id} className="dx-row" style={{ justifyContent: 'space-between' }}>
                        <span>{m.fullName} · {m.membershipNo} · {nice(m.status)}{k !== 'name' ? '' : ''} {m.phone ?? ''} {m.email ?? ''}</span>
                        <Btn variant="sm ghost" tip="Open this member to correct or delete it" onClick={() => { setDupOpen(false); openMember(m.id); }}>Open</Btn>
                      </div>
                    ))}
                  </div>
                ))}
                {!audit[k].length && <p className="mute">None. Every {FIELD_LABEL[k].toLowerCase()} is unique.</p>}
              </div>
            ))}
          </>
        )}
      </Modal>

      <LinkModal data={link} onClose={() => setLink(null)} />
      {cf.node}
    </div>
  );
}