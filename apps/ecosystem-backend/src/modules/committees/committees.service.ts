import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import type { Prisma } from '../../generated/prisma';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { cleanEmail } from '../auth/auth.validator';
import { POSITIONS, SINGLE_SEATS, TYPES, day, opt, pick, quorum, str, termMonths } from './committees.validator';

type Tx = Prisma.TransactionClient;
type Seat = { id: string; type: string };
const SEAT_ROLES = ['COMMITTEE_MEMBER', 'BOARD_MEMBER'] as const;
const OPEN_AGENDA = ['SUBMITTED', 'UNDER_REVIEW', 'AMENDMENT_REQUESTED', 'SCHEDULED'] as const;
const DAY = 864e5;

const has = (u: any, ...r: string[]) => u.roles.some((x: any) => r.includes(x.role));
const flag = (v: unknown) => v === true || v === 'on' || v === 'true';
const j = (o: unknown) => JSON.parse(JSON.stringify(o)) as Prisma.InputJsonValue;
const pretty = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const current = (now = new Date()) => ({ revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] });
const seatsOf = (c: Seat) => (c.type === 'CHURCH_BOARD' ? { role: 'BOARD_MEMBER' as const } : { role: 'COMMITTEE_MEMBER' as const, committeeId: c.id });
const stateOf = (r: any, now: Date) => (r.revokedAt ? 'REVOKED' : r.endsAt && r.endsAt <= now ? 'EXPIRED' : 'ACTIVE');
const names = async (ids: string[]) => new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));

// ---------- who can see which committee ----------
// Clerk and Church Administrator see everything. A Board member sees every committee that is
// not confidential. Everyone else sees only committees they sit on or that belong to a department they lead.
async function scope(user: any) {
  const global = has(user, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  const board = has(user, 'BOARD_MEMBER');
  const own = user.roles.filter((r: any) => r.role === 'COMMITTEE_MEMBER' && r.committeeId).map((r: any) => r.committeeId);
  const depts = user.roles.filter((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId).map((r: any) => r.departmentId);
  const parts: any[] = [];
  if (own.length) parts.push({ id: { in: own } });
  if (depts.length) parts.push({ departmentId: { in: depts } });
  if (board) parts.push({ isConfidential: false });
  const where: any = global ? {} : { OR: parts.length ? parts : [{ id: '__none__' }] };
  return { global, manage: has(user, 'CHURCH_CLERK'), where };
}

async function visible(user: any, includeArchived = false) {
  const s = await scope(user);
  const rows = await prisma.committee.findMany({
    where: { AND: [s.where, includeArchived && s.manage ? {} : { archivedAt: null }] }, select: { id: true },
  });
  return { s, ids: rows.map((r) => r.id) };
}

async function committeeOr404(id: string) {
  const c = await prisma.committee.findUnique({ where: { id } });
  if (!c) throw new HttpError(404, 'Committee not found');
  return c;
}

// ---------- directory ----------
export async function list(user: any, archived: boolean) {
  const manage = has(user, 'CHURCH_CLERK');
  if (manage) await prisma.committee.upsert({ where: { name: 'Church Board' }, create: { name: 'Church Board', type: 'CHURCH_BOARD' }, update: {} });
  const { s, ids } = await visible(user, archived);
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const soon = now.getTime() + 60 * DAY;
  const [committees, seats, meetings, resolutions, agenda, departments] = await Promise.all([
    prisma.committee.findMany({ where: { id: { in: ids } }, include: { department: { select: { name: true, color: true } } }, orderBy: [{ type: 'asc' }, { name: 'asc' }] }),
    prisma.roleAssignment.findMany({
      where: { role: { in: [...SEAT_ROLES] }, ...current(now) },
      select: { role: true, committeeId: true, position: true, endsAt: true, user: { select: { fullName: true } } },
    }),
    prisma.meeting.findMany({ where: { committeeId: { in: ids }, status: 'SCHEDULED', startsAt: { gte: now } }, orderBy: { startsAt: 'asc' }, select: { committeeId: true, title: true, startsAt: true } }),
    prisma.resolution.findMany({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, meeting: { committeeId: { in: ids } } }, select: { dueOn: true, meeting: { select: { committeeId: true } } } }),
    prisma.agendaItem.findMany({ where: { committeeId: { in: ids }, status: { in: [...OPEN_AGENDA] } }, select: { committeeId: true } }),
    s.manage ? prisma.department.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }) : Promise.resolve([]),
  ]);
  const items = committees.map((c) => {
    const mine = seats.filter((x) => (c.type === 'CHURCH_BOARD' ? x.role === 'BOARD_MEMBER' : x.role === 'COMMITTEE_MEMBER' && x.committeeId === c.id));
    const named = (p: string) => mine.find((x) => x.position === p)?.user.fullName ?? null;
    const res = resolutions.filter((r) => r.meeting.committeeId === c.id);
    const next = meetings.find((m) => m.committeeId === c.id);
    return {
      id: c.id, name: c.name, type: c.type, description: c.description, isConfidential: c.isConfidential, quorum: c.quorum,
      isActive: c.isActive, archivedAt: c.archivedAt, department: c.department,
      memberCount: mine.length, chair: named('CHAIRPERSON'), secretary: named('SECRETARY'),
      expiring: mine.filter((x) => x.endsAt && x.endsAt.getTime() < soon).length,
      nextMeeting: next ? { title: next.title, startsAt: next.startsAt } : null,
      openResolutions: res.length, overdueResolutions: res.filter((r) => r.dueOn && r.dueOn < today).length,
      openAgenda: agenda.filter((a) => a.committeeId === c.id).length,
    };
  });
  return { canManage: s.manage, departments, items };
}

