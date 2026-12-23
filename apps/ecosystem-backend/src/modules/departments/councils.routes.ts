import { Router } from 'express';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { opt, phone254, signedIn, text } from '../../lib/guards';
import { db, has, leadsDept, searchMembers, tellUsers, usersWithRole } from '../board/board.lib';

/** Department councils. They give no board seat and no extra portal access. */
export const councilRoutes = Router();
councilRoutes.use(...signedIn);
const viewsAll = (u: any) => has(u, 'CHURCH_CLERK', 'PASTOR', 'ELDER', 'TREASURER');
const manages = (u: any, departmentId: string) => has(u, 'CHURCH_CLERK') || leadsDept(u, departmentId);
const guard = (u: any, departmentId: string) => { if (!manages(u, departmentId)) throw new HttpError(403, 'Only the department leader or the Church Clerk can change this council'); };
/** Departments whose council this person may see. null means all of them. */
async function visibleIds(u: any): Promise<string[] | null> {
  if (viewsAll(u)) return null;
  const seats: any[] = u.memberId ? await db.departmentMember.findMany({ where: { memberId: u.memberId, leftAt: null } }) : [];
  const led: string[] = u.roles.map((r: any) => r.departmentId).filter((id: any) => id && leadsDept(u, id));
  return [...new Set<string>([...seats.map((s) => s.departmentId), ...led])];
}
/** The leader on the roster, unless every term on their sign-in account has ended. */
async function currentLeader(departmentId: string): Promise<string | null> {
  const row = await db.departmentMember.findFirst({ where: { departmentId, role: 'LEADER', leftAt: null, department: { archivedAt: null } } });
  if (!row) return null;
  const user = await db.user.findUnique({ where: { memberId: row.memberId } });
  if (user) {
    const terms: any[] = await db.roleAssignment.findMany({ where: { userId: user.id, departmentId, role: 'DEPARTMENT_LEADER', revokedAt: null } });
    if (terms.length && terms.every((t) => t.endsAt && t.endsAt <= new Date())) return null;
  }
  return row.memberId;
}
export async function archiveStaleCouncils(departmentId?: string) {
  const open: any[] = await db.departmentCouncil.findMany({ where: { archivedAt: null, ...(departmentId ? { departmentId } : {}) } });
  for (const c of open) {
    if ((await currentLeader(c.departmentId)) !== c.leaderMemberId)
      await db.departmentCouncil.update({ where: { id: c.id }, data: { archivedAt: new Date(), archiveReason: 'Leadership term ended' } });
  }
}

async function shape(councils: any[]) {
  const ids = [...new Set<string>(councils.flatMap((c) => [c.leaderMemberId, ...c.members.map((m: any) => m.memberId)]).filter(Boolean))];
  const names = new Map<string, string>(((await db.member.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })) as any[]).map((m) => [m.id, m.fullName]));
  return councils.map((c) => ({
    id: c.id, createdAt: c.createdAt, sentAt: c.sentAt, archivedAt: c.archivedAt, archiveReason: c.archiveReason, leader: names.get(c.leaderMemberId) ?? 'Unknown',
    members: c.members.map((m: any) => ({ id: m.id, name: m.memberId ? names.get(m.memberId) ?? 'Unknown' : m.visitorName, visitor: !m.memberId, phone: m.visitorPhone, title: m.title, removedAt: m.removedAt, removeReason: m.removeReason })),
  }));
}
const include = { members: { orderBy: { createdAt: 'asc' } } };

councilRoutes.get('/members/search', async (req, res) => {
  if (!has(res.locals.user, 'CHURCH_CLERK', 'DEPARTMENT_LEADER')) throw new HttpError(403, 'Not allowed');
  res.json(await searchMembers(String(req.query.q ?? '').trim()));
});

