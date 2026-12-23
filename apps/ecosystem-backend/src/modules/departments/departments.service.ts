import { randomUUID } from 'crypto';
import type { Prisma } from '../../generated/prisma';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { slugify, WORK_STATUSES } from './departments.validator';
import { drawTable } from '../../lib/pdfTable';

type Tx = Prisma.TransactionClient;
const ROLE_ORDER = ['LEADER', 'ASSISTANT_LEADER', 'SECRETARY', 'TREASURER', 'COMMITTEE_MEMBER', 'MEMBER'];
const LEADERSHIP = ['LEADER', 'ASSISTANT_LEADER'];
const APPOINTED = [...LEADERSHIP, 'SECRETARY'];
const GLOBAL_VIEW = ['CHURCH_CLERK', 'CHURCH_ADMIN', 'PASTOR', 'TREASURER'];
const DOC_TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg'];
const pct = (xs: number[]) => (xs.length ? Math.round(xs.reduce((t, n) => t + n, 0) / xs.length) : 0);
const iso = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const nairobi = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString();
const thisYear = () => Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }).slice(0, 4));
const live = (xs: any[]) => xs.filter((x) => x.status !== 'CANCELLED');
const progressOf = (o: any): number => {
  if (o.status === 'DONE') return 100;
  return pct([
    ...live(o.activities).map((a: any) => (a.status === 'DONE' ? 100 : a.progress)),
    ...live(o.milestones).map((m: any) => (m.status === 'DONE' ? 100 : 0)),
  ]);
};

// ---------- access: who can see or change which department ----------
async function access(user: any) {
  const roles: any[] = user.roles;
  const manage = roles.some((r) => r.role === 'CHURCH_CLERK');
  const global = manage || roles.some((r) => GLOBAL_VIEW.includes(r.role));
  const leads = new Set<string>(roles.filter((r) => r.role === 'DEPARTMENT_LEADER' && r.departmentId).map((r) => r.departmentId));
  const cids = roles.filter((r) => r.role === 'COMMITTEE_MEMBER' && r.committeeId).map((r) => r.committeeId);
  const via = cids.length ? await prisma.committee.findMany({ where: { id: { in: cids }, departmentId: { not: null } }, select: { departmentId: true } }) : [];
  const scoped = new Set<string>([...leads, ...via.map((c) => c.departmentId as string)]);
  // Elders see the departments in their charge.
  if (user.memberId && roles.some((r) => r.role === 'ELDER')) {
    for (const c of await prisma.elderCharge.findMany({ where: { elderMemberId: user.memberId, revokedAt: null } })) scoped.add(c.departmentId);
  }
  return { manage, global, leads, scoped, canView: (id: string) => global || scoped.has(id), canLead: (id: string) => manage || leads.has(id) };
}
async function open(user: any, id: string, level: 'view' | 'lead', active = false) {
  const a = await access(user);
  if (!(level === 'lead' ? a.canLead(id) : a.canView(id))) throw new HttpError(403, 'Not allowed for this department');
  const d = await prisma.department.findUnique({ where: { id } });
  if (!d) throw new HttpError(404, 'Department not found');
  if (active && d.archivedAt) throw new HttpError(409, 'This department is archived. Restore it first');
  return { a, d };
}