// ---------- dashboard analytics ----------
export async function stats(user: any) {
  const { ids } = await visible(user);
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const since = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const [cs, seats, agenda, res, decided, meetings, upcoming] = await Promise.all([
    prisma.committee.findMany({ where: { id: { in: ids } }, select: { id: true, type: true, isActive: true } }),
    prisma.roleAssignment.findMany({ where: { role: { in: [...SEAT_ROLES] }, ...current(now) }, select: { userId: true, role: true, committeeId: true } }),
    prisma.agendaItem.groupBy({ by: ['status'], where: { committeeId: { in: ids } }, _count: { _all: true } }),
    prisma.resolution.findMany({ where: { meeting: { committeeId: { in: ids } } }, select: { id: true, reference: true, text: true, status: true, dueOn: true, assignee: true } }),
    prisma.agendaItem.findMany({ where: { committeeId: { in: ids }, status: 'DECIDED', updatedAt: { gte: since } }, select: { updatedAt: true, votesFor: true, votesAgainst: true, votesAbstain: true } }),
    prisma.meeting.findMany({ where: { committeeId: { in: ids }, startsAt: { gte: since }, status: { not: 'CANCELLED' } }, select: { startsAt: true, status: true, committee: { select: { name: true } }, attendance: { select: { status: true } } } }),
    prisma.meeting.findMany({ where: { committeeId: { in: ids }, status: 'SCHEDULED', startsAt: { gte: now } }, orderBy: { startsAt: 'asc' }, take: 5, include: { committee: { select: { name: true } } } }),
  ]);
  const boardIn = cs.some((c) => c.type === 'CHURCH_BOARD');
  const people = new Set(seats.filter((x) => (x.role === 'BOARD_MEMBER' ? boardIn : !!x.committeeId && ids.includes(x.committeeId))).map((x) => x.userId));
  const open = res.filter((r) => ['OPEN', 'IN_PROGRESS'].includes(r.status));
  const overdue = open.filter((r) => r.dueOn && r.dueOn < today).sort((a, b) => +a.dueOn! - +b.dueOn!);
  const agendaBy: Record<string, number> = Object.fromEntries(agenda.map((a) => [a.status, a._count._all]));

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString('en-GB', { month: 'short' }), decisions: 0, meetings: 0 };
  });
  const slot = (d: Date) => months.find((m) => m.key === `${d.getFullYear()}-${d.getMonth()}`);
  decided.forEach((x) => { const m = slot(x.updatedAt); if (m) m.decisions++; });
  meetings.forEach((x) => { const m = slot(x.startsAt); if (m) m.meetings++; });

  const by = new Map<string, { present: number; total: number; meetings: number }>();
  for (const m of meetings.filter((x) => x.status === 'CLOSED' && x.attendance.length)) {
    const e = by.get(m.committee.name) ?? { present: 0, total: 0, meetings: 0 };
    e.present += m.attendance.filter((a) => a.status === 'PRESENT').length;
    e.total += m.attendance.length;
    e.meetings++;
    by.set(m.committee.name, e);
  }
  const all = [...by.values()];
  const sum = (k: 'present' | 'total') => all.reduce((t, e) => t + e[k], 0);

  return {
    kpis: {
      committees: cs.filter((c) => c.isActive).length, members: people.size,
      openAgenda: OPEN_AGENDA.reduce((t, k) => t + (agendaBy[k] ?? 0), 0),
      openResolutions: open.length, overdue: overdue.length, upcomingMeetings: upcoming.length,
    },
    resolutions: Object.fromEntries(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((k) => [k, res.filter((r) => r.status === k).length])),
    agenda: agendaBy,
    months,
    attendance: {
      overall: sum('total') ? Math.round((100 * sum('present')) / sum('total')) : 0,
      byCommittee: [...by].map(([name, e]) => ({ name, rate: Math.round((100 * e.present) / e.total), meetings: e.meetings })).sort((a, b) => b.rate - a.rate).slice(0, 8),
    },
    votes: {
      for: decided.reduce((t, x) => t + (x.votesFor ?? 0), 0),
      against: decided.reduce((t, x) => t + (x.votesAgainst ?? 0), 0),
      abstain: decided.reduce((t, x) => t + (x.votesAbstain ?? 0), 0),
    },
    upcoming: upcoming.map((m) => ({ id: m.id, title: m.title, startsAt: m.startsAt, committee: m.committee.name, venue: m.venue })),
    overdueList: overdue.slice(0, 5),
  };
}