councilRoutes.get('/overview', async (_req, res) => {
  const ids = await visibleIds(res.locals.user);
  await archiveStaleCouncils();
  const [depts, councils] = await Promise.all([
    db.department.findMany({ where: { archivedAt: null, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    db.departmentCouncil.findMany({ where: { archivedAt: null }, include: { members: { where: { removedAt: null } } } }),
  ]);
  const charges: any[] = await db.elderCharge.findMany({ where: { revokedAt: null } });
  const elders = new Map<string, string>(((await db.member.findMany({ where: { id: { in: charges.map((c) => c.elderMemberId) } }, select: { id: true, fullName: true } })) as any[]).map((m) => [m.id, m.fullName]));
  res.json(depts.map((d: any) => {
    const c = councils.find((x: any) => x.departmentId === d.id);
    return { id: d.id, name: d.name, count: c?.members.length ?? null, sentAt: c?.sentAt ?? null, elders: charges.filter((x) => x.departmentId === d.id).map((x) => elders.get(x.elderMemberId) ?? 'Unknown') };
  }));
});

councilRoutes.get('/department/:id', async (req, res) => {
  const id = String(req.params.id), u = res.locals.user;
  const ids = await visibleIds(u);
  if (ids && !ids.includes(id)) throw new HttpError(403, 'Not allowed for this department');
  await archiveStaleCouncils(id);
  const canManage = manages(u, id), officer = canManage || viewsAll(u);
  let rows: any[] = await shape(await db.departmentCouncil.findMany({ where: { departmentId: id }, include, orderBy: { createdAt: 'desc' } }));
  // Ordinary members see who serves, without phone numbers or removal records.
  if (!officer) rows = rows.map((c) => ({ ...c, members: c.members.filter((m: any) => !m.removedAt).map((m: any) => ({ ...m, phone: null })) }));
  const agendas = officer ? await db.agendaItem.findMany({ where: { departmentId: id, status: { not: 'DRAFT' } }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true, status: true, boardDecision: true, updatedAt: true } }) : [];
  res.json({ canManage, canEnd: has(u, 'CHURCH_CLERK'), hasLeader: !!(await currentLeader(id)), current: rows.find((c) => !c.archivedAt) ?? null, past: rows.filter((c) => c.archivedAt), agendas });
});
councilRoutes.post('/department/:id', async (req, res) => {
  const u = res.locals.user, departmentId = String(req.params.id);
  guard(u, departmentId);
  await archiveStaleCouncils(departmentId);
  const leaderMemberId = await currentLeader(departmentId);
  if (!leaderMemberId) throw new HttpError(409, 'The Church Clerk needs to appoint a department leader first');
  if (await db.departmentCouncil.findFirst({ where: { departmentId, archivedAt: null } })) throw new HttpError(409, 'This department already has a council');
  const c = await db.departmentCouncil.create({ data: { departmentId, leaderMemberId, createdById: u.id } });
  await audit(u.id, 'council.create', 'DepartmentCouncil', c.id);
  res.status(201).json({ id: c.id });
});

async function openCouncil(u: any, id: string) {
  const c = await db.departmentCouncil.findUnique({ where: { id } });
  if (!c) throw new HttpError(404, 'Council not found');
  guard(u, c.departmentId);
  await archiveStaleCouncils(c.departmentId);
  if ((await db.departmentCouncil.findUnique({ where: { id } })).archivedAt) throw new HttpError(409, 'This council is archived and read-only');
  return c;
}

councilRoutes.post('/:id/members', async (req, res) => {
  const u = res.locals.user, c = await openCouncil(u, String(req.params.id)), b = req.body ?? {};
  const memberId: string | null = b.memberId ? String(b.memberId) : null;
  if (memberId && !(await db.member.findFirst({ where: { id: memberId, status: 'ACTIVE' } }))) throw new HttpError(400, 'Choose an active member from the church register');
  const visitorName = memberId ? null : text(b.visitorName, 'Visitor name', 100);
  const clash = await db.departmentCouncilMember.findFirst({ where: { councilId: c.id, removedAt: null, ...(memberId ? { memberId } : { visitorName: { equals: visitorName, mode: 'insensitive' } }) } });
  if (clash) throw new HttpError(409, 'Already on this council');
  await db.departmentCouncilMember.create({ data: { councilId: c.id, memberId, visitorName, visitorPhone: !memberId && b.visitorPhone ? phone254(b.visitorPhone) : null, title: opt(b.title, 60), addedById: u.id } });
  await audit(u.id, 'council.member.add', 'DepartmentCouncil', c.id);
  res.status(201).json({ ok: true });
});

councilRoutes.post('/members/:id/:action', async (req, res) => {
  const u = res.locals.user, action = String(req.params.action);
  const m = await db.departmentCouncilMember.findFirst({ where: { id: String(req.params.id), removedAt: null } });
  if (!m || !['update', 'remove'].includes(action)) throw new HttpError(404, 'Not found');
  await openCouncil(u, m.councilId);
  const data = action === 'remove'
    ? { removedAt: new Date(), removeReason: text(req.body?.reason, 'A reason', 300) }
    : { title: opt(req.body?.title, 60), ...(m.memberId ? {} : { visitorName: text(req.body?.visitorName ?? m.visitorName, 'Visitor name', 100) }) };
  await db.departmentCouncilMember.update({ where: { id: m.id }, data });
  await audit(u.id, `council.member.${action}`, 'DepartmentCouncil', m.councilId);
  res.json({ ok: true });
});

councilRoutes.post('/:id/send', async (req, res) => {
  const u = res.locals.user, c = await openCouncil(u, String(req.params.id));
  const d = await db.department.findUnique({ where: { id: c.departmentId } });
  await db.departmentCouncil.update({ where: { id: c.id }, data: { sentAt: new Date() } });
  await tellUsers(await usersWithRole('CHURCH_CLERK'), 'Department council', `Crater SDA: the ${d.name} council has been sent to the Church Clerk.`, { sms: false });
  res.json({ ok: true });
});

councilRoutes.post('/:id/archive', async (req, res) => {
  const u = res.locals.user;
  if (!has(u, 'CHURCH_CLERK')) throw new HttpError(403, 'Only the Church Clerk can end a council term');
  const c = await openCouncil(u, String(req.params.id));
  await db.departmentCouncil.update({ where: { id: c.id }, data: { archivedAt: new Date(), archiveReason: text(req.body?.reason, 'A reason', 300) } });
  await audit(u.id, 'council.archive', 'DepartmentCouncil', c.id);
  res.json({ ok: true });
});
