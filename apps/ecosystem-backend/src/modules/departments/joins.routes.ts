import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { HttpError } from '../../middleware/errorHandler';
import { opt, signedIn, text } from '../../lib/guards';
import { addMember } from './departments.service';

export const joinRoutes = Router();
joinRoutes.use(...signedIn);
const canLead = (u: any, id: string) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK' || (r.role === 'DEPARTMENT_LEADER' && r.departmentId === id));
const tell = (userId: string, body: string) => prisma.notification.create({ data: { userId, title: 'Departments', body, status: 'SENT', sentAt: new Date() } }).catch(() => {});

joinRoutes.get('/mine', async (_req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) return void res.json({ linked: false, departments: [] });
  const [departments, seats, asks] = await Promise.all([
    prisma.department.findMany({ where: { archivedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.departmentMember.findMany({ where: { memberId, leftAt: null } }),
    prisma.departmentJoinRequest.findMany({ where: { memberId, status: 'PENDING' } }),
  ]);
  res.json({ linked: true, departments: departments.map((d) => ({ ...d, state: seats.some((s) => s.departmentId === d.id) ? 'JOINED' : asks.some((a) => a.departmentId === d.id) ? 'PENDING' : '' })) });
});

joinRoutes.post('/', async (req, res) => {
  const u = res.locals.user;
  if (!u.memberId) throw new HttpError(400, 'Your account is not linked to a member record');
  const departmentId = text(req.body?.departmentId, 'Department', 60);
  const d = await prisma.department.findFirst({ where: { id: departmentId, archivedAt: null } });
  if (!d) throw new HttpError(404, 'Department not found');
  if (await prisma.departmentMember.findFirst({ where: { departmentId, memberId: u.memberId, leftAt: null } })) throw new HttpError(409, 'You are already a member');
  if (await prisma.departmentJoinRequest.findFirst({ where: { departmentId, memberId: u.memberId, status: 'PENDING' } })) throw new HttpError(409, 'You have already asked to join');
  await prisma.departmentJoinRequest.create({ data: { departmentId, memberId: u.memberId, note: opt(req.body?.note, 300) } });
  const leads = await prisma.roleAssignment.findMany({ where: { revokedAt: null, OR: [{ role: 'DEPARTMENT_LEADER', departmentId }, { role: 'CHURCH_CLERK' }] }, select: { userId: true } });
  const desks = await prisma.departmentMember.findMany({ where: { departmentId, role: 'SECRETARY', leftAt: null }, select: { member: { select: { user: { select: { id: true } } } } } });
  for (const id of new Set([...leads.map((l) => l.userId), ...desks.flatMap((x) => (x.member.user ? [x.member.user.id] : []))])) await tell(id, `Someone asked to join ${d.name}.`);
  res.status(201).json({ ok: true });
});

joinRoutes.get('/department/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!canLead(res.locals.user, id)) throw new HttpError(403, 'Not allowed');
  const rows = await prisma.departmentJoinRequest.findMany({ where: { departmentId: id, status: 'PENDING' }, orderBy: { createdAt: 'asc' } });
  const members = await prisma.member.findMany({ where: { id: { in: rows.map((r) => r.memberId) } }, select: { id: true, fullName: true } });
  res.json(rows.map((r) => ({ id: r.id, name: members.find((m) => m.id === r.memberId)?.fullName ?? 'Unknown', note: r.note })));
});

joinRoutes.post('/:id/decide', async (req, res) => {
  const u = res.locals.user;
  const r = await prisma.departmentJoinRequest.findFirst({ where: { id: String(req.params.id), status: 'PENDING' } });
  if (!r || !canLead(u, r.departmentId)) throw new HttpError(404, 'Request not found');
  const accept = req.body?.accept === true;
  if (accept && !(await prisma.departmentMember.findFirst({ where: { departmentId: r.departmentId, memberId: r.memberId, leftAt: null } }))) await addMember(u, r.departmentId, { memberId: r.memberId, role: 'MEMBER' });
  await prisma.departmentJoinRequest.update({ where: { id: r.id }, data: { status: accept ? 'ACCEPTED' : 'DECLINED', decidedById: u.id, decidedAt: new Date() } });
  const who = await prisma.user.findFirst({ where: { memberId: r.memberId }, select: { id: true } });
  if (who) await tell(who.id, accept ? 'Your request to join a department was accepted.' : 'Your request to join a department was not accepted at this time.');
  res.json({ ok: true });
});