// ---------- directory and profile ----------
export async function list(user: any, archived: boolean) {
  const a = await access(user);
  const year = thisYear();
  const where: any = a.global ? {} : { id: { in: [...a.scoped] } };
  if (!(a.manage && archived)) where.archivedAt = null;
  const rows: any[] = await prisma.department.findMany({
    where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      members: { where: { leftAt: null }, include: { member: { select: { fullName: true } } } },
      objectives: { where: { archivedAt: null, year }, include: { activities: true, milestones: true } },
    },
  });
  const today = iso(new Date())!;
  const items = rows.map((d) => {
    const objs = live(d.objectives);
    const acts = objs.flatMap((o: any) => live(o.activities));
    const miles = objs.flatMap((o: any) => live(o.milestones));
    const named = (role: string) => d.members.find((m: any) => m.role === role)?.member.fullName ?? null;
    return {
      id: d.id, name: d.name, description: d.description, mission: d.mission, color: d.color, icon: d.icon,
      isActive: !d.archivedAt, isSeeded: d.isSeeded, leader: named('LEADER'), assistant: named('ASSISTANT_LEADER'),
      memberCount: d.members.length, objectiveCount: objs.length, progress: pct(objs.map(progressOf)),
      upcoming: acts.filter((x: any) => x.status !== 'DONE' && iso(x.startsOn)! >= today).length,
      overdue: miles.filter((m: any) => m.status !== 'DONE' && iso(m.dueOn)! < today).length,
    };
  });
  const on = items.filter((i) => i.isActive);
  return {
    year, canManage: a.manage, items,
    totals: {
      departments: on.length, members: on.reduce((t, i) => t + i.memberCount, 0),
      progress: pct(on.filter((i) => i.objectiveCount).map((i) => i.progress)),
      upcoming: on.reduce((t, i) => t + i.upcoming, 0), overdue: on.reduce((t, i) => t + i.overdue, 0),
    },
  };
}

export async function detail(user: any, id: string) {
  const { a } = await open(user, id, 'view');
  const x: any = await prisma.department.findUniqueOrThrow({
    where: { id },
    include: {
      members: { where: { leftAt: null, role: { in: ['LEADER', 'ASSISTANT_LEADER'] as any } }, include: { member: { select: { fullName: true } } } },
      committees: { select: { id: true, name: true, isActive: true } },
      _count: { select: { members: true, objectives: true, activities: true, budgets: true, agendaItems: true, committees: true, roles: true, memberHistory: true, workPlans: true } },
    },
  });
  const named = (role: string) => x.members.find((m: any) => m.role === role)?.member.fullName ?? null;
  return {
    id: x.id, name: x.name, slug: x.slug, description: x.description, mission: x.mission, color: x.color, icon: x.icon,
    isSeeded: x.isSeeded, archivedAt: x.archivedAt, archiveReason: x.archiveReason, committees: x.committees,
    leader: named('LEADER'), assistant: named('ASSISTANT_LEADER'),
    canLead: a.canLead(id), canManage: a.manage, isEmpty: Object.values(x._count).every((n) => n === 0),
  };
}