// ---------- one committee ----------
export async function detail(user: any, id: string) {
  const s = await scope(user);
  const c = await prisma.committee.findFirst({ where: { AND: [{ id }, s.where] }, include: { department: { select: { id: true, name: true } } } });
  if (!c) throw new HttpError(404, 'Committee not found');
  const now = new Date();
  const [rows, meetings, agenda, resolutions, trail] = await Promise.all([
    prisma.roleAssignment.findMany({ where: seatsOf(c), include: { user: { select: { id: true, fullName: true, email: true } } }, orderBy: { startsAt: 'desc' } }),
    prisma.meeting.findMany({ where: { committeeId: id }, orderBy: { startsAt: 'desc' }, take: 12, include: { attendance: { select: { status: true } } } }),
    prisma.agendaItem.findMany({ where: { committeeId: id }, orderBy: { updatedAt: 'desc' }, take: 40, include: { department: { select: { name: true } } } }),
    prisma.resolution.findMany({ where: { meeting: { committeeId: id } }, orderBy: { createdAt: 'desc' }, take: 60, include: { meeting: { select: { title: true } }, updates: { orderBy: { createdAt: 'desc' }, take: 1 } } }),
    s.manage ? prisma.auditLog.findMany({ where: { entity: 'Committee', entityId: id }, orderBy: { createdAt: 'desc' }, take: 40 }) : Promise.resolve([]),
  ]);
  const who = await names(trail.flatMap((t) => (t.userId ? [t.userId] : [])));
  return {
    canManage: s.manage,
    committee: {
      id: c.id, name: c.name, type: c.type, description: c.description, quorum: c.quorum, isActive: c.isActive,
      isConfidential: c.isConfidential, termMonths: c.termMonths, archivedAt: c.archivedAt, archiveReason: c.archiveReason, department: c.department,
    },
    members: rows.map((r) => ({
      id: r.id, userId: r.userId, name: r.user.fullName, email: s.manage ? r.user.email : null, position: r.position ?? 'MEMBER',
      startsAt: r.startsAt, endsAt: r.endsAt, revokedAt: r.revokedAt, revokeReason: r.revokeReason, state: stateOf(r, now),
    })),
    meetings: meetings.map((m) => ({
      id: m.id, title: m.title, startsAt: m.startsAt, venue: m.venue, status: m.status,
      present: m.attendance.filter((a) => a.status === 'PRESENT').length, recorded: m.attendance.length,
    })),
    agenda: agenda.map((a) => ({ id: a.id, title: a.title, status: a.status, department: a.department?.name ?? null, updatedAt: a.updatedAt, boardDecision: a.boardDecision, votesFor: a.votesFor, votesAgainst: a.votesAgainst, votesAbstain: a.votesAbstain })),
    resolutions: resolutions.map((r) => ({ id: r.id, reference: r.reference, text: r.text, assignee: r.assignee, dueOn: r.dueOn, status: r.status, meeting: r.meeting.title, latest: r.updates[0]?.note ?? null })),
    audit: trail.map((t) => ({ id: t.id, action: t.action, at: t.createdAt, by: t.userId ? who.get(t.userId) ?? 'Unknown' : 'System', details: t.details })),
  };
}

