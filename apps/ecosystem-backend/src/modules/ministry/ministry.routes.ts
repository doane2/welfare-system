import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { iso, need, signedIn, todayNairobi } from '../../lib/guards';

export const ministryRoutes = Router();
ministryRoutes.use(...signedIn);

// Only the caller's own cases are counted. No names or concerns leave this route.
async function shared(uid: string) {
  const cases = await prisma.pastoralCase.findMany({ where: { status: { notIn: ['CLOSED', 'REQUESTED'] }, OR: [{ createdById: uid }, { assignedToId: uid }] }, select: { nextVisitOn: true } });
  const meetings = await prisma.meeting.findMany({ where: { committee: { type: 'CHURCH_BOARD' }, status: 'SCHEDULED', startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' }, take: 5, select: { id: true, title: true, startsAt: true } });
  const overdue = cases.filter((c) => c.nextVisitOn && iso(c.nextVisitOn)! < todayNairobi()).length;
  return { open: cases.length, overdue, meetings };
}
const alerts = (rows: [number, string, string][]) => rows.filter(([n]) => n > 0).map(([n, label, href]) => ({ text: `${n} ${label}`, href }));

ministryRoutes.get('/pastor', async (_req, res) => {
  const u = res.locals.user; need(u, 'PASTOR');
  const [s, members, cells, noCell, dedications] = await Promise.all([
    shared(u.id),
    prisma.member.count({ where: { status: 'ACTIVE' } }),
    prisma.prayerCell.count({ where: { status: 'ACTIVE' } }),
    prisma.member.count({ where: { status: 'ACTIVE', cells: { none: { leftAt: null } } } }),
    prisma.childDedication.count({ where: { status: 'REQUESTED' } }),
  ]);
  res.json({
    kpis: [['Active members', members], ['Prayer cells', cells], ['My open cases', s.open], ['Visits overdue', s.overdue]],
    attention: alerts([[s.overdue, 'pastoral visits overdue', '/pastoral'], [noCell, 'members without a prayer cell', ''], [dedications, 'child dedication requests with the Clerk', '']]),
    departments: [], meetings: s.meetings,
  });
});

ministryRoutes.get('/elder', async (_req, res) => {
  const u = res.locals.user; need(u, 'ELDER');
  const charges = await prisma.elderCharge.findMany({ where: { elderMemberId: u.memberId, revokedAt: null } });
  const ids = charges.map((c) => c.departmentId);
  const [s, depts, late] = await Promise.all([
    shared(u.id),
    prisma.department.findMany({ where: { id: { in: ids }, archivedAt: null }, orderBy: { name: 'asc' }, include: { members: { where: { leftAt: null }, include: { member: { select: { fullName: true } } } } } }),
    prisma.workMilestone.findMany({ where: { status: { notIn: ['DONE', 'CANCELLED'] }, dueOn: { lt: new Date(todayNairobi()) }, objective: { departmentId: { in: ids }, archivedAt: null } }, include: { objective: { select: { departmentId: true } } } }),
  ]);
  const departments = depts.map((d) => ({ id: d.id, name: d.name, leader: d.members.find((m) => m.role === 'LEADER')?.member.fullName ?? null, members: d.members.length, overdue: late.filter((m) => m.objective.departmentId === d.id).length }));
  const asks = await prisma.departmentJoinRequest.count({ where: { departmentId: { in: ids }, status: 'PENDING' } });
  const since = Date.now() - 30 * 864e5;
  const followUps = depts.flatMap((d) => d.members.filter((m) => m.joinedAt.getTime() > since).map((m) => `${m.member.fullName} joined ${d.name}`)).slice(0, 20);
  res.json({
    followUps: asks ? [`${asks} join request(s) waiting for a department leader`, ...followUps] : followUps,
    kpis: [['Departments in my charge', departments.length], ['People serving', departments.reduce((t, d) => t + d.members, 0)], ['My open cases', s.open], ['Visits overdue', s.overdue]],
    attention: alerts([[s.overdue, 'pastoral visits overdue', '/pastoral'], [late.length, 'department milestones overdue', ''], [departments.filter((d) => !d.leader).length, 'departments without a leader', '']]),
    departments, meetings: s.meetings,
  });
});