export async function create(user: any, b: any) {
  const last = await prisma.department.aggregate({ _max: { sortOrder: true } });
  const d = await prisma.department.create({ data: { ...b, slug: slugify(b.name), sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  await audit(user.id, 'department.create', 'Department', d.id, { name: d.name });
  return d;
}

export async function update(user: any, id: string, patch: any) {
  const { a } = await open(user, id, 'lead');
  const data: any = a.manage ? { ...patch } : { description: patch.description, mission: patch.mission };
  Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
  if (!Object.keys(data).length) throw new HttpError(400, 'Leaders can edit the description and mission only');
  if (data.name) data.slug = slugify(data.name);
  const d = await prisma.department.update({ where: { id }, data });
  await audit(user.id, 'department.update', 'Department', id, { fields: Object.keys(data) });
  return d;
}

export async function archive(user: any, id: string, reason: string) {
  const d = await prisma.department.findUnique({ where: { id } });
  if (!d) throw new HttpError(404, 'Department not found');
  if (d.archivedAt) throw new HttpError(409, 'Already archived');
  await prisma.$transaction(async (tx) => {
    await tx.department.update({ where: { id }, data: { archivedAt: new Date(), archiveReason: reason, isActive: false } });
    await tx.roleAssignment.updateMany({ where: { departmentId: id, role: 'DEPARTMENT_LEADER', revokedAt: null }, data: { revokedAt: new Date(), revokeReason: `Department archived: ${reason}` } });
    await audit(user.id, 'department.archive', 'Department', id, { reason }, tx);
  });
  return { ok: true };
}

export async function restore(user: any, id: string) {
  const d = await prisma.department.findUnique({ where: { id } });
  if (!d) throw new HttpError(404, 'Department not found');
  if (!d.archivedAt) throw new HttpError(409, 'Department is not archived');
  await prisma.$transaction(async (tx) => {
    await tx.department.update({ where: { id }, data: { archivedAt: null, archiveReason: null, isActive: true } });
    const seats = await tx.departmentMember.findMany({ where: { departmentId: id, leftAt: null, role: { in: ['LEADER', 'ASSISTANT_LEADER'] } } });
    for (const s of seats) await syncAccess(tx, user.id, id, s.memberId, null, s.role, 'Department restored');
    await audit(user.id, 'department.restore', 'Department', id, undefined, tx);
  });
  return { ok: true };
}

export async function remove(user: any, id: string) {
  const d: any = await prisma.department.findUnique({
    where: { id },
    include: { _count: { select: { members: true, objectives: true, activities: true, budgets: true, agendaItems: true, committees: true, roles: true, memberHistory: true, workPlans: true } } },
  });
  if (!d) throw new HttpError(404, 'Department not found');
  if (Object.values(d._count).some((n) => n !== 0)) throw new HttpError(409, 'This department has history. Archive it instead of deleting');
  await prisma.$transaction(async (tx) => {
    await tx.department.delete({ where: { id } });
    await audit(user.id, 'department.delete', 'Department', id, { name: d.name }, tx);
  });
  return { ok: true };
}

// ---------- roster, leadership and history ----------
async function syncAccess(tx: Tx, actor: string, deptId: string, memberId: string, from: string | null, to: string | null, reason: string) {
  const grant = (r: string | null) => !!r && LEADERSHIP.includes(r);
  if (grant(from) === grant(to)) return 'unchanged';
  const u = await tx.user.findUnique({ where: { memberId } });
  if (!u) return grant(to) ? 'no-login' : 'unchanged';
  if (grant(to)) {
    const has = await tx.roleAssignment.findFirst({ where: { userId: u.id, role: 'DEPARTMENT_LEADER', departmentId: deptId, revokedAt: null } });
    if (!has) await tx.roleAssignment.create({ data: { userId: u.id, role: 'DEPARTMENT_LEADER', departmentId: deptId, assignedById: actor } });
    return 'granted';
  }
  await tx.roleAssignment.updateMany({ where: { userId: u.id, role: 'DEPARTMENT_LEADER', departmentId: deptId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: reason } });
  return 'revoked';
}
const NOTES: Record<string, string> = {
  granted: 'Saved. Department leader access is now active',
  revoked: 'Saved. Department leader access was removed',
  'no-login': 'Saved. This member has no sign-in account yet, so they cannot open the portal until one is created',
};
async function seatFree(tx: Tx, deptId: string, role: string, exceptRow?: string) {
  if (!LEADERSHIP.includes(role)) return;
  const taken = await tx.departmentMember.findFirst({ where: { departmentId: deptId, role: role as any, leftAt: null, ...(exceptRow ? { id: { not: exceptRow } } : {}) } });
  if (taken) throw new HttpError(409, `The ${role === 'LEADER' ? 'leader' : 'assistant leader'} seat is taken. Retire or change that person first`);
}

export async function roster(user: any, id: string) {
  const { a } = await open(user, id, 'view');
  const rows: any[] = await prisma.departmentMember.findMany({
    where: { departmentId: id },
    include: { member: { select: { fullName: true, membershipNo: true, phone: true, user: { select: { id: true } } } } },
  });
  const out = rows.map((r) => ({
    id: r.id, memberId: r.memberId, name: r.member.fullName, membershipNo: r.member.membershipNo,
    phone: a.canLead(id) ? r.member.phone : null, role: r.role, joinedAt: r.joinedAt, leftAt: r.leftAt, leftReason: r.leftReason, hasLogin: !!r.member.user,
  }));
  out.sort((x, y) => Number(!!x.leftAt) - Number(!!y.leftAt) || ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role) || x.name.localeCompare(y.name));
  return { canLead: a.canLead(id), canAppoint: a.manage, rows: out };
}

export async function history(user: any, id: string) {
  await open(user, id, 'view');
  const rows: any[] = await prisma.departmentMemberHistory.findMany({ where: { departmentId: id }, orderBy: { createdAt: 'desc' }, take: 100, include: { member: { select: { fullName: true } } } });
  return rows.map((h) => ({ id: h.id, name: h.member.fullName, action: h.action, fromRole: h.fromRole, toRole: h.toRole, reason: h.reason, at: h.createdAt }));
}

export async function lookup(user: any, q: string) {
  const a = await access(user);
  if (!a.manage && !a.leads.size) throw new HttpError(403, 'Not allowed');
  if (q.length < 2) return [];
  const rows: any[] = await prisma.member.findMany({
    where: { status: 'ACTIVE', OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { membershipNo: { contains: q, mode: 'insensitive' } }] },
    take: 12, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, membershipNo: true, user: { select: { id: true } } },
  });
  return rows.map((m) => ({ id: m.id, fullName: m.fullName, membershipNo: m.membershipNo, hasLogin: !!m.user }));
}