// ---------- committee set-up (Church Clerk) ----------
export async function create(user: any, b: any) {
  const departmentId = opt(b.departmentId, 60);
  const type = pick(b.type || (departmentId ? 'DEPARTMENTAL' : 'OTHER'), TYPES, 'Type');
  if (type === 'CHURCH_BOARD' && (await prisma.committee.findFirst({ where: { type: 'CHURCH_BOARD' } }))) throw new HttpError(409, 'The Church Board already exists');
  if (departmentId && !(await prisma.department.findUnique({ where: { id: departmentId } }))) throw new HttpError(400, 'Choose a valid department');
  const c = await prisma.committee.create({
    data: {
      name: str(b.name, 'Name', 100), type, description: opt(b.description, 1000), quorum: quorum(b.quorum),
      isConfidential: flag(b.isConfidential), termMonths: termMonths(b.termMonths), departmentId,
    },
  });
  await audit(user.id, 'committee.create', 'Committee', c.id, { name: c.name, type });
  return c;
}

export async function update(user: any, id: string, b: any) {
  const c = await committeeOr404(id);
  const data: any = {};
  if (b.name !== undefined && b.name !== c.name) {
    if (c.type === 'CHURCH_BOARD') throw new HttpError(409, 'The Church Board cannot be renamed');
    data.name = str(b.name, 'Name', 100);
  }
  if (b.description !== undefined) data.description = opt(b.description, 1000);
  if (b.quorum !== undefined) data.quorum = quorum(b.quorum);
  if (b.termMonths !== undefined) data.termMonths = termMonths(b.termMonths);
  if (b.isConfidential !== undefined) data.isConfidential = flag(b.isConfidential);
  if (!Object.keys(data).length) throw new HttpError(400, 'Nothing to change');
  await prisma.committee.update({ where: { id }, data });
  await audit(user.id, 'committee.update', 'Committee', id, j({ fields: Object.keys(data), quorum: data.quorum, confidential: data.isConfidential }));
  return { ok: true };
}