export async function addMember(user: any, id: string, b: { memberId: string; role: string }) {
  const { a } = await open(user, id, 'lead', true);
  if (APPOINTED.includes(b.role) && !a.manage) throw new HttpError(403, 'Only the Church Clerk appoints the leader, assistant leader and secretary');
  const m = await prisma.member.findUnique({ where: { id: b.memberId } });
  if (!m || m.status !== 'ACTIVE') throw new HttpError(400, 'Only active members can join a department');
  return prisma.$transaction(async (tx) => {
    if (await tx.departmentMember.findFirst({ where: { departmentId: id, memberId: b.memberId, leftAt: null } })) throw new HttpError(409, 'Already on the roster');
    await seatFree(tx, id, b.role);
    const row = await tx.departmentMember.create({ data: { departmentId: id, memberId: b.memberId, role: b.role as any, addedById: user.id } });
    await tx.departmentMemberHistory.create({ data: { departmentId: id, memberId: b.memberId, action: 'JOINED', toRole: b.role as any, byId: user.id } });
    const code = await syncAccess(tx, user.id, id, b.memberId, null, b.role, 'Appointed');
    await audit(user.id, 'department.member.add', 'Department', id, { memberId: b.memberId, role: b.role }, tx);
    return { id: row.id, note: NOTES[code] ?? 'Added to the roster' };
  });
}

export async function changeRole(user: any, id: string, rowId: string, role: string) {
  const { a } = await open(user, id, 'lead', true);
  return prisma.$transaction(async (tx) => {
    const row = await tx.departmentMember.findFirst({ where: { id: rowId, departmentId: id, leftAt: null } });
    if (!row) throw new HttpError(404, 'Roster entry not found');
    if (row.role === role) return { note: 'No change' };
    if ((APPOINTED.includes(role) || APPOINTED.includes(row.role)) && !a.manage) throw new HttpError(403, 'Only the Church Clerk changes the leader, assistant leader or secretary');
    await seatFree(tx, id, role, row.id);
    await tx.departmentMember.update({ where: { id: row.id }, data: { role: role as any } });
    await tx.departmentMemberHistory.create({ data: { departmentId: id, memberId: row.memberId, action: 'ROLE_CHANGED', fromRole: row.role, toRole: role as any, byId: user.id } });
    const code = await syncAccess(tx, user.id, id, row.memberId, row.role, role, 'Role changed');
    await audit(user.id, 'department.member.role', 'Department', id, { memberId: row.memberId, from: row.role, to: role }, tx);
    return { note: NOTES[code] ?? 'Role updated' };
  });
}

export async function retire(user: any, id: string, rowId: string, reason: string) {
  const { a } = await open(user, id, 'lead', true);
  return prisma.$transaction(async (tx) => {
    const row = await tx.departmentMember.findFirst({ where: { id: rowId, departmentId: id, leftAt: null } });
    if (!row) throw new HttpError(404, 'Roster entry not found');
    if (APPOINTED.includes(row.role) && !a.manage) throw new HttpError(403, 'Only the Church Clerk retires the leader, assistant leader or secretary');
    await tx.departmentMember.update({ where: { id: row.id }, data: { leftAt: new Date(), leftReason: reason } });
    await tx.departmentMemberHistory.create({ data: { departmentId: id, memberId: row.memberId, action: 'LEFT', fromRole: row.role, reason, byId: user.id } });
    const code = await syncAccess(tx, user.id, id, row.memberId, row.role, null, reason);
    await audit(user.id, 'department.member.retire', 'Department', id, { memberId: row.memberId, reason }, tx);
    return { note: NOTES[code] ?? 'Retired from the roster. History is kept' };
  });
}