export async function archive(user: any, id: string, reason: string) {
  const c = await committeeOr404(id);
  if (c.type === 'CHURCH_BOARD') throw new HttpError(409, 'The Church Board cannot be archived');
  if (c.archivedAt) throw new HttpError(409, 'Already archived');
  if (await prisma.meeting.count({ where: { committeeId: id, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }))
    throw new HttpError(409, 'Close or cancel this committee\'s open meetings first');
  await prisma.$transaction(async (tx) => {
    await tx.committee.update({ where: { id }, data: { archivedAt: new Date(), archiveReason: reason, isActive: false } });
    await audit(user.id, 'committee.archive', 'Committee', id, { reason }, tx);
  });
  return { ok: true };
}

export async function restore(user: any, id: string) {
  const c = await committeeOr404(id);
  if (!c.archivedAt) throw new HttpError(409, 'Committee is not archived');
  await prisma.$transaction(async (tx) => {
    await tx.committee.update({ where: { id }, data: { archivedAt: null, archiveReason: null, isActive: true } });
    await audit(user.id, 'committee.restore', 'Committee', id, undefined, tx);
  });
  return { ok: true };
}

// ---------- appointments and terms ----------
async function seatFree(db: Tx, c: Seat, position: string, except?: string) {
  if (!SINGLE_SEATS.includes(position)) return;
  const taken = await db.roleAssignment.findFirst({ where: { ...seatsOf(c), ...current(), position, ...(except ? { id: { not: except } } : {}) } });
  if (taken) throw new HttpError(409, `The ${pretty(position)} seat is taken. Retire or change that person first`);
}

export async function people(q: string) {
  if (q.trim().length < 2) return [];
  return prisma.user.findMany({
    where: { status: 'ACTIVE', OR: [{ fullName: { contains: q.trim(), mode: 'insensitive' } }, { email: { contains: q.trim(), mode: 'insensitive' } }] },
    take: 10, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, email: true },
  });
}

export async function appoint(user: any, id: string, b: any) {
  const c = await committeeOr404(id);
  if (c.archivedAt) throw new HttpError(409, 'This committee is archived. Restore it first');
  const position = pick(b.position || 'MEMBER', POSITIONS, 'Position');
  const startsAt = day(b.startsAt, 'Start date') ?? new Date();
  let endsAt = day(b.endsAt, 'End date');
  if (!endsAt) { endsAt = new Date(startsAt); endsAt.setMonth(endsAt.getMonth() + c.termMonths); }
  if (endsAt <= startsAt) throw new HttpError(400, 'The term must end after it starts');
  const role = c.type === 'CHURCH_BOARD' ? 'BOARD_MEMBER' : 'COMMITTEE_MEMBER';
  const existing = b.mode !== 'new' && !!b.userId;
  const email = existing ? null : cleanEmail(b.email);
  const password = randomBytes(12).toString('base64url');
  const passwordHash = existing ? '' : await bcrypt.hash(password, 12);
  const out = { temporaryPassword: null as string | null };

  const person = await prisma.$transaction(async (db) => {
    let u = existing ? await db.user.findUnique({ where: { id: String(b.userId) } }) : await db.user.findUnique({ where: { email: email! } });
    if (existing && !u) throw new HttpError(404, 'Person not found');
    if (u && u.status !== 'ACTIVE') throw new HttpError(400, 'That account is not active');
    if (!u) {
      u = await db.user.create({ data: { fullName: str(b.fullName, 'Full name', 100), email, phone: str(b.phone, 'Phone', 20), passwordHash, status: 'ACTIVE' } });
      out.temporaryPassword = password;
    }
    if (await db.roleAssignment.findFirst({ where: { ...seatsOf(c), ...current(), userId: u.id } })) throw new HttpError(409, 'This person already serves on the committee');
    await seatFree(db, c, position);
    const seat = await db.roleAssignment.create({ data: { userId: u.id, role, committeeId: c.id, position, startsAt, endsAt, assignedById: user.id } });
    await audit(user.id, 'committee.appoint', 'Committee', c.id, j({ seat: seat.id, userId: u.id, name: u.fullName, position, startsAt, endsAt }), db);
    return u;
  }, { isolationLevel: 'Serializable' });

  notify({ email: person.email }, 'Committee appointment', `Crater SDA: you have been appointed ${pretty(position)} of ${c.name}.`, undefined, { respectPrefs: true, userId: person.id }).catch((e: any) => console.error(e?.message));
  return { ok: true, temporaryPassword: out.temporaryPassword };
}

export async function updateSeat(user: any, id: string, rowId: string, b: any) {
  const c = await committeeOr404(id);
  return prisma.$transaction(async (db) => {
    const row = await db.roleAssignment.findFirst({ where: { id: rowId, ...seatsOf(c), revokedAt: null } });
    if (!row) throw new HttpError(404, 'Seat not found');
    const data: any = {};
    if (b.position !== undefined) {
      const p = pick(b.position, POSITIONS, 'Position');
      if (p !== (row.position ?? 'MEMBER')) { await seatFree(db, c, p, row.id); data.position = p; }
    }
    if (b.endsAt !== undefined) {
      const e = day(b.endsAt, 'End date');
      if (!e) throw new HttpError(400, 'Choose an end date');
      if (e <= row.startsAt) throw new HttpError(400, 'The term must end after it starts');
      if (!row.endsAt || +e !== +row.endsAt) data.endsAt = e;
    }
    if (!Object.keys(data).length) throw new HttpError(400, 'Nothing to change');
    await db.roleAssignment.update({ where: { id: row.id }, data });
    await audit(user.id, 'committee.seat.update', 'Committee', c.id, j({ seat: row.id, userId: row.userId, from: { position: row.position, endsAt: row.endsAt }, to: data }), db);
    return { ok: true };
  }, { isolationLevel: 'Serializable' });
}

export async function retireSeat(user: any, id: string, rowId: string, reason: string) {
  const c = await committeeOr404(id);
  const row = await prisma.roleAssignment.findFirst({ where: { id: rowId, ...seatsOf(c), revokedAt: null } });
  if (!row) throw new HttpError(404, 'Seat not found');
  await prisma.$transaction(async (db) => {
    await db.roleAssignment.update({ where: { id: row.id }, data: { revokedAt: new Date(), revokeReason: reason } });
    await audit(user.id, 'committee.seat.retire', 'Committee', c.id, { seat: row.id, userId: row.userId, position: row.position, reason }, db);
  });
  return { ok: true };
}

// ---------- resolutions register ----------
export async function resolutions(user: any) {
  const { s, ids } = await visible(user);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const rows = await prisma.resolution.findMany({
    where: { meeting: { committeeId: { in: ids } } }, orderBy: { createdAt: 'desc' }, take: 300,
    include: { meeting: { select: { title: true, startsAt: true, committee: { select: { id: true, name: true } } } }, updates: { orderBy: { createdAt: 'desc' }, take: 6 } },
  });
  const who = await names(rows.flatMap((r) => r.updates.map((u) => u.byId)));
  return {
    canManage: s.manage,
    items: rows.map((r) => ({
      id: r.id, reference: r.reference, text: r.text, assignee: r.assignee, dueOn: r.dueOn, status: r.status, completedAt: r.completedAt, createdAt: r.createdAt,
      committee: r.meeting.committee, meeting: { title: r.meeting.title, startsAt: r.meeting.startsAt },
      overdue: ['OPEN', 'IN_PROGRESS'].includes(r.status) && !!r.dueOn && r.dueOn < today,
      updates: r.updates.map((u) => ({ id: u.id, note: u.note, by: who.get(u.byId) ?? 'Unknown', at: u.createdAt })),
    })),
  };
}

export async function assignResolution(user: any, id: string, b: any) {
  const r = await prisma.resolution.findUnique({ where: { id } });
  if (!r) throw new HttpError(404, 'Resolution not found');
  const assignee = opt(b.assignee, 200);
  const dueOn = day(b.dueOn, 'Deadline');
  await prisma.resolution.update({ where: { id }, data: { assignee, dueOn } });
  await audit(user.id, 'resolution.assign', 'Resolution', id, j({ assignee, dueOn }));
  return { ok: true };
}