// ---------- work plan: objectives, milestones, activities ----------
export async function plan(user: any, id: string, year: number) {
  const { a } = await open(user, id, 'view');
  const objs: any[] = await prisma.workObjective.findMany({
    where: { departmentId: id, year, archivedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: { milestones: { orderBy: { dueOn: 'asc' } }, activities: { orderBy: { startsOn: 'asc' } } },
  });
  const objectives = objs.map((o) => ({ ...o, progress: progressOf(o) }));
  const acts = objectives.flatMap((o) => o.activities);
  const years = (await prisma.workObjective.findMany({ where: { departmentId: id }, distinct: ['year'], select: { year: true } })).map((y) => y.year);
  return {
    year, years, canEdit: a.canLead(id), progress: pct(live(objectives).map((o) => o.progress)), objectives,
    byStatus: Object.fromEntries(WORK_STATUSES.map((s) => [s, acts.filter((x) => x.status === s).length])),
    monthly: Array.from({ length: 12 }, (_, m) => live(acts).filter((x) => x.startsOn.getUTCMonth() === m).length),
  };
}

async function ofObjective(user: any, oid: string) {
  const o = await prisma.workObjective.findUnique({ where: { id: oid } });
  if (!o) throw new HttpError(404, 'Objective not found');
  await open(user, o.departmentId, 'lead', true);
  return o;
}
export async function addObjective(user: any, id: string, b: any) {
  await open(user, id, 'lead', true);
  const o = await prisma.workObjective.create({ data: { departmentId: id, createdById: user.id, ...b } });
  await audit(user.id, 'department.objective.add', 'WorkObjective', o.id, { title: o.title, year: o.year });
  return o;
}
export async function editObjective(user: any, oid: string, p: any) {
  await ofObjective(user, oid);
  const o = await prisma.workObjective.update({ where: { id: oid }, data: p });
  await audit(user.id, 'department.objective.edit', 'WorkObjective', oid, { fields: Object.keys(p), status: p.status });
  return o;
}
export async function dropObjective(user: any, oid: string) {
  await ofObjective(user, oid);
  await prisma.workObjective.update({ where: { id: oid }, data: { archivedAt: new Date() } });
  await audit(user.id, 'department.objective.archive', 'WorkObjective', oid);
  return { ok: true };
}

export async function addMilestone(user: any, oid: string, b: any) {
  await ofObjective(user, oid);
  const m = await prisma.workMilestone.create({ data: { objectiveId: oid, ...b } });
  await audit(user.id, 'department.milestone.add', 'WorkMilestone', m.id, { title: m.title });
  return m;
}
async function ofMilestone(user: any, mid: string) {
  const m = await prisma.workMilestone.findUnique({ where: { id: mid }, include: { objective: true } });
  if (!m) throw new HttpError(404, 'Milestone not found');
  await open(user, m.objective.departmentId, 'lead', true);
  return m;
}
export async function editMilestone(user: any, mid: string, p: any) {
  await ofMilestone(user, mid);
  if (p.status) p.completedAt = p.status === 'DONE' ? new Date() : null;
  const m = await prisma.workMilestone.update({ where: { id: mid }, data: p });
  await audit(user.id, 'department.milestone.edit', 'WorkMilestone', mid, { fields: Object.keys(p), status: p.status });
  return m;
}
export async function dropMilestone(user: any, mid: string) {
  await ofMilestone(user, mid);
  await prisma.workMilestone.delete({ where: { id: mid } });
  await audit(user.id, 'department.milestone.delete', 'WorkMilestone', mid);
  return { ok: true };
}

const spanOk = (s: Date, e?: Date | null) => { if (e && e < s) throw new HttpError(400, 'End date cannot be before the start date'); };
export async function addActivity(user: any, oid: string, b: any) {
  const o = await ofObjective(user, oid);
  spanOk(b.startsOn, b.endsOn);
  const x = await prisma.workActivity.create({ data: { departmentId: o.departmentId, objectiveId: oid, createdById: user.id, ...b } });
  await audit(user.id, 'department.activity.add', 'WorkActivity', x.id, { title: x.title });
  return x;
}
export async function editActivity(user: any, aid: string, p: any) {
  const cur = await prisma.workActivity.findUnique({ where: { id: aid } });
  if (!cur) throw new HttpError(404, 'Activity not found');
  await open(user, cur.departmentId, 'lead', true);
  spanOk(p.startsOn ?? cur.startsOn, p.endsOn === undefined ? cur.endsOn : p.endsOn);
  if (p.status === 'DONE') p.progress = 100;
  else if (p.progress !== undefined && p.status === undefined) {
    if (p.progress >= 100) p.status = 'DONE';
    else if (p.progress > 0 && cur.status === 'NOT_STARTED') p.status = 'IN_PROGRESS';
  }
  if (p.status) p.completedAt = p.status === 'DONE' ? new Date() : null;
  const x = await prisma.workActivity.update({ where: { id: aid }, data: p });
  await audit(user.id, 'department.activity.edit', 'WorkActivity', aid, { fields: Object.keys(p), status: p.status });
  return x;
}

// ---------- calendar, budget, meetings ----------
export async function calendar(user: any, id: string, from: Date, to: Date) {
  await open(user, id, 'view');
  const next = new Date(to.getTime() + 86400000);
  const [acts, miles, events, meets]: any[] = await Promise.all([
    prisma.workActivity.findMany({ where: { departmentId: id, status: { not: 'CANCELLED' }, startsOn: { gte: from, lte: to } } }),
    prisma.workMilestone.findMany({ where: { objective: { departmentId: id, archivedAt: null }, status: { not: 'CANCELLED' }, dueOn: { gte: from, lte: to } }, include: { objective: { select: { title: true } } } }),
    prisma.event.findMany({ where: { departmentId: id, startsAt: { gte: from, lt: next } } }),
    prisma.meeting.findMany({ where: { committee: { departmentId: id }, status: { not: 'CANCELLED' }, startsAt: { gte: from, lt: next } }, include: { committee: { select: { name: true } } } }),
  ]);
  const items = [
    ...acts.map((x: any) => ({ id: x.id, type: 'ACTIVITY', title: x.title, date: iso(x.startsOn), endDate: iso(x.endsOn), status: x.status, venue: x.venue, time: null })),
    ...miles.map((x: any) => ({ id: x.id, type: 'MILESTONE', title: x.title, date: iso(x.dueOn), endDate: null, status: x.status, venue: x.objective.title, time: null })),
    ...events.map((x: any) => ({ id: x.id, type: 'EVENT', title: x.title, date: nairobi(x.startsAt).slice(0, 10), endDate: null, status: null, venue: x.venue, time: nairobi(x.startsAt).slice(11, 16) })),
    ...meets.map((x: any) => ({ id: x.id, type: 'MEETING', title: x.title, date: nairobi(x.startsAt).slice(0, 10), endDate: null, status: x.status, venue: x.venue ?? x.committee.name, time: nairobi(x.startsAt).slice(11, 16) })),
  ];
  return items.sort((p, q) => String(p.date).localeCompare(String(q.date)) || String(p.time ?? '').localeCompare(String(q.time ?? '')));
}

export async function budget(user: any, id: string) {
  await open(user, id, 'view');
  const rows: any[] = await prisma.budget.findMany({
    where: { departmentId: id }, orderBy: { financialYear: { year: 'desc' } }, take: 3,
    include: { financialYear: true, items: { include: { requests: { include: { disbursement: true } } } } },
  });
  return rows.map((b) => ({
    id: b.id, year: b.financialYear.year, status: b.status,
    items: b.items.map((i: any) => ({
      id: i.id, category: i.category, description: i.description, requested: Number(i.requestedAmount),
      approved: i.approvedAmount == null ? null : Number(i.approvedAmount),
      spent: i.requests.reduce((t: number, r: any) => t + (r.disbursement ? Number(r.disbursement.amount) : 0), 0),
    })),
  }));
}

export async function meetings(user: any, id: string) {
  await open(user, id, 'view');
  const [committees, agenda] = await Promise.all([
    prisma.committee.findMany({ where: { departmentId: id }, select: { id: true, name: true, isActive: true, meetings: { orderBy: { startsAt: 'desc' }, take: 8, select: { id: true, title: true, startsAt: true, venue: true, status: true } } } }),
    prisma.agendaItem.findMany({ where: { departmentId: id }, orderBy: { updatedAt: 'desc' }, take: 20, select: { id: true, title: true, status: true, updatedAt: true } }),
  ]);
  return { committees, agenda };
}

// ---------- documents ----------
export async function documents(user: any, id: string) {
  await open(user, id, 'view');
  return prisma.document.findMany({ where: { entity: 'Department', entityId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, mimeType: true, sizeBytes: true, version: true, createdAt: true } });
}
export async function upload(user: any, id: string, b: { title: string; mimeType: string; data: string }) {
  await open(user, id, 'lead', true);
  if (!DOC_TYPES.includes(b.mimeType)) throw new HttpError(400, 'Upload a PDF, Word (.docx), PNG or JPG file');
  const buf = Buffer.from(String(b.data ?? ''), 'base64');
  if (!buf.length || buf.length > 3 * 1024 * 1024) throw new HttpError(400, 'Files must be between 1 byte and 3 MB');
  if (b.mimeType === 'application/pdf' && buf.subarray(0, 4).toString() !== '%PDF') throw new HttpError(400, 'That file is not a valid PDF');
  const title = String(b.title ?? '').slice(0, 160) || 'Untitled';
  const version = (await prisma.document.count({ where: { entity: 'Department', entityId: id, title } })) + 1;
  const doc = await prisma.document.create({ data: { title, entity: 'Department', entityId: id, fileKey: `db:department/${id}/${randomUUID()}`, mimeType: b.mimeType, sizeBytes: buf.length, version, data: buf, uploadedById: user.id } });
  await audit(user.id, 'department.document.upload', 'Document', doc.id, { title, version });
  return { id: doc.id, version };
}
export async function fileOf(user: any, id: string, docId: string) {
  await open(user, id, 'view');
  const f = await prisma.document.findFirst({ where: { id: docId, entity: 'Department', entityId: id } });
  if (!f || !f.data) throw new HttpError(404, 'File not found');
  await audit(user.id, 'department.document.read', 'Document', f.id);
  return f;
}

// ---------- PDF work-plan report ----------
export async function reportPdf(user: any, id: string, year: number, res: any) {
  const p = await plan(user, id, year);
  const d = await prisma.department.findUniqueOrThrow({ where: { id } });
  const PDFDocument: any = require('pdfkit');
  const doc = new PDFDocument({ size: 'A4', margins: { top: 48, left: 48, right: 48, bottom: 130 } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slugify(d.name)}-${year}-work-plan.pdf"` });
  doc.pipe(res);
  doc.fillColor('#102a43').fontSize(20).text(d.name);
  doc.fontSize(11).fillColor('#486581').text(`Work plan ${year}. Overall progress ${p.progress}%.`).moveDown();
  const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');
  for (const o of p.objectives as any[]) {
    if (doc.y > doc.page.height - 220) doc.addPage();
    doc.fillColor('#102a43').fontSize(12).text(`${o.title} (${o.progress}%)`).moveDown(0.3);
    const items = [
      ...o.milestones.map((m: any) => ['Milestone', m.title, `Due ${iso(m.dueOn)}`, '-', words(m.status)]),
      ...o.activities.map((x: any) => ['Activity', x.title, `${iso(x.startsOn)}${x.endsOn ? ' to ' + iso(x.endsOn) : ''}`, `${x.progress}%`, words(x.status)]),
    ];
    if (items.length) drawTable(doc, [
      { title: 'Type', width: 65 }, { title: 'Title', width: 185 }, { title: 'When', width: 124 },
      { title: 'Progress', width: 55, align: 'right' }, { title: 'Status', width: 70 },
    ], items);
  }
  if (!p.objectives.length) doc.fontSize(11).fillColor('#486581').text('No objectives have been planned for this year yet.');
  doc.moveDown(2).fontSize(8).fillColor('#829ab1').text(`Generated ${new Date().toISOString().slice(0, 10)}`);
  doc.end();
  await audit(user.id, 'department.report', 'Department', id, { year });